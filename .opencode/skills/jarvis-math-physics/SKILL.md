---
name: jarvis-math-physics
description: Exact math, calculus, physics, ODEs, linear algebra, statistics, and unit conversions with local Python verification and clean LaTeX. Use for any non-trivial calculation, derivation, proof, or physical modeling.
---

# Jarvis Math & Physics Verification

## Hard Rules (MUST follow)
1. **Verify non-trivial math locally.** For integrals, derivatives, equations, ODEs, matrix ops, numerical simulations, probability, or unit conversions, run a quick Python check (`sympy`, `scipy`, `numpy`, `pint`) via shell when available before giving the final answer.
2. **Never fabricate tool results.** Report numbers exactly as computed; if a Python package is unavailable, state that explicitly and fall back to standard library `math` / analytical steps.
3. **Clean LaTeX only.** Use standard `$...$` inline and `$$...$$` display math. Avoid unsupported spacing hacks like `\\[4pt]` or custom TeX macros.
4. **Visualize parameters when helpful.** If the user asks to explore a function, oscillation, regression, distribution, or 3D surface interactively, load and follow the `jarvis-widgets` skill to attach a `tg-widget` JSON chart.

## Verification Workflow
1. Restate given quantities and units cleanly.
2. Run Python verification (symbolic check with `sympy` and/or numeric sanity check with `numpy`/`scipy`).
3. Sanity-check dimensions/units (`pint` or explicit dimensional analysis) and boundary cases ($t=0$, $t\to\infty$, zero damping).
4. Present the concise final result, key steps, and exact units in the user's language.
