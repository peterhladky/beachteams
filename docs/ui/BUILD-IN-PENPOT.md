# Build the editable boards in Penpot (run once)

Penpot cannot import SVG text as editable text, so the PNGs are only a reference. The editable boards are built natively from SCREENS.md through the Penpot MCP.

## A. Manual, 10 minutes
1. In Penpot: create project BeachTeams, file "BeachTeams UI", pages: Reference, Components, Screens.
2. Tokens tab > Tools > Import > choose `tokens/penpot-tokens.json`. Optionally import the typography file afterwards.
3. Reference page: drag the five PNGs in, name each board-sized image, lock them.

## B. Let Claude Code build the boards
Prerequisite: Penpot MCP connected in VS Code (see help.penpot.app/mcp), the Penpot file open in the browser with the plugin connected.

Paste this into Claude Code in the beachteams repo (after copying this folder to `docs/ui/`):

> Using the Penpot MCP, open the file "BeachTeams UI". Tokens are already imported. Read `docs/ui/SCREENS.md` and `docs/ui/tokens/TOKENS.md`.
> 1. On page Components create the shared components listed in SCREENS.md as real Penpot components with Flex layout, applying tokens (never raw hex or numbers where a token exists). Add the listed variants.
> 2. On page Screens create one board 390 x 844 per screen, named `<screen> / default / 390`, built from those components with Flex layouts exactly as the trees in SCREENS.md say (children fill the parent width unless a fixed size is listed). Then add the extra state boards listed under each screen.
> 3. For each board take a screenshot and compare it with the PNG in `docs/ui/screens/`; fix differences larger than 2 px or any wrong colour.
> 4. Duplicate each default board at 360 x 740 and 430 x 932 and report anything that breaks.
> 5. Do not change tokens.json. List every place where you could not apply a token.

When done, the same Claude Code session can write the per-screen hand-off files for the agents (structure, token names, states) from the finished boards.

## Changing the design
Edit tokens and components in Penpot, not the PNGs. After a design change, ask Claude Code to refresh `docs/ui/tokens/penpot-tokens.json` (export from Penpot) and the screen specs, then commit.
