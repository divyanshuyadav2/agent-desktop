// Small helpers used by every screen.

export const needsYou = (t) => ['review', 'paused', 'failed'].includes(t.status);
export const isLive = (t) => ['running', 'queued'].includes(t.status);
export const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;

export function short(n) {
  if (n >= 1e6) return `${+(n / 1e6).toFixed(1)}M`;
  if (n >= 1000) return `${+(n / 1000).toFixed(n < 10000 ? 1 : 0)}K`;
  return String(n);
}

export function aboutRepo(r) {
  if (!r.branch) return 'No commits yet';
  return `${r.branch}, last commit: ${r.last}${r.dirty ? `. ${r.dirty} uncommitted` : ''}`;
}

// The address after # says which screen is open, so Back and refresh work.
export function parseRoute(hash) {
  let parts = [];
  try { parts = hash.replace(/^#\/?/, '').split('/').map(decodeURIComponent); } catch { /* a broken address opens the dashboard */ }
  if (parts[0] === 'settings') return { view: 'settings', tab: '' };
  const tab = parts[0] === 'project' ? parts[1] || '' : '';
  const rest = tab ? parts.slice(2) : parts;
  return rest[0] === 'task' && rest[1] ? { view: 'task', tab, id: rest[1] } : { view: 'home', tab };
}

export const homeLink = (tab) => (tab ? `#/project/${encodeURIComponent(tab)}` : '#/');
export const taskLink = (tab, id) => `${tab ? homeLink(tab) : '#'}/task/${id}`;

const fileName = (p) => p.split(/[\\/]/).pop();
const cut = (s, n) => (s.length > n ? `${s.slice(0, n)}…` : s);

// Turns the last line of the agent's log into a few plain words.
export function currentStep(t) {
  if (t.status === 'queued') return 'Starts when an agent is free';
  const last = t.log.at(-1);
  if (!last || last.kind === 'you') return 'Getting started';
  if (last.kind === 'say') return cut(last.text.split('\n')[0], 90);
  const [, tool, detail] = last.text.match(/^(\S+)\s*([\s\S]*)$/) || [];
  if (tool === 'Read') return `Reading ${fileName(detail)}`;
  if (tool === 'Edit' || tool === 'Write') return `Changing ${fileName(detail)}`;
  if (tool === 'Bash') return cut(`Running ${detail.split('\n')[0]}`, 90);
  if (tool === 'Glob' || tool === 'Grep') return 'Searching the code';
  return `Using ${tool}`;
}

// Splits the output of "git diff" into one entry per file.
export function splitDiff(diff) {
  return diff.split(/^diff --git /m).slice(1).map((part) => {
    const lines = part.trimEnd().split('\n');
    const start = lines.findIndex((l) => l.startsWith('@@'));
    const head = start < 0 ? lines : lines.slice(0, start);
    const body = start < 0 ? [] : lines.slice(start);
    const pick = (mark) => head.find((l) => l.startsWith(mark) && !l.includes('/dev/null'))?.slice(mark.length).trim().replace(/^("?)[ab]\//, '$1');
    return {
      name: pick('+++ ') || pick('--- ') || pick('rename to ') || lines[0].replace(/^.* b\//, '').trim(),
      added: body.filter((l) => l[0] === '+').length,
      removed: body.filter((l) => l[0] === '-').length,
      lines: body.length ? body : ['This file has no text changes to show.'],
    };
  });
}

export function Meter({ t }) {
  const part = Math.min(100, (t.tokens / t.limit) * 100);
  return (
    <>
      <span className="meter" aria-hidden="true"><i className={part > 80 ? 'high' : ''} style={{ width: `${part}%` }} /></span>
      <span className="used">{short(t.tokens)} of {short(t.limit)} tokens used</span>
    </>
  );
}
