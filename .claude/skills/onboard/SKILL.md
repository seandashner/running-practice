---
name: onboard
description: First-run intake for Running Practice — collects the coaching inputs one question at a time (goal race or none, time budget, days, terrain, injury history, zone method, current fitness), then writes ATHLETE.md and a seed plan.yaml and proves the loop. Use on a fresh clone, when ATHLETE.md is missing, or when the athlete says "onboard me", "set me up", "start over".
---

Run the onboarding intake. The goal: end with a filled `ATHLETE.md` and a seed
`plan.yaml`, having explained each choice so the athlete understands their own
setup. `COACHING.md` is the coaching truth you'll apply afterward; this skill
just gathers the parameters it references by name.

**Data-optional.** It works cold from declared numbers. If the athlete already
has data (a synced Intervals.icu account, or even a screenshot), *offer* to
estimate fitness/zones from it — don't require it.

## 0. Orient

- If `ATHLETE.md` already exists, confirm before overwriting — offer to update
  specific parameters instead of starting over.
- Read `ATHLETE.template.md` for the slot structure you're filling.
- Tell the athlete this is ~6 short questions and they can answer "not sure" to
  any — you'll pick a sane default and note it as an estimate to firm up later.

## 1. Intake — one question at a time

Ask in this order. Explain each term in a sentence; accept "not sure". Use
AskUserQuestion where options are discrete.

1. **What are you training for?** A race + date, or "no race — just build a
   base." Lead with this. "No race" is a first-class answer (the practice is the
   point; the race is optional) → an open-ended rolling base.
2. **Weekly time budget** (hours) and **days per week** you can run. This is a
   life constraint, not a capacity test. (Running days clamp to 2–6 so ≥1 rest
   day always remains.)
3. **Terrain** — road, trail, mix, and where (hills/heat shape the read).
4. **Injury history** — past injuries, current niggles, and your **canary site**
   (the first place you tend to break down). This drives the safety rules.
5. **Zone method** — how to derive HR/effort zones. Recommend **MAF (180-formula)**
   if they're unsure (needs only age, no device math). Other options: **Karvonen**
   (needs max + resting HR), **%HRmax** (needs max HR), **LTHR-anchored** (needs a
   threshold HR). Don't push a doctrine — it's their choice.
6. **Current fitness** — recent typical weekly hours and longest recent run, and
   (optional) a recent race/time-trial for a Riegel prediction. If they have
   data, offer to estimate these instead: see step 2.
7. **Data-sharing choices (informed opt-in).** Walk through what, if anything,
   leaves their machine — and let them choose each knowingly. Don't assume any of
   it; declining is first-class and the product still works. Cover:
   - **Weather join** — annotates runs with dew point (the heat-stress metric the
     coaching read leans on). *Enabling it sends approximate coordinates + run
     dates to Open-Meteo, a free third-party API.* If they opt in, ask for a
     `lat,lon` (rounding is fine) and write `LOCATION=lat,lon` to `.env`. If they
     decline, the read judges conditions from what they report — say so plainly.
   - **Intervals.icu sync** (if they chose Tier 1) — reads their own account via a
     key that stays local. Name it so it's a conscious choice, not a default.
   - **The agent itself** — using Claude Code means runs/screenshots they share in
     chat go to the Anthropic API. Worth stating once so the whole picture is honest.
   Point them at the README `Privacy` section for the full enumeration.

## 2. Offer data-driven estimation (only if data exists)

- **Synced already?** If `data/activities/` has files, summarize recent volume,
  longest run, and typical easy HR from them, and offer those as the "current
  fitness" inputs instead of declared numbers.
- **Has an Intervals.icu account but hasn't synced?** Point them at `.env.example`
  → `.env`, then `npm run sync`, and come back.
- **Just a screenshot?** Have them paste it; read the visible fields and use them.
- **No data?** Fine — proceed from declared numbers. This is the honest cold path.

Estimated landmarks (max HR, LTHR, easy ceiling) are **working numbers**. Say so,
and note they'll firm up from real data (see the change-log convention below).

## 3. Derive zones and write the seed plan

1. Build a `plan-gen` inputs JSON from the answers (see `PlanInputs` in
   `src/types.ts`): `startDate` (the next Monday), `goalRace` (or null),
   `weeklyTimeCapHours`, `daysPerWeek`, `currentWeeklyHours`, `currentLongRunMin`,
   `recentEffort` (optional), and the `zones` block for their method.
2. Write it to a temp file and run:
   `npm run plan-gen -- --inputs <file>.json --out plan.yaml`
3. Read back `plan.yaml`. Walk the athlete through the shape — phases, the volume
   ramp, recovery weeks, taper, the easy ceiling the zone method produced — and
   tweak anything the generator can't model (a known travel week, a cautious
   ramp). The generator is the floor; you're the ceiling. Regenerate if inputs change.

## 4. Write ATHLETE.md

Copy `ATHLETE.template.md` → `ATHLETE.md` and fill every slot from the answers:
goal, zone method + the derived **easy ceiling** and any HR landmarks, **canary
site**, injury history, constraints (time cap, days, terrain, conditions), and any
tone override. Seed the **change log** with a dated entry recording that these are
onboarding estimates and which are working numbers to confirm.

Keep `ATHLETE.md` private — it's gitignored; never suggest committing it to a
public fork.

## 5. Prove the loop

Close by running one real read: if they have a run (synced or a screenshot), do a
quick `/post-run`-style read against the fresh `ATHLETE.md` so they see the
backstop work. If they have nothing yet, tell them exactly how their first
`/post-run` will go (sync or paste a screenshot → read → journal).

## 6. Wrap

Summarize what you wrote (`ATHLETE.md`, `plan.yaml`), the one or two estimates
flagged to confirm, and the next action (their first run + `/post-run`). Don't
commit `ATHLETE.md`; `plan.yaml` is theirs to keep locally too.
