# Send It

A single-player browser game about dispatching autonomous bicycle couriers across a deterministic Berlin map. Select a job, choose what to broadcast, and watch riders decide. You influence information and incentives; you do not assign a rider directly.

[Play Send It](https://generalgroovy.github.io/bike/). The default website opens the same full-Berlin desk shipped in the Windows app: the same map, riders, decisions, compact interface and musical score. Existing preview and shared shift links continue to work. The [classic desk](https://generalgroovy.github.io/bike/classic.html) preserves the earlier game and its recent guide refinements.

**Browser controls:** Menu → Fullscreen expands the game. Menu → Download offline saves the complete city, including building detail and music (about 186 MB). Wait for **Available offline**, then bookmark the game or use your browser's install/Add to Home Screen action. Reopen that bookmark or installed app without a connection. A failed or cancelled download is never marked ready. Browser storage remains device-specific and can be cleared or evicted; it is separate from Windows saves.

The published desktop-quality runtime comes from `feature/berlin-playtest`; this main checkout maintains the classic source and publication tooling. The publisher checks source fingerprints and builds one canonical modern game under `preview/berlin/`, with no separate browser gameplay fork. [Web/Windows parity and deployment](docs/PAGES_PREVIEW.md).

## Run the classic source locally

Use a modern browser, Python 3 for the convenience server, and Node.js 24+ for development tests. There are no npm dependencies to install.

```sh
npm run serve
```

Open `http://localhost:8080`. Serve the files over HTTP; opening `index.html` directly is not supported because the app uses JavaScript modules. On Windows, use `npm.cmd` if PowerShell blocks `npm.ps1`.

## Architecture and design

Follow a radio call from the desk to a rider. The [full Berlin game](https://github.com/generalgroovy/bike/tree/feature/berlin-playtest) and the classic source in this checkout share the following division of work. The file links below open the classic implementation.

1. **Advance the shift.** [main.js](src/main.js) accumulates elapsed time and advances the simulation in fixed steps. Drawing and refreshing the desk happen on their own schedules. A faster display therefore does not give riders more decision turns per second.
2. **Choose a job.** [game-radio.js](src/game-radio.js) weighs travel cost, urgency and reward using each rider’s preferences. Deliberation takes time. Before a claim, `resolveDeliberation()` checks that the job is still waiting, still on air and the rider’s radio is on. A promising preview can therefore become a missed opportunity.
3. **Ride the route.** [game-riders.js](src/game-riders.js) moves the courier along the path and handles pickup, drop-off and breaks. [The game core](src/game-core.js) caches routes from the [indexed street graph](src/graph.js). The cache key includes the city level and routing revision so older paths can be invalidated when the network changes.

**Why keep routing in the simulation?** Riders need the same travel costs whether the player uses the built-in view or a map overlay. A presentation change can then leave the rules of the shift intact.

[Dispatch tests](tests/dispatch-controls.test.js) · [Web and Windows publication](docs/PAGES_PREVIEW.md)

## Play a shift

1. Choose **Plan first dispatch** in the optional guide. Time stays paused while you compare signals; your first successful broadcast starts the shift. **Resume** starts it explicitly whenever you prefer.
2. Select a waiting job and inspect its route, deadline and likely riders.
3. Broadcast **OPEN** (one radio slot), **PRIORITY** (two slots), or **LOCAL** (one slot, favors nearby riders) directly from the selected job or its queue card. **Remove from radio** / **OFF** releases its slots. Switching signals replaces the old cost.
4. Watch rider decisions and delivery progress. Radio slots are occupied until a rider accepts or you remove the broadcast. Dispatch tools show their cost separately: **Add €9 bonus** spends €5; **Client +20 sec** and **Rebroadcast** spend 1 focus. Disabled tools say what is missing or already used.
5. Use **Pause / Resume** to assess deadlines, pressure and fatigue. **Paused** or **Running · speed** stays visible. Choosing 1× / 2× / 4× resumes the shift; the active running speed is marked. Completed deliveries unlock upgrades and wider operating areas. Reputation reaching zero ends the run.

The guide follows your broadcast through the real rider claim and delivery outcome. After a delivery or missed deadline, **Show next job** opens another waiting, unbroadcast job and focuses its Open choice; a feasible job is preferred when the current estimates find one. It preserves your running or paused state and does not broadcast or assign a rider. The guide then follows that job. If the suggested job becomes unavailable before you click, it refreshes the suggestion safely. Dismiss the guide to keep the desk clear; replay it from **Help > Dispatch guide**. Detailed reference stays in Help.

The selected job compares how many free listeners **may choose this** signal over competing live calls, before random variation. Riders already considering a different job are excluded. This makes the extra slot for Priority a real choice: it can change attention, but cannot create riders or shorten their trip. Predictions are read-only estimates; they neither reserve riders nor guarantee acceptance or completion. **Riders & route** holds deeper availability and route detail.

**View** holds **Compact layout**, **Map only**, **Sort jobs**, the shift seed/traits and area progress. Comfortable layout is the default; an existing density choice is preserved. Compact layout remains available with **D**, map focus with **M**. The header and playback controls stay readable in both layouts. Phones stack the work queue, map and riders; swipe the queue sideways to choose a job. Intentional pause stays paused when you change a broadcast, and Help restores the previous pause state.

| Input | Action |
| --- | --- |
| Click job/rider | Inspect |
| Drag / mouse wheel | Pan / zoom built-in map |
| FIT or 0 | Fit the active area |
| Zoom buttons | Zoom in/out |
| Space | Pause/resume |
| 1 / 2 / 3 | 1× / 2× / 4× speed and resume |
| H or ? / Escape | Open help / close help or clear selection |
| Q / R | Collapse jobs / riders rail |
| M / D | Map focus / information density |
| G | Optional Google basemap |

Shortcuts ignore held-key repeats, text entry, browser modifier chords, and open modal dialogs. Help pauses the run and restores its previous pause state when closed. Native button keyboard activation is preserved.

## Runs and browser storage

The URL's `seed` parameter reproduces the initial run. **Same seed** restarts it; **New run** changes it. A seed is not a saved in-progress shift. Reloading or closing the page loses current run progress.

The browser stores the best score, dispatch-guide/help dismissal, sound preference, queue sorting, rail layout and density. Storage failure falls back to session defaults. There is no account or cloud save. Pause before leaving an active tab if you need to preserve the current moment.

## Maps and networking

The bundled deterministic map needs no API key. After application files load, simulation does not require a game server. This is not an offline-install guarantee.

Google Maps is an optional presentation layer enabled with **G**. It requires network access and a browser-local Google Maps API key. See [Google Maps setup](docs/GOOGLE_MAPS.md). The key and mode preference stay in browser storage; do not commit a key. Live map streets do not change rider path costs or simulation authority. Game routes are not navigation-grade directions.

## Development and validation

```sh
npm test
node --test tests/keyboard-shortcuts.test.js tests/help-focus.test.js
```

The main suite covers simulation, route/cache invariants, read-only projections, competing calls, stale commands, onboarding pause ownership and UI contracts. DOM/event harnesses do not establish rendered browser usability or live Google service behavior. Manual smoke check: plan a first dispatch while paused, broadcast from the inspector, inspect a rider, pause with Space, change a signal while still paused, open/close Help, and restart the same seed. See [the October quality record](docs/PROJECT-QUALITY-2026-10-06.md) and [the usability refinement](docs/PROJECT-UX-2026-10-07.md) for evidence and limits.

The Test workflow also runs `tools/check-browser.py` in Chromium at desktop, phone and short landscape sizes. It checks the composed CSS, control visibility, View keyboard behavior and stored density, then opens the first-dispatch inspector to check that its actions remain reachable. Browser screenshots and geometry are retained as CI artifacts. The separate preview branch has its own Chromium checks; see [Pages deployment and preview isolation](docs/PAGES_PREVIEW.md).

## Source and docs

- `src/main.js`: browser controller and interactions.
- `src/game*.js`: deterministic run, radio, riders, events and progression.
- `src/render*.js`, `src/camera.js`: presentation and built-in camera.
- `src/keyboard-shortcuts.js`: shared eligibility for game, layout and map shortcuts.
- `src/google-basemap.js`: optional geographic presentation bridge.
- [Berlin import pipeline](docs/BERLIN_IMPORT.md) and [data sources](docs/BERLIN_SOURCES.md): candidate generation and quality gates.
- [Design](DESIGN.md): design intent; implementation and tests determine current behavior.

Keep rider decisions in the simulation. UI, map and insight layers must not assign jobs, advance time independently or consume simulation randomness.
