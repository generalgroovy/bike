# Dispatch puzzles · design and evidence

[Play Encore](https://generalgroovy.github.io/bike/preview/berlin/?puzzle=encore) · [Play Soundcheck](https://generalgroovy.github.io/bike/preview/berlin/?puzzle=soundcheck) · [Play Night market](https://generalgroovy.github.io/bike/preview/berlin/?puzzle=night-market)

## The design problem

Send It is strongest when a courier surprises you and you can explain why. It is weakest when “All riders” and waiting are the whole strategy. Three short stories isolate different decisions. Version 0.25 isolated these decisions in puzzles. Version 0.26 also brings them to [regular and advanced shifts](STRATEGIC_SHIFTS.md). Older records keep their original rules.

## What other games teach us

The first column links to the source of each observation. The risks and design decisions are our interpretation for this game.

| Reference and strength | Risk for a courier desk | What changed here |
| --- | --- | --- |
| [Mini Motorways](https://dinopoloclub.com/press/mini-motorways/) separates creative play, expert constraints and rotating challenges. | Raising difficulty for everyone makes the first delivery hard to learn. | The ordinary desk and daily ride stay available. Three optional one-minute puzzles have a goal and a higher gold score. |
| [Rail Route](https://wiki.railroute.eu/doku.php?id=gamemodes:timetable) scores punctuality on a finite schedule and shows a result at the end. | One missed step can mean repeating a solved opening. | A puzzle review can rebuild the moment before any offer you acted on. The best actual attempt stays in the album. |
| [Into the Breach](https://subsetgames.com/itb.html) reveals incoming attacks before the player acts. | A surprise deadline can make a correct earlier choice feel arbitrary. | Announce the next parcel, fee, mass and countdown. Pause at arrival. Preview actual street legs and stop order before committing. Riders still choose. |
| [Dispatch, reviewed by RPGamer](https://rpgamer.com/2025/12/adventure-corner-dispatch/) uses distinct team abilities and missions connected to the cast. | Generic job IDs flatten the work. Long dialogue would compete with routes and deadlines. | Short Berlin parcel stories, handover lines and reactions to tour combinations give context to actual events. The radio remains optional reading. |
| [112 Operator](https://store.steampowered.com/app/793460/112_Operator/) puts changing incidents on real maps. A [New Game Network review](https://www.newgamenetwork.com/article/2297/112-operator-review/) describes repeated pausing and fast forwarding. | The player can spend more effort operating the clock than dispatching. | Skip to event stops at a decision or after 20 simulated seconds. N finds unsent work. The original continuous clock is still available. |

## Baseline and acceptance

A scripted player on the 0.24 Berlin desk used seed `BERLIN-1`, sent available calls to All riders at one-second checks and chose the bike tune-up. The same algorithm is still valid on regular v8 shifts. Counts below describe three runs, not a population of players. A check without an unsent job may still leave important choices about ongoing work.

| Opening | Checks without a fresh offer | Offers with a different likely rider across available channels | Median time to acceptance |
| --- | ---: | ---: | ---: |
| 3 min · Mitte | 170 / 178 | 1 / 9 | 0.75 s |
| 9 min · Mitte | 504 / 541 | 3 / 38 | 0.83 s |
| 9 min · three bases | 506 / 541 | 0 / 37 | 0.82 s |

The goal for puzzles was a measurable difference in outcome between a blanket broadcast and an intentional plan, with room for a different solution. Compare on the same roads, seed, deadlines and rider logic. The first strategy opens every available job in list order while there is radio space, repeating after each event. No rider is reassigned by a test. Earnings exclude the initial €10. Gold is a tested target, not a proven upper bound.

| Puzzle | Broadcast all | Goal | Planned at 1× and 2× | With an extension |
| --- | ---: | ---: | ---: | ---: |
| Encore | €48 | €54 | €58 | €54 |
| Soundcheck | €50 | €83 | €92 | €83 |
| Night market | €21 | €110 | €119 | €111 |

Timing matters. A separate player that sent one call per second earned €48, €78 and €93 respectively. The ordinary shift targets were never used to grade these puzzles. Unclaimed puzzle jobs pass without reputation loss. Previously paid bonuses stay spent.

<details>
<summary>Solutions and alternatives</summary>

- **Encore** — Broadcast D1 and D2 together. The cargo rider can unload at D1’s destination before picking up D2 there. The two crates together exceed the bike’s capacity. Another gold plan invites Brian to D1 before airing all three. For €56, send D1 alone, advance to acceptance, get more time on D0 and send it.
- **Soundcheck** — Invite Kira to D2. Wait for the bass cabinet, send it and wait until Brian accepts. Then send D1. A scarce bike stays available for a known future need.
- **Night market** — Invite Brian to D1 and Mauro to D2. Send D3, D4 and D5 as they appear. Delivery windows and the bakery return determine the route.
- The extension column uses those gold plans with a client call on the drapes, bass cabinet or bread respectively. More time can be worth the fee. Check the net amount before paying a bonus.

</details>

## How to verify

1. Run `node --test tests/dispatch-puzzles.test.js tests/offer-map.test.js tests/parcel-stories.test.js tests/radio-desk.test.js`. The real city fixture exercises scoring, route feasibility, passing, radio slots, replay equality, checkpoint recovery and legacy seeds.
2. Run `python e2e/postcard_smoke.py` with Playwright installed. The tests use the same buttons as players, including the menu, previews, clock, review, rewind and saved state. Inspect the screenshots under `reports/browser/postcards/`.
3. Compare a downloaded JSON record with `node tools/replay-playtest.mjs path/to/record.json`. A challenge link starts the same opening. Only the record contains your action sequence.

## What remains uncertain

A simulation verifies the existence of solutions. It cannot tell us whether somebody enjoyed discovering them. Start the next playtest with someone who has never seen the desk. Ask them to predict an acceptance, explain a lost fee and try again without being shown the solution. Watch whether they find the hint and the rewind control. Repeat on a physical phone with audio disabled. The most valuable next content depends on which decision they want to explore again.
