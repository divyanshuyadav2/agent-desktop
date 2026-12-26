# Agent Desk: requirements and status

Read this before working on the project. Update the status here when something is finished.

## Goal

One tool, for the owner's own use, to run all of his projects from one place. He gives work to AI agents, they discuss it among themselves and do it, and he approves the result. He should not have to open each project separately.

## Main requirements (from the owner)

| # | Requirement | Status |
|---|---|---|
| 1 | All repos visible in one place | Done |
| 2 | Work on several projects at the same time | Done (2 agents at once by default) |
| 3 | Assign work to an agent from the tool | Done, developer agent only |
| 4 | Developer agent | Done |
| 5 | Designer agent | Not started |
| 6 | Tester agent | Not started |
| 7 | UI/UX checker agent | Not started |
| 8 | Manual tester agent | Not started |
| 9 | Manager agent that coordinates the others | Not started |
| 10 | Agents discuss with each other, then fix the work | Not started |
| 11 | He can tell any agent to add or remove something, and it gets done with the others | Not started |
| 12 | Fully automated between giving the task and approval | Partly: one agent works alone from start to review |
| 13 | Changes are shown on local first | Done ("Run on local") |
| 14 | Nothing goes live without his approval | Done (see "Rules") |
| 15 | Token control: spot an agent using too many tokens, stop it, ask him whether to continue | Done |

## Decisions already made

- Runs on his own computer first. A server may come later.
- Every task gets its own branch, inside that project's own repo. Approved work is merged; rejected work is deleted with its branch.
- Agents run through Claude Code with his Claude Pro login, not a paid API key. Pro limits are small, so keep to 2 or 3 agents at once.
- The token manager is plain code, not an AI agent, so that it uses no tokens itself.
- The dashboard is Next.js.
- Everything in the app and the repo is in English: screen text, documentation, code comments and agent summaries.
- Agents are added one at a time, each working before the next.

## Owner's feedback on the first screen: must be redesigned

He tried the demo and did not like the design. In his words, everything feels crowded, and it is confusing what happens where. Not yet decided: colours and layout. Show him a new design before building it out.

Suggestions, not yet agreed with him:

- Show one thing at a time: projects, then one project, then one task.
- Give each task one clear next step. Keep the diff, activity and command box hidden until asked for.
- Use plain, simple labels.

## Rules that must not break

- No merge without "Approve", and no push without a separate confirmation.
- Agents never push, merge, deploy or change branches. This is enforced twice: `--disallowedTools` in the Claude Code call, and a git setting that breaks push inside agent runs (`blockPush` in `lib/core.js`).
- Do not allow open-ended `npm run` in `lib/roles.js`: a project may have a deploy script.
- Agents work in a separate copy (git worktree), never in the owner's folder.
- The server listens on 127.0.0.1 only, and the API checks Host, Origin and a custom header, because it can run commands.

## What was tested, and what was not

Tested with sample repos and a stand-in for Claude Code on Linux: task to review, asking for changes, preview start and stop, approve, push, token limit and continue, stop, discard, merge conflict, uncommitted changes, parallel limit, blocked push, blocked outside requests.

Not tested: the real Claude Code, Windows, macOS, a real project. There are no automated tests in the repo.

## Known gaps

- Preview copies the project's `.env` files, so it uses whatever database is set there. Use a test database.
- Uncommitted changes in a project are not visible to the agent.
- Cache reads are not counted in the token total, so the plan's own usage will differ.

## Suggested next steps

1. Run one small real task with the real Claude Code.
2. Redesign the screen and get the owner's approval.
3. Add the tester agent, so that it checks the developer's work before review.
4. Add the manager agent and the discussion between agents.
5. Add the designer, UI/UX checker and manual tester.
