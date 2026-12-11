# ARENA X — Verification Loop & Agent Introspection Report (M3 / R2)

**Date:** 2026-12-10  
**Milestone:** M3 — Integrated Verification, ECC / Introspection (R2), Visual Review & Delivery Prep  
**Branch / Target:** `main` (local verification complete; delivery commit/push gated on M3 Gate PASS)

---

## 1. ECC Live Surface Mapping (`/ecc-guide`)

Inspected directly from the live repository surface (rather than assumed defaults):

- **Install Manifest (`.agents/ecc-install-state.json`)**:
  - `schemaVersion`: `"ecc.install.v1"`
  - `repoVersion`: `"2.2.3"` (`repoCommit`: `4adeee6732a12d1540f49a4d50a38ce8c97f9a53`)
  - `target`: `"antigravity-project"` (`legacyMode: true`, `hookConsent: "declined"`)
  - `selectedModules`: `rules-core`, `agents-core`, `commands-core`, `platform-configs`, `skill-unified-memory`, `workflow-quality`, `shared-script-utils`
- **Tracked ECC Surface (`git ls-files .agents/`)**: **311 files** across `.agents/agents/`, `.agents/rules/`, `.agents/skills/`, `.agents/workflows/`, and `.agents/scripts/`.
- **Script & CLI Availability Check**:
  - `.agents/scripts/` contains **5 memory-vault files only**: `memory-mcp.mjs`, `lib/memory-vault.js`, `lib/memory-vault-format.js`, `lib/missing-dependency.js`, `lib/path-safety.js`.
  - Standalone ECC repository CLIs referenced in `.agents/skills/ecc-guide/SKILL.md` and `.agents/workflows/quality-gate.md` (`scripts/ci/catalog.js`, `scripts/install-plan.js`, `scripts/hooks/quality-gate.js`, `scripts/harness-audit.js`, `npm run harness:audit`, `npm run lint`, `npm test`) are **not present** in this consumer project or `package.json`.
  - Consequently, R2 verification executes the installed Antigravity ECC playbooks directly (`verification-loop`, `agent-introspection-debugging`, `common-code-review.md`, `common-security.md`) mapped onto ARENA X's native build, TypeScript, Node test runner, Playwright, and acceptance scripts.
- **`ecc-memory` MCP Live Check**:
  - `memory_doctor({ scopes: ["project", "team", "user"] })`: returned expected guard error (`"The user memory scope is disabled for this MCP server."`).
  - `memory_doctor({ scopes: ["project", "team"] })`: succeeded (`schemaVersion: "ecc.memory.doctor.v1"`, `ok: true`, `memoryCount: 0`, `invalidFileCount: 0`, `duplicateIdCount: 0`).
  - `memory_save` (`scope: "project"`, `kind: "lesson"`): created `mem_20261209_2cc5af4a0d384478bb89` under `.ecc/memory/project/`. `.ecc/` was added to `.gitignore` so the local ECC memory vault stays untracked and `git status` remains clean.

---

## 2. Six-Phase `verification-loop` Report

### Phase 1: Build (`npm run build`)
- Command: `npm run build` (`tsc && vite build`)
- Result: **PASS** (exit `0`, `1622 modules transformed`, built in `5.41s`)
- Outputs:
  - `dist/index.html` — `0.84 kB` (`gzip: 0.47 kB`)
  - `dist/assets/index-sG3mj9kc.css` — `150.66 kB` (`gzip: 28.36 kB`)
  - `dist/assets/index-DphCTe5I.js` — `594.05 kB` (`gzip: 157.09 kB`)

### Phase 2: Type Check (`npx tsc --noEmit`)
- Command: `npx tsc --noEmit`
- Result: **PASS** (exit `0`, `0` TypeScript errors)

### Phase 3: Code Hygiene / Lint Equivalent (`common-code-review.md`)
`package.json` defines no `lint` script (`dev`, `build`, `preview`, `start:server`, `server`). Executed direct static hygiene scans across `src/`, `server/`, and `functions/`:

- **`debugger` statements**: **0** occurrences.
- **`console.log(` calls**: **4** total occurrences across `src/` & `server/`, **0** in any M1/M2/M3 modified file:
  1. `src/game/physics/PhysicsWorld.ts:46`: `console.log('Rapier 3D Physics initialized successfully');` *(unused legacy 3D physics class; 0 imports across `src/`, `server/`, `tests/`)*
  2. `server/index.ts:168-170`: 3 intentional Node CLI server startup banner logs (`listening on port`, `Health check`, `Public rooms`).
- **Source File Size Check (`> 800`-line soft ceiling per `common-code-review.md`)**:
  - **12 TypeScript files** and **4 CSS stylesheets** exceed 800 lines, retained with **deliberate exception rationale** during this polish & verification pass so combat physics, frame data, rendering pipelines, and HUD selectors remain intact without destabilizing regressions:
    - `src/game/2d/AnimeFighter2D.ts` (`1883`), `src/game/2d/ShadowSilhouetteRenderer2D.ts` (`1671`), `src/game/animation/AnimationConfig.ts` (`1474`), `src/game/core/SoundManager.ts` (`1381`), `src/game/stages/Stage2D.ts` (`1300`), `src/game/core/GameEngine.ts` (`1215`), `src/components/OnlineMultiplayerMenu.tsx` (`1177`), `src/game/characters/FighterAnimationClips.ts` (`1092`), `src/game/combat/CombatEngine.ts` (`920`), `src/pages/MainMenu.tsx` (`919`), `server/rooms/ArenaFightRoom.ts` (`826`), `src/game/2d/VFXManager2D.ts` (`805`).
    - `src/styles/index.css` (`4635`), `src/styles/brutalist-tactical-hud.css` (`1843`), `src/styles/online.css` (`1477`), `src/styles/tournament.css` (`917`).
  - *Post-release split candidates*: decompose `ShadowSilhouetteRenderer2D.ts` (headgear/weapon/limb painters), `OnlineMultiplayerMenu.tsx` (view subcomponents), and `index.css` (menu vs modal stylesheets).

### Phase 4: Test Suite & Integrated E2E
1. **Combat Mechanics Unit Suite**:
   - Command: `npx --yes tsx --test tests/combat_mechanics.test.ts`
   - Result: **PASS** — `32/32` tests passed across `7` suites (`0` failed, `264.6ms`).
2. **Overhaul Acceptance Suite (Fresh `dist/` via `vite preview`)**:
   - Command: `node scripts/test_overhaul_acceptance.cjs --out "<temp_dir>"`
   - Result: **PASS** — `ALL_OVERHAUL_ACCEPTANCE_CHECKS_PASSED` (desktop `1280x720` combat/defense/throw/AI telemetry `{"maxComboSeen":2,"hitReactionsSeen":["COUNTER_STAGGER","BODY_GUT"],"aiPersonalitiesTested":["AGGRESSIVE","DEFENSIVE","TECHNICAL","BALANCED","EXPERT"]}` + mobile `844x390` touch controls, `0` console/page errors).
3. **Playwright E2E Specs (Vite `:3000` + `server/index.ts` `:2567`, default `playwright.config.ts` `fullyParallel: false`, `workers: 1`)**:
   - Command: `npx playwright test tests/phase7-environments.spec.ts tests/phase9-progression.spec.ts tests/phase8-audio-system.spec.ts tests/phase6-online-multiplayer.spec.ts tests/roster-16-fighters.spec.ts --reporter=list`
   - Result: **PASS** — `30/30` tests passed (`0` failed, exit `0`, `test-results/.last-run.json` `"status":"passed"`) across `Desktop Chrome` (`1280x720`) and `Mobile Landscape` (`915x412`) in `1.7m` with zero extra `--workers` CLI flags.
4. **Full-Window 20-Screen Headless Sweep (`vite preview` + `:2567`, zero `src/`/`server/` changes since)**:
   - Covered Desktop (`1280x720`) Main Menu (`scrollWidth === 1280`, `0` truncated `.menu-btn` labels), Settings Modal, Character Select (unlocked `Blaze` + locked `Phantom`), Stage Select (`7` stages), Player Profile (`OVERVIEW`, `FIGHTERS`, `COSMETICS`), live `:2567` Multiplayer (`ONLINE_MENU`, `PUBLIC_ROOMS`, `CREATE_ROOM`, 2-player joined `LOBBY`), Tournament Gate, Active Match (`SHADOW_SUNSET` idle, combat VFX/hit-flash/slash-arc/callouts, Pause Modal, Match Over), Roster/Stage spot-check (`RONIN` vs `ECLIPSE` on `NEON_CITY`), and Mobile (`844x390`) Main Menu + `.menu-btn.play-btn` tap -> active match with 8 touch buttons.
   - Result: **PASS** — `ALL_20_M3_SCREENSHOTS_CAPTURED_ZERO_ERRORS` (`0` `pageerror`, `0` `console.error`, `0` `requestfailed`).
   - Isolated Tournament `.t-btn-join` offline recovery check (when Cloudflare `/api/tournament/` Worker is absent): cleanly recovered to `.t-error-alert` (`"Tournament connection failed. Check your network and try again."`).

### Phase 5: Security Scan (`common-security.md`)
- **Hardcoded Secrets / Tokens (`sk-`, `api_key`, `secret_key`, `AIza`, `Bearer `)** across `src/`, `server/`, `functions/`: **0** matches.
- **Dangerous Sinks (`dangerouslySetInnerHTML`, `.innerHTML =`, `eval(`, `new Function(`, `child_process`)** across `src/`, `server/`, `functions/`: **0** matches.
- **Informational Observations (non-blocking)**:
  - `server/index.ts:15` uses `Access-Control-Allow-Origin: *` for public `/health` and `/api/rooms` endpoints (no cookies/credentials).
  - `src/components/CharacterSelectModal.tsx:135` calls `alert(res.message)` on insufficient-coin unlock attempt (safe native dialog; candidate for inline toast in future polish).

### Phase 6: Diff & Scope Review
- Reverted ad-hoc brain path change in `scripts/capture_shadowfight_sunset_hud.cjs`.
- Deleted `45` unreferenced scratch `.py`/`.cjs` probes, dead `src/game/3d/` prototypes, and unused `public/assets/models/Kai_Fighter.glb` after confirming zero codebase references.
- Added `tools/` (preserving local 1.07 GB Blender install) and `.ecc/` to `.gitignore`.
- Added `"ws": "^8.23.1"` to `package.json` / `package-lock.json` so `npm run server` / `npx tsx server/index.ts` runs natively.
- Parameterized `scripts/test_overhaul_acceptance.cjs` (`--out` / `ARTIFACT_DIR` / `os.tmpdir()`) and removed hardcoded personal brain paths from `tests/phase8-audio-system.spec.ts` and `tests/phase9-progression.spec.ts`.
- Updated `playwright.config.ts` (`fullyParallel: false`, `workers: 1`) so cross-project Playwright specs execute sequentially against the single shared `:2567` multiplayer server with zero race conditions.

```text
VERIFICATION REPORT
==================

Build:     PASS (tsc && vite build, 5.41s, 0 errors)
Types:     PASS (npx tsc --noEmit, 0 errors)
Lint:      PASS (0 debugger, 0 M1/M2 console.log, 16 >800-line deliberate exceptions documented)
Tests:     PASS (32/32 unit, acceptance PASS, 30/30 Playwright in 1.7m under default config, 20-screen sweep 0 errors)
Security:  PASS (0 hardcoded secrets, 0 dangerous DOM/eval sinks)
Diff:      PASS (clean scoped diff; playwright.config.ts workers: 1; 45 scratch/dead-3D files removed; tools/ & .ecc/ gitignored)

Overall:   READY for PR / M3 Gate Review
Target:    NOT APPLICABLE (local verification complete; origin/main push gated on Phase 2)
Next permitted step: Independent visual review & forensic audit -> M3 Gate PASS -> git commit & push to origin/main
```

---

## 3. Agent Introspection Debugging Four-Phase Loop (`/agent-introspection-debugging`)

### Case 1 — Workspace Surface Drift, Hardcoded Brain Paths, Missing `ws` Dep & `phase7` Ground Flake

#### Phase 1: Failure Capture
- **Session / task**: M3 Integrated Verification & Git Triage Prep (`teamwork_worker_m3_r1`)
- **Goal in progress**: Make all test suites portable, boot `:2567` multiplayer natively, run Playwright specs cleanly, and leave a clean git working tree.
- **Errors observed**:
  1. `npx tsx server/index.ts` failed with `ERR_MODULE_NOT_FOUND: Cannot find package 'ws'` (dropped when `colyseus` was removed in `dd5c102`; Node ESM ignores `NODE_PATH`).
  2. `scripts/test_overhaul_acceptance.cjs:8`, `tests/phase9-progression.spec.ts:151`, and `tests/phase8-audio-system.spec.ts:208` hardcoded personal brain folder paths (`676168eb-...`, `84a7bae4-...`).
  3. `tests/phase9-progression.spec.ts:199` failed/would fail on stale `text=LOCKED COMBATANT` after M2 changed `.lock-banner-title` to `LOCKED`; `tests/phase7-environments.spec.ts:50` checked `toHaveCount(6)` instead of `7` (`SHADOW_SUNSET`).
  4. Re-running `tests/phase7-environments.spec.ts` after updating to 7 stages failed at line 121 (`Expected: 560, Received: 555` on Desktop and `547.497042` on Mobile) because active P2 AI walked over during the 7-stage loop and launched P1 (`jumpOffsetY = -5`).
  5. Working tree held `6,066` untracked files (`5,995` inside `1.07 GB` `tools/`, `45` unreferenced scratch/dead-3D files).

#### Phase 2: Root-Cause Diagnosis
- **Classification**: Environment/state drift + stale test assumptions.
- **Root causes**: Prior exploratory 3D/Blender experiments left `tools/` and scratch `.py`/`.cjs` probes untracked; `dd5c102` removed `colyseus` without adding `ws` directly to `package.json`; `phase7-environments.spec.ts` asserted `p1Y === 560` without disabling `isP2AI`, creating a race once the loop duration crossed AI engagement time.

#### Phase 3: Contained Recovery
- **Diagnosis chosen**: Declare `ws` explicitly, parameterize/relocate test output paths, align Playwright assertions with M1/M2 contracts, disable P2 AI during `phase7` static stage inspection, grep-verify then delete the 45 dead files, revert `capture_shadowfight_sunset_hud.cjs`, and `.gitignore` `tools/` + `.ecc/`.
- **Why safe**: Zero edits to production `src/` combat/HUD logic; `.gitignore` preserves local Blender tooling on disk; every deleted file was verified unreferenced via `Select-String`.
- **Evidence**: `npx tsc --noEmit` (0), `npm run build` (0), `32/32` unit tests, `ALL_OVERHAUL_ACCEPTANCE_CHECKS_PASSED`, `30/30` Playwright specs passing, `20/20` screenshots with `0` console/page errors.

#### Phase 4: Agent Self-Debug Report
- **Session / task**: `teamwork_worker_m3_r1`
- **Failure**: Missing `ws` ESM dependency, hardcoded brain output paths, `phase7` AI interference flake, 6,066 untracked drift files.
- **Root cause**: Dependency omission in `dd5c102`, unparameterized test paths, active AI during static arena test, uncommitted exploratory artifacts.
- **Recovery action**: `npm install ws`, `resolveArtifactDir()` in `test_overhaul_acceptance.cjs`, `engine.setP2AI(false)` in `phase7-environments.spec.ts`, updated `phase8`/`phase9` specs, 45-file cleanup, `.gitignore` update.
- **Result**: `success`
- **Token / time burn risk**: Low (caught in single empirical pass).
- **Preventive change to encode later**: Always run `git status -uall` and `npx tsx server/index.ts` during smoke checks; never hardcode session-specific brain paths in repo scripts; disable autonomous AI whenever a test asserts static ground coordinates.

---

### Case 2 — M1 Cross-Layer Visual & Combat Branch Defects

#### Phase 1: Failure Capture
- **Session / task**: M1 In-Match Visuals, Silhouette Overhaul & Combat VFX (`sub_orch_m1`)
- **Goal in progress**: Deliver authentic *Shadow Fight 2* sunset atmosphere, mature obsidian martial silhouettes, crisp hit VFX, and accurate HUD/combat feedback.
- **Errors / visual defects captured**:
  1. `Renderer2D.ts` applied `ctx.filter` dimming across `SHADOW_SUNSET`, while `Stage2D.ts` stretched `2600`-wide art against a `3200` coordinate assumption and placed a foreground sakura branch across the P2 HUD zone.
  2. `VFXManager2D.ts` clipped screen-space flashes/vignettes past `x = 2000` and left `afterImages` unrendered.
  3. Initial `ShadowSilhouetteRenderer2D.ts` rendered geometric stickmen with `5.5px` neon outlines (`shadowBlur 14`), glowing rectangle visors, and ball fists/heads (flagged by user feedback: `"fighter silhouette are not good looks childish"`).
  4. `GameEngine.ts:742` guarded `GUARD BREAK!` behind `if (res.isBlocked && !res.isGuardBreak)` / shadowed condition, making the `GUARD BREAK!` callout unreachable.

#### Phase 2: Root-Cause Diagnosis
- **Classification**: Logic error (`GameEngine.ts:742` boolean shadow) + coordinate-space mismatch (`VFXManager2D.ts`, `Stage2D.ts`) + visual styling mismatch (`ShadowSilhouetteRenderer2D.ts`).

#### Phase 3: Contained Recovery
- Removed `ctx.filter` dimming on `SHADOW_SUNSET`, corrected stage aspect ratio and moved foreground foliage clear of HUD, converted `VFXManager2D` flashes/vignettes to screen coordinates and rendered `afterImages` + bright directional sparks, rebuilt `ShadowSilhouetteRenderer2D.ts` / `ShadowPoseCatalog.ts` with matte obsidian `#050508` + razor-thin `1–1.5px` directional rim + `#12151f` interior folds + anatomical cranium/jaw/headgear/hakama/katana silhouettes, and fixed `GameEngine.ts:742` to `if (res.isBlocked || res.isGuardBreak)` so `GUARD BREAK!` fires reliably.

#### Phase 4: Agent Self-Debug Report
- **Session / task**: M1 (`sub_orch_m1`) -> verified end-to-end in M3
- **Failure**: Sunset washout, clipped screen flashes, stickman silhouettes, unreachable `GUARD BREAK!` branch.
- **Root cause**: World-space vs screen-space transform mixup, neon prototype strokes, inverted boolean guard.
- **Recovery action**: Screen-space VFX separation, full anatomical obsidian silhouette renderer, fixed `res.isBlocked || res.isGuardBreak` condition.
- **Result**: `success` (verified visually in M3 screenshots `14`, `15`, `18`, `20` and `32/32` unit tests).
- **Preventive change to encode later**: Keep screen-space overlays strictly outside world camera transforms; enforce visual review against *Shadow Fight 2* obsidian silhouette criteria before sign-off.

---

### Case 3 — M2 CSS Collisions, Modal Clipping, Offline WS Hang & Mobile Tap Interception

#### Phase 1: Failure Capture
- **Session / task**: M2 Out-of-Match UI & Lobby Polish (`sub_orch_m2`) + M1->M2 Integration
- **Goal in progress**: Ensure zero text truncation, zero CSS collisions, clean offline handling, and responsive mobile menu navigation at `844x390`.
- **Errors captured**:
  1. Unscoped `.player-tag-pill` and `.toggle-btn` rules in `index.css` / `online.css` collided across Settings toggles and Online header, causing >1280px overflow and `.menu-nav-deck` label truncation.
  2. `CharacterSelectModal` clipped locked fighter vertical cards and overlapped lock icons on `Phantom`.
  3. `TournamentLobby` hung indefinitely in connecting state when Cloudflare `/api/tournament/` Worker was absent.
  4. On `844x390` mobile landscape, `.menu-top-bar` overlapped `.menu-btn.play-btn` and intercepted `page.tap('.menu-btn.play-btn')` during M1->M2 integration.

#### Phase 2: Root-Cause Diagnosis
- **Classification**: CSS cascade collision + missing responsive media query + missing WebSocket connect timeout.

#### Phase 3: Contained Recovery
- Scoped `.player-tag-pill` and `.toggle-btn` selectors, widened `.menu-nav-deck`, redesigned `.char-select-lock-banner`, added `2500ms` connection timeout recovery (`isConnecting=false`, `.t-error-alert`) in `TournamentLobby.tsx`, and added `@media (max-width: 960px), (max-height: 520px)` in `src/styles/index.css:1217-1315` so `.menu-top-bar` clears `.menu-btn.play-btn`.

#### Phase 4: Agent Self-Debug Report
- **Session / task**: M2 (`sub_orch_m2`) -> verified end-to-end in M3
- **Failure**: Global CSS leakage, locked modal clipping, infinite WS spinner, mobile tap interception.
- **Root cause**: Unscoped shared class names and missing landscape-height media breakpoint.
- **Recovery action**: Component-scoped CSS, `connectTimeoutRef` `2500ms` fallback, mobile landscape flex layout breakpoint.
- **Result**: `success` (verified in M3 screenshots `01`–`13`, `19`, `20`, `ALL_OVERHAUL_ACCEPTANCE_CHECKS_PASSED`, and isolated Tournament offline recovery probe).
- **Preventive change to encode later**: Scope all new UI utility classes by feature prefix and always test both `1280x720` desktop and `844x390` landscape touch tap targets after menu CSS changes.

---

### Case 4 — Playwright Default `workers: 2` Quick-Match Race Against Shared `:2567` Server

#### Phase 1: Failure Capture
- **Session / task**: M3 Independent Review (`teamwork_reviewer_m3_r1_2`) -> M3 Iteration 2 Recovery (`teamwork_worker_m3_r2`)
- **Goal in progress**: Execute the exact documented 5-spec Playwright command (`npx playwright test tests/phase7-environments.spec.ts tests/phase9-progression.spec.ts tests/phase8-audio-system.spec.ts tests/phase6-online-multiplayer.spec.ts tests/roster-16-fighters.spec.ts --reporter=list`) against `:3000` + `:2567` deterministically with zero extra CLI flags.
- **Error observed**:
  - Under `playwright.config.ts:6` (`workers: 2`), the suite exited `1` (`29 passed`, `1 failed`):
    - `[Desktop Chrome] › tests\phase6-online-multiplayer.spec.ts:233:3 › Quick Matchmaking Pairs Two Waiting Challengers Automatically` failed at line `269`: `expect(page2.locator('.multiplayer-lobby-view')).toBeVisible({ timeout: 15000 })` (`Error: element(s) not found`).
    - `page1` transitioned into `.multiplayer-lobby-view`, while `page2` remained stuck on `SEARCHING FOR OPPONENT` (`CONNECTED`) as `[Mobile Landscape]` executed the same `Quick Matchmaking` spec concurrently in worker 2.
- **Environment assumptions verified**: Re-running with `--workers=1` passed `6/6` on `phase6-online-multiplayer.spec.ts` and `30/30` across all 5 specs (`PW_ALL_W1_EXIT=0`).

#### Phase 2: Root-Cause Diagnosis
- **Classification**: Environment/concurrency state race (deterministic under parallel cross-project execution).
- **Root cause**: `playwright.config.ts:6` configured `workers: 2`, running `Desktop Chrome` and `Mobile Landscape` simultaneously against the single `:2567` `server/RoomManager.ts:54-71` singleton `quickMatch()` queue. When both projects entered quick-match concurrently, one project's client matched into the other project's waiting `PUBLIC` room, stranding `Desktop Chrome` `page2` in `"SEARCHING FOR OPPONENT"`.

#### Phase 3: Contained Recovery
- **Diagnosis chosen**: Serialize Playwright execution at the config level so projects/specs sharing `:2567` server state never race.
- **Smallest action taken**: Updated `playwright.config.ts:6-7` to set `fullyParallel: false` and `workers: 1`.
- **Why safe**: Zero edits to production `src/` or `server/` code; preserves all 30 tests across both `Desktop Chrome` and `Mobile Landscape` while ensuring deterministic sequential access to the shared `:2567` `RoomManager`.
- **Evidence**: Re-ran the exact default command (`npx playwright test tests/phase7-environments.spec.ts tests/phase9-progression.spec.ts tests/phase8-audio-system.spec.ts tests/phase6-online-multiplayer.spec.ts tests/roster-16-fighters.spec.ts --reporter=list`, zero `--workers` flags) -> `Running 30 tests using 1 worker`, `30 passed (1.7m)`, exit `0`, `test-results/.last-run.json` `"status":"passed"`.

#### Phase 4: Agent Self-Debug Report
- **Session / task**: `teamwork_worker_m3_r2`
- **Failure**: `[Desktop Chrome]` `phase6-online-multiplayer.spec.ts:269` Quick Matchmaking failed (`29/30`, exit `1`) under default `playwright.config.ts` (`workers: 2`).
- **Root cause**: Parallel cross-project execution (`Desktop Chrome` + `Mobile Landscape`) racing for the same shared `:2567` `RoomManager.quickMatch()` queue.
- **Recovery action**: Set `fullyParallel: false` and `workers: 1` in `playwright.config.ts` and documented the diagnosis in `docs/VERIFICATION_AND_INTROSPECTION.md`.
- **Result**: `success`
- **Token / time burn risk**: Low (resolved in one targeted config change + single full verification pass).
- **Follow-up needed**: None for M3 gate; optional post-M3 enhancement would tag/isolate matchmaking queues per test session if parallel workers are ever desired.
- **Preventive change to encode later**: Keep `workers: 1` (and `fullyParallel: false`) whenever Playwright specs mutate shared local server/matchmaking singletons without per-test tenant isolation.
