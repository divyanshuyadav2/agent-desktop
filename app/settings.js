import { useState } from 'react';

export function Settings({ config, setup, call }) {
  const [folders, setFolders] = useState(config.folders.join('\n'));
  const [limit, setLimit] = useState(config.tokenLimit);
  const [parallel, setParallel] = useState(config.maxParallel);
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    const saved = await call('saveConfig', { folders: folders.split('\n'), tokenLimit: Number(limit), maxParallel: Number(parallel) });
    setBusy(false);
    if (saved) window.location.hash = '#/';
  };

  return (
    <>
      <h1 tabIndex={-1}>{setup ? 'Where are your projects?' : 'Settings'}</h1>
      {setup && <p className="said soft">Agent Desk looks for git projects in the folders you name here.</p>}
      <form className="form" onSubmit={submit}>
        <label>Folders that contain your projects, one per line
          <textarea rows={3} value={folders} onChange={(e) => setFolders(e.target.value)} placeholder={'~/projects\nC:\\Users\\you\\projects'} />
        </label>
        <label>Token limit per task
          <input type="number" min={1000} step={1000} value={limit} onChange={(e) => setLimit(e.target.value)} />
        </label>
        <label>Agents working at once
          <input type="number" min={1} max={10} value={parallel} onChange={(e) => setParallel(e.target.value)} />
        </label>
        <div className="acts">
          <button className="btn main" disabled={busy}>Save</button>
          {!setup && <a className="link" href="#/">Cancel</a>}
        </div>
      </form>
    </>
  );
}
