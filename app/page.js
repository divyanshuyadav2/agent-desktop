'use client';

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Give, Home } from './home';
import { Settings } from './settings';
import { count, homeLink, needsYou, parseRoute, taskLink } from './shared';
import { TaskPage } from './task';

const onHash = (cb) => { window.addEventListener('hashchange', cb); return () => window.removeEventListener('hashchange', cb); };

export default function Page() {
  const [state, setState] = useState(null);
  const [error, setError] = useState('');
  const [later, setLater] = useState([]); // tasks moved to the back of the pile
  const hash = useSyncExternalStore(onHash, () => window.location.hash, () => '');
  const lastHash = useRef(null);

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

  // onOk runs together with the new state, so a screen can react to success without a flicker.
  const call = useCallback(async (action, input = {}, onOk) => {
    setError('');
    try {
      const res = await fetch('/api', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-agent-desk': '1' },
        body: JSON.stringify({ action, ...input }),
      });
      const data = await res.json();
      if (!res.ok) { setError(data.error); return null; }
      onOk?.();
      setState(data);
      return data;
    } catch {
      setError('Agent Desk is not responding. Check the terminal where it runs.');
      return null;
    }
  }, []);

  const ready = Boolean(state);
  useEffect(() => {
    if (!ready) return;
    if (lastHash.current !== null && lastHash.current !== hash) {
      window.scrollTo(0, 0);
      document.querySelector('main h1')?.focus();
      setError('');
    }
    lastHash.current = hash;
    document.querySelector('.tabs [aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [hash, ready]);

  const waiting = state ? state.tasks.filter(needsYou).length : 0;
  useEffect(() => { document.title = waiting ? `(${waiting}) Agent Desk` : 'Agent Desk'; }, [waiting]);

  if (!state) return <p className="loading">Loading…</p>;

  const { repos, tasks, config } = state;
  const setup = !config.folders.length;
  const route = parseRoute(hash);
  const tab = repos.some((r) => r.path === route.tab) ? route.tab : '';
  const view = setup ? 'settings' : route.view;
  const task = view === 'task' && tasks.find((t) => t.id === route.id);
  const working = tasks.filter((t) => t.status === 'running').length;
  const now = `${waiting ? count(waiting, 'task needs you', 'tasks need you') : 'Nothing needs you'}, ${working ? count(working, 'agent working', 'agents working') : 'no agents working'}`;
  const tabs = [{ path: '', name: 'All work' }, ...repos];

  return (
    <>
      <header className="top">
        <a className="name" href="#/">Agent Desk</a>
        {/* The dashboard shows the same numbers, so there it is only read out. */}
        <span className={setup || (view === 'home' && !tab) ? 'now sr' : 'now'} role="status">{setup ? '' : now}</span>
        {!setup && <a className="set" href="#/settings" aria-current={view === 'settings' ? 'page' : undefined}>Settings</a>}
      </header>
      {!setup && (
        <nav className="tabs" aria-label="Projects">
          {tabs.map((r) => {
            const n = tasks.filter((t) => needsYou(t) && (!r.path || t.repo === r.path)).length;
            return (
              <a key={r.path} href={homeLink(r.path)} title={r.path || undefined} aria-current={view !== 'settings' && tab === r.path ? 'page' : undefined}>
                {r.name}{n > 0 && <i>{n}<span className="sr"> need you</span></i>}
              </a>
            );
          })}
        </nav>
      )}

      <main>
        <div className="wrap">
          {error && <div className="error" role="alert"><span>{error}</span><button className="link" onClick={() => setError('')}>Close</button></div>}
          {view === 'settings' && <Settings config={config} setup={setup} call={call} />}
          {view === 'home' && <Home state={state} tab={tab} call={call} later={later} onLater={(id) => setLater((l) => [...l.filter((x) => x !== id), id])} />}
          {task && <TaskPage key={task.id} t={task} tab={tab} config={config} call={call} />}
          {view === 'task' && !task && (
            <div className="stack">
              <h1 tabIndex={-1}>This task is gone</h1>
              <p className="said soft">It was discarded or removed from the list.</p>
              <p><a className="link" href={homeLink(tab)}>Back to work</a></p>
            </div>
          )}
        </div>
      </main>

      {!setup && repos.length > 0 && (
        <Give repos={repos} tab={tab} hidden={view !== 'home'} call={call} onCreated={(id) => { window.location.hash = taskLink(tab, id); }} />
      )}
    </>
  );
}
