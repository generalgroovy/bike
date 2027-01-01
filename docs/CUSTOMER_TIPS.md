# Send It 0.27 · Which ride is worth it?

[Play the full shift](https://generalgroovy.github.io/bike/preview/berlin/?mode=standard&district=mitte&seed=BERLIN-1) · [Try today’s challenge](https://generalgroovy.github.io/bike/preview/berlin/?daily=challenge) · [How to trace a call](../LEARNING.md)

A rehearsal needs music stands. One customer offers €73 for a single drop. The other plan pays €22 out and €35 back, plus €48 if two different riders make the deliveries. That’s €57 with one rider or €105 with two. The return opens in seven seconds. Can a second bike reach the pickup without missing a regular delivery?

Those terms appeared during a test in Mitte. Run the same opening with different calls and the available bikes, streets and request can change. Solo and the round trip compete **only on tipped sets**. The first acceptance closes the other route. Pass or withdraw before a rider accepts to change your mind. You always keep the real cost of any rider bonus.

## What to look for

| Request | What to check | What can go wrong |
| --- | --- | --- |
| Express | Compare the time to finish, including unloading, with the tip clock. An express can be the second freight load. | An extension buys base delivery time. The customer’s tip still expires on schedule. |
| One rider | Check the first rider’s name, remaining tour and load. Try a personal invitation on the second leg. | Another volunteer can take the job. Two different riders still earn both base fees. |
| Two riders | Save another bike for the second trip. A return starts where the first parcel went. | One volunteer might fit both jobs, costing the tip. If there is no nearby partner when the set is planned, the customer can request one rider instead. |

First shifts keep a single light return and the clean streak stamp. Full shifts introduce customer requests after the first choice and award a stamp for two tips. Advanced shifts and rotating challenges count tips toward net and gold. There is no penalty for leaving a special unclaimed. Accepted jobs and ordinary work carry the usual deadline risk.

## Comparisons and changes

| Reference | Strength or limitation | Decision for Send It |
| --- | --- | --- |
| [Dispatch review in Kotaku](https://kotaku.com/dispatch-review-adhoc-studios-all-8-episodes-finale-2000644106) and [Gadgets 360 review](https://www.gadgets360.com/games/reviews/dispatch-review-pc-adhoc-studio-9698345) | Team combinations and availability make later calls interesting. Reviewers differed on the depth of the decisions. | The same two jobs reward different plans depending on who actually rides. The preview names the rider who would keep a tip possible. Invitations influence volunteers without assigning them. |
| [911 Operator review in Gamepressure](https://www.gamepressure.com/editorials/reviews/911-operator-review-emergency-dispatch-center-simulator/z6114) | A memorable call can become routine when its solution repeats. | Twelve more neighbourhood scenes bring the pool to twenty. A separate set of customer requests varies the actual solution. A story appears at most once in a shift. |
| [Into the Breach](https://subsetgames.com/itb.html) | Showing the next threat lets a player plan several actions ahead. | Each special lists the next fee, weight and opening. Previews distinguish a firm cost or route closure from a prediction about a volunteer. If the terms change, review the offer again. |
| [Mini Motorways developer notes](https://dinopoloclub.com/2022/11/03/play-mini-motorways-your-way-with-our-new-endless-expert-mode-update/) | Expert constraints can coexist with relaxed entry. Players can inspect their city before choosing an upgrade. | The short shift keeps its original rules. At upgrade time, inspect the frozen desk, try a call and compare slots, projected endurance or a real tour’s finish time. |

A touchscreen regression exposed an additional problem. On a 390 × 730 viewport the first tap on All riders moved Pass beneath the second tap. The preview now preserves the radio position when possible. The test verifies both the hit target and the resulting live call. One shortcut in the Offer panel reaches the next unsent job or event. Desktop players can use 1, 2 or 3 to preview a channel, press again to send, then use N or J.

## Balance evidence

Run these commands from this revision with Node 24. The short comparison covers 27 attempts. The longer command adds three training and four advanced attempts for each date, starting on 1 January 2027.

```sh
node tools/compare-shifts.mjs
node tools/compare-shifts.mjs --days=12 --json
node tools/compare-shifts.mjs --days=12 --cadence=5
```

All four scripts check once per simulated second, use the open radio and choose faster bikes at halfway. They never assign a rider. **All** calls every job that fits the radio. **Linked** skips every Solo and first freight load. **Invite** keeps cargo capacity free where feasible. **Read** uses the displayed request, earliest feasible finish and actual first claim. See [the comparison](../tools/compare-shifts.mjs) and [the request policy](../tools/customer-strategy.mjs). No script buys rider bonuses or extensions.

| Fixed shift | All | Linked | Invite | Read | Goal / gold |
| --- | ---: | ---: | ---: | ---: | ---: |
| [Round trip](https://generalgroovy.github.io/bike/preview/berlin/?advanced=returns) | €533 | €589 | €581 | **€631** | €590 / €630 |
| [Heavy lift](https://generalgroovy.github.io/bike/preview/berlin/?advanced=freight) | €554 | €409 | **€624** | €623 | €570 / €620 |
| [After hours](https://generalgroovy.github.io/bike/preview/berlin/?advanced=windows) | €603 | €572 | €608 | **€656** | €610 / €650 |
| Standard, Mitte | €794 | €882 | €931 | **€1,069** | 26 deliveries |
| Standard, three bases | €912 | €934 | €876 | **€1,042** | 26 deliveries |

In the two standard starts, Read completed 41 and 40 deliveries, respectively. Calling ordinary jobs alone still yielded 31 and 30. The guided Mitte shift finished 11 deliveries with the optional pair and eight without, against a target of six.

**How the tuning changed play.** Early trials let a customer accept a solo job and two competing trips. All led on seven of twelve dates. Booking a route at the first acceptance reduced that to three. The new comparison below uses the same dates and all four policies. The [0.26 study](STRATEGIC_SHIFTS.md) had three policies and different score thresholds. The figures describe the tested openings and these policies only.

| Advanced daily sample, 1–12 January 2027 | Goals reached | Highest net outright |
| --- | ---: | ---: |
| All | 6 | 3 |
| Linked | 4 | 0 |
| Invite | 9 | 4 |
| Read | 9 | 4 |

The remaining day had a three-way tie. Each date had at least one successful strategy. Daily difficulty varies. Every fixed shift has a tested path to gold. The goals were calibrated on these scripts, so this is a reproducibility check. To measure enjoyment and learnability, observe new players on physical phones, especially when they have to give up a guaranteed solo fare.

## Compatibility

Existing links, saves and replays carry their original ruleset. Standard v9 and advanced v1 preserve their previous choices, payouts and targets. New games use `berlin-dispatch-v10` and advanced v2. A rewind pays only tips that had already settled at that tick, even when two sets overlap. Replaying a saved shift uses the original seed and starting locality after the date changes.
