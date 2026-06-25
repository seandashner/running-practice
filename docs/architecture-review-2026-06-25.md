Confirmed: source comments reference `ADR-0001/0003/0004/0005/0007` ("see ADR-0004 in the design notes / README") but no ADR files ship and README has no `adr/` content — so a forker following those pointers hits nothing. No `Wellness` interface in types.ts. djb2 hash (`h = 5381`) confirmed. All verifier corrections hold. Writing the report now.

---

# Running Practice — Architecture & Product Review

## 1. Executive summary

`running-practice` is a local-first, bring-your-own-key, agent-driven running-coaching companion: TypeScript run directly via `tsx`, no server, no build step, one runtime dependency (`yaml`). It is meant to be **forked and kept** — the distribution model is the clone, not a hosted service. The codebase is small (9 source files, 3 skill markdowns, 3 worked examples) and unusually disciplined: it reads like a spec the design record handed it and the code passed.

**Overall health: strong design, thin hardening.** The conceptual spine — one normalized `Activity` seam, a deterministic plan-gen *floor* with the LLM agent as an optional *ceiling*, and a two-layer public/private ruleset — is real, runs clean, and is enforced structurally rather than asserted. The weaknesses are all in the skin: no executable tests behind a green `npm test`, hand-rolled CLI plumbing with genuine duplication, and a data model that is mature for one source but not yet for the multi-source future it visibly reaches toward.

The 5 things that matter most:

1. **`npm test` is a false green.** `package.json:15` runs `tsx --test src/*.test.ts`; no `*.test.ts` files exist; `npm test` reports `# tests 0 # pass 0` and exits 0 (verified directly). The deterministic floor — whose entire safety claim is "a weak model can't corrupt the plan" — has **zero executable verification**. This is the single highest-leverage gap between the promised product and the realized one.
2. **The clean-room boundary is real and physical.** A word-boundary grep for personal/proprietary tokens (`sean`, `newton`, `magness`, `extramilest`, `pemi`, `swan`, `healthfit`) returns zero genuine hits; the lone match is `sue` inside an English word in `COACHING.md`. `ATHLETE.md` is gitignored (`.gitignore:6`); signature heuristics survive only as named generic slots ("canary site"). This is a real moat against the "just a repackaged proprietary plan" critique, and forkers can trust the split.
3. **The latent product is bigger than the marketing.** Stripped of coaching prose, what's built is a *personal running-data substrate*: one normalized record, swappable source adapters, an idempotent on-disk store, a living profile. Coaching is the first and best-developed app on it. The README under-names this.
4. **The design's rationale layer doesn't ship.** Source comments point forkers to ADRs (`types.ts:6` "see ADR-0004", `zones.ts:2` ADR-0001, `plan-gen.ts:1` ADR-0003, `weather.ts:1` ADR-0007) — but there is **no `adr/` directory in the public repo** and the README contains no ADR content (both verified). The ADRs live only in the private design record. A forker following the in-code pointers hits a dead end.
5. **Two data-model gaps cap the multi-source ambition:** there is no source-independent run identity (a run synced from Intervals and the same run pasted from a screenshot produce two files that never dedup), and wellness is a parallel **un-normalized** store bypassing the Activity seam entirely.

A note on a non-issue you may be tempted to fix: the `loadActivities` full-directory scan (`lib.ts:71`) is correct for running-log scale and should **not** be replaced with a database now.

---

## 2. What the architecture points to as a product

**The latent product is a normalized personal running-data store with coaching as its first app.** The center of gravity is `Activity` (`types.ts:18-57`): `date` is the only data field a user must supply (`type`/`source` are non-optional in the interface but defaulted in `add-activity.ts:30-31`), and every measured field is optional so the read degrades gracefully. A screenshot-sourced activity and an API-sourced one differ only in field presence. `sync.ts:43-61` (`toActivity`) is the single place that knows Intervals' raw field names; `add-activity.ts` and `gen-example-data.ts` write the same shape; the coaching read (`post-run/SKILL.md:40-46`) consumes only normalized fields. Sources genuinely are swappable adapters behind one seam. The `ActivitySource` enum already names `strava`/`apple`/`garmin` (`types.ts:9-15`) with no importers behind them — **the seam is cut for a data-unification product the docs treat as a could-do.**

**The deterministic floor genuinely owns plan quality.** `generatePlan()` (`plan-gen.ts:49`) is pure and self-contained — phase allocation, ramp ≤8% base / ≤10% build, recovery every 4th week, taper factors, long-run cap by distance (180/120/90 min), ≥1 rest day via a `RUN_DAY_PATTERN` clamp to [2,6]. There is no LLM call anywhere in `src/`. The skills build a `PlanInputs` JSON and shell out to the same CLI (`onboard/SKILL.md`). So "plan quality can't depend on model quality" is true by construction — the agent personalizes and explains but cannot author the skeleton. `npm run plan-gen -- --example marathon` emits a 21-week periodized YAML at exit 0, no model required. (Note the `--` separator; the design's quoted form omits it.)

**The progression thesis is encoded down to the data.** The three examples carry three different zone methods (MAF / Karvonen / LTHR) over the same easy-discipline spine, and `gen-example-data.ts` deterministically (seeded mulberry32, no `Math.random`) walks each plan emitting coherent synthetic activities. The examples *are* the argument that the base is the product.

**Tensions / what the architecture does NOT yet support:**

- **The open-core seam (ADR-0002) has no structural placeholder.** `deriveZones()` (`zones.ts:9-20`) is a closed switch over four hardcoded methods, and `generatePlan()` takes only `PlanInputs` with no strategy/policy injection point. A partner premium ruleset couldn't plug in without forking the functions. The two-layer ruleset gives a clean seam for swapping *coaching prose*; the deterministic *generator* is monolithic. The open-core path is a doc aspiration the code hasn't prepared for.
- **The product is strictly single-athlete-per-clone.** `lib.ts` `ROOT` is fixed; there's no athlete scoping; running an example "live" requires `cp examples/marathon/* .` (`examples/README.md:40-45`). This is correct for a personal local tool and consistent with SCOPE — but it means "forkable companion" is a personal tool, not a coach-with-many-clients tool. Worth naming as a hard boundary, not a gap to close.
- **The expressiveness ceiling is the generator, not data volume.** `plan-gen` encodes one weekly template (Mon/Tue/Thu/Sat/Sun, long run pinned Saturday, at most one Thursday quality day in build/peak). It structurally cannot represent the things a serious build needs: MP/threshold blocks, a mid-build tune-up race, a strength day (`RunKind` has no such member, `types.ts:136`), or surface bucketing. The design honestly scopes this as floor-vs-ceiling — but it means the agent must mutate `plan.yaml` outside the generator, so **the generator stops being the source of truth the moment a plan gets interesting**, and regenerating clobbers the agent's personalization. (One nuance: the walk-break long-run cue *is* emitted as prose at ≥150 min, `plan-gen.ts:281` — so that specific item is handled as text, just not as structure.)

---

## 3. Imports & scripting

**The good is the spine.** The module graph is small and acyclic: `types.ts` is a pure leaf imported by everyone and importing nothing; `lib.ts` is the cohesive I/O/env/HTTP/date/store hub consumed by the four data scripts; `zones.ts` and `riegel.ts` are pure leaf-math; `plan-gen.ts` composes types+zones+riegel; `gen-example-data.ts` sits on top. No cycles, no god-module. The TS/ESM config is modern and correct (`moduleResolution: Bundler`, `allowImportingTsExtensions`, `verbatimModuleSyntax`, `strict` + `noUncheckedIndexedAccess`); `tsc --noEmit` exits clean. stdout/stderr discipline and idempotency are correct where they matter — `plan-gen` writes YAML to stdout and status to stderr; `sync` is idempotent for the Intervals tier and preserves prior weather annotations on re-sync.

**The weak spots are all in the CLI/script layer**, and they read as hand-built one-off scripts that each grew their own plumbing:

1. **Empty test runner** (covered above) — the highest-priority item in this dimension too.
2. **Three of five scripts execute at import.** `weather.ts`, `add-activity.ts`, and `gen-example-data.ts` run unconditionally (verified: importing `weather.ts` prints its opt-in banner; the other two print Usage and call `process.exit`), while `sync.ts:142` and `plan-gen.ts:402` are properly guarded by `import.meta.url === ...`. This is the concrete reason the wired test harness can't yet import these modules to test their parse/validate/transform logic — importing them has side effects or kills the process.
3. **Duplicated helpers, one a latent bug.** `argValue` is byte-identical in `sync.ts:137` and `gen-example-data.ts:136`; duration formatting exists as `fmtDuration` (`lib.ts:122`) and `formatDuration` (`riegel.ts:33`); rounding exists as `round` (`sync.ts:63`) and `round5` (`plan-gen.ts:298`). The real trap: **`daysBetween` exists twice with divergent midnight anchoring** — `lib.ts:101-105` uses local `T12:00:00`, `plan-gen.ts:304-308` uses UTC `T12:00:00Z`. That's a DST-edge drift bug waiting to happen. (`add-activity.ts:38` also carries a third inline pace derivation.)
4. **Library functions call `process.exit(1)`.** `env()` (`lib.ts`) and the validation branches in `add-activity`/`weather`/`plan-gen` exit the process from inside reusable functions, coupling library code to process lifecycle and making them untestable.
5. **Unguarded `JSON.parse(...) as T`.** `add-activity.ts:24` and `plan-gen.ts:367` cast parsed JSON with no try/catch and no shape check — malformed input surfaces a raw stack instead of the friendly errors the scripts otherwise give.

One destructive side effect worth a guard: `npm run gen-example` `rmSync`s the committed example activity dir before regenerating (`gen-example-data.ts:54`). For a project whose examples are the teaching core, that deletes committed artifacts on a routine command.

**Ranked improvements:** (a) extract a shared `cli.ts` with one arg parser + one `runAsScript(meta, main)` guard, apply to all five scripts — this is the *unlock* for testability; (b) write the specs the test script already promises, starting with the pure cores; (c) de-duplicate the date/format helpers into `lib.ts`, killing the `daysBetween` divergence; (d) validate parsed JSON before casting; (e) make library functions throw and exit only at the CLI boundary.

A material intent-vs-realized gap this layer reveals: **there is no coaching-read/report script in `src/`.** The design implies one; the read is delegated entirely to the agent/skills. That's a legitimate architectural choice (it's what makes the agent the ceiling), but it means the "scripting" surface is smaller than the design suggests and none of the coaching logic is code-testable.

---

## 4. Storage & data model

Storage is the simplest thing that works for a local-first, no-server posture: one normalized `Activity` JSON file per run under `data/activities/`, keyed by `<date>-<id>.json`, plus month-bucketed wellness JSON. The gitignore boundary is clean — `.gitignore:6-12` excludes `/ATHLETE.md`, `/plan.yaml`, `/log/`, `/data/`, `/.env*` (allowlisting `.env.example`) — and the store helpers are base-path-parameterized so examples write to `examples/<name>/` while personal data writes to root. Weather is correctly opt-in (`weather.ts:26-33`, no `LOCATION` → no-op with a privacy explanation), stored in-place on the Activity, with a 07:00 fallback for screenshot dates.

**The Activity seam is genuinely load-bearing** — the read consumes only normalized fields, the decoupling is realized not nominal. But the model strains in three verified places:

1. **No source-independent run identity.** Three writers, three ID strategies: `sync.ts:104` keys by the bare Intervals numeric id; `add-activity.ts:44-49` keys by `{source}-{djb2(JSON.stringify(a))}`; `gen-example-data.ts` uses sequential `ex000`. The screenshot hash is computed over the **entire serialized activity** (`h = 5381`, confirmed), so it is *not stable under edits* — correcting a distance typo produces a different hash and a second file rather than an overwrite. And the same physical run from two tiers (Intervals sync + screenshot paste) lands as two differently-named files that `loadActivities` (`lib.ts:71-86`) returns both of — there is no dedup logic anywhere. The post-run skill's "unlogged runs since last journal heading" read would then count that run twice. The Intervals-only path is clean (stable numeric-id filename); the problem is strictly cross-tier and screenshot-edit.

2. **Wellness is an un-normalized parallel store.** `sync.ts:67-76` picks raw Intervals field names (`restingHR`, `hrv`, `sleepSecs`, `sleepScore`, `readiness`, `ctl`, `atl`, `rampRate`) and writes them month-bucketed with **no type in `types.ts`** (confirmed — there is no `Wellness` interface) and no normalization. The skills read those raw names directly (`post-run/SKILL.md` "Form (ctl − atl)"). So the "one normalized seam" principle covers activities only; a second wellness source would have no seam to map into.

3. **Implicit sync↔weather ordering.** `sync.ts:100-103` re-reads each file before writing solely to carry forward the weather block `weather.ts:81-82` wrote in place. Worth correcting the harsher framing: this is **not a data-loss race** under the normal sequential flow — sync explicitly reads-and-preserves existing weather (idempotent merge). The real cost is *coupling*: sync must know weather exists, and the two scripts overwrite the same file — an implicit ordering dependency that can bite a forker.

**The better seam:** add an `id`/`sourceId` to `Activity`, set deterministically from *stable* inputs (Intervals: numeric id; screenshot/manual: hash of `date + distanceKm + movingTimeSec`, **not** the whole JSON), and dedup same-id records at load, preferring the richer source. That one change kills both the edit-creates-duplicate bug and the cross-tier double-count. Then normalize wellness behind a typed `Wellness` seam the way activities are. Both are prerequisites for the Tier-2 history-unification ambition to be a realized capability rather than a gesture.

One honesty point for forkers: the on-disk contract (filename grammar, per-source id conventions, untyped wellness shape) lives only in code comments. The Tier-2 "normalize your own history into this store" promise depends on a forker reverse-engineering `sync.ts`. A short `STORAGE.md` would make the seam forkable as intended.

---

## 5. Scalability & long-term

The architecture is shaped around its own ambitions, and the right things are cheap: the `Activity` seam makes a new live source a new file with one `toActivity` mapping (no change to read, store, or types); the near-zero dependency surface (one runtime dep, no build step, Node ≥20) is exactly right for a thing meant to be cloned and kept for years; Open-Meteo's archive lag is bounded and self-limiting (recent runs go un-annotated and re-annotate idempotently — `weather.ts:11-13, 73-84`).

**What actually breaks at scale is not data volume — it's expressiveness and trust:**

- **The generator's structural ceiling widens as forkers get serious** (see §2). The "agent as ceiling" papers over a gap that grows the moment a plan needs MP/threshold structure or a tune-up race, and there's no marked seam in the plan schema for the agent's overrides, so regeneration clobbers them.
- **The zone-method set is closed.** Adding a fifth method means editing the union in `types.ts:64` AND a case in `zones.ts:9-20` — low-friction today, but a closed menu, not a registry a forker drops a module into. For the stated "zones are the user's choice, not a doctrine" ambition, a registry keyed by method name makes this a true plug-in seam.
- **The product's value is migrating from code into prose.** The real intelligence lives in `COACHING.md`'s 11 decision rules and the three skill files, which the agent reads every run. ADR-0006 designs both `COACHING.md` and `ATHLETE.md` to grow unbounded, with a dated change-log accreting *inside* `ATHLETE.md`. There's no mechanism keeping these from bloating (an `ATHLETE.md` with two years of parameter changes is one ever-growing file the agent must read in full), and the clean-room "references parameters by name, never value" invariant is a human review-time judgment the code can't guard. A bounded-head / append-only-tail convention for `ATHLETE.md`, defined now, is cheap; retrofitting after forkers have years of entries is not.

**Don't pre-build a database.** The full-scan store is correct until file counts cross an order of magnitude (only the history-unification scenario does that). The designated future move is a derived `data/index.json` rebuilt on sync, keeping per-file JSON as source of truth — flag it as a known lever, not a panic rewrite.

**Highest-leverage long-term investments:** (1) tests around the deterministic math so forkers can trust the floor; (2) turn the two seams forkers will actually reach for — a new data source and a new zone method — into first-class plug-in contracts rather than patterns to copy. Do these and it scales as a starter; skip them and forks diverge into unmaintainable one-offs the moment they outgrow the examples.

---

## 6. Prioritized recommendations

| # | Recommendation | Effort | Impact | Why now |
|---|---|---|---|---|
| 1 | **Ship tests for the deterministic floor** (`plan-gen` invariants: cap, ≥1 rest day, ramp ≤10%/wk, taper, long-run cap, recovery every 4th; `zones` per-method ceilings; `riegel` monotonicity). Golden-output snapshots on the 3 example plans. | Med | High | The floor's correctness *is* the product guarantee, and `npm test` is a false green (0 tests, exit 0) signaling false confidence to forkers. |
| 2 | **Extract a shared `cli.ts`** (one arg parser + one `runAsScript(meta, main)` guard) and apply the guard to all five scripts. | Low | High | Unlocks #1 — makes `weather`/`add-activity`/`gen-example-data` import-safe so their logic becomes testable; removes duplicated parsers. |
| 3 | **Give `Activity` a stable, source-independent `id` and dedup on it** (hash `date+distance+duration`, not whole JSON). | Low | High | Fixes the edit-creates-duplicate bug and the cross-tier double-count that corrupts the post-run "unlogged runs" read. |
| 4 | **De-duplicate date/format helpers into `lib.ts`**, killing the `daysBetween` local-vs-UTC divergence (`lib.ts:101` vs `plan-gen.ts:304`). | Low | Med | A latent DST-edge correctness bug, cheap to remove. |
| 5 | **Ship the ADRs (or a `DECISIONS.md`) in the public repo, or remove the in-code ADR pointers.** | Low | Med | Source comments cite ADR-0001/0003/0004/0005/0007 but no `adr/` dir or README content ships — forkers follow a dead pointer; the rationale layer the design prizes never reaches the consumer. |
| 6 | **Cut a strategy seam in `plan-gen`/`zones`** (a `ZoneStrategy` registry + a `PeriodizationProfile` arg) and add an agent-owned override section to the plan schema. | Med | Med | Makes ADR-0002's open-core path structural and stops regeneration clobbering agent personalization; cheap now, expensive to retrofit after forks exist. |
| 7 | **Normalize wellness behind a typed `Wellness` seam** in `types.ts` + `sync.ts`. | Med | Med | Extends the one-seam principle to the other half of the data model; prerequisite for multi-source history unification. |
| 8 | **Validate parsed JSON before casting** at `add-activity.ts:24` / `plan-gen.ts:367` (try/catch + minimal shape check, hand-rolled, no `zod`). | Low | Med | Replaces raw stack traces with friendly errors; keeps zero-dependency posture. |
| 9 | **Make library functions throw; exit only at the CLI boundary** (`env()`, validation branches). | Med | Med | Decouples library code from process lifecycle; prerequisite for testing env-dependent paths. |
| 10 | **Guard `npm run gen-example`'s `rmSync`** of committed example data, or make it print what it's deleting. | Low | Low | Destructive to the teaching core on a routine command. |
| 11 | **Write `STORAGE.md`** (filename grammar, Activity required/optional contract, wellness shape) and **add a one-paragraph "Data model" section** naming the substrate. | Low | Med | Makes the Tier-2 fork-and-unify seam forkable rather than reverse-engineered; names the latent product. |
| 12 | **Define a bounded-head / append-only-tail convention for `ATHLETE.md`** in the template. | Low | Med | Cheap now; expensive once forkers have years of change-log entries the agent must read in full. |

---

## 7. What NOT to do

Given the local-first, fork-to-distribute, no-server posture, these are over-engineering traps:

- **Don't add a database or an index now.** The full-directory scan (`lib.ts:71`) is *correct* at running-log scale (a few hundred to low thousands of files over years parses in milliseconds). A derived `index.json` is the right move only *if* history-unification actually ships — flag it, don't build it.
- **Don't add a validation framework (`zod` et al.).** The lean single-dependency posture is a genuine feature for a thing meant to be maintained by forkers indefinitely. A 10-line hand-rolled validator covers the two JSON-parse sites; a schema library trades that posture away for little gain.
- **Don't build multi-athlete scoping.** Single-athlete-per-clone is the correct shape for a personal local tool and is consistent with SCOPE. Name it as a boundary; don't engineer around it.
- **Don't try to make `plan-gen` express everything** (MP/threshold blocks, races, strength days, surface buckets). The floor is *deliberately* modest, and the agent-as-ceiling split is the product thesis. The right move is a clean *contract* between floor and ceiling (an override slot in the schema), not a richer generator that re-imports all the complexity the deterministic floor was meant to keep out.
- **Don't try to make the code enforce the clean-room invariant.** "References parameters by name, never value" is a human review property of one file (`COACHING.md`); a lint heuristic can *assist*, but treating it as a code-guaranteed property would be brittle theater. The two-file split already makes it a cheap one-file review.

The throughline: this codebase has earned its conceptual design and should spend its next effort *hardening the floor it already has* — tests, import-safety, a stable run identity, shipped rationale — not extending scope. The most valuable thing here is that the deterministic floor and the clean-room boundary are both real; the work is making them *provably* real to the strangers who will fork them.
