# The fix for slow orders took orders down

**Diagnosis #1** · 2026-11-29 · Resilience · medium · `timeouts / retries / queueing / tail latency`

Each diagnosis is a short incident built on a real Azmuth run. Read the symptom and the evidence, make your call, then open the answer. Every number below comes from the engine, and the request that produced it is in [`after.json`](after.json).

## 01 Symptom

Your orders page has a slow tail. The median is fine at 97 ms, but p99 is 521 ms, and that is what people complain about. Someone ships what looks like a sensible guard on the call from `api` to `orders db`: a **100 ms timeout with 2 retries**, so a slow call is cut off and tried again rather than left hanging.

Within a minute almost every order fails. The `api` dashboard still looks fine: 10% busy, a queue of one or two, and it answers every request it receives.

## 02 Constraints

- `users -> api -> orders db`, with one database server that takes 40 ms per call.
- Users arrive at random, on average one every 50 ms (about 20 per second). Nothing about the traffic changed.
- The database queue holds 1,000 calls. Beyond that, new calls are refused.
- The `api` service takes 5 ms and is nowhere near its limit.
- There is no circuit breaker, no retry budget and no load shedding in front of the database.

## 03 Evidence

Ten-second windows from the start of the change.

- → **Before the change:** the database receives about 200 calls per window, is 72–88% busy, and its queue peaks at 15.
- → **00:00–00:10:** the database receives **553** calls, while users sent only 193.
- → **00:10–00:20:** 591 calls. The database queue reaches 649.
- → **00:20–00:30:** the queue hits its 1,000 limit and the database starts refusing calls.
- → From then on, the database completes **exactly 250 calls per window**, every window, and is 100% busy.
- → Over two minutes, `api` records 3,983 timeouts and 2,936 retries. Of 2,424 user requests, **12 finish**.
- → No deploy reached the database, its service time didn't change, and traffic stayed flat.

**→ The question:** The database is doing as much work as it physically can. Why does almost none of it reach a user, and which single change brings orders back?

## 04 Your prediction

**A. Why did the database's load nearly triple?**
1. Users started sending more orders.
2. The timeout fires on ordinary queueing delay, and each retry adds a call while the first one is still running.
3. The database got slower per call.
4. `api` ran out of capacity and duplicated requests.

**B. Why does the database complete exactly 250 calls per window?**
1. A rate limit set to 25 per second.
2. That is its ceiling: 10,000 ms ÷ 40 ms per call.
3. Queue refusals cap it.
4. Coincidence of the random seed.

**C. Which single change brings orders back with no failures?**
1. Keep the 100 ms timeout and add a 200 ms backoff between retries.
2. Keep the 100 ms timeout and drop the retries.
3. Raise the timeout above the tail, to 700 ms, and keep the 2 retries.
4. Make the `api` service faster.

Write down why before you look.

<details>
<summary><strong>Reveal the diagnosis</strong></summary>

**A: 2. B: 2. C: 3.**

**The timeout was shorter than the wait.** At 80% busy, a single-server queue spends most of its tail waiting rather than working. Before the change, p95 was 312 ms and p99 was 521 ms, while the work itself was only 40 ms. A 100 ms timeout doesn't cut off broken calls. It cuts off ordinary ones that are waiting their turn.

**A timed-out call keeps running.** When `api` gives up, the database doesn't know. It still runs the abandoned call to completion, and the retry joins the back of the same queue. Each user request that times out becomes up to three calls on a server that was already 80% busy. Load went from about 200 to more than 550 per window, so the queue grows without limit until it hits 1,000.

**At saturation, every completion is wasted.** The database runs flat out at its ceiling of 250 per window (10,000 ms ÷ 40 ms). Almost everything it finishes was already abandoned by `api`, because it waited more than 100 ms in the queue first. This is goodput collapse: throughput is at its maximum and useful work is near zero.

**Why the other fixes don't work** (same seed, same traffic):

| Change | Finished | Failed | Database busy |
| --- | ---: | ---: | ---: |
| 100 ms timeout, 2 retries (the incident) | 12 | 2,412 | 100% |
| + 200 ms backoff | 42 | 2,378 | 100% |
| drop the retries | 1,303 | 1,121 | 81% |
| **700 ms timeout, 2 retries** | **2,423** | **0** | **81%** |
| no timeout (before) | 2,423 | 0 | 81% |

Backoff only delays the extra load, and the extra load is the problem. Dropping the retries stops the storm, but 46% of orders still fail on a healthy database. A timeout above the observed p99 fires on none of these calls and keeps the retries for a real failure.

**What to take away**
- Set a timeout from the measured tail of the call, not from the latency you would like.
- A retry is extra load on the part that is already struggling. Cap retries with a budget or a circuit breaker.
- Where the platform supports it, cancel abandoned work. Otherwise a timeout frees the caller and nothing else.
- "Busy at 100%" and "serving users" are different numbers. Watch completed journeys, not utilisation.

</details>

## Try it

```bash
cargo run -q -p azmuth-hld-engine --example execute simulate < articles/2026-11-29-retries-that-took-orders-down/after.json
```

In the Lab, build `users -> api -> orders db` and set the timeout and retries on the database wire in the Inspector. You can also run the **retry storm** drill in Design review > Failures.
