# Storage & data model

Everything is plain JSON on your local disk — no database, no server. This file
is the on-disk contract, so a fork can map a new data source into the store (the
Tier-2 "normalize your own history" path) without reverse-engineering the code.

## The boundary: personal vs. shipped

`.gitignore` keeps your data out of git. Personal data lives at the repo root and
is **never committed**:

```
/ATHLETE.md     your living profile
/plan.yaml      your generated plan
/data/          your activities + wellness
/log/           your journal + retros
/.env           your keys + opt-in location
```

The worked examples under `examples/<name>/` ship their own `data/`, `plan.yaml`,
and `ATHLETE.example.md` — those *are* committed (synthetic, the teaching core).
Every store function takes a base path, so examples write under `examples/<name>/`
while your data writes under the root.

## Activity

The one normalized record every source maps to (`src/types.ts` → `Activity`).

- **Required:** `date` (`YYYY-MM-DD`). That's the only field you must supply.
- **Identity:** `type` and `source` default if omitted. `id` and `sourceId` are
  set by the store — don't hand-set them.
- **Optional, measured:** `distanceKm`, `movingTimeSec`, `avgHr`, `maxHr`,
  `paceSecPerKm`, `gapSecPerKm`, `hrZoneTimesSec`, `load`, `cadenceSpm`,
  `startTimeLocal`, `weather`, `notes`. Fewer fields → the coaching read degrades
  gracefully. A screenshot is a sparse Activity; the API gives a full one.

### Files & identity

```
data/activities/<date>-<id>.json      one Activity per file
```

- **`id`** is a stable, *source-independent* hash of `date + distanceKm +
  movingTimeSec`. Two consequences by design:
  - The **same physical run** synced from Intervals and pasted from a screenshot
    produces the **same id**, so it dedups instead of double-counting.
    Editing a *non-identity* field (avgHr, notes) does **not** spawn a duplicate.
  - When `distanceKm`/`movingTimeSec` are absent (a sparse screenshot), the id
    falls back to a wider key (date + source + type + what's present) so two
    different runs the same day still get distinct ids.
- **`sourceId`** keeps the origin's own id (e.g. the Intervals numeric id) for
  traceability. It is *not* the dedup key.
- **Dedup on load:** `loadActivities()` / `loadActivityEntries()` collapse records
  that share an `id`, keeping the **richer** one (more populated fields; source
  rank `intervals > garmin > strava > apple > manual > screenshot` as tiebreak).
  A losing duplicate stays on disk but is hidden from reads — your data is never
  deleted silently.

### The weather block (opt-in)

`weather: { dewPointF, tempF, source }` is added by `src/weather.ts` only if you
enabled the weather join (a `LOCATION` in `.env`). It's written **in place** on
the Activity file; `sync` preserves it on re-sync.

## Wellness

Daily context (RHR, HRV, sleep, training-load state), normalized to one shape
(`src/types.ts` → `Wellness`) behind the same source seam:

```
data/wellness/<YYYY-MM>.json           { "<date>": Wellness, ... }
```

A second wellness source maps into `Wellness` rather than leaking its own field
names into the read. Load it with `loadWellness()`.

## Adding a data source (the Tier-2 seam)

1. Write a `toActivity(raw) → Activity` mapper for your source (model on
   `src/sync.ts`).
2. Call `saveActivity(activity, base?)` — it stamps the stable `id` and writes the
   file. Idempotent: re-importing the same run overwrites, never duplicates.
3. The coaching read, dedup, and weather join all work unchanged, because they
   only ever see normalized `Activity`.

## Scale note

The store loads by scanning `data/activities/`. That's correct at running-log
scale (hundreds–low-thousands of files over years parse in milliseconds). Only the
history-unification scenario (importing a decade of multi-source history) warrants
a derived `data/index.json` rebuilt on sync — keep per-file JSON as the source of
truth. Don't reach for a database before then.
