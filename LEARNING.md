# How to rebuild Send It

A dispatcher manages attention, money and time. A rider owns the final decision. This separation is the reason an invitation, a bonus and a spare radio slot are different tools. It also gives you a useful engineering test. If looking at an option changes who accepts it, the interface has broken the game.

This guide follows the **full Berlin v10** game on `feature/berlin-playtest`. The app version is 0.27.0. Optional one-minute puzzles use `berlin-puzzles-v1`. Ruleset, package version, data pack ID and replay format version have independent lifecycles.

## Start with one reproducible experiment

Serve the checkout over HTTP with Python 3. No bundler or dependencies are needed for play.

```sh
python -m http.server 8080 --bind 127.0.0.1
```

Open [the fixed Mitte opening](http://127.0.0.1:8080/?city=berlin&mode=training&district=mitte&seed=BERLIN-1&ruleset=berlin-dispatch-v10) in a fresh browser profile. Open the desk. In DevTools, run this while paused.

```js
const { Game } = await import('./src/game.js')
const g = Game.lastInstance
const job = g.deliveryById('d1')
const before = JSON.stringify([g.exportRun(), g.rng.state])
const signals = g.broadcastForecasts(job)
console.table(Object.entries(signals).map(([channel, f]) => ({
  channel, slots: f.cost, likely: f.rider?.name, available: f.available
})))
console.assert(before === JSON.stringify([g.exportRun(), g.rng.state]))
```

This is a snapshot. Reacquire `Game.lastInstance` after a retry. The small test city in [tour-endurance.test.js](tests/tour-endurance.test.js) is a faster place to debug a single rider than loading Berlin repeatedly.

## Source tour in reading order

| Start here | Responsibility and boundary |
| --- | --- |
| [index.html](index.html), [playtest.css](playtest.css), [playtest-main.js](src/playtest-main.js) | The composition root loads data, creates a desk, wires native controls, translates input into actions, draws and saves. Find `begin`, `frame`, `act`, `renderSelection` and `previewOrBroadcast`. |
| [game-berlin-playtest.js](src/game-berlin-playtest.js) | Read constructor, `dispatch`, `update`, `exportRun` and `replayRun` together. They define the command vocabulary and time model. |
| [game.js](src/game.js), [game-core.js](src/game-core.js), [rng.js](src/rng.js) | Shared systems, mutable per-shift data and seeded randomness. `Game.lastInstance` is a test/debug hook. The live game is the instance owned by the desk. |
| [inner-ring-city.js](src/inner-ring-city.js), [graph.js](src/graph.js), [game-geographic-motion.js](src/game-geographic-motion.js) | Decode either city, build a graph and turn legal paths into movement. [CityAddressIndex](src/city-address-index.js) supports local address selection. |
| [playtest-realism.js](src/playtest-realism.js), [playtest-logistics.js](src/playtest-logistics.js), [playtest-demand.js](src/playtest-demand.js), [rider-wellbeing.js](src/rider-wellbeing.js) | Handovers and deadlines, tours and scoring, capacity-aware arrivals and idle patience. |
| [broadcast-preview.js](src/broadcast-preview.js), [playtest-decisions.js](src/playtest-decisions.js), [first-shift-coach.js](src/first-shift-coach.js) | Project the present state into choices and explanations. [desk-state.js](src/desk-state.js) names stages. [rider-cards.js](src/rider-cards.js) updates the team strip. |
| [dispatch-puzzles.js](src/dispatch-puzzles.js), [puzzle-desk.js](src/puzzle-desk.js) | Fixed addresses, arrivals, scoring thresholds, setup, upcoming calls and results. A schedule creates offers. The ordinary rider planner resolves them. |
| [shift-opportunities.js](src/shift-opportunities.js), [opportunity-desk.js](src/opportunity-desk.js) | Schedule choices near a rider, reserve queue space, issue each job on time, display the offers and rebuild a decision from review. |
| [client-tips.js](src/client-tips.js), [customer-strategy.mjs](tools/customer-strategy.mjs) | Plan customer terms, book one route and settle on handover. The second file is a simulation policy for tests only. |
| [offer-insight.js](src/offer-insight.js), [mobile-offers.js](src/mobile-offers.js), [upgrade-desk.js](src/upgrade-desk.js) | Compare invitations, preserve the touch target and inspect upgrades while the simulation is stopped. |
| [advanced-shifts.js](src/advanced-shifts.js), [advanced-setup.js](src/advanced-setup.js) | Versioned goals, fixed openings, play buttons and the rotating advanced desk. |
| [desk-advance.js](src/desk-advance.js), [puzzle-rewind.js](src/puzzle-rewind.js) | Run fixed steps to a decision, then rebuild a prefix of the command stream for an alternative attempt. |
| [parcel-stories.js](src/parcel-stories.js), [render-offer.js](src/render-offer.js) | Derive local details and proposed tour geometry without changing the shift random stream. |
| [render.js](src/render.js), [render-geographic.js](src/render-geographic.js), [render-entities.js](src/render-entities.js) | Canvas 2D layers, camera transforms and riders. [building-details.js](src/building-details.js) manages optional close-up tiles. [radio-desk.js](src/radio-desk.js) and [playtest-score.js](src/playtest-score.js) follow events. Sound is optional. |
| [shift-storage.js](src/shift-storage.js), [daily-shift.js](src/daily-shift.js), [shift-postcard.js](src/shift-postcard.js), [shift-debrief.js](src/shift-debrief.js) | Resume one local game, derive a challenge, rank whole attempts and explain results. [postcard-desk.js](src/postcard-desk.js) owns dialogs and downloads. |
| [generated/](generated/), [assets/](assets/), [tools/](tools/), [desktop/](desktop/) | Data packs, art, offline conversion/validation and the Electron shell. Read [map attribution](map-data.html) before changing source data. |
| [tests/](tests/), [e2e/](e2e/), [docs/](docs/), [.github/workflows/ci.yml](.github/workflows/ci.yml) | Node rules, Python browser workflows, design notes and release gates. [legacy.html](legacy.html) and [main.js](src/main.js) launch the earlier prototype. See [CLASSIC.md](CLASSIC.md) for its extra systems. |

**Why a method can be hard to find.** `Game` extends the core after side-effect imports install shared behavior. `BerlinPlaytest` calls the parent with `initialize: false`, then creates its own scenario. At module evaluation the installers at the bottom of its file wrap the prototype in order. Geographic motion comes first, then realism, logistics, demand and wellbeing. Each can capture an earlier method and delegate for old rules. Search for both `dispatch(action)` and `p.dispatch =`, for example. A class-only reading misses invitations. Prefer pure functions for new projections. For a new ruleset, explicit strategy objects would make override order easier to see.

## Follow one call from input to delivery

1. **Boot.** The entry module validates scenario parameters, loads the city and calls `begin`. The full pack streams through `DecompressionStream` when available. Equivalent plain JSON supports other browsers. A failed base map stops startup with a retry. Missing building detail leaves the street game usable.
2. **Prepare.** The constructor creates three riders, €10 and three radio slots. Training opens with two jobs, standard with four. Advanced starts with two ordinary jobs and the first special offers. The unopened desk is already paused. Unchanged setup reuses that instance. A new scenario disposes the prior renderer and rebuilds the simulation.
3. **Inspect D1.** A radio button calls `previewOrBroadcast`. A draft key includes the job, signal, terms, likely rider and that rider’s stop sequence. Previewing changes the interface only. The next click recomputes the key. If it changed, the player gets the new preview. Otherwise `act` dispatches the call.
4. **Try the save boundary.** Before sending, pay a D1 bonus via Tailor offer. Then preview and confirm All riders. At tick 0 the desk has €5 left, one occupied slot and no assigned rider. Reload and resume. D1 should still be selected and live. This is covered by [city_smoke.py](e2e/city_smoke.py).
5. **Start time.** `requestAnimationFrame` accumulates wall time, capped at 0.25 seconds per frame. Each update consumes 1/60 second. The simulation applies the selected speed internally. Paused, terminal and upgrade states guard updates. The map draws separately and routine panel refreshes run about every 125 ms. Actions also trigger immediate rendering.
6. **Let the riders answer.** Each tick advances events, creates eligible work, checks expiry and updates riders. A rider considers live calls, takes time to think and can volunteer if the work still fits. Acceptance frees the slot. Pickup, loading, travel, a possible delivery window and handover change the rider’s route and load. Idle patience is suspended while working or on break.
7. **Finish.** The upgrade choice stops play halfway through arrivals. Training admits work for 120 seconds, advanced for 240 and standard for 480. Up to 60 more seconds allow finishing outstanding jobs. The shift can close earlier when the queue clears after arrivals, reputation collapses or the whole team leaves. At review, inspect the highest-fee miss or closest completed handover and download the run.

## Algorithms and data boundaries

### One route, several possible offers

Berlin has 198,430 graph nodes, 43,473 street sections and 45,618 sampled reachable address points. They count different entities. The simulation and graph share one node ID lookup per shift. The routing index also stores adjacency. A* uses a min-heap, accumulated costs, predecessor links and straight-line distance divided by 1.5 as a heuristic. Illegal directions cost infinity. Check the heuristic against a zero-heuristic search before introducing faster edges. Keep that lower bound valid.

Geographic route cache keys are ordered pairs. A reverse trip may require different streets. Road changes invalidate routing. The simulation caches up to 4,096 geographic routes. Forecasting uses a separate, revision-aware cost cache in a WeakMap keyed by game. Inspecting an offer must leave simulation cache counters, RNG and actions alone.

`planOffer` inserts a pickup and subsequent drop into possible positions among existing stops. It preserves any locked stop. With at most two jobs per bike, enumerating insertions is cheap and easy to test. `simulateStops` checks load at every pickup, waits for delivery windows, includes service times and checks every deadline. Travel time depends on road cost, rider, cargo, load and fatigue. With larger tours, benchmark bounded insertion or beam search before expanding this enumeration.

- The displayed **buffer** is deadline minus elapsed time minus predicted finish time for the likely rider. A fast feasible route and a likely volunteer answer different questions. Estimates can change with new calls or road events.
- `broadcastForecasts` plans each rider and competing work once per comparison, then reranks each signal. A leading candidate needs a feasible, unblocked offer and sufficient score (0.3). The live decision also has seeded variation. Changing a live offer restarts deliberation about that job. The forecast models that reset without touching the timer.
- Detailed endurance includes fatigue on the unfinished street and 0.025 for each remaining successful drop. Applying that correction to historical acceptance scoring would alter saved runs. Keep the display calculation separate and version any balancing change.

### Four different kinds of state

| State | What to keep | What it reproduces |
| --- | --- | --- |
| Challenge URL | City, ruleset, mode, district where applicable and seed | Opening only. A daily ride uses Berlin calendar parts and a civil-day ordinal modulo the hash-ordered depot list. A DST change cannot skip a locality. |
| JSON run | Pack ID, ruleset, seed, mode, start, fixed step, ticks, ordered actions and review | Exact decisions and outcome. Same-tick ordering matters. The replay verifies action acceptance, including recorded rejected calls. |
| Local shift | Run plus selected job under `send-it:shift:<pack-id>` | A paused desk. Unsent drafts, camera and filters are transient. Earlier records without selection fall back to an active job. |
| Postcards | Up to 24 best attempts, keyed by the challenge tuple | Local comparisons. Advanced desks rank success and net first. Regular desks rank success, stamps, deliveries, fewer misses and profit. A card always represents one actual run. |

Save after a committed action, periodically at five-second intervals and on interruption. A tick-zero record requires an accepted offer change. A preview or a pause alone must never replace a previous run. A stale tab compares the stored string before a write or removal. This catches intervening changes but is not an atomic multi-tab transaction. Storage denial leaves the game playable and downloadable. A cross-device leaderboard would need a separate trust and persistence model.

The review reads job timestamps because short radio logs roll over. A call may have been withdrawn. Time since the first call cannot prove continuous exposure. Compare an earlier best before storing the new card.

### Where map time goes

The geographic renderer builds paths and label candidates once. Panning reuses them. It rejects impossible label centers before measuring text, then runs the original collision test. Sorting parks once preserves placement order. The classic renderer still needs its separate street-group index. Close-up footprints use a bounded cache with two concurrent requests and up to 48 tiles.

Run `python e2e/map_benchmark.py` in a checkout with [the baseline](https://github.com/generalgroovy/bike/commit/57484cadd789e2654823ed50389d4d0f57366971) in Git history. It serves the old and current renderer modules over the same game. Chromium 143, BERLIN-1, a 900 × 650 map, 6 px pan steps, optional detail off. The first pan counts text operations. Eleven subsequent pans per scale supply the median. Three image comparisons per scale check the geographic layer.

| Scale | Text measurements before → after | Labels drawn in both | Median map paint before → after, one run |
| ---: | ---: | ---: | ---: |
| 0.14 | 13 → 13 | 10 | 1.2 → 1.3 ms |
| 0.70 | 160 → 16 | 11 | 2.7 → 1.5 ms |
| 1.50 | 470 → 15 | 8 | 3.1 → 1.2 ms |
| 3.20 | 2,266 → 21 | 10 | 9.5 → 1.7 ms |

All 12 sampled images matched. A second run under load measured 9.3 → 4.2 ms at 3.20 with the same counts. Timing varies by machine. These samples cover map paint only. Measure startup, whole-frame time and real devices separately.

## Trace a puzzle, then change a decision

Open [Soundcheck locally](http://127.0.0.1:8080/?puzzle=soundcheck). The URL resolves to a fixed seed and locality. The constructor rejects unknown puzzle records. Each entry has a release time, two real address IDs, weight, opening time, deadline, fee and short story. The existing city, road costs, riders, capacities and paid actions are shared with regular shifts. Opening work and later arrivals come from this schedule. There are no random arrivals, roadworks or upgrades in these 60 seconds.

1. Invite Kira to the glass valves, broadcast and press J twice. At the second stop inspect `Game.lastInstance.deliveries[3]`. It is the bass cabinet. Its 24 kg load leaves just one compatible bike. At 2× the first tick crossing 12 seconds can be slightly later.
2. Select **Show tour** in a preview. The planner supplies a stop order. The canvas routes from the moving rider’s next available junction, then along each directed leg. A private cache is reusable while the routing revision, origin and stops match. Parallel strokes separate repeated streets. Cancel and compare the record and random state. Neither changes.
3. Send the cabinet, advance to acceptance, then offer the drum hardware. Finish the puzzle. A passing job clears its radio slot and pending decisions. A late accepted job goes through the usual failure path. The winning test compares cash minus the opening budget to the net goal. The gold stamp has a separate threshold.
4. Choose **Rewind** beside the cabinet. Find the first accepted command touching that job. Replay the earlier commands in order up to its tick, pause and select the job. At tick zero, actions before that command still matter. The old result stays eligible for the album. No inverse of fatigue, routing, rider decisions or random draws is needed.

**Timing invariant.** Skip executes the usual 1/60-second updates, bounded to 20 simulated seconds at the current speed. It records pause transitions through the same command path as the real-time desk. The event cursor compares object identity because the bounded log can drop entries. Intermediate events remain in radio history. Only current events can make a new live announcement. A timed arrival during continuous puzzle play records an ordinary pause too.

**Exercise.** In a local branch, change one puzzle’s fee. First predict whether the rider’s choice changes. Compare a blanket broadcast with two selective plans and capture both records. Verify that a bonus paid for a passed job stays spent, and replay the result before changing any other rule. For a released layout or scoring change, preserve the old puzzle descriptor and add a new version so shared links and earlier records still resolve. See [the comparison and worked examples](docs/DISPATCH_PUZZLES.md).

## Trace a live round trip

Open [Round trip locally](http://127.0.0.1:8080/?advanced=returns). Leave time paused. Inspect the first offer set with this snippet.

```js
const { Game } = await import('./src/game.js')
const g = Game.lastInstance
const run = g.opportunities[0]
console.table(run.jobs.map(({leg, pickupId, dropoffId, fee, at, due, jobId}) =>
  ({leg, pickupId, dropoffId, fee, at, due, jobId})))
const [, out, back] = run.jobs
console.assert(out.dropoffId === back.pickupId && !back.jobId)
```

1. **Generate.** `scheduleRuns` uses a separate seed for story order and address search. `updateRuns` asks for a real rider’s predicted endpoint and remaining travel time. The address index narrows candidates, then the directed graph checks both journeys. The sparse fallback allows more time and pay. A busy desk can defer a set. No route search assigns a rider.
2. **Announce.** A scheduled leg already has terms but receives its `jobId` only when spawned. Demand reserves room for it. Regular work continues to use free rider capacity. The simulation owns time, the browser records a pause on a new set or timed pickup. The radio forecast still checks both jobs on the actual tour.
3. **Choose.** Compare solo with outbound. Pay a bonus, then pass the unclaimed job. Check that the slot is free, the €5 is gone and reputation is unchanged. For accepted work, `failDelivery` keeps the standard penalty. v8 retains its old demand and decisions.
4. **Rebuild.** Every set records the tick and action count at its first arrival. `rewindRun` can rebuild even a set the player ignored. Replaying only to the tick would accidentally keep later decisions made on that same pause. The reconstructed desk has the original rules and seed. The completed postcard remains in the album.
5. **Rotate.** `dailyChallenge` reads Berlin calendar parts and rotates three profiles independently of the 97 hash-ordered depots. The two cycle lengths have no common factor above one. The menu uses wall time, a running desk never re-reads the date. A shared URL resolves to the explicit ruleset, seed and locality.

### Trace a tipped round trip

The first set is familiar. From set two, the full-length v10 game and advanced v2 desks add a request. Separate seeds choose a story and a request. Adding a story cannot move a pickup or consume a rider decision roll. An available bike’s next free stop anchors the search. For a two-rider request the search checks another rider’s current tour and a directed route to the second pickup. If the crew is too scattered, a single rider can earn the tip instead.

1. Inspect `g.opportunities.at(-1)`. Read `tip.legs` and `tip.amount`. Express also has an absolute `tip.by` in simulated seconds. Neither this field nor the rider's choice score changes when a client extends a deadline.
2. Open **Tailor offer**. Each invitation forecasts a shallow copy with a different `preferredRiderId`. A potential bonus and extension use their separate costs. The forecast reads the current tour, competing calls and capacity. The actual choice still uses a seeded deliberation.
3. On a tipped solo versus round trip, `claim` invokes `bookRoute`. It releases competing calls and marks unreleased legs closed. The future job consumes no queue space and never triggers a pause. Check `run.booked` only after a real acceptance.
4. `completeDelivery` pays the base fee first. `payClientTip` looks up the original run by ID, checks both actual couriers or the express handover time and records one `clientTip` on the qualifying delivery. For a €25 fare, €64 tip and €5 rider bonus, net grows by €84. A second settlement sees the paid marker.
5. The ledger, receipt, stamp and review read actual handovers. A later set can start before this one finishes. Rewind restores only tips paid by the chosen tick. The two archived rules families retain their old prices, targets and replay records.

**Exercise.** Pause just before a tip expires. Advance a tick beyond it. Check the amber line, the unchanged base deadline, and the extra review before sending a stale draft. Then run [the strategy comparison](docs/CUSTOMER_TIPS.md). Change the decision interval with `--cadence=5`. Explain one earnings reversal by checking which rider accepted the first ordinary job. For a new advanced variant, keep the released definitions, add a new versioned descriptor and validate the daily rotation, storage, replay and sparse districts before changing the menu.

## Test, debug and publish

Use Node 24 for the built-in test runner. The browser suites use Python Playwright, independently of the desktop development packages. Run from the repository root in a Python virtual environment.

```sh
node --test tests/client-tips.test.js tests/offer-insight.test.js tests/upgrade-desk.test.js
node --test tests/advanced-shifts.test.js tests/shift-opportunities.test.js tests/advanced-postcard.test.js
node tools/compare-shifts.mjs --days=12
node --test tests/dispatch-puzzles.test.js tests/offer-map.test.js tests/parcel-stories.test.js tests/radio-desk.test.js
node --test tests/daily-shift.test.js tests/shift-storage.test.js tests/tour-endurance.test.js tests/shift-debrief.test.js
npm test
node tools/validate-building-details.mjs
python -m pip install playwright==1.57.0
python -m playwright install chromium
python e2e/browser_smoke.py
python e2e/playtest_smoke.py
python e2e/city_smoke.py
python e2e/decision_smoke.py
python e2e/wellbeing_smoke.py
python e2e/desk_ux_smoke.py
python e2e/postcard_smoke.py
```

- **Trace timing.** Inspect `performance.getEntriesByType('mark')` for city load, game creation and desk readiness. Set breakpoints in `previewOrBroadcast`, `dispatch`, `beginDeliberation` and `claim`. Inspect the current job, slot count and `g.actions` after each step. Camera movement should leave the run unchanged.
- **Reproduce a defect.** Download a shift record in review. Run `node tools/replay-playtest.mjs path/to/shift.json`. The tool reconstructs the game and deeply compares its export. For divergence, find the first different tick and compare action order, random draws, routing revision and ruleset flags. Use an exported JSON file here. The local save includes extra presentation state.
- **Package Windows.** On Windows run `npm ci`, `npm run app:windows`, then `node desktop/smoke.mjs "dist/win-unpacked/Send It.exe"`. Electron serves allowlisted bundled files through `sendit://app`. The app uses a separate persistent profile. [Windows instructions](docs/WINDOWS_APP.md) cover packaging, installation and restarts.
- **Publish.** A push to the feature branch runs Node, browser and Windows jobs, then packages the tested source. The [publisher on main](https://github.com/generalgroovy/bike/blob/main/.github/workflows/pages.yml) composes that successful revision with the classic site, adds the service worker and checks the downloaded copy in Chromium. Compare [build.json](https://generalgroovy.github.io/bike/preview/berlin/build.json) with the tested SHA. The plain development server omits this publication layer.

## Rebuild in six verifiable steps

| Step | Build or modify | Acceptance test |
| --- | --- | --- |
| 1 · Time | Make a fixed-step loop with a seed, tick and ordered commands. | Two runs with identical input finish equal. While paused, 1,000 updates change neither tick nor RNG. |
| 2 · Geography | Build four intersections and a one-way shortcut. Price travel and add a slowdown event. | Forward and return paths differ. Compare cost to Dijkstra. Both caches must respond to the slowdown. |
| 3 · Agency | Add one job, two riders, a three-slot radio and a deliberation delay. | A preview leaves the export unchanged. Two Priority calls cannot both be live. Only a rider’s acceptance frees a claimed job’s slot. |
| 4 · Tours | Add weighted cargo, time windows and a second job. Start with the one-block fixture. | Each pickup precedes delivery. Reject overload even if final load is zero. Compare projected and actual endurance mid-street and after both drops. |
| 5 · Interface | Render a queue, canvas and radio. Add a descriptive label in `forecastLabel` and test keyboard activation. | Holding Enter on the first press never sends. Escape cancels. An arrow-key preview leaves money, tick and random state unchanged. Verify at 320 px. |
| 6 · Recovery | Replay commands into a fresh game. Add a read-only debrief statistic or a new daily card label. | Recover the tick-zero D1 example. A damaged record cannot block a new game. An exact retry compares two whole results. A different seed has no prior comparison. |

**Common changes.** Change the explanation of a failed call in [shift-debrief.js](src/shift-debrief.js) and its [fixtures](tests/shift-debrief.test.js). Change rendering density in [render-geographic.js](src/render-geographic.js) and rerun the paired benchmark. For a real balance experiment, introduce an explicit new ruleset before changing rider weights, spawn timing or tour costs. Audit every rule flag, URL allowlist, target, save and retry path. Keep historical fixtures replayable.

**Where to challenge the design next.** Observe a new dispatcher on a real phone. Can they explain why Priority might waste a slot and predict who will pick up a second parcel? Measure first playable time and peak memory on a low-memory device before moving decoding to a worker. Workers can release the UI thread, but copying an object graph can increase peak memory. A shared daily opening is useful for comparisons. It cannot establish difficulty across all 97 bases.

## Design references

- [Fixed timestep and reproducibility](https://gafferongames.com/post/fix_your_timestep/) and [page visibility](https://developer.mozilla.org/en-US/docs/Web/API/Page_Visibility_API) explain why foreground elapsed time and replay ticks must be separated.

- [Mini Motorways daily challenges](https://dinopoloclub.com/2023/05/04/buckle-up-for-new-daily-challenges-with-the-extra-for-experts-update/) and [Rail Route timetable mode](https://wiki.railroute.eu/doku.php?id=gamemodes%3Atimetable) informed the repeatable opening and review loop. Send It keeps rider choice uncertain and derives the challenge offline.
- [Focus order](https://www.w3.org/WAI/WCAG22/Understanding/focus-order.html), [keyboard repetition](https://developer.mozilla.org/en-US/docs/Web/API/KeyboardEvent/repeat) and [autosave guidance](https://gameaccessibilityguidelines.com/provide-an-autosave-feature/) motivated stable focus, explicit confirmation and protection before the clock starts.
- [Calendar parts](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Intl/DateTimeFormat/formatToParts) and [storage events](https://developer.mozilla.org/en-US/docs/Web/API/Window/storage_event) explain the browser primitives. Checking the current stored value at write time also covers changes since a tab was suspended.
