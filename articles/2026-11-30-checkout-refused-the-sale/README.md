# Checkout refused 5,766 orders during a sale, then recovered the moment it ended

**Diagnosis #2** · 2026-11-30 · Capacity · medium · `autoscaling / warmup / bursts / queueing`

Each diagnosis is a short incident built on a real Azmuth run. Read the symptom and the evidence, make your call, then open the answer. Every number below comes from the engine, and the request that produced it is in [`incident.json`](incident.json).

## 01 Symptom

A 90-second sale opens at 00:30. Within twenty seconds checkout is refusing orders, and the shoppers who do get through wait up to 20 seconds. At 02:00 the sale ends, and checkout is healthy again a few seconds later without anyone touching it.

The `checkout api` has autoscaling turned on, with room to grow to 10 instances. It never got past 4.

## 02 Constraints

- `users -> checkout api -> orders db`. Each `checkout api` instance takes 40 ms per order, and `orders db` takes 3 ms.
- Before and after the sale, shoppers arrive at random, on average one every 50 ms (about 20 a second). During the sale, from 00:30 to 02:00, they arrive on average one every 8 ms (about 125 a second).
- `checkout api` runs 2 instances. Its autoscaling policy keeps at least 2 and at most 10, aims for 60% busy, checks every 30 seconds, and a new instance takes 60 seconds to start serving.
- Each queue holds 1,000 orders. Beyond that, new orders are refused.
- Nothing else changed: no deploy, no new dependency, no retries.

## 03 Evidence

Ten-second windows at `checkout api`.

- → **00:00–00:30:** 193, 196 and 219 orders arrive per window. The api is 38–43% busy and its queue peaks at 4.
- → **00:30–00:40:** 1,262 orders arrive and 498 finish. The queue reaches 762.
- → **00:40–02:00:** the queue sits at its 1,000 limit. Every window, 1,229–1,295 orders arrive, **exactly 500 finish**, and 536–795 are refused.
- → **02:00:** the instance count goes from 2 to 4, the first change of the run. In the next window 998 orders finish and the queue drains.
- → Over three minutes, 13,070 orders arrive, 7,303 finish and **5,766 are refused** for a full queue. The median order takes 15,594 ms and p99 is 20,043 ms.
- → `orders db` is 12% busy over the run and refuses nothing. The autoscaler's ceiling of 10 is never reached: the peak is 4.

**→ The question:** The autoscaler was on, had headroom, and did add capacity. Why did the extra instances arrive only when the sale was over, and which single change keeps every order?

## 04 Your prediction

**A. Why didn't autoscaling save the sale?**
1. The ceiling of 10 instances was too low.
2. `orders db` was the real bottleneck.
3. A check every 30 seconds plus a 60-second start-up is as long as the sale itself.
4. The 60% target was too high, so it asked for too few instances.

**B. Why do exactly 500 orders finish in every sale window?**
1. A rate limit of 50 a second.
2. That is the ceiling of 2 instances: 2 × 10,000 ms ÷ 40 ms.
3. The queue limit of 1,000 caps it.
4. The database caps it.

**C. Which single change keeps every order?**
1. Check every 5 seconds instead of 30.
2. Cut the start-up from 60 seconds to 10.
3. Aim for 30% busy instead of 60%.
4. Keep 6 instances as the floor, so they are already serving when the sale opens.

Write down why before you look.

<details>
<summary><strong>Reveal the diagnosis</strong></summary>

**A: 3. B: 2. C: 4.**

**The scaler reacts to the past, and new capacity arrives later still.** A target-tracking policy measures how busy the api was over the last interval, then asks for more instances. The check at 00:30 measured the quiet half-minute before the sale and asked for nothing. The check at 01:00 saw two instances flat out and asked for 4. Those took 60 seconds to start and began serving at 02:00, the second the sale ended. The reaction time was one check interval plus the start-up, and that was the whole sale.

**Two instances have a hard ceiling.** Each order holds an instance for 40 ms, so two instances finish 2 × 10,000 ÷ 40 = 500 orders per ten-second window, no matter how many arrive. The sale sent more than 1,200 per window. The surplus filled the 1,000-order queue within twenty seconds and was refused from then on. Orders that got into the queue waited behind 1,000 others, which is where the 20-second p99 comes from.

**The tempting causes don't hold.** `orders db` was 12% busy and refused nothing. The ceiling of 10 never mattered, because the scaler never got past 4.

**How each fix does** (same seed, same traffic):

| Change | Finished | Refused | p99 | First new instance | Mean api instances |
| --- | ---: | ---: | ---: | ---: | ---: |
| check every 30 s, 60 s start-up (the incident) | 7,303 | 5,766 | 20,043 ms | 02:00 | 2.666 |
| aim for 30% busy | 8,053 | 5,016 | 20,043 ms | 01:30 | 3.833 |
| check every 5 s | 8,547 | 4,522 | 20,043 ms | 01:35 | 2.722 |
| 10 s start-up | 10,294 | 2,775 | 20,040 ms | 01:10 | 3.944 |
| check every 5 s and 10 s start-up | 12,554 | 515 | 10,861 ms | 00:45 | 4.500 |
| **floor of 6 instances** | **13,069** | **0** | **121 ms** | none needed | **6.500** |

A lower target asks for more instances, but they still take 60 seconds to arrive. A faster check makes the decision sooner but doesn't shorten the start-up. Of the single changes, a faster start-up helps most. Even with both, the first new instances arrive at 00:45, the queue still fills, and 515 orders are refused before capacity catches up. Only capacity that is already serving when the burst lands keeps every order: with a floor of 6, p99 stays at 121 ms. That costs instances: 6.5 on average over the run, against 2.666 in the incident. (In every row, one order was still in flight when the run ended.)

**What to take away**
- An autoscaler's reaction time is its measurement interval plus the time a new instance takes to serve. A burst shorter than that is never helped by it.
- Utilisation can't go above 100%, so a scaler that tracks it sees "busy" and can't see how far demand has gone beyond capacity. A big jump takes several rounds to catch up.
- For a burst you know about, such as a sale, a launch or a scheduled job, add the capacity before it starts and let the scaler handle the drift around it.
- Shorten start-up before you tune the target. The target sets how many instances the scaler asks for, not how soon they arrive.

</details>

## Try it

```bash
cargo run -q -p azmuth-hld-engine --example execute simulate < articles/2026-11-30-checkout-refused-the-sale/incident.json
```

In the Lab, build `users -> checkout api -> orders db`, then in Design review > Traffic choose a burst shape and use **Autoscale it** on `checkout api`. Change **Check every**, **Warm-up** and **Fewest copies**, and compare the refused counts.
