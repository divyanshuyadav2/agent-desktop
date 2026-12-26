import { useEffect, useState } from 'react';
import { currentStep, homeLink, isLive, Meter, needsYou, splitDiff } from './shared';

const STAGES = ['Asked', 'Agent works', 'You check', 'Merged', 'Pushed'];
const AT = { queued: 0, running: 1, paused: 1, stopped: 1, failed: 1, review: 2, merged: 3, pushed: 4 };
const MAX_LINES = 1500;

export function TaskPage({ t, tab, config, call }) {
  const [busy, setBusy] = useState(false);
  const [stamped, setStamped] = useState(false);

  const act = async (action, input, onOk) => {
    setBusy(true);
    const r = await call(action, { id: t.id, ...input }, onOk);
    setBusy(false);
    return r;
  };
  const approve = () => act('approve', {}, () => {
    setStamped(true);
    setTimeout(() => setStamped(false), 1000);
  });
  // The page leaves together with the task, so "This task is gone" never flashes.
  const remove = () => act('discard', {}, () => { window.location.hash = homeLink(tab); });

  return (
    <>
      <div className="head">
        <div><a className="link" href={homeLink(tab)}>{tab ? `Back to ${t.repoName}` : 'Back to all work'}</a></div>
        <h1 tabIndex={-1}>{t.title}</h1>
        <p className="soft">{t.repoName}, from {t.base}</p>
      </div>
      <Track t={t} />
      <div className="cols">
        <div className="gap">
          <p className="said">{isLive(t)
            ? `The agent works in its own copy of ${t.repoName}. You can leave this page. The task moves to "Needs you" when it is ready.`
            : t.summary || 'The agent has not written a summary yet.'}</p>
          {t.status === 'review' && <Preview t={t} config={config} act={act} busy={busy} />}
          <div className="folds">
            {t.status === 'review' && t.files.length > 0 && <Changes t={t} call={call} />}
            {['merged', 'pushed'].includes(t.status) && t.files.length > 0 && (
              <details><summary>Files changed</summary><pre>{t.files.join('\n')}</pre></details>
            )}
            <details>
              <summary>Everything the agent did</summary>
              <ol className="log">{t.log.map((l, i) => <li key={i} className={l.kind}>{l.kind === 'you' ? `You: ${l.text}` : l.text}</li>)}</ol>
            </details>
          </div>
        </div>
        <div className="side">
          <Decide key={stamped ? 'review' : t.status} t={t} stamped={stamped} busy={busy || stamped} act={act} approve={approve} remove={remove} />
        </div>
      </div>
    </>
  );
}

function Track({ t }) {
  const at = AT[t.status];
  return (
    <ol className="track" aria-label="Progress">
      {STAGES.map((name, i) => (
        <li key={name} className={i < at ? 'done' : i === at ? `here${needsYou(t) ? ' you' : ''}` : ''} aria-current={i === at ? 'step' : undefined}>{name}</li>
      ))}
    </ol>
  );
}

function Preview({ t, config, act, busy }) {
  const [command, setCommand] = useState(config.previewCommands[t.repo] || 'npm install && npm run dev');
  const p = t.preview;
  const start = () => act('preview', { command });

  if (p?.running) {
    return (
      <div className="browser">
        <div className="bar">
          {p.url ? <a className="link" href={p.url} target="_blank" rel="noreferrer">Open {p.url.replace(/^https?:\/\//, '')} in a new tab</a> : <span>Starting…</span>}
          <button className="link" disabled={busy} onClick={() => act('stopPreview')}>Stop preview</button>
        </div>
        {p.url
          ? <iframe src={p.url} title={`Preview of ${t.repoName}`} sandbox="allow-scripts allow-same-origin allow-forms allow-modals allow-popups" />
          : <pre>{p.output || 'Waiting for the project to start.'}</pre>}
      </div>
    );
  }
  return (
    <div className="stack">
      {p && <><p>The preview stopped. This is the last thing it printed:</p><pre>{p.output || 'Nothing.'}</pre></>}
      <div className="acts"><button className="btn" disabled={busy || !command.trim()} onClick={start}>{p ? 'Run again' : 'Run on local'}</button></div>
      <p className="soft">The preview uses this project&apos;s own .env files, including its database.</p>
      <details>
        <summary>Change the start command</summary>
        <input aria-label="Command that starts this project" value={command} onChange={(e) => setCommand(e.target.value)} />
      </details>
    </div>
  );
}

function Changes({ t, call }) {
  const [files, setFiles] = useState(null);
  useEffect(() => {
    let gone = false;
    call('diff', { id: t.id }).then((r) => { if (!gone) setFiles(r ? splitDiff(r.diff) : []); });
    return () => { gone = true; };
  }, [t.id, call]);
  if (!files) return <p className="soft">Loading the changes…</p>;
  return files.map((f) => <FileChange key={f.name} f={f} />);
}

function FileChange({ f }) {
  const [open, setOpen] = useState(false);
  return (
    <details onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>{f.name} <span className="add">+{f.added}</span> <span className="del">−{f.removed}</span></summary>
      {open && (
        <pre>
          {f.lines.slice(0, MAX_LINES).map((l, i) => <span key={i} className={l[0] === '+' ? 'add' : l[0] === '-' ? 'del' : undefined}>{`${l}\n`}</span>)}
          {f.lines.length > MAX_LINES && `Only the first ${MAX_LINES} lines are shown.`}
        </pre>
      )}
    </details>
  );
}

// The one decision that is open right now.
function Decide({ t, stamped, busy, act, approve, remove }) {
  const [mode, setMode] = useState('');
  const [text, setText] = useState('');
  const [stopping, setStopping] = useState(false);
  const cancel = <button className="link" onClick={() => setMode('')}>Cancel</button>;
  const discard = <div><button className="link" disabled={busy} onClick={() => setMode('discard')}>Discard</button></div>;

  if (mode === 'discard') {
    return (
      <div className="note">
        <h2>Delete this work?</h2>
        <p>The agent&apos;s changes and its branch are deleted. Your own files stay as they are.</p>
        <div className="acts"><button className="btn bad" disabled={busy} onClick={remove}>Yes, delete this work</button>{cancel}</div>
      </div>
    );
  }

  if (isLive(t)) {
    const stop = async () => { setStopping(true); if (!await act('stop')) setStopping(false); };
    return (
      <div className="note">
        <h2>{stopping ? 'Stopping' : currentStep(t)}</h2>
        {t.status === 'running' && <Meter t={t} />}
        <div className="acts"><button className="btn" disabled={busy || stopping} onClick={stop}>Stop</button></div>
      </div>
    );
  }

  const canApprove = stamped || (t.status === 'review' && t.files.length > 0);
  const send = (label) => (
    <form className="stack" onSubmit={(e) => { e.preventDefault(); if (text.trim()) act('reply', { text }); }}>
      <label>{t.status === 'review' ? 'What should change?' : 'What should the agent know?'}
        <textarea rows={4} autoFocus value={text} onChange={(e) => setText(e.target.value)} />
      </label>
      <div className="acts"><button className="btn main" disabled={busy || !text.trim()}>{label}</button>{cancel}</div>
    </form>
  );

  if (canApprove || t.status === 'review') {
    return (
      <>
        <div className="slip">
          <h2 className="big">{canApprove ? 'Happy with it?' : 'Nothing changed'}</h2>
          <p>{canApprove ? 'Approving merges it on this computer only. Nothing goes live.' : 'The agent finished without changing any files, so there is nothing to merge.'}</p>
          {mode === 'say' ? send('Send back') : (
            <div className="acts">
              {canApprove && <button className="btn main" disabled={busy} onClick={approve}>Approve and merge</button>}
              <button className="btn" disabled={busy} onClick={() => setMode('say')}>Ask for a change</button>
            </div>
          )}
          {stamped && <div className="stamp" aria-hidden="true">Approved</div>}
        </div>
        {!stamped && discard}
      </>
    );
  }

  if (['paused', 'failed', 'stopped'].includes(t.status)) {
    const title = { paused: 'Keep going?', failed: 'It did not finish', stopped: 'Stopped' }[t.status];
    const label = t.status === 'failed' ? 'Try again' : 'Continue';
    return (
      <>
        <div className={t.status === 'stopped' ? 'note' : 'slip'}>
          <h2 className="big">{title}</h2>
          <p className="why">{t.note}</p>
          {mode === 'say' ? send(label) : (
            <div className="acts">
              <button className="btn main" disabled={busy} onClick={() => act('reply')}>{label}</button>
              <button className="btn" disabled={busy} onClick={() => setMode('say')}>Add instructions</button>
            </div>
          )}
        </div>
        {discard}
      </>
    );
  }

  const removeLink = <div><button className="link" disabled={busy} onClick={remove}>Remove from list</button></div>;
  if (t.status === 'merged' && mode === 'push') {
    return (
      <div className="slip">
        <h2 className="big">Push to origin?</h2>
        <p>This sends all local commits on {t.base} to origin. It may go live.</p>
        <div className="acts"><button className="btn main" disabled={busy} onClick={() => act('push')}>Yes, push</button>{cancel}</div>
      </div>
    );
  }
  return (
    <>
      <div className="note">
        <h2>{t.status === 'merged' ? 'Merged on this computer' : 'Pushed to origin'}</h2>
        <p>{t.status === 'merged' ? 'It has not been pushed yet.' : 'Nothing left to do here.'}</p>
        {t.status === 'merged' && <div className="acts"><button className="btn" disabled={busy} onClick={() => setMode('push')}>Push to origin</button></div>}
      </div>
      {removeLink}
    </>
  );
}
