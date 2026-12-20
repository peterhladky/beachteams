# BeachTeams UI starter for Penpot

Generated 2026-12-20 from `peterhladky/beachteams` (app/src/constants/theme.ts and the StyleSheets of the components). Sample data (team names, dates, players) is invented; texts are the English strings from the code.

| File | What it is | How to use |
|---|---|---|
| `tokens/penpot-tokens.json` | 66 tokens: colours, spacing, radii, sizes, font sizes, weights | Penpot > Tokens tab > Tools > Import |
| `tokens/penpot-tokens-typography-OPTIONAL.json` | 7 composite typography tokens that reference the file above | Import second, only after the first worked |
| `tokens/TOKENS.md` | Mapping token -> theme.ts name, and the inconsistencies found in the code | Read once |
| `screens/*.png` | Pixel replicas (390x844) of Login, My Teams, Play calendar (month), My replacements, My profile as the code draws them today | Put on a locked "Reference" page in Penpot |
| `SCREENS.md` | Per-screen structure: containers, flex direction, gaps, paddings, token names | Source of truth for building boards; later the agents' hand-off |
| `BUILD-IN-PENPOT.md` | Prompt for Claude Code + Penpot MCP that builds editable boards from SCREENS.md | Run once in VS Code |
| `source/` | The generator of the PNGs (`build_screens.py`, `screens.html`) | Regenerate when theme.ts changes |

Do not put this folder under `docs/design/` in the repo: that folder already holds the Architect's design notes (REQ-n.md). Use `docs/ui/`.

Not covered yet: Register, Add team / Edit team, Manage teams, Play calendar day view, popups. They reuse the same tokens and components.
