---
name: phase-retro
description: Block retrospective for Running Practice — review a completed block (a build stretch plus the recovery week that closes it) against COACHING.md + ATHLETE.md, synthesize the fitness/discipline/body/wellness trends, capture the athlete's subjective read, write a durable retro to log/retros/, commit. Use at the end of a block ("phase retro", "block retro", "do the retrospective", usually on/after a recovery week).
---

Run the block retrospective — the zoomed-out counterpart to `/post-run`:
synthesis across ~4 weeks, not one run. Read `COACHING.md` and `ATHLETE.md`
first; apply the decision rules and tone (honest assessment over reassurance,
real concerns flagged plainly, no false alarms, brevity within depth).

## 1. Sync

Tier 1: `npm run sync` to make sure the block's runs and wellness are current.
Tier 0: make sure the block's runs are all logged (run `/post-run` first if not).

## 2. Define the block

A block = the build weeks since the last recovery week through the recovery week
that just closed (normally 4: 3 build + 1 step-back). Recovery weeks are the ones
flagged `recovery: true` in `plan.yaml`. Confirm the boundaries before writing;
number retros by block order (block-1 = the first block).

If the closing recovery week isn't done yet (fewer logged runs than planned for
it), say so and ask whether to run the retro now or wait. Don't guess.

## 3. Gather (curated sources first)

- `plan.yaml` — planned vs actual for each week in the block: phase, hours, runs
  planned vs done.
- `log/journal.md` — every dated entry in the window: subjective feel, RPE,
  niggles (rule 2), life context. Keep the athlete's wording where it carries signal.
- `data/activities/` — the block's runs (GAP, HR, load).
- `data/wellness/` (Tier 1) — RHR / HRV / Form (ctl − atl) direction across the block.

## 4. The retrospective

Compare GAP **only within similar conditions and the same surface** — cross-
condition or cross-surface differences are weather/footing, not fitness
(COACHING.md). Cover:

1. **Execution** — weeks covered, planned vs actual volume and runs, adherence.
   Name misses plainly.
2. **Aerobic fitness** — the headline. Same-condition GAP at easy HR across the
   block vs earlier. Is the aerobic response real, flat, or noise? Say which.
3. **Easy discipline (rule 1)** — share of easy time under the easy ceiling, any
   gray-zone creep, whether easy ran genuinely easy. Upper-band on hot/long days
   is fine — say so rather than flag it.
4. **Body (rule 2)** — niggles in the block, dated + sided, how each resolved.
   Patterns (recurring, one-sided, the **canary site**, bone-area) get called out;
   bone-area gets maximum caution.
5. **Wellness** — RHR/HRV/Form direction. Mild-negative form during a build is
   correct (rule 6); sustained deep-negative or an adverse HRV/RHR trend gets
   flagged. Discount estimated-power-derived metrics (rules 6–7).
6. **Fueling / strength** — adherence vs the plan and time cap, if the journal
   carries it (rule 9: underfueling is the primary bone-stress path).
7. **Verdict + adjustments** — what worked, what to change next block. Specific
   and honest. If nothing needs changing, say that.
8. **Profile check** — is any `ATHLETE.md` parameter now contradicted by a block's
   worth of data (an easy ceiling, an LTHR)? If so, this is the moment to propose
   the change with its evidence (see step 6).

## 5. Ask the athlete

One round (AskUserQuestion), subjective and block-level:
1. How did the block feel overall — energy, legs, motivation across ~4 weeks?
2. Life load — sleep, stress, work, travel — anything that shaped training?
3. Anything to carry forward — a worry, a thing that worked, a constraint coming up?

## 6. Propose profile updates (COACHING.md)

If the block is real evidence a seeded estimate is off, surface the case with the
data, let the athlete decide, and on a yes write a dated entry to `ATHLETE.md`'s
change log. A block of data is exactly the kind of trend that justifies an
update — but still the athlete's call, never automatic.

## 7. Write the retro + commit

Write a durable artifact to `log/retros/block-N-wksAA-BB.md` (create `log/retros/`
if absent): a one-line verdict at top, the section-4 analysis, and the athlete's
section-5 answers in their wording.

Then `git add log plan.yaml data && git commit -m "phase-retro: block N (wksAA-BB)"`
(include `ATHLETE.md` only if a change landed **and** this is a private repo).
Mention the artifact path and the one or two things to watch next block.
