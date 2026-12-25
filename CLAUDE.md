# LimitRelay

Public Apache-2.0 tool: AI coding limits in one place, and moving work to another AI when one runs out.

- All LimitRelay work, notes and history stay in this repo. Read `notes/HANDOFF.md` first and `notes/RESEARCH.md` before a feature.
- Check what competitors do and what their users ask for, and offer more, before building.
- No private paths, keys, account data or other projects' files here. `notes/` is never committed.
- Every new command, or new use of one, goes in `src/help.js` and `docs/commands.md`, works as `lmr`, and has a short form in `SHORT` if it is an everyday one. `test/commands.test.js` checks it.
- Node 18+, no dependencies. Run `npm test`. Commit or publish only when the owner says so.
