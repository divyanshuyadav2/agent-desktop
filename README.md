# Agent Desk

All your repos in one dashboard. A developer agent works on a separate branch, and nothing is merged or pushed without your approval.

## First-time setup

1. Install Node.js 20.9 or newer, and Git.
2. Install Claude Code and log in with your Pro account:

   ```
   npm install -g @anthropic-ai/claude-code
   claude
   ```

3. In this folder:

   ```
   npm install
   npm run dev
   ```

4. Open http://127.0.0.1:4700 in your browser and enter the folder that contains your repos.

## How it works

1. Choose a project, describe the work, and press **Start task**.
2. The agent creates a new branch from the repo's current branch, in a separate copy under `~/.agent-desk/worktrees`. Your own folder is not touched. The agent cannot see changes you have not committed.
3. When it is ready, the task shows up under "Needs you". Press **Check this work**, open a file to read its changes, and use **Run on local** to run the project.
   The preview copies your `.env` files, so it uses whatever database is set there. Be careful if that is a live database.
4. If you like it, press **Approve and merge** (this only merges on your computer). If not, use **Ask for a change** or **Discard**.
5. **Push to origin** is a separate button and asks again. It pushes all local commits on that branch.

## Token limit

When a task passes its limit (150,000 by default), the agent stops and asks you. The count includes input, cache writes and output, but not cache reads, so your plan's own usage will look different. The dashboard shows the tokens used per day for the last 7 days.

## Files

- `lib/roles.js`: the agents and the commands they may run. Add new agents here.
- `app/`: the screens. `page.js` picks the screen, `home.js` is the dashboard, `task.js` is one task.
- `lib/core.js`: repos, tasks, token limit, preview and merge.
- `~/.agent-desk/state.json`: settings, tasks, and tokens and approvals per day.

## Requirements

The full requirements, the work done so far and the next steps are in `REQUIREMENTS.md`. Claude Code reads it automatically through `CLAUDE.md`.
