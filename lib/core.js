import { spawn, execFile } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { ROLES } from './roles.js';

// Everything the tool stores lives outside the project, so your repos stay clean.
const HOME = process.env.AGENT_DESK_HOME || path.join(os.homedir(), '.agent-desk');
const STATE = path.join(HOME, 'state.json');
const WIN = process.platform === 'win32';

const DEFAULTS = {
  folders: [],
  tokenLimit: 150000,
  maxParallel: 2,
  claudeCommand: 'claude',
  useApiKey: false,
  previewCommands: {},
};

function load() {
  fs.mkdirSync(path.join(HOME, 'worktrees'), { recursive: true });
  let saved = {};
  if (fs.existsSync(STATE)) saved = JSON.parse(fs.readFileSync(STATE, 'utf8'));
  const tasks = saved.tasks || [];
  for (const t of tasks) {
    if (t.status === 'running' || t.status === 'queued') {
      t.status = 'stopped';
      t.note = 'Agent Desk was closed before this finished. You can continue it.';
    }
    t.preview = null;
  }
  return { config: { ...DEFAULTS, ...saved.config }, tasks, usage: saved.usage || {}, procs: {}, previews: {}, repos: null, reposAt: 0 };
}

const desk = (globalThis.__agentDesk ??= load());

function save() {
  const tmp = STATE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify({ config: desk.config, tasks: desk.tasks, usage: desk.usage }, null, 2));
  fs.renameSync(tmp, STATE);
}

/* ---------- tokens and approvals per day ---------- */

const dayKey = (d) => [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-');

function addUsage(kind, amount) {
  const day = (desk.usage[dayKey(new Date())] ??= { tokens: 0, approved: 0 });
  day[kind] += amount;
  for (const old of Object.keys(desk.usage).sort().slice(0, -60)) delete desk.usage[old];
}

function setTokens(t, total) {
  addUsage('tokens', total - t.tokens);
  t.tokens = total;
}

function lastWeek() {
  return [6, 5, 4, 3, 2, 1, 0].map((ago) => {
    const d = new Date();
    d.setDate(d.getDate() - ago);
    return { day: dayKey(d), tokens: 0, approved: 0, ...desk.usage[dayKey(d)] };
  });
}

function git(cwd, ...args) {
  return new Promise((resolve, reject) => {
    const env = { ...process.env, GIT_TERMINAL_PROMPT: '0' };
    execFile('git', args, { cwd, env, maxBuffer: 30 * 1024 * 1024, windowsHide: true }, (err, out, stderr) => {
      if (err) reject(new Error((stderr || out || err.message).trim()));
      else resolve(out.trimEnd());
    });
  });
}

// Do not leak this app's own Next.js settings into the projects it runs.
function cleanEnv(extra = {}) {
  const env = {};
  for (const [k, v] of Object.entries(process.env)) {
    if (/^(npm_|NEXT_|__NEXT|TURBOPACK|CLAUDECODE$|NODE_ENV$|PORT$)/.test(k)) continue;
    env[k] = v;
  }
  return { ...env, ...extra };
}

// Second lock on pushing: inside an agent run, git sends every push to an address that does not exist.
function blockPush() {
  const from = ['https://', 'http://', 'ssh://', 'git@', 'git://', 'file://', '/'];
  const env = { GIT_CONFIG_COUNT: String(from.length), GIT_TERMINAL_PROMPT: '0' };
  from.forEach((prefix, i) => {
    env[`GIT_CONFIG_KEY_${i}`] = 'url.push-blocked-by-agent-desk://.pushInsteadOf';
    env[`GIT_CONFIG_VALUE_${i}`] = prefix;
  });
  return env;
}

function kill(child) {
  if (!child?.pid) return;
  if (WIN) spawn('taskkill', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true });
  else try { process.kill(-child.pid, 'SIGTERM'); } catch {}
}

function freePort(port) {
  return new Promise((resolve) => {
    const s = net.createServer();
    s.once('error', () => resolve(freePort(port + 1)));
    s.once('listening', () => s.close(() => resolve(port)));
    s.listen(port);
  });
}

/* ---------- repos ---------- */

function findRepos(dir, depth, found) {
  if (fs.existsSync(path.join(dir, '.git'))) return found.add(dir);
  if (!depth) return;
  let entries = [];
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const e of entries) {
    if (e.isDirectory() && !e.name.startsWith('.') && e.name !== 'node_modules' && e.name !== 'vendor')
      findRepos(path.join(dir, e.name), depth - 1, found);
  }
}

async function listRepos(force) {
  if (!force && desk.repos && Date.now() - desk.reposAt < 15000) return desk.repos;
  const found = new Set();
  for (const f of desk.config.folders) findRepos(path.resolve(f), 3, found);
  const repos = await Promise.all([...found].map(async (p) => {
    const repo = { path: p, name: path.basename(p), branch: '', dirty: 0, last: '' };
    try {
      repo.branch = await git(p, 'rev-parse', '--abbrev-ref', 'HEAD');
      repo.last = await git(p, 'log', '-1', '--format=%s (%cr)');
      const s = await git(p, 'status', '--porcelain');
      repo.dirty = s ? s.split('\n').length : 0;
    } catch { repo.last = 'No commits yet'; }
    return repo;
  }));
  desk.repos = repos.sort((a, b) => a.name.localeCompare(b.name));
  desk.reposAt = Date.now();
  return desk.repos;
}

export async function getState() {
  return { config: desk.config, repos: await listRepos(), tasks: desk.tasks, week: lastWeek() };
}

/* ---------- agent runs ---------- */

function find(id) {
  const t = desk.tasks.find((x) => x.id === id);
  if (!t) throw new Error('Task not found.');
  return t;
}

function log(t, kind, text) {
  if (!text) return;
  t.log.push({ kind, text: String(text).slice(0, 3000) });
  if (t.log.length > 150) t.log.splice(0, t.log.length - 150);
}

function pump() {
  for (const t of [...desk.tasks].reverse()) { // oldest first
    if (Object.keys(desk.procs).length >= desk.config.maxParallel) return;
    if (t.status !== 'queued') continue;
    t.status = 'running';
    t.note = '';
    desk.procs[t.id] = { child: null, stop: null };
    run(t)
      .catch((e) => { t.status = 'failed'; t.note = e.message; })
      .finally(() => { delete desk.procs[t.id]; save(); pump(); });
  }
}

const countTokens = (u) => (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) + (u.output_tokens || 0);

async function run(t) {
  const slot = desk.procs[t.id];
  if (!fs.existsSync(t.worktree)) {
    await git(t.repo, 'worktree', 'add', '-b', t.branch, t.worktree, t.base);
  }
  if (slot.stop) { t.status = 'stopped'; t.note = 'You stopped this.'; return; }

  const { config } = desk;
  const args = ['-p', '--output-format', 'stream-json', '--verbose', '--permission-mode', 'acceptEdits',
    '--allowedTools', ROLES[t.role].allowedTools.join(','),
    '--disallowedTools', 'Bash(git push:*),Bash(git merge:*),Bash(git checkout:*),Bash(git switch:*)'];
  if (t.session) args.push('--resume', t.session);

  const prompt = t.session ? t.nextMessage : `${ROLES[t.role].prompt}\n\nTASK:\n${t.nextMessage}`;
  const env = cleanEnv(blockPush());
  if (!config.useApiKey) delete env.ANTHROPIC_API_KEY; // use the Pro/Max login, not paid API

  // npm installs claude as a .cmd file on Windows, which only starts through a shell.
  const child = WIN
    ? spawn([config.claudeCommand, ...args].map((a) => `"${a}"`).join(' '), { cwd: t.worktree, env, shell: true, windowsHide: true })
    : spawn(config.claudeCommand, args, { cwd: t.worktree, env, detached: true });
  slot.child = child;

  const before = t.tokens;
  const perMessage = new Map();
  let result = null, stderr = '', buffer = '';

  const onEvent = (ev) => {
    if (ev.session_id) t.session = ev.session_id;
    if (ev.type === 'assistant') {
      const u = ev.message?.usage;
      if (u) {
        // Cache reads are left out: they are re-reads of the same context.
        perMessage.set(ev.message.id, countTokens(u));
        setTokens(t, before + [...perMessage.values()].reduce((a, b) => a + b, 0));
      }
      for (const c of ev.message?.content || []) {
        if (c.type === 'text') log(t, 'say', c.text);
        if (c.type === 'tool_use') log(t, 'tool', `${c.name}  ${c.input?.file_path || c.input?.command || c.input?.pattern || ''}`);
      }
      if (t.tokens >= t.limit && !slot.stop) { slot.stop = 'limit'; kill(child); }
    }
    if (ev.type === 'result') {
      result = ev;
      if (ev.usage) setTokens(t, Math.max(t.tokens, before + countTokens(ev.usage)));
    }
  };

  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (d) => {
    buffer += d;
    const lines = buffer.split('\n');
    buffer = lines.pop();
    for (const l of lines) if (l.trim()) try { onEvent(JSON.parse(l)); } catch {}
  });
  child.stderr.on('data', (d) => { stderr = (stderr + d).slice(-2000); });
  child.stdin.on('error', () => {});
  child.stdin.end(prompt);

  const code = await new Promise((resolve, reject) => {
    child.on('error', (e) => reject(new Error(e.code === 'ENOENT'
      ? 'Claude Code was not found. Install it and log in, then try again.' : e.message)));
    child.on('close', resolve);
  });

  if (slot.stop === 'limit' && !result) {
    t.status = 'paused';
    t.note = `Used ${t.tokens.toLocaleString('en-US')} tokens, over the limit of ${t.limit.toLocaleString('en-US')}. Continue?`;
    return;
  }
  if (slot.stop === 'user') { t.status = 'stopped'; t.note = 'You stopped this.'; return; }
  if (!result || result.is_error || (code !== 0 && !slot.stop)) {
    t.status = 'failed';
    t.note = result?.result || stderr.trim() || `Claude Code exited with code ${code}.`;
    return;
  }

  t.summary = result.result || '';
  await git(t.worktree, 'add', '-A');
  if (await git(t.worktree, 'status', '--porcelain')) {
    // Hooks are skipped here because the work folder may not have dependencies installed.
    await git(t.worktree, 'commit', '--no-verify', '-m', `${t.title}\n\nDone by the ${t.role} agent in Agent Desk.`);
  }
  t.files = (await git(t.worktree, 'diff', '--stat=200', `${t.base}...${t.branch}`)).split('\n').filter(Boolean);
  t.status = 'review';
}

/* ---------- actions called from the dashboard ---------- */

export const actions = {
  async saveConfig({ folders, tokenLimit, maxParallel }) {
    const clean = (folders || []).map((f) => f.trim()).filter(Boolean)
      .map((f) => (f.startsWith('~') ? path.join(os.homedir(), f.slice(1)) : f));
    for (const f of clean) if (!fs.existsSync(f)) throw new Error(`Folder not found: ${f}`);
    if (!(tokenLimit >= 1000)) throw new Error('Token limit must be at least 1,000.');
    if (!(maxParallel >= 1 && maxParallel <= 10)) throw new Error('Agents at once must be between 1 and 10.');
    Object.assign(desk.config, { folders: clean, tokenLimit, maxParallel });
    await listRepos(true);
    save();
    pump();
  },

  async createTask({ repo, text, role = 'developer' }) {
    if (!text?.trim()) throw new Error('Write what you want done.');
    if (!Object.hasOwn(ROLES, role)) throw new Error('Unknown agent.');
    const known = (await listRepos()).find((r) => r.path === repo);
    if (!known) throw new Error('Choose a project first.');
    const base = await git(repo, 'rev-parse', '--abbrev-ref', 'HEAD')
      .catch(() => { throw new Error('This repo has no commits yet. Make one first.'); });
    if (base === 'HEAD') throw new Error('This repo is not on a branch. Check one out first.');
    const id = crypto.randomBytes(4).toString('hex');
    const title = text.trim().split('\n')[0].slice(0, 70);
    const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 30).replace(/^-|-$/g, '') || 'task';
    desk.tasks.unshift({
      id, repo, repoName: known.name, role, title, base, branch: `agent/${slug}-${id}`,
      worktree: path.join(HOME, 'worktrees', id), nextMessage: text.trim(), status: 'queued',
      tokens: 0, limit: desk.config.tokenLimit, log: [{ kind: 'you', text: text.trim() }],
      files: [], summary: '', note: '', session: null, preview: null, createdAt: Date.now(),
    });
    save();
    pump();
    return { created: id };
  },

  // Continue after a pause, a stop or a failure, or ask for changes during review.
  async reply({ id, text }) {
    const t = find(id);
    if (!['paused', 'stopped', 'failed', 'review'].includes(t.status)) throw new Error('This task cannot be continued now.');
    if (t.status === 'review' && !text?.trim()) throw new Error('Write what should change.');
    stopPreview(t);
    if (text?.trim()) log(t, 'you', text.trim());
    // Before a session exists the original request still has to be sent.
    t.nextMessage = t.session ? text?.trim() || 'Continue from where you stopped.'
      : [t.nextMessage, text?.trim()].filter(Boolean).join('\n\n');
    t.limit = t.tokens + desk.config.tokenLimit;
    t.status = 'queued';
    save();
    pump();
  },

  async stop({ id }) {
    const t = find(id);
    const slot = desk.procs[id];
    if (slot) { slot.stop = 'user'; kill(slot.child); }
    else if (t.status === 'queued') { t.status = 'stopped'; t.note = 'You stopped this.'; save(); }
  },

  async diff({ id }) {
    const t = find(id);
    return { diff: await git(t.repo, 'diff', `${t.base}...${t.branch}`) };
  },

  async approve({ id }) {
    const t = find(id);
    if (t.status !== 'review') throw new Error('Only finished work can be approved.');
    if (!t.files.length) throw new Error('There are no changes to merge.');
    const current = await git(t.repo, 'rev-parse', '--abbrev-ref', 'HEAD');
    if (current !== t.base) throw new Error(`${t.repoName} is on "${current}". Switch it to "${t.base}" and approve again.`);
    if (await git(t.repo, 'status', '--porcelain', '--untracked-files=no'))
      throw new Error(`${t.repoName} has uncommitted changes of yours. Commit or stash them and approve again.`);
    try {
      await git(t.repo, 'merge', '--no-ff', '-m', `Merge: ${t.title}`, t.branch);
    } catch (e) {
      await git(t.repo, 'merge', '--abort').catch(() => {});
      throw new Error(`Could not merge, so nothing was changed. ${e.message}`);
    }
    t.status = 'merged';
    addUsage('approved', 1);
    t.note = `Merged into ${t.base} on this computer. Not pushed yet.`;
    save();
    await cleanup(t);
    await listRepos(true);
  },

  async push({ id }) {
    const t = find(id);
    if (t.status !== 'merged') throw new Error('Approve the work first.');
    await git(t.repo, 'push', 'origin', t.base);
    t.status = 'pushed';
    t.note = `Pushed ${t.base} to origin.`;
    save();
  },

  async discard({ id }) {
    const t = find(id);
    if (['running', 'queued'].includes(t.status)) throw new Error('Stop the task first.');
    if (!['merged', 'pushed'].includes(t.status)) await cleanup(t);
    desk.tasks = desk.tasks.filter((x) => x.id !== id);
    save();
  },

  async preview({ id, command }) {
    const t = find(id);
    if (t.status !== 'review') throw new Error('Preview is available once the work is finished.');
    if (!command?.trim()) throw new Error('Write the command that starts this project.');
    stopPreview(t);
    desk.config.previewCommands[t.repo] = command.trim();
    // Bring over ignored env files, which git does not copy into the work folder.
    for (const f of fs.readdirSync(t.repo).filter((n) => /^\.env/.test(n))) {
      const target = path.join(t.worktree, f);
      const ignored = await git(t.repo, 'check-ignore', f).then(() => true, () => false);
      if (ignored && !fs.existsSync(target)) fs.copyFileSync(path.join(t.repo, f), target);
    }
    const port = await freePort(4800);
    const child = spawn(command.trim(), {
      cwd: t.worktree, shell: true, detached: !WIN, windowsHide: true, env: cleanEnv({ PORT: String(port), BROWSER: 'none' }),
    });
    desk.previews[id] = child;
    const p = (t.preview = { running: true, url: '', output: '' });
    const onData = (d) => {
      p.output = (p.output + d).replace(/\x1b\[[0-9;]*m/g, '').slice(-4000);
      p.url ||= p.output.match(/https?:\/\/(?:localhost|127\.0\.0\.1|0\.0\.0\.0):\d+/)?.[0].replace('0.0.0.0', 'localhost') || '';
    };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    child.on('error', (e) => onData(e.message));
    child.on('close', () => { p.running = false; });
    save();
  },

  async stopPreview({ id }) { stopPreview(find(id)); },
};

function stopPreview(t) {
  if (desk.previews[t.id]) kill(desk.previews[t.id]);
  delete desk.previews[t.id];
  t.preview = null;
}

async function cleanup(t) {
  stopPreview(t);
  if (fs.existsSync(t.worktree)) {
    await git(t.repo, 'worktree', 'remove', '--force', t.worktree)
      .catch(() => fs.promises.rm(t.worktree, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }))
      .catch(() => {});
  }
  await git(t.repo, 'worktree', 'prune').catch(() => {});
  await git(t.repo, 'branch', '-D', t.branch).catch(() => {});
}
