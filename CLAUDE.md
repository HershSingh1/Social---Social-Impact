@AGENTS.md

## Notes for Claude Code
- The rules above live in `AGENTS.md` so Codex and other agents read the same ones. Edit them there, not here.
- Linear is connected through MCP: read the issue (`get_issue`) before starting, and post the verification comment there when done.
- Figma is connected through MCP: use the frame named in the issue for exact spacing, colors and copy.
- Text another person will read (PR descriptions, commit messages, Linear comments, docs): draft it, then run `/declauding` on the draft before committing, posting or opening the PR. The skill is checked in at `.claude/skills/declauding/`.
- Code you write or change: run `/unslop-code` on it before committing. The skill is checked in at `.claude/skills/unslop-code/`.

## Figo engineering context

- Local Figo handoff: `docs/runs/Figo-engineering-handoff.md` (not in git; a fresh or cloud checkout works from the Linear issue and its linked frames)
- Approved decisions: `docs/spec-decisions.md`
- Design mapping: `docs/figma-frames.md`
- Issue management: `docs/linear.md`
- Integration branch: `v2-figma`

Read the relevant specification before implementing any feature. Preserve existing architecture, approved product behavior, legacy compatibility, and authorization boundaries.

Linear is the authoritative engineering task queue.

## Autonomous engineering sessions

When explicitly instructed to execute a run specification in `docs/runs/`, read that specification in full.

Temporary permissions are valid only for the explicitly authorized run and expire at its stated cutoff. Never carry temporary merge or deployment permissions into subsequent sessions.

## Compact Instructions

When compacting context during an engineering run, preserve:

- Active run specification and authorization cutoff.
- Issue IDs and dependencies.
- Agent ownership and worktrees.
- Current integration commit.
- Shared contract decisions.
- PR and verification status.
- Blockers and next actions.

After compaction, reread the active run specification and progress ledger before continuing.
