import { actions, getState } from '../../lib/core.js';

export const dynamic = 'force-dynamic';

// This tool can run commands, so other websites open in your browser must not be able to call it.
function allowed(req) {
  const host = req.headers.get('host') || '';
  if (!/^(localhost|127\.0\.0\.1):\d+$/.test(host)) return false;
  const origin = req.headers.get('origin');
  return !origin || origin === `http://${host}`;
}

const refuse = () => Response.json({ error: 'Not allowed.' }, { status: 403 });

export async function GET(req) {
  if (!allowed(req)) return refuse();
  return Response.json(await getState());
}

export async function POST(req) {
  if (!allowed(req) || req.headers.get('x-agent-desk') !== '1') return refuse();
  try {
    const { action, ...input } = await req.json();
    if (!Object.hasOwn(actions, action)) throw new Error('Unknown action.');
    const extra = await actions[action](input);
    return Response.json({ ...(await getState()), ...extra });
  } catch (e) {
    return Response.json({ error: e.message }, { status: 400 });
  }
}
