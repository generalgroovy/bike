# Strategic shifts · Send It 0.26

Historical results for the [0.26 source](https://github.com/generalgroovy/bike/tree/5bd4682624dece986d2ca16d9234adedfeda1c11). Use that revision for the commands below. Play links open the current version. See [Customer tips](CUSTOMER_TIPS.md) for updated rules, goals and comparisons.

[Play the regular desk](https://generalgroovy.github.io/bike/preview/berlin/?mode=standard&district=citywide&seed=BERLIN-1) · [Play today’s challenge](https://generalgroovy.github.io/bike/preview/berlin/?daily=challenge) · [Trace the code](../LEARNING.md#trace-a-live-round-trip)

## What changes at the radio

On the previous Mitte desk, a script calling every available job delivered 37 parcels against a goal of 26. The one-minute puzzles exposed a much more interesting decision. When a job pays well now, what might it cost the next customer?

The regular desk now gives you advance notice of a related offer. These jobs use the same radio and roads as other deliveries. There is no separate inventory, shop or skill tree. Riders still choose their own work.

| Decision | Read on the desk | Try this |
| --- | --- | --- |
| Paid return | An outbound drop is also the return pickup. The solo parcel competes for the same carrying space. | Add both fees. Preview the actual stop order before calling the return. |
| Heavy freight | A second load is announced with weight and price. Only Brian’s cargo bike can take more than 12 kg. | If the first parcel fits, invite Mauro. If both loads need Brian, compare the cost of waiting with the larger fee. |
| Opening hours | A customer can keep a parcel on the bike even after the rider reaches the door. | Check the opening countdown and the next pickup. An attractive offer can block an entire tour. |

**The first shift** waits for a successful delivery and at least 34 simulated seconds before introducing one light pair. The two parcels weigh 3 kg and 2 kg. All three bicycles can handle either parcel. Ignoring both leaves the six-delivery goal unchanged.

**The nine-minute desk** can introduce six sets across ordinary work, fatigue, roadworks, the upgrade and closing. The clock stops at each special arrival. If you have an open draft it stays open. Skip to event works with uncalled optional jobs once ordinary work is covered. Normal off-air deadlines still matter.

**The three advanced desks** start paused with a choice and two ordinary jobs. Up to five sets compete for space during four minutes of arrivals. Afterward you have up to one more minute to finish. A set can wait for room in the queue or on a rider’s route. Some shifts will have fewer sets.

Pass an unclaimed purple job to release its radio space. Letting it expire has the same effect. A bonus is spent immediately. After a rider accepts, missing the deadline costs reputation. Net equals collected fees after negotiated reductions, less paid bonuses. It excludes the starting €10. Reaching the money goal still requires reputation and a working crew to finish successfully.

In review, each set shows its net contribution and delivered legs. **Rewind** returns to the first offer in that set, even if you ignored it. The prior best stays in the album. An advanced win outranks a loss, then the higher net wins. Stamps, deliveries and fewer misses break ties.

## Daily rotation and repeatability

The existing three-minute daily ride and the advanced daily use different localities. Both work offline from the device clock in the Europe/Berlin time zone. The advanced cycle visits each of the 97 depots once per 97 days and changes rules every day. Each locality gets all three rulesets over 291 days. The date seed changes again when the pairing repeats.

The menu rolls over at Berlin midnight. Starting a challenge records the seed, ruleset and locality in the URL. Retry, resume, shared links and exported records reproduce that opening after midnight. Later demand follows available riders, so two dispatchers on the same opening can end up in different streets. Scores are local. A shared link carries the starting conditions and no player actions.

Two precedents informed the structure. [Mini Motorways](https://dinopoloclub.com/press/mini-motorways/) separates expert play from its normal game and has daily challenges. [Slay the Spire’s daily design](https://store.steampowered.com/news/posts/?appids=646570&enddate=1520630355&feed=steam_community_announcements) pairs a shared opening with changing conditions. Here the variation comes from Berlin’s street graph, the riders’ own choices and one of three types of time-sensitive work. The short daily remains available to newcomers.

## Reproduce the balance check

From the checkout, run Node 24. The longer command plays 94 complete simulated shifts on the real map.

```sh
node tools/compare-shifts.mjs
node tools/compare-shifts.mjs --days=12 --json
node tools/compare-shifts.mjs --days=12 --cadence=5
```

All figures below use one-second checks at 1× and the same bike tune-up. The scripts do not buy bonuses, call clients or manually assign riders. Their inputs are ordinary dispatch actions. These runs demonstrate reachable outcomes. Player win rates and maximum scores remain unknown.

| Opening | Call every offer | Select linked work | Use invitations | Goal / gold |
| --- | ---: | ---: | ---: | ---: |
| [Round trip](https://generalgroovy.github.io/bike/preview/berlin/?advanced=returns) | €489 | €618 | €645 | €530 / €630 |
| [Heavy lift](https://generalgroovy.github.io/bike/preview/berlin/?advanced=freight) | €485 | €608 | €625 | €510 / €620 |
| [After hours](https://generalgroovy.github.io/bike/preview/berlin/?advanced=windows) | €492 | €596 | €601 | €520 / €600 |

- **All** broadcasts every available job on the open channel as radio space allows.
- **Select** skips solo offers and the first freight load. It calls both legs of return trips.
- **Invite** keeps heavy capacity free, invites a feasible smaller bike where possible and delays ordinary calls when no such bike fits.
- **Ordinary** ignores all special jobs. The comparison also replays the prior v8 opening for ordinary shifts.

On the regular three-base `BERLIN-1` opening, the old v8 rules produced 33 deliveries for €617 with four missed deadlines. On v9, All delivered 33 for €747. Select delivered 40 for €937. Both missed two deadlines. In Mitte, Select earned €686 and missed once while All earned €755 and missed twice. Fewer misses and higher earnings can pull in different directions.

Across the first 12 January 2027 dates, All reached the advanced goal twice, Select ten times and Invite eleven times. Every sampled date had at least one winning approach. The ordinary-only player won all 12 short daily rides, with 107 completed deliveries and no misses across the sample. The sample helped set the thresholds, so it cannot establish difficulty on future dates.

### What to test next

1. Observe first-time players until the return appears. Ask which deadlines can safely pass and where the second pickup will be. Check whether the automatic stops interrupt their rhythm.
2. Repeat a full nine-minute shift on a physical phone. Watch how often players jump between the route, jobs and radio at the second pickup.
3. Compare more dates and slower decision intervals, especially sparse depots. A daily can be easier or harder than the matching fixed shift. One example is Grunewald, where a longer two-way trip needs extra time and pay.
