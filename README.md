# Agent Desk

Saare repos ek dashboard me. Developer agent alag branch pe kaam karta hai, aur aapke approval ke bina kuch merge ya push nahi hota.

## Pehli baar setup

1. Node.js 20.9+ aur Git install hone chahiye.
2. Claude Code install karke apne Pro account se login karein:

   ```
   npm install -g @anthropic-ai/claude-code
   claude
   ```

3. Is folder me:

   ```
   npm install
   npm run dev
   ```

4. Browser me http://127.0.0.1:4700 kholein aur wo folder likhein jisme aapke repos hain.

## Kaam kaise hota hai

1. Project chunein, kaam likhein, **Start task**.
2. Agent us repo ki current branch se nayi branch banata hai, `~/.agent-desk/worktrees` me ek alag copy pe. Aapka folder nahi chhuta. Jo changes aapne commit nahi kiye, wo agent ko nahi dikhenge.
3. **See changes** se code dekhein, **Run on local** se project chala kar dekhein.
   Preview `.env` files copy karta hai, isliye wo wahi database use karega jo aapke `.env` me hai. Live database ho to dhyan rakhein.
4. Pasand aaya to **Approve and merge** (sirf aapke computer pe). Nahi to **Send back** ya **Discard**.
5. **Push to origin** alag button hai aur dobara poochta hai. Us branch ke saare local commits push hote hain.

## Token limit

Har task ki limit (default 150,000) cross hone par agent ruk jata hai aur aapse poochta hai. Ginti me input, cache write aur output hai; cache read nahi, isliye Pro plan ka usage isse alag dikhega.

## Files

- `lib/roles.js`: agents aur unki allowed commands. Naya agent yahin judega.
- `lib/core.js`: repos, tasks, token limit, preview, merge.
- `~/.agent-desk/state.json`: settings aur tasks.

## Requirements

Poori requirement, ab tak ka kaam aur agle steps: `REQUIREMENTS.md`. Claude Code ise `CLAUDE.md` ke zariye apne aap padhta hai.
