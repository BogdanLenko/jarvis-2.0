---
name: jarvis-lab
description: Create, edit, verify, and organize projects, custom 3D physics simulations (*.scene with engine="custom"), interactive plots (*.plot), board cards (board.json), and study items (study.json) inside the Interactive Scientific Workspace.
---

# Scientific Workspace Lab Skill

All workspace projects live under `<workspacesDir>/hub/projects/<slug>/` (`project.json`, `<name>.scene/`, `<name>.plot`, `data/*.csv`, `notes/*.md`, `sources/*.pdf`, `output/*.png|*.mp4`).

> **Universal Photo → Passport → Confirm → Verify (2D, 3D, AND Electronics):**
> Whenever building a **3D simulation**, **2D simulation**, or **electrical circuit** from a photo/sketch/diagram, **NEVER write code immediately.**
> 1. Re-check every arrow, axis, sign, polarity (`+`/`−`), wire junction (dot vs crossing), unit (`Ω`/`kΩ`/`MΩ`, `µF`/`nF`, `mH`), pulley type, angle, and friction.
> 2. Output strict JSON passport (`scene-passport.json` for 2D/3D, or `<name>.passport.json` with `domain: "circuit"` for electronics) + numbered `ambiguities[]` questions with proposed defaults.
> 3. **STOP and wait for user confirmation** before writing `physics.ts`, `physics2d.ts`, or `*.circuit`.
> 4. Save the confirmed passport beside the scene/circuit and run `bun run verify-scene <absPathToSceneOrCircuit>`.
>
> For 2D problem-sheet mechanics (pulleys, ropes that go slack, wedges, collisions, dry friction), load **`jarvis-2d-physics`**.

## 3D Scene & Circuit Passport Checklists

- **3D `scene-passport.json`:** `domain` (`mechanics | orbital | em | rigid_body | quantum | waves | thermo | relativity`), `gravity: [gx, gy, gz]`, `bodies[]` (check axes orientation, fixed vs rotating frames, masses, initial velocities), `constraints[]`, `contacts[]`, `fields[]` (e.g. `electric`, `magnetic`, zero `null` values), `ambiguities[]`, `units: "SI"`.
- **Circuit `<name>.passport.json` (`domain: "circuit"`):** `sourceType: "dc" | "ac" | "transient"`, `components[]` (`id`, `kind`, `value` in SI, `unit`, `freqHz`, `polarity` — double-check LED/diode/battery polarity & `Ω`/`kΩ`/`MΩ`/`µF`/`nF`!), `connections[]` (`from`, `to` — verify wire crossings with dots vs plain crossovers, switch open vs closed, ground reference!), `ambiguities[]`, `units: "SI"`. Validate with `bun run verify-scene <absPathToCircuit>`.

## Mandatory 5-Step Verification Pipeline (NEVER SKIP)

**Never rely on your own head.** A simulation is NOT done until it passes deterministic sandbox tests and its report is provably bound to the exact code executed at runtime.

1. **Derive & cross-check first (Python `sympy`/`numpy` or Bun):**
   Before writing `physics.ts`, verify equations, signs, units, small-angle limits, and energy expression in Python/Bun — never write equations purely from memory.
2. **Author ONE single-source-of-truth `physics.ts` (`manifest.json` with `"engine": "custom"`):**
   - **NEVER** write a separate LLM prose `logic.json` disconnected from `physics.ts`!
   - The Verification & Model tab reads `formulas[]` directly from `physics.ts`, extracts `module[fnName].toString()`, and stamps the file's `SHA-256`.
3. **Write `>= 3` real domain & edge-case tests in `export const invariants = [...]`:**
   - Analytical/small-angle limit (e.g. $T = 2\pi\sqrt{L/g}$ within `< 0.5%`).
   - Symmetry / closure / zero-damping conservation (e.g. `1:1` closed ellipse or spring energy return).
   - Boundary condition / physical sign check (e.g. restoring force opposes displacement, `ratio` is not inverted).
   - Every test's source code is shown to the user via `testCode` — **no fake `return { passed: true }` stubs!**
4. **Run the deterministic 3-layer read-only verifier CLI (ZERO-FAIL GATE):**
   ```bash
   bun run verify-scene <absPathToSceneDir>
   ```
   - **Layer 0 (Static & Sandbox):** blocks forbidden APIs (`node:fs`, `child_process`, `net/http`, `node:os/vm/dns/worker_threads`, `Bun.spawn`, `process.env`, `process.exit`, `fetch`, `eval`, `Function`, `require`, dynamic `import()`), runs in a stripped-`env` subprocess with timeout and `SHA-256` stamp.
   - **Layer 1 (Universal Numerical Core):**
     - **Mutation-tested `Code ↔ Report binding`** — every `formulas[].fnName` must be exported, called (`hits`), AND mutating its return value MUST change `max_t ||y_mut(t) − y_base(t)||`.
     - **Adaptive beat-aware energy span** (`>= 5T` or `1.2 * T_beat` relative to axis mean; explicit `fixed window, non-periodic` for aperiodic motion) at `γ=0`.
     - **Anti-cheat potential `E_p` checks:** velocity independence (`∂Ep/∂v = 0`), p99 work–energy consistency (`ΔEp ≈ −W`), and adaptive dissipation sanity using the manifest's slider range.
     - **Empirical integrator convergence order** via Richardson (`h, h/2, h/4`) with machine-precision floor (`max(e1, e2) < 1e-11` → PASS).
     - **Time reversibility (`t → −t`)** for conservative smooth models (`relErr < 1e-4`).
     - **Kinematic sync (`dr/dt ≈ v`, p90)** between body positions and reported velocities.
     - **Spatial invariance** when `meta.symmetries` includes `'rotation'`/`'translation'` (or `domain: 'orbital'`).
     - **SI dimensional analysis** on `manifest.json` `param.unit`, `meta.units`, and `meta.dimensionalRelations`.
     - `E_k = Σ½m(vx²+vy²+vz²)` (3D!), rigid link lengths, relative Float32 trail sync, `0 NaN/Inf`.
   - **Layer 2 (Pluggable Domain Profiles via `meta.domain`):**
     - `'mechanics'` (default): Layer 1 + energy/potential/reversibility.
     - `'orbital'`: angular momentum `L = r × p` + Laplace–Runge–Lenz vector conservation + SO(2) rotation invariance.
     - `'rigid_body'`: quaternion unit norm `|q| = 1`, angular momentum `|L|`, rotational energy `½ωᵀIω`.
     - `'em'`: magnetic Lorentz zero work (`E = 0` ⇒ `F ⊥ v`, `|v| = const`).
     - `'quantum'`: unitarity (`∫|ψ|²dV = 1` / `Tr(ρ) = 1`), energy expectation `⟨H⟩`, Heisenberg `Δx·Δp ≥ ħ/2`.
   - **Layer 3 (Scene Golden Limits & Legal Exit):**
     - Export `>= 3` real textbook/edge-case tests in `invariants[]`.
     - Set `meta.conservative = false` (plus `meta.forcingParams`), `meta.nonSmooth = true`, or `meta.disclaimer = '...'` when honestly relaxing assumptions — the verifier surfaces them as **explicit `WARN`**, never silent green `PASS`.
   - **REQUIRED `manifest.json` schema (`params[]` AND `metrics[]`):** just like you choose the scene's sliders in `params[]` (with SI `"unit"` and `"resetsTrajectory": true | false`), you **MUST** explicitly choose the 3–8 most physically relevant live variables for *this specific scene* in `metrics[]`:
     ```json
     "params": [
       { "id": "k", "label": "Spring constant k", "min": 1, "max": 40, "step": 1, "value": 10, "unit": "N/m", "accent": "slate", "resetsTrajectory": false },
       { "id": "speed", "label": "Time speed", "min": 0.2, "max": 2.5, "step": 0.1, "value": 1.0, "unit": "×", "accent": "teal", "resetsTrajectory": false }
     ],
     "metrics": [
       { "id": "t", "label": "t", "unit": "s", "precision": 2 },
       { "id": "E", "label": "E", "unit": "J", "precision": 3 },
       { "id": "ek", "label": "E_k", "unit": "J", "precision": 3 },
       { "id": "ep", "label": "E_p", "unit": "J", "precision": 3 },
       { "id": "y", "label": "y(t)", "unit": "m", "precision": 3 },
       { "id": "vy", "label": "v_y", "unit": "m/s", "precision": 2 }
     ]
     ```
     The Hub automatically colors parameter sliders from real runtime behavior (`slate`/blue = updates live without restarting, `teal` = restarts simulation on change), so you do not need to hand-pick rainbow accents in `params[].accent`. Examples of good scene-specific choices: Newton's Cradle (`t, E, ek, ep, p, theta1, impacts`), Kepler orbit (`t, E, L, r, v, ecc`), Spring (`t, E, ek, ep, y, vy, tension`). Do NOT copy Blackburn pendulum variables (`L_x`, `L_z`, `θ_max`) into unrelated scenes! Every `id` in `manifest.metrics[]` (except `t` and derived `E` when `ek`+`ep` exist) **must** be returned as a finite number from `observe().metrics` — `verify-scene` emits **`WARN`** if `metrics[]` is omitted and **`FAIL`** if any declared `id` is missing from `observe().metrics`.
   - **If exit code != 0 or any check is `FAIL`, fix `physics.ts` and re-run until `0 FAIL`.**
5. **Report verified numbers to Telegram:** include the exact `SHA-256` prefix, `PASS/WARN/FAIL` counts, key `expected vs actual` metrics, and any applicability warnings (e.g. linear approximation breaking above `15°`).

## Required `physics.ts` Contract (`"engine": "custom"`)

```ts
export const meta = {
  title: '3D Harmonic Oscillator',
  integrator: 'RK4 (3 substeps/frame)',
  substeps: 3,
  assumptions: ['Linear Hooke force F = -kx', 'Zero-mean noise only'],
}
export function acceleration(x: number, v: number, p: Record<string, number>) {
  return -(p.k / p.mass) * x - 2 * (p.damping ?? 0) * v
}
export function init(p: Record<string, number>) { return { x: 1, y: 1.5, z: 0, vx: 0, vy: 0, vz: 0 } }
export function step(s: ReturnType<typeof init>, p: Record<string, number>, dt: number) { /* RK4 calling acceleration */ }
export function observe(s: ReturnType<typeof init>, p: Record<string, number>) {
  const ek = 0.5 * p.mass * (s.vx * s.vx + s.vy * s.vy + s.vz * s.vz)
  const ep = 0.5 * p.k * (s.x * s.x + s.z * s.z)
  return {
    bodies: [{ id: 'mass', x: s.x, y: s.y, z: s.z, vx: s.vx, vy: s.vy, vz: s.vz, mass: p.mass, radius: 0.16, color: 'slate', trail: true }],
    links: [{ id: 'spring', from: [0, s.y, 0], to: [s.x, s.y, s.z], color: 'teal' }],
    vectors: [{ id: 'vel', label: 'v', unit: 'm/s', origin: [s.x, s.y, s.z], dir: [s.vx, s.vy, s.vz], color: 'coral' }],
    metrics: { ek, ep },
    regime: Math.abs(s.x) > 2 ? { level: 'warn' as const, note: 'Large amplitude' } : { level: 'ok' as const, note: 'Linear' },
  }
}
export const formulas = [
  { title: 'Equation of motion', description: 'Exact ODE used by RK4.', formula: '\\ddot{x} = -\\frac{k}{m}x - 2\\gamma\\dot{x}', fnName: 'acceleration' },
  { title: 'Energy & state', description: '3D kinetic + potential energy.', formula: 'E_k = \\frac{1}{2}m\\|v\\|^2', fnName: 'observe' },
]
export const invariants = [
  { label: 'Analytical period T = 2π√(m/k)', expected: '< 0.5%', run: ({ init, step, observe, params }) => { /* real numerical test */ return { passed: true, actual: '0.02%' } } },
]
```

### Live Parameter Adaptation (No-Reset Sliders)
- Default `"resetsTrajectory": false` on **all** dynamical parameters (`k`, `m`, `g`, `damping`, `L`, `B`, `E`, `omega`, `speed`) because `step(state, params, dt)` already reads `params` on every frame.
- For orbital, geometric, or initial-condition parameters that only enter `init()` (such as Kepler eccentricity `e`, semi-major axis `a`, initial phase or amplitude), export an optional `onParamChange(state, prevParams, nextParams)` function that smoothly morphs the running state **without resetting `t` or clearing trails**:
  - Example (Kepler orbit when `e` or `a` changes): compute current true anomaly `nu = Math.atan2(s.z, s.x)` and orbital sense `sense = (s.x * s.vz - s.z * s.vx) >= 0 ? 1 : -1`, then reproject onto the new ellipse: `p = a * (1 - e * e)`, `r = p / (1 + e * Math.cos(nu))`, `h = Math.sqrt(mu * p)`, `vr = (mu / h) * e * Math.sin(nu) * sense`, `vt = (h / r) * sense`, returning `{ ...s, x: r * Math.cos(nu), z: r * Math.sin(nu), vx: vr * Math.cos(nu) - vt * Math.sin(nu), vz: vr * Math.sin(nu) + vt * Math.cos(nu) }`.
- Reserve `"resetsTrajectory": true` **only** for discrete topology changes (such as changing the number of bodies/balls) when `onParamChange` is not provided.
- `verify-scene` automatically checks `onParamChange` (check id `live-param-adapter`) across live parameter perturbations.

## Forbidden Anti-Patterns (Sandbox Will Reject)
- Explicit Euler for conservative oscillatory/orbital systems (energy explodes).
- 2D energy formula (`vx² + vz²`) for 3D motion missing `vy²` or missing `0.5`.
- Unreferenced/hallucinated `fnName` in `formulas[]` or separate static `logic.json` contradicting code.
- Fake deterministic `sin`/`cos` "noise".
- Ignoring `review.json` / `.reviews/*.review.json` feedback submitted from the Verification & Model tab: fix every commented block, re-run `bun run verify-scene`, and reply in Telegram.

## Headless Scene Capture (ONLY On Explicit User Request)

**DO NOT run `capture-scene` or generate PNG/MP4 previews unprompted** when creating or editing a scene — stop after `verify-scene` passes, `.ui-command.json` is written, and the Studio deep-link button is delivered. Run `capture-scene` **ONLY** when the user explicitly asks in Telegram for a photo, screenshot (PNG), preview image, or video (MP4):
- **3D/2D scene (`*.scene`):**
  ```bash
  bun run --cwd /app capture-scene <absSceneDir> --mode png --out <projectDir>/output/<name>.png --mirror <topicWorkspace>/exports/<name>.png [--at 2.5 --theme light|dark --cam x,y,z --target x,y,z --param k=v]
  bun run --cwd /app capture-scene <absSceneDir> --mode mp4 --out <projectDir>/output/<name>.mp4 --mirror <topicWorkspace>/exports/<name>.mp4 [--at 0 --duration 5 --fps 30 --width 1280 --height 720 --theme light|dark --cam x,y,z --target x,y,z --param k=v]
  ```
  - Send PNG inline: `![Caption](exports/<name>.png)`
  - Send MP4 as document/video: `[Видео](tg-file:exports/<name>.mp4)`
- **Electrical circuit (`*.circuit`):** render SVG via `bun run --cwd /app render-circuit <absCircuitPath> <out.svg>`, convert to PNG with `rsvg-convert -w 1600 -f png <out.svg> -o <topicWorkspace>/exports/<name>.png`, and attach inline.

## Live Hub Sync & UI Commands

The Hub watches `<workspacesDir>/hub/` in real time via SSE (`/api/events`). Any file you create or update on disk refreshes the user's open browser/Mini App immediately with no reload.

- **Current user screen:** read the `jarvis-hub-context` instruction block (or `<workspacesDir>/hub/.ui-context.json`) to know `activeTab`, `activeProject`, `activeFilePath`, `activeBoardId`, and `activeStudyDeck`.
- **Boards (`<workspacesDir>/hub/boards.json`):** multi-board JSON (`{ activeBoardId, boards: [{ id, name, nodes, edges, updatedAt }] }`).
- **Study decks (`<workspacesDir>/hub/study.json`):** `{ decks: [{ id, name, description, accent, createdAt }], cards, quizzes, quizResults, matchRecords, updatedAt }`.
- **One-shot UI navigation:** write JSON to `<workspacesDir>/hub/.ui-command.json` (auto-deleted after delivery):
  - Open newly created scene/plot/file: `{"action":"open-file","project":"<slug>","path":"<name>.scene","message":"Created <name>.scene","tone":"success"}`
  - Open a board: `{"action":"open-board","boardId":"<id>","message":"Updated board"}`
  - Open a study deck: `{"action":"open-deck","deck":"<deck name>","message":"Deck ready"}`
  - Switch tab or toast: `{"action":"switch-tab","tab":"dashboard"}` or `{"action":"toast","message":"Done","tone":"info"}`
- **Telegram deep-link button (automatic + explicit):**
  - Creating/updating `*.scene`, `*.plot`, or `*.circuit` inside `<workspacesDir>/hub/projects/<slug>/` automatically attaches a **"Открыть в Studio"** Mini App button to the Telegram reply when `HUB_PUBLIC_URL` is configured.
  - You can also explicitly link any Lab file, board, or study deck in your reply: `[Открыть в Studio](tg-hub:<project>/<path>)`, `[Открыть доску](tg-hub:board:<id>)`, or `[Открыть колоду](tg-hub:deck:<name>)`.

## Rich 3D Apparatus (`shapes` & `surfaces` inside `observe()`)

In addition to `bodies` (spheres), `links` (`style?: 'line' | 'rod' | 'spring'`), and `vectors`, custom `physics.ts` `observe()` may return:
- `bodies[]`: supports optional `quat?: { w, x, y, z } | [qx, qy, qz, qw]`, `rot?: [rx, ry, rz]`, `rotOrder?: 'XYZ' | 'YXZ' | 'ZXY' | 'ZYX' | 'YZX' | 'XZY'`.
- `shapes[]`: `{ id, kind: 'box' | 'cylinder' | 'cone' | 'torus' | 'plane' | 'spring', pos?, quat?, rot?, rotOrder?, size?, radius?, radiusTop?, radiusBottom?, height?, tube?, from?, to?, coils?, color?, material?, opacity?, wireframe?, metalness?, roughness? }` (build inclined planes, carts, walls, pulleys, solenoids, helical springs!).
- `vectors[]`: **ALWAYS** give every vector an explicit `id`, concise `label` (e.g. `'v'`, `'v_1'`, `'a'`, `'F_g'`, `'T'`, `'F_fr'`), and SI `unit` (e.g. `'m/s'`, `'m/s²'`, `'N'`, `'rad/s'`, `'T'`) so users can toggle individual vectors and inspect labeled live values in the Hub! Optional `magnitude` overrides `‖dir‖` if `dir` is scaled.
- **Curated Physical Material & Color System (NO random hex colors!):** ALWAYS pick semantic material tokens via `material` (and/or `color`) instead of raw `#rrggbb` codes so apparatus looks like real lab hardware:
  - Metals: `chrome` / `steel` / `silver` (polished steel balls, shafts, weights), `brass` / `gold` (precision rails, frames, pivots), `copper` (coils, inductors, wires), `graphite` / `iron` / `dark-metal` / `frame` (matte structural stands & brackets).
  - Dielectrics: `ceramic` / `base` / `stone` / `matte` (heavy lab plinths, tables, planes), `plastic` / `polymer` (housings, sliders), `wood` / `oak` (ramps, blocks, carts), `glass` (translucent lenses, chambers).
  - Semantic accents (ONLY for tracked highlights, vectors, fields, stars — NOT random structural parts): `slate`/`cobalt`, `teal`/`velocity`, `coral`/`force`/`accel`, `amber`/`sun`, `sage`, `plum`.
  - Example — Newton's Cradle: `base` plinth (`material: 'ceramic'`), frame rails/posts (`material: 'brass'` or `'graphite'`), swinging spheres (`material: 'chrome'`). Never paint steel spheres blue just for decoration!
- **Studio Floor (`y = 0`) & Minimalist Apparatus Grounding:**
  - **`y = 0` is ALWAYS the studio floor grid** (`+Y` is up). It anchors perspective and depth.
  - **Terrestrial / lab setups** (spring pendulums, simple/double pendulums, Newton's Cradle, inclined planes, carts, coupled oscillators, gyroscopes): **NEVER** hang or place moving parts below `y = 0`! Keep the lowest trajectory point cleanly above the floor (`y >= 0.15`), and rest a subtle minimalist stand/base directly on `y = 0` (`pos.y = height / 2`) so the apparatus sits on the floor without stealing attention from the physics:
    - Single-point hanging setups (spring pendulum, simple/double pendulum): thin dark matte plinth (`material: 'ceramic'`, height `0.06..0.08`) + slender L-shaped retort stand (`material: 'graphite'` or `'steel'`, thin post & short arm `radius ≈ 0.024..0.032`) + small `'brass'` mount hook.
    - Multi-point hanging setups (Newton's Cradle, coupled pendulums): thin plinth + slim 2-post portal frame (`'graphite'` or `'brass'`).
    - Tracks, ramps, carts & blocks: rest the base directly on `y = 0`.
  - **Free-space systems** (Kepler orbits, Lorentz helices, zero-g rigid bodies, quantum states): float cleanly above the grid (`y ≈ 1.2..2.0`) so the floor stays beneath as a spatial reference.
  - Frame `manifest.json` `camera.target` on the apparatus center (`y ≈ 0.9..1.5`) with `camera.position.y` slightly elevated so the grid reads naturally underneath.
- **Rigid-body 3D rotations (Dzhanibekov effect, Euler top, gyroscopes, satellites):** ALWAYS integrate a unit quaternion `(qw, qx, qy, qz)` with RK4 + renormalization and pass `quat: { w: qw, x: qx, y: qy, z: qz }` directly to `shapes[]`/`bodies[]` (preferred unambiguous Hamilton object form; the array form is Three.js scalar-last `[qx, qy, qz, qw]`). **NEVER** convert rigid-body orientation to Euler angles `rot` — that causes gimbal lock and flipped axes!
- `surfaces[]`: `{ id, gridX, gridZ, xRange: [x0,x1], zRange: [z0,z1], heights: number[] (length gridX*gridZ), colorMode?: 'height' | 'solid', color?, opacity?, wireframe? }` (3D wave interference, potential wells, electric/magnetic scalar fields).

## Interactive Electrical Circuits (`*.circuit`)

Save JSON files with extension `.circuit` inside `<workspacesDir>/hub/projects/<slug>/` — the Hub runs a real Modified Nodal Analysis (MNA) solver (DC/AC, Backward Euler transients for C/L, piecewise linear Diode/LED, live KCL residual, glowing lamps/LEDs/buzzer, clickable switches, drag on 20px grid, oscilloscope).

```json
{
  "title": "LED & Switch Circuit",
  "dtMs": 2,
  "components": [
    { "id": "v1", "kind": "voltage_source", "label": "V1", "x": 120, "y": 220, "rotation": 90, "voltage": 9, "freqHz": 0 },
    { "id": "sw1", "kind": "switch", "label": "SW1", "x": 240, "y": 120, "rotation": 0, "isClosed": true },
    { "id": "r1", "kind": "resistor", "label": "R1", "x": 380, "y": 120, "rotation": 0, "resistance": 330 },
    { "id": "a1", "kind": "ammeter", "label": "A1", "x": 520, "y": 120, "rotation": 0 },
    { "id": "led1", "kind": "led", "label": "LED1", "x": 600, "y": 220, "rotation": 90, "forwardVoltage": 2.0, "color": "coral" },
    { "id": "gnd1", "kind": "ground", "label": "GND", "x": 120, "y": 340, "rotation": 0 }
  ],
  "wires": [
    { "id": "w1", "from": "v1:a", "to": "sw1:a" },
    { "id": "w2", "from": "sw1:b", "to": "r1:a" },
    { "id": "w3", "from": "r1:b", "to": "a1:a" },
    { "id": "w4", "from": "a1:b", "to": "led1:a" },
    { "id": "w5", "from": "led1:b", "to": "v1:b" },
    { "id": "w6", "from": "v1:b", "to": "gnd1:gnd" }
  ]
}
```
Allowed `kind`: `voltage_source`, `resistor`, `capacitor`, `inductor`, `lamp`, `led`, `diode`, `switch`, `ammeter`, `voltmeter`, `buzzer`, `ground`. Pins: `<id>:a` and `<id>:b` (`<id>:gnd` for `ground`). Always include one `ground` and open via `.ui-command.json` (`{"action":"open-file","project":"<slug>","path":"<name>.circuit","message":"Circuit ready","tone":"success"}`).
