# Send It · Berlin

**Run a bicycle courier desk in real time.** Three riders listen to a shared radio. You decide which offers deserve airtime, what to pay and when to ask a client for more time. The riders decide whether to volunteer. Keep your reputation above zero, keep your crew riding and deliver enough parcels before closing.

[Play Berlin](https://generalgroovy.github.io/bike/preview/berlin/) · [Guided first shift](https://generalgroovy.github.io/bike/preview/berlin/?city=berlin&mode=training&district=mitte&seed=BERLIN-1&ruleset=berlin-dispatch-v8) · [Three bases](https://generalgroovy.github.io/bike/preview/berlin/?city=berlin&mode=standard&district=citywide&seed=BERLIN-1&ruleset=berlin-dispatch-v8) · [Inner Ring](https://generalgroovy.github.io/bike/preview/berlin/?city=inner-ring)

## One minute, three different problems

Open **Dispatch puzzles** in the shift menu. Choose which jobs deserve a call. Riders decide who accepts. Each puzzle lasts up to one simulated minute. You can spend as long as you like planning while paused.

| Puzzle | Decision | Net goal | Gold |
| --- | --- | ---: | ---: |
| [Encore](https://generalgroovy.github.io/bike/preview/berlin/?puzzle=encore) | Three theatre crates and one cargo bike. Is the biggest fee worth the trip? | €54 | €58 |
| [Soundcheck](https://generalgroovy.github.io/bike/preview/berlin/?puzzle=soundcheck) | Keep the right rider free for a bass cabinet that arrives in 12 seconds. | €83 | €92 |
| [Night market](https://generalgroovy.github.io/bike/preview/berlin/?puzzle=night-market) | Connect the bakery and market while stalls open at different times. | €110 | €119 |

**Net** counts delivered fees minus bonuses. Your €10 starting budget is separate. A client extension reduces the fee. Only accepted work incurs a miss penalty. Bonuses stay spent even on offers that pass. Timed arrivals pause the desk. After review, choose **Rewind** beside an offer to rebuild the point before your first decision about it. Earlier decisions stay in place.

## Your first regular shift

1. Open a **3-minute desk**. Time stays stopped. Select D0 and compare the likely rider and time to spare on each radio button. The estimate can change when another job goes live.
2. Select **All riders** to inspect the route. Select it again to send the call. A live call occupies one of three slots. **Nearby** also costs one. **Priority** takes two and increases interest without speeding up a bike.
3. Press **Start shift**. Watch who accepts, collects the parcel and hands it over. Acceptance frees the radio slot. You can pause while you think.
4. Try **Tailor offer** on the next job. Compare the projected effect of a €5 bonus and a deadline extension before committing. A personal invitation can influence a particular rider. Their bike, load and current promises still matter.

A job may expire even while off air. Use **Compare riders** to see whether a second parcel fits a tour. Long idle spells wear down a rider’s patience. Tap their satisfaction meter for details.

| Regular Berlin · version 0.25 | Length | Target | Starting bases |
| --- | ---: | ---: | --- |
| First shift | 3 min | 6 | Choose one of 97 localities |
| Daily ride | 3 min | 6 | One shared locality for the Berlin calendar day |
| Standard | 9 min | 26 | One locality or a split team in Mitte, Spandau and Köpenick |

**Daily ride** rotates through all 97 bases. It uses your device clock and works with the downloaded map. Everyone on the same ruleset gets the same opening. Use **Copy challenge** to replay it on a later date. A link contains the scenario, with your actions and results kept on your device.

## Controls and review

- **Show tour** fits the likely rider’s stops to the map. Green marks the proposed job, purple marks accepted work and a dashed line shows the approach. Numbers and arrows indicate order and direction. A preview never reserves a rider.
- **N** selects another unsent job. **Skip to event** or **J** runs up to 20 simulated seconds, then pauses. It stops early for a rider response, new work, a warning or delivery. Use it when the radio is full or no offer is waiting to be sent. Puzzles also allow skipping past idle offers. Deadlines still apply.
- On a job button, use ↑ / ↓, Home or End to inspect the queue. On a radio button, ← / → previews another available channel. Enter activates the focused option. Escape cancels a preview. Space toggles the clock when focus is outside interactive controls.
- Drag the map, zoom with the wheel or pinch, or choose a locality to inspect. The camera never relocates a courier. On a phone use Map, Riders, Jobs and Offer to jump between panels.
- Each finished shift produces a downloadable map postcard and a JSON run record. Review the most valuable missed job or your closest finish. **Retry this exact shift** compares your next result with the previous best for the same challenge.
- Earn optional stamps for hitting the target, making a clean streak and involving the whole team. **Menu → Stamps & postcards** keeps up to 24 challenges locally. Stamps confer no gameplay advantage.

## Saves and offline play

The first committed offer change or elapsed tick makes a shift resumable. You can prepare a call before starting time, reload, and resume paused on the same active job. There is one save per map in each browser profile or app profile. Simply inspecting a fresh desk keeps the old save. A warning appears if another tab changed it or saving is unavailable. Use one active tab for each map. Clearing site data removes local progress.

On the [published website](https://generalgroovy.github.io/bike/preview/berlin/), open **Menu**, download the offline copy, wait for **Available offline** and bookmark the desk. Use the update button there after a new build. The optional [Windows app](docs/WINDOWS_APP.md) bundles the map, all 926 detail tiles, bikes and original score. Get it from a successful [Test run](https://github.com/generalgroovy/bike/actions/workflows/ci.yml?query=branch%3Afeature%2Fberlin-playtest) while its artifact is retained. The folder ZIP is the fastest portable option after extraction.

## Run and understand the project

Use the `feature/berlin-playtest` branch. Serve the checkout with Python 3 and visit [localhost:8080](http://localhost:8080/). The browser game uses native ES modules and bundled city data. It requires no build, API key or package install.

```sh
python -m http.server 8080 --bind 127.0.0.1
```

With Node 24, run `npm test` and `node tools/validate-building-details.mjs`. Start with [LEARNING.md](LEARNING.md) for architecture, tracing a call, tests, measurements and exercises. Read [Berlin acceptance](docs/BERLIN_ACCEPTANCE.md) for the playtest checklist.

- [Puzzle design, comparison, test results and solutions](docs/DISPATCH_PUZZLES.md)
- [Decision estimates](docs/DECISION_DESK.md) · [Rider wellbeing](docs/RIDER_WELLBEING.md) · [Radio and sound](docs/RADIO_AND_RHYTHM.md) · [Postcards](docs/POSTCARDS.md)
- [Map sources and accuracy](map-data.html) · [City build](docs/BERLIN_FULL_CITY.md) · [Windows packaging](docs/WINDOWS_APP.md)
- [Publisher on main](https://github.com/generalgroovy/bike/blob/main/docs/PAGES_PREVIEW.md) · [Current live build](https://generalgroovy.github.io/bike/preview/berlin/build.json) · [Classic prototype archive](CLASSIC.md)

The regular full-city ruleset remains `berlin-dispatch-v8`. Puzzle openings use `berlin-puzzles-v1`. Existing supported records keep their recorded rules. `playtest.html` redirects to the current desk. `legacy.html` remains available for earlier systems and regression tests.
