# Athlete Profile (template)

> Copy this to `ATHLETE.md` (gitignored) and fill it in — or let `/onboard` write
> it for you. This file holds *your* parameter values; `COACHING.md` holds the
> universal principles that reference them by name. Keep `ATHLETE.md` private: it
> is your data, and it never belongs in a public repo.
>
> Every `<…>` below is a named slot that `COACHING.md` refers to. Leave a slot
> as `unknown (estimate)` if you don't have it yet — the agent works cold from
> what's declared and will propose firming up estimates as data accrues.

## Who

- **Name / handle:** <your name>
- **Goal race:** <race + date, or "none — rolling base">
- **Why this build:** <one line — what you're actually training for>

## Zones

- **Zone method:** <maf | karvonen | pct_hrmax | lthr>
- **Max HR:** <bpm, or "estimate"> · **Resting HR:** <bpm, or "estimate">
- **Threshold (LTHR):** <bpm, if known — else "to confirm at a tune-up">
- **Easy ceiling:** <bpm> — *condition-dependent:* ~<cool> on cool mornings,
  ~<hot> in heat/humidity. The bulk of running stays under this.
- **Goal-race pace / effort:** <by effort or pace, if a race is set>

## Body & history

- **Canary site:** <your known first place to break down — calves, shins, etc.>
- **Injury history:** <past injuries, current niggles, anything load-relevant>
- **Strength / cross-training:** <what, how often, and the spacing rule you keep>

## Constraints

- **Weekly time cap:** <hours — the hard ceiling, life not capacity>
- **Days per week:** <n running days> · **Rest days:** <which / how many>
- **Terrain:** <road / trail / mix, and where>
- **Conditions:** <climate, the dew-point reality of your training season>

## Preferences

- **Tone override:** <leave blank for "honest and direct," or state your preference>
- **Data source:** <screenshot | intervals.icu | imported history>

---

## Change log

Dated, evidence-bearing entries. The agent proposes a parameter change with the
data behind it; you approve; it lands here. This is what keeps the profile honest
over time (see "Keeping the profile honest" in `COACHING.md`).

**Keep this file's *head* current and bounded; let its *tail* append.** The
sections above are the live truth — always edit them to the current values. Here,
**append** a new dated entry at the bottom for each confirmed change; never
rewrite history. When the log grows long (say past a year or ~15 entries), roll
the oldest entries into a one-line "**Before `<date>`:** …" summary at the top of
the log so the agent reads a bounded file, not an ever-growing transcript. The
current parameters never live only in the log — they live in the sections above.

- **<YYYY-MM-DD>** — Seeded from onboarding. Initial estimates above; all HR
  landmarks are working numbers until confirmed by real data.
<!-- Example of a later entry:
- **2026-03-14** — Easy ceiling 140 → 145. Six weeks of cool-morning runs (dew
  <50°F) held GAP at avg HR 143 with no decoupling; the old 140 was set humid.
  Cool-day ceiling raised; humid-day ceiling unchanged.
-->
