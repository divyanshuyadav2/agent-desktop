'use client';

import { useCallback, useEffect, useState } from 'react';

const STATUS = {
  queued: 'Waiting', running: 'Working', paused: 'Token limit reached', stopped: 'Stopped',
  failed: 'Failed', review: 'Needs your approval', merged: 'Merged locally', pushed: 'Pushed',
};

const short = (n) => (n >= 1000 ? `${Math.round(n / 1000)}k` : String(n));

export default function Page() {
  const [state, setState] = useState(null);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState(null);
  const [filter, setFilter] = useState('');
  const [settings, setSettings] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch('/api');
      if (res.ok) setState(await res.json());
    } catch { /* the server is restarting; the next tick tries again */ }
  }, []);

  useEffect(() => {
    refresh();
    const timer = setInterval(refresh, 2000);
    return () => clearInterval(timer);
  }, [refresh]);

  const call = useCallback(async (action, input = {}) => {
    setError('');
    try {
      const res = await fetch('/api', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-agent-desk': '1' },
        body: JSON.stringify({ action, ...input }),
      });
      const data = await res.json();
      if (!res.ok) { setError(data.error); return null; }
      setState(data);
      return data;
    } catch {
      setError('Agent Desk is not responding. Check the terminal where it runs.');
      return null;
    }
  }, []);

  if (!state) return <p className="loading">Loading…</p>;

  const { repos, tasks, config } = state;
  const repo = repos.find((r) => r.path === selected);
  const shownRepos = repos.filter((r) => r.name.toLowerCase().includes(filter.toLowerCase()));
  const shownTasks = tasks.filter((t) => !repo || t.repo === repo.path);
  const waiting = tasks.filter((t) => ['review', 'paused'].includes(t.status)).length;
  const setup = !config.folders.length;

  return (
    <div className="app">
      <aside>
        <h1>Agent Desk</h1>
        <input type="search" aria-label="Find a project" placeholder="Find a project" value={filter} onChange={(e) => setFilter(e.target.value)} />
        <nav aria-label="Projects">
          <button className="repo" aria-pressed={!repo} onClick={() => setSelected(null)}>
            <b>All projects</b><small>{repos.length} projects{waiting ? `, ${waiting} need you` : ''}</small>
          </button>
          {shownRepos.map((r) => {
            const active = tasks.filter((t) => t.repo === r.path && t.status === 'running').length;
            return (
              <button key={r.path} className="repo" aria-pressed={selected === r.path} title={r.path} onClick={() => setSelected(r.path)}>
                <b>{r.name}{active > 0 && <span className="dot" title="An agent is working here" />}</b>
                <small>{r.branch || 'no branch'}{r.dirty ? `, ${r.dirty} uncommitted` : ''}</small>
                <small className="last">{r.last}</small>
              </button>
            );
          })}
        </nav>
        <button onClick={() => setSettings(!settings)}>Settings</button>
      </aside>

      <main>
        {error && <div className="error" role="alert"><span>{error}</span><button onClick={() => setError('')}>Close</button></div>}
        {(settings || setup) && <Settings config={config} setup={setup} call={call} done={() => setSettings(false)} />}
        {!setup && (
          <>
            {repos.length === 0 && <p className="empty">No git repos were found in your folders. Check the folder in Settings.</p>}
            {repos.length > 0 && <Composer repos={repos} selected={repo?.path || ''} onSelect={setSelected} call={call} />}
            <h2>{repo ? `Tasks in ${repo.name}` : 'All tasks'}</h2>
            {shownTasks.length === 0 && <p className="empty">No tasks yet. Write one above and the developer agent will start.</p>}
            {shownTasks.map((t) => <Task key={t.id} t={t} config={config} call={call} />)}
          </>
        )}
      </main>
    </div>
  );
}

function Settings({ config, setup, call, done }) {
  const [folders, setFolders] = useState(config.folders.join('\n'));
  const [limit, setLimit] = useState(config.tokenLimit);
  const [parallel, setParallel] = useState(config.maxParallel);
  const submit = async (e) => {
    e.preventDefault();
    if (await call('saveConfig', { folders: folders.split('\n'), tokenLimit: Number(limit), maxParallel: Number(parallel) })) done();
  };
  return (
    <form className="card" onSubmit={submit}>
      <h2>{setup ? 'Where are your projects?' : 'Settings'}</h2>
      <label>Folders that contain your repos, one per line
        <textarea rows={3} value={folders} onChange={(e) => setFolders(e.target.value)} placeholder={'~/projects\nC:\\Users\\you\\projects'} />
      </label>
      <div className="row">
        <label>Token limit per task<input type="number" min={1000} step={1000} value={limit} onChange={(e) => setLimit(e.target.value)} /></label>
        <label>Agents at once<input type="number" min={1} max={10} value={parallel} onChange={(e) => setParallel(e.target.value)} /></label>
      </div>
      <div className="row"><button className="primary">Save</button>{!setup && <button type="button" onClick={done}>Cancel</button>}</div>
    </form>
  );
}

function Composer({ repos, selected, onSelect, call }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    if (await call('createTask', { repo: selected, text })) setText('');
    setBusy(false);
  };
  return (
    <form className="card" onSubmit={submit}>
      <label>What should the developer agent do?
        <textarea rows={3} value={text} onChange={(e) => setText(e.target.value)} placeholder="Fix the login error on the vendor panel" />
      </label>
      <div className="row">
        <select aria-label="Project" value={selected} onChange={(e) => onSelect(e.target.value || null)}>
          <option value="">Choose a project</option>
          {repos.map((r) => <option key={r.path} value={r.path}>{r.name}</option>)}
        </select>
        <button className="primary" disabled={busy || !selected || !text.trim()}>Start task</button>
      </div>
    </form>
  );
}

function Task({ t, config, call }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [diff, setDiff] = useState(null);
  const [command, setCommand] = useState(config.previewCommands[t.repo] || 'npm install && npm run dev');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);

  const act = async (action, input) => {
    setBusy(true);
    const r = await call(action, { id: t.id, ...input });
    setBusy(false);
    setConfirm('');
    return r;
  };
  const reply = async () => { if (await act('reply', { text })) { setText(''); setDiff(null); } };
  const toggleDiff = async () => {
    if (diff !== null) return setDiff(null);
    const r = await act('diff');
    if (r) setDiff(r.diff);
  };

  const live = ['running', 'queued'].includes(t.status);
  const canReply = ['paused', 'stopped', 'failed', 'review'].includes(t.status);
  const spent = Math.min(100, (t.tokens / t.limit) * 100);
  const lastStep = t.log.at(-1);

  return (
    <article className={`card task ${t.status}`}>
      <header>
        <div><h3>{t.title}</h3><small>{t.repoName}, from {t.base}</small></div>
        <span className="status">{STATUS[t.status]}</span>
      </header>

      <div className="tokens">
        <div className="bar"><i style={{ width: `${spent}%` }} className={spent > 80 ? 'high' : ''} /></div>
        <small>{short(t.tokens)} of {short(t.limit)} tokens</small>
      </div>

      {t.note && <p className="note">{t.note}</p>}
      {t.status === 'running' && !open && lastStep && <p className="step">{lastStep.text}</p>}

      {t.status === 'review' && (
        <>
          <p className="summary">{t.summary}</p>
          {t.files.length > 0 ? <pre className="files">{t.files.join('\n')}</pre> : <p className="note">The agent did not change any files.</p>}
          <div className="row">
            <input aria-label="Command that starts this project" value={command} onChange={(e) => setCommand(e.target.value)} />
            {t.preview?.running
              ? <button disabled={busy} onClick={() => act('stopPreview')}>Stop preview</button>
              : <button disabled={busy} onClick={() => act('preview', { command })}>Run on local</button>}
            {t.preview?.running && t.preview.url && <a href={t.preview.url} target="_blank" rel="noreferrer">Open {t.preview.url}</a>}
          </div>
          {t.preview && !t.preview.url && <pre>{t.preview.output || 'Starting…'}</pre>}
          {t.preview && !t.preview.running && <p className="note">The preview stopped.</p>}
        </>
      )}

      {canReply && (
        <div className="row">
          <input aria-label="Message to the agent" value={text} onChange={(e) => setText(e.target.value)}
            placeholder={t.status === 'review' ? 'Ask for a change' : 'Extra instructions (optional)'} />
          <button disabled={busy || (t.status === 'review' && !text.trim())} onClick={reply}>
            {t.status === 'review' ? 'Send back' : 'Continue'}
          </button>
        </div>
      )}

      <footer className="row">
        {t.status === 'review' && t.files.length > 0 && <button className="primary" disabled={busy} onClick={() => act('approve')}>Approve and merge</button>}
        {t.status === 'merged' && (confirm === 'push'
          ? <><span>Push all local commits on {t.base} to origin? This may go live.</span>
              <button className="primary" disabled={busy} onClick={() => act('push')}>Yes, push</button>
              <button onClick={() => setConfirm('')}>Cancel</button></>
          : <button className="primary" onClick={() => setConfirm('push')}>Push to origin</button>)}
        {live && <button disabled={busy} onClick={() => act('stop')}>Stop</button>}
        {t.files.length > 0 && t.status === 'review' && <button disabled={busy} onClick={toggleDiff}>{diff !== null ? 'Hide changes' : 'See changes'}</button>}
        <button onClick={() => setOpen(!open)} aria-expanded={open}>{open ? 'Hide activity' : 'Activity'}</button>
        {!live && (['merged', 'pushed'].includes(t.status)
          ? <button disabled={busy} onClick={() => act('discard')}>Remove from list</button>
          : confirm === 'discard'
            ? <><button className="danger" disabled={busy} onClick={() => act('discard')}>Yes, delete this work</button><button onClick={() => setConfirm('')}>Cancel</button></>
            : <button onClick={() => setConfirm('discard')}>Discard</button>)}
      </footer>

      {diff !== null && (
        <pre className="diff">{diff.split('\n').map((l, i) => (
          <span key={i} className={/^\+(?!\+\+)/.test(l) ? 'add' : /^-(?!--)/.test(l) ? 'del' : ''}>{l + '\n'}</span>
        ))}</pre>
      )}
      {open && <ol className="log">{t.log.map((l, i) => <li key={i} className={l.kind}>{l.text}</li>)}</ol>}
    </article>
  );
}
