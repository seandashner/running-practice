---
name: post-run
description: Post-run workflow for Running Practice — get the run in (Intervals.icu sync or a pasted screenshot), give the coaching read against COACHING.md + ATHLETE.md, ask how it went, append to the journal, commit. Logs today's run and backfills any unlogged runs since the last journal entry. Use after a run or to catch up ("post run", "log my run", "just finished", "catch up my runs", "how was my run").
---

Run the post-run loop. It logs today's run and **backfills every unlogged run
since the last journal entry**. Read `COACHING.md` and `ATHLETE.md` first — they
are the coaching truth; apply the decision rules and the tone (default honest,
brief, no false alarms; honor any tone override in `ATHLETE.md`).

The common case is one new run — then this is a single-run read. Only fan out to
the catch-up path when there's more than one unlogged run.

## 1. Get the run in (whichever data tier the athlete uses)

- **Tier 1 — Intervals.icu:** `npm run sync` (pulls + normalizes recent
  activities and wellness), then `npm run weather` (no-op unless the athlete
  opted into the weather join — annotates runs with dew point if so).
- **Tier 0 — screenshot:** ask them to paste the run screenshot; read the visible
  fields via vision and persist each with
  `npm run add-activity -- --json '{"date":"YYYY-MM-DD","type":"run","source":"screenshot",…}'`.
  Capture whatever's visible — the read degrades gracefully.
- **Manual:** same `add-activity` path with `"source":"manual"`.

## 2. Find the unlogged runs

- Last logged date = the latest `## YYYY-MM-DD` heading in `log/journal.md`.
- Unlogged runs = every `Activity` in `data/activities/` whose `type` is a run
  (`run` / `long run` / `workout`), dated **after** that heading through today,
  chronological. Ignore non-runs for the read (they still count as load context).
- If there are none, say so and stop — don't invent a read. (Tier 1: the sync may
  not have the run yet; suggest re-syncing. Tier 0: prompt for the screenshot.)
- Say up front how many runs you're processing and their dates.

## 3. The read

For **each** unlogged run, read from the `Activity` (don't re-derive what's
present):

- Distance, moving time, avg/max HR, load. Pace and **GAP** (`gapSecPerKm`) — GAP
  is the fitness-trend metric.
- HR discipline: if `hrZoneTimesSec` is present, compute the share at/under the
  athlete's **easy ceiling** (from `ATHLETE.md`). If it's absent (a screenshot),
  judge by avg HR vs the ceiling.
- Cadence if present. Wellness context (`data/wellness/…`) for that date if
  Tier 1: RHR, HRV, readiness, Form (ctl − atl).

Then the coaching read against `COACHING.md` + `ATHLETE.md`:

- **Plan context:** which week/phase from `plan.yaml`, recovery week or not, run
  N of M planned that week.
- **Easy discipline (rule 1):** flag meaningful time above the day's easy ceiling
  on an easy day; remember the ceiling is **condition-dependent** — a few beats
  high in heat is weather, not indiscipline. Don't false-alarm.
- **GAP trend (like-to-like):** compare GAP only across similar conditions and the
  **same surface** (trail is its own bucket). Use `weather.dewPointF` for the
  conditions metric when present (weather opt-in); otherwise judge from what the
  athlete reports. A same-HR slowdown on a humid day is weather, not lost fitness.
  Long-to-long, not long-to-short.
- **Anything real** — load spike, HR drift, cadence shift — only if it's actually
  there.

**Single run:** full read. **Catch-up batch (>1):** a tight read per run
(objective line + one-line verdict), then a short **trend across the window** —
HR discipline holding, GAP trending in-condition, load ramp sane, any standout.

## 4. Ask how it went

One round (AskUserQuestion), tuned to batch size.

**Single run:**
1. RPE (1–10)?
2. How did the body feel — any niggles?
3. Anything for the log — sleep, stress, fueling, life context?

**Catch-up batch (>1):** niggle-first, batched, default to "all clear":
1. Any pain/niggle on ANY of these runs? If yes: which run (date), exact location
   + side. (Safety question — ask first.)
2. Did any run feel notably harder/easier, or roughly what RPE band?
3. Anything for the log across these days?

**Niggle protocol (rule 2):** note it dated + sided, tied to its run. Give the
athlete's **canary site** and any bone-area signal maximum caution. For a niggle
on a run from a couple days ago that they've run clean since, it likely
self-resolved — say so and log it closed; for today/yesterday, give the forward
protocol (protect next rest day, check cold next morning, next run resolves or
escalates).

## 5. Journal

Append to `log/journal.md` (append-only, chronological), one `## YYYY-MM-DD`
heading per run date (reuse a date's heading if present):

- One objective line per run: distance, time, avg HR, GAP, load, % at/under easy
  ceiling.
- Their answers: RPE, feel, niggles (dated + sided), context — keep their wording
  where it carries signal.

## 6. Propose a profile update if the evidence is real (COACHING.md)

If this run (or the batch) is real evidence that a seeded estimate is off — an
easy ceiling that keeps running low/high in steady conditions, an LTHR firming up
at a tune-up — **surface the case with the evidence and ask** whether to update
`ATHLETE.md`. On a yes, write the change as a dated change-log entry inside
`ATHLETE.md`. Never auto-update; one good run is rarely enough — look for a trend.

## 7. Commit

- **Single run:** `git add data log && git commit -m "post-run: YYYY-MM-DD"`.
- **Catch-up batch:** `git add data log && git commit -m "post-run: catch-up YYYY-MM-DD..YYYY-MM-DD (N runs)"`.
- If a confirmed profile change landed, include `ATHLETE.md` — **but only in a
  private repo.** Never stage `ATHLETE.md` in a public fork.
