# Dashboard redesign

Approved by the owner on 2026-12-26 from a clickable mockup.

## Why

The first screen felt crowded, and it was not clear what happens where. The owner wants one place that shows what needs a decision, with a proper dashboard and good colours.

## Approaches considered

- **Needs you first (chosen).** Work waiting for a decision leads, from any project. Folder tabs keep every project one click away.
- **Projects first.** A list of projects, then tasks inside each. More clicks to reach a decision.
- **List and task side by side.** Everything visible at once, so the busiest of the three.

## What gets built

- **Colours:** green and apricot. Apricot is used only for things waiting for the owner. Dark mode follows the computer's setting.
- **Tabs:** "All work" plus one tab per project, with a count of tasks that need the owner.
- **Dashboard (All work):** four figures (needs you, agents working, approved and tokens), the pile of slips that need a decision, projects, agents at work, finished work, and a chart of tokens for 7 days.
- **Task page:** a line showing where the task is (Asked, Agent works, You check, Merged, Pushed), the agent's summary, preview, changes per file, and one clear decision at a time.
- **Give work:** a box at the bottom of the dashboard and project pages.
- **New data:** `state.json` gets `usage`, the tokens and approvals per day, kept for 60 days. Counting starts when this version first runs.

## What must not change

- No merge without "Approve and merge". A push always asks again.
- Everything under "Rules that must not break" in `REQUIREMENTS.md`.
- Text in the app stays in English.

## Not included

New agents, and agents talking to each other. A failed task also counts as needing the owner, so their questions will have a place to land later.
