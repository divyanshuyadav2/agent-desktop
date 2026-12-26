import { useEffect, useRef, useState } from 'react';
import { aboutRepo, count, currentStep, homeLink, isLive, Meter, needsYou, short, taskLink } from './shared';

export function Home({ state, tab, call, later, onLater }) {
  const { repos, tasks, week } = state;
  const shown = tasks.filter((t) => !tab || t.repo === tab);
  // Oldest first, then the ones put off with "Later".
  const waiting = shown.filter(needsYou).reverse().sort((a, b) => later.indexOf(a.id) - later.indexOf(b.id));
  const side = (
    <>
      <Working tasks={shown.filter(isLive).reverse()} tab={tab} />
      <TaskList title="Stopped" tasks={shown.filter((t) => t.status === 'stopped')} tab={tab} />
      <TaskList title="Finished" tasks={shown.filter((t) => ['merged', 'pushed'].includes(t.status))} tab={tab} />
    </>
  );
  const pile = waiting.length
    ? <Pile key={tab} queue={waiting} tab={tab} call={call} onLater={onLater} />
    : <Quiet repos={repos} any={shown.length > 0} />;

  if (tab) {
    return (
      <>
        <p className="soft about">{aboutRepo(repos.find((r) => r.path === tab))}</p>
        <div className="cols">{pile}<div className="gap">{side}</div></div>
      </>
    );
  }
  return (
    <>
      <Figures tasks={tasks} week={week} />
      <div className="cols">
        <div className="gap">{pile}{repos.length > 0 && <Projects repos={repos} tasks={tasks} />}</div>
        <div className="gap">{side}<TokenChart week={week} /></div>
      </div>
    </>
  );
}

function Figures({ tasks, week }) {
  const figures = [
    ['Needs you', tasks.filter(needsYou).length],
    ['Agents working', tasks.filter((t) => t.status === 'running').length],
    ['Approved in 7 days', week.reduce((n, d) => n + d.approved, 0)],
    ['Tokens used today', short(week.at(-1).tokens)],
  ];
  return <dl className="figs">{figures.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>;
}

function Quiet({ repos, any }) {
  if (!repos.length) {
    return (
      <section className="stack">
        <h1 tabIndex={-1}>No projects found</h1>
        <p className="said soft">There are no git projects in your folders. Check the folders in Settings.</p>
        <p><a className="btn" href="#/settings">Open settings</a></p>
      </section>
    );
  }
  return (
    <section className="stack">
      <h1 tabIndex={-1}>{any ? 'Nothing needs you' : 'No work here yet'}</h1>
      <p className="said soft">{any
        ? 'Agents carry on by themselves. Finished work lands here for you to check.'
        : 'Write what you want done in the box below. An agent will start on it.'}</p>
    </section>
  );
}

const REASON = {
  review: (t) => t.summary || 'The agent finished.',
  paused: () => 'The agent stopped at its token limit. Should it continue?',
  failed: (t) => `The agent could not finish. ${t.note}`,
};

function Pile({ queue, tab, call, onLater }) {
  const [leaving, setLeaving] = useState(false);
  const t = queue[0];

  const later = () => {
    setLeaving(true);
    setTimeout(() => { onLater(t.id); setLeaving(false); }, 300);
  };

  return (
    <section className={leaving ? 'pile away' : 'pile'} aria-label="Needs you">
      {queue.length > 2 && <div className="under" />}
      {queue.length > 1 && <div className="under" />}
      <div className="slip">
        <div className="meta"><span>{t.repoName}</span>{queue.length > 1 && <span>{queue.length} waiting</span>}</div>
        <h1 tabIndex={-1}>{t.title}</h1>
        <p className="brief">{REASON[t.status](t)}</p>
        <div className="acts">
          {t.status === 'paused' && <button className="btn main" disabled={leaving} onClick={() => call('reply', { id: t.id })}>Continue</button>}
          <a className={t.status === 'paused' ? 'btn' : 'btn main'} href={taskLink(tab, t.id)}>
            {t.status === 'review' ? 'Check this work' : t.status === 'paused' ? 'Look at it first' : 'See what happened'}
          </a>
          {queue.length > 1 && <button className="link" disabled={leaving} onClick={later}>Later</button>}
        </div>
      </div>
    </section>
  );
}

function Working({ tasks, tab }) {
  if (!tasks.length) return null;
  return (
    <section className="stack">
      <h2>Agents at work</h2>
      {tasks.map((t) => (
        <a key={t.id} className="job" href={taskLink(tab, t.id)}>
          <b>{t.title}</b>
          {!tab && <span>{t.repoName}</span>}
          <span className="step">{currentStep(t)}</span>
          {t.status === 'running' && <Meter t={t} />}
        </a>
      ))}
    </section>
  );
}

const DONE = { merged: 'Not pushed yet', pushed: 'Pushed', stopped: 'Stopped' };

function TaskList({ title, tasks, tab }) {
  const [all, setAll] = useState(false);
  if (!tasks.length) return null;
  return (
    <section className="stack">
      <h2>{title}</h2>
      <ul className="plain">
        {(all ? tasks : tasks.slice(0, 5)).map((t) => (
          <li key={t.id}><a href={taskLink(tab, t.id)}><span>{t.title}</span><span>{DONE[t.status]}</span></a></li>
        ))}
      </ul>
      {!all && tasks.length > 5 && <div><button className="link" onClick={() => setAll(true)}>Show all {tasks.length}</button></div>}
    </section>
  );
}

function Projects({ repos, tasks }) {
  const [filter, setFilter] = useState('');
  const shown = repos.filter((r) => r.name.toLowerCase().includes(filter.trim().toLowerCase()));
  return (
    <section className="stack">
      <h2>Projects</h2>
      {repos.length > 6 && <input type="search" aria-label="Find a project" placeholder="Find a project" value={filter} onChange={(e) => setFilter(e.target.value)} />}
      {shown.length === 0 && <p className="soft">No project has that name.</p>}
      <ul className="proj">
        {shown.map((r) => {
          const mine = tasks.filter((t) => t.repo === r.path);
          const need = mine.filter(needsYou).length;
          const on = mine.some((t) => t.status === 'running');
          return (
            <li key={r.path}>
              <a href={homeLink(r.path)} title={r.path}>
                <b>{r.name}</b>
                <span className="d">{aboutRepo(r)}</span>
                <span className={need ? 's need' : on ? 's on' : 's'}>{need ? count(need, 'needs you', 'need you') : on ? 'Agent working' : 'Quiet'}</span>
              </a>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

// A round step that gives the axis two to five lines.
function axisStep(max) {
  const size = 10 ** Math.floor(Math.log10(max / 2));
  return [1, 2, 5, 10].map((n) => n * size).find((step) => max / step <= 4);
}

function TokenChart({ week }) {
  const max = Math.max(...week.map((d) => d.tokens));
  if (max < 10) {
    return (
      <section className="chart">
        <h2>Tokens used in the last 7 days</h2>
        <p className="soft">None yet. The count starts with your next task.</p>
      </section>
    );
  }
  const step = axisStep(max);
  const top = Math.ceil(max / step) * step;
  const lines = Array.from({ length: top / step + 1 }, (_, i) => i * step);
  const days = week.map((d, i) => ({
    ...d,
    name: i === 6 ? 'Today' : new Date(`${d.day}T12:00`).toLocaleDateString('en-US', { weekday: 'short' }),
    height: `${(d.tokens / top) * 100}%`,
  }));
  return (
    <section className="chart">
      <h2>Tokens used in the last 7 days</h2>
      <div className="plot">
        {lines.map((v) => <div key={v} className="g" style={{ bottom: `${(v / top) * 100}%` }}><span>{short(v)}</span></div>)}
        {days.map((d, i) => (
          <div key={d.day} className={i === 6 ? 'c today' : 'c'} tabIndex={0} role="img" aria-label={`${d.name}: ${d.tokens.toLocaleString('en-US')} tokens`}>
            <div className="v" style={{ height: d.height }} />
            {d.tokens > 0 && (i === 6 || d.tokens === max) && <span className="l" style={{ bottom: d.height }}>{short(d.tokens)}</span>}
            <span className="x">{d.name}</span>
            <span className="tip"><b>{d.tokens.toLocaleString('en-US')}</b> {d.name}</span>
          </div>
        ))}
      </div>
      <details>
        <summary>Show as a table</summary>
        <table><tbody>{days.map((d) => <tr key={d.day}><th scope="row">{d.name}</th><td>{d.tokens.toLocaleString('en-US')}</td></tr>)}</tbody></table>
      </details>
    </section>
  );
}

export function Give({ repos, tab, hidden, call, onCreated }) {
  const [text, setText] = useState('');
  const [repo, setRepo] = useState(tab);
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const box = useRef(null);
  const select = useRef(null);
  useEffect(() => { setRepo(tab); setProblem(''); }, [tab]);

  const submit = async (e) => {
    e.preventDefault();
    if (!text.trim()) { setProblem('Write what you want done.'); return box.current.focus(); }
    if (!repo) { setProblem('Choose a project first.'); return select.current.focus(); }
    setProblem('');
    setBusy(true);
    const made = await call('createTask', { repo, text });
    setBusy(false);
    if (made) { setText(''); setRepo(tab); onCreated(made.created); }
  };

  return (
    <form className="give" hidden={hidden} onSubmit={submit}>
      <textarea ref={box} aria-label="What should the agent do?" placeholder="Give an agent some work" value={text} onChange={(e) => setText(e.target.value)} />
      <select ref={select} aria-label="Project" value={repo} onChange={(e) => setRepo(e.target.value)}>
        <option value="">Choose a project</option>
        {repos.map((r) => <option key={r.path} value={r.path}>{r.name}</option>)}
      </select>
      <button className="btn main" disabled={busy}>Start task</button>
      {problem && <p className="err" role="alert">{problem}</p>}
    </form>
  );
}
