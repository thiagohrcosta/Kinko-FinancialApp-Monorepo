# CLAUDE.md

@AGENTS.md

`AGENTS.md`, imported above, is the law of this repository and **ranks above this file**. If anything here, in a skill
or in Claude's memory conflicts with it, `AGENTS.md` wins. This file holds only what applies to Claude Code alone; a
rule that every agent needs goes in `AGENTS.md`.

## Claude Code only

- **Nested instructions:** `web/` has an `AGENTS.md` but no `CLAUDE.md`, so do not assume it was loaded. Read
  `web/AGENTS.md` yourself before changing anything in `web/`.
- **Skills:** the source is `.agents/skills/`; `.claude/skills/` only links to it. Install with `npx skills add` and
  never edit the linked copy. Use `vercel-react-best-practices` when writing or reviewing React or Next.js code.
- **Subagents:** they do not know what this conversation decided. Put the relevant rules in their prompt, and check
  their work yourself before reporting it as done.
- **Memory:** keep only personal preferences there. A project rule or decision saved in memory is invisible to the
  other agents and to the team: propose it for `AGENTS.md`.
- **Permissions:** auto-accept or bypass modes do not replace the gates in section 6 of `AGENTS.md`. Being able to
  push or merge without a prompt is not being allowed to.
