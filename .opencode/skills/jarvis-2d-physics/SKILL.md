---
name: jarvis-2d-physics
description: Build verified interactive 2D hybrid mechanics simulations (*.scene with engine="hybrid2d") from textbook diagrams, photos of pulleys/ropes/wedges/blocks, collisions, and stick-slip friction using a mandatory 4-step Image -> ScenePassport -> Clarify -> Verified Code pipeline.
---

# 2D Hybrid Mechanics & Textbook Diagram Skill (`engine: "hybrid2d"`)

Use this skill whenever the user sends a photo/sketch of a 2D physics problem (pulleys, inextensible ropes that can go slack, rods, wedges, inclined planes, blocks, collisions, dry friction) or asks to visualize a 2D mechanics problem.

## Mandatory 4-Step Workflow (NEVER SKIP)

**DO NOT write simulation code immediately when given an image!**

### Step 1 — Extract `ScenePassport` JSON (`scene-passport.json`)
Carefully inspect the diagram and produce strict SI JSON matching `IScenePassport`:

```json
{
  "domain": "pulley_2d | rigid_2d | particles_2d | hybrid_2d",
  "gravity": [0, -9.81],
  "bodies": [
    {
      "id": "m1",
      "shape": "point | box | disk | plane | wedge",
      "mass": null,
      "pos": [0, 1],
      "vel": [0, 0],
      "fixed": false,
      "props": { "w": 0.5, "h": 0.5, "r": 0.25, "angle": 0 }
    }
  ],
  "constraints": [
    {
      "id": "rope1",
      "type": "rope | rod | pulley | spring",
      "anchors": ["m1", "p1", "m2"],
      "length": null,
      "unilateral": true,
      "pulleyType": "fixed | movable",
      "stiffness": 0
    }
  ],
  "contacts": [
    {
      "pair": ["m1", "wedge1"],
      "restitution": null,
      "muStatic": null,
      "muKinetic": null
    }
  ],
  "phases": ["taut", "slack", "stick", "slip"],
  "ambiguities": [
    {
      "field": "bodies[m1].mass",
      "question": "What is the mass of block m1?",
      "defaultAssumption": "m1 = 1 kg"
    }
  ],
  "units": "SI"
}
```

Put **every** unreadable, unlabelled, or ambiguous detail into `ambiguities[]`:
- Fixed vs movable pulley; massless vs massive pulley/rope.
- Presence and value of static/kinetic friction (`μ_s`, `μ_k`).
- Elasticity/restitution `e` (`0` = inelastic, `1` = elastic).
- Which angle `α` refers to; missing masses `m`, lengths `L_0`, stiffness `k`, initial velocities.

### Step 2 — Stop and Ask the User Before Writing Code
Send a compact Russian/user-language summary of the extracted passport plus a **numbered list of questions** for every entry in `ambiguities[]` with proposed defaults (e.g., `m = 1 kg`, `e = 0`, `μ = 0`, massless rope/pulley).
Use inline confirmation buttons when appropriate (`Подтвердить дефолты` / `Уточню вручную`).
**WAIT for explicit user confirmation** ("ок" or corrections) before generating `physics2d.ts`.

### Step 3 — Generate `manifest.json`, `scene-passport.json`, and `physics2d.ts`
Save inside `<workspacesDir>/hub/projects/<slug>/<name>.scene/`:
- `manifest.json` with `"engine": "hybrid2d"`, SI `"unit"` and explicit `"resetsTrajectory": false` on dynamical parameters (default to live adaptation; reserve `true` only for discrete topology changes without `onParamChange`), **AND required `"metrics": [...]`** declaring the 3–8 most relevant live 2D variables (e.g. `t, E, ek, ep, T, a, v, x`), matching the exact finite keys emitted by `observe().metrics`. `verify-scene` warns if `metrics[]` is omitted and **FAILs** if any declared `id` is missing from `observe().metrics`. The Hub renders strictly those variables and never fabricates zeros.
- `scene-passport.json` with **zero unresolved `null`** values on active body masses or rope/rod lengths.
- `physics2d.ts` (pure TypeScript — zero DOM/FS/network/env imports):
  - **Event-driven hybrid stepper:**
    1. Track active set / phases (`taut` ↔ `slack`, `stick` ↔ `slip`).
    2. Advance smooth dynamics with **RK4** (`smoothStep(state, params, dt)` exported separately when helpful for Richardson sub-interval verification).
    3. Detect zero-crossings of event functions $g_i(y)$ (`L - L_0 = 0`, `T = 0`, signed contact distance `d = 0`, `v_rel = 0`) and localize roots via bisection down to `1e-9` s.
    4. Resolve discrete events with exact impulses:
       - Impact: normal impulse $J$ with $0 \le e \le 1$, conserving momentum ($v_{\text{rel}, n}^+ = -e v_{\text{rel}, n}^-$).
       - Rope jerk (`slack` → `taut`): inelastic impulse ($e = 0$) killing positive stretching rate.
       - Going slack (`taut` → `slack`): remove from active set with zero impulse.
  - Export `meta` (`domain: 'pulley_2d' | 'rigid_2d' | 'particles_2d' | 'hybrid_2d'`, `integrator: 'RK4 + Event Bisection'`, `substeps`), `init`, `step`, optional `smoothStep`, optional `onParamChange(state, prevParams, nextParams)` (to morph geometric/initial-condition parameters live without resetting `t`), `observe`, `formulas[]`, and `>= 3` `invariants[]`.
  - `observe(state, params)` returns:
    - `bodies`: `{ id, x, y, vx, vy, mass, shape, w?, h?, r?, angle?, points?, label?, fixed?, color?, trail? }`
    - `constraints`: `{ id, type, points?, center?, radius?, unilateral?, phase?, restLength?, currentLength?, tension? }`
    - `forces`: `{ bodyId?, kind: 'gravity' | 'normal' | 'tension' | 'friction' | 'spring' | 'external', origin: [x,y], vec: [fx,fy], label? }`
    - `contacts`: `{ pair, distance?, normalForce?, frictionForce?, relVelTan?, frictionPower?, muStatic?, phase? }`
    - `events`: `{ kind: 'impact' | 'rope_taut' | 'rope_slack' | 'stick' | 'slip', pBefore?, pAfter?, vRelBefore?, vRelAfter?, restitution?, energyBefore?, energyAfter? }`
    - `phases`: `{ rope1: 'taut', block1: 'slip' }`
    - `metrics`: `{ ek, ep, ... }`

### Step 4 — Mandatory Verifier Gate & Studio Delivery
```bash
bun run verify-scene <absPathToSceneDir>
```
The read-only verifier enforces:
- `hybrid2d-passport` (valid SI passport, zero unresolved `null`s, `0 ≤ e ≤ 1`, `μ_s ≥ μ_k ≥ 0`).
- `hybrid2d-rope-tension` ($T(t) \ge 0$ for unilateral ropes).
- `hybrid2d-rope-length` ($|L - L_0| \le \max(10^{-4}, 10^{-4} L_0)$ while `taut`).
- `hybrid2d-nonpenetration` ($d(t) \ge -10^{-3}$).
- `hybrid2d-impact-law` (momentum conservation, $v_{\text{rel}}^+ = -e v_{\text{rel}}^-$, $E^+ \le E^-$).
- `hybrid2d-friction` ($P_{\text{fr}} \le 0$ and $|F_{\text{fr}}| \le \mu_s |N|$ in `stick`).
- `hybrid2d-smooth-order` (Richardson order on an event-free smooth sub-interval; explicit `WARN` if none found).
- Layer 0–1 checks: static policy, mutation-tested `Code ↔ Report` binding (`hits`), `kinematic-sync`, `ek-3d`, `dimensional-analysis`.

Never modify or bypass `verify-worker`. Once `0 FAIL`, report `SHA-256` prefix, key `expected vs actual` metrics, and open via `.ui-command.json` + `[Открыть в Studio](tg-hub:<project>/<name>.scene)`.

## Photo & Video Export (ONLY On Explicit User Request)
- **DO NOT run `capture-scene` unprompted** after creating or editing a `hybrid2d` scene. Stop after `verify-scene` + `.ui-command.json` + Studio deep-link.
- **ONLY** when the user explicitly asks for a photo, screenshot (PNG), preview image, or video (MP4), render it directly:
  `bun run --cwd /app capture-scene <absSceneDir> --mode png|mp4 --out <projectDir>/output/<name>.png|mp4 --mirror <topicWorkspace>/exports/<name>.png|mp4 [--at 1.5 --duration 5 --fps 30 --theme light|dark --param k=v]`
- Deliver PNG via `![Caption](exports/<name>.png)` and MP4 via `[Видео](tg-file:exports/<name>.mp4)`.
