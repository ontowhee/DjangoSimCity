# CLAUDE.md — standing law

Read `PROMPT.md` for what we're building and `SPEC.md` for the Django→city mapping. This file is the engineering law. It applies to every change, always.

## Stack

TypeScript strict, ES2022. three.js is the **only** bundled runtime dependency. Vite, Vitest, Node 20+. WebGL2. Static bundle — there is no application server and there never will be one.

## Layers

```
src/
  core/           contracts, event bus, registry, theme (numbers only), utils
  sim/            the Django model — pure TypeScript, NO three.js import
  world/          geometry, districts, materials — reads SimState, never mutates
  engine/         renderer, lighting, camera, labels, picking
  ui/             panels, palette, tour — reads state, never mutates
  observability/  opt-in ground truth (Pyodide). Lazy. Isolated.
```

**The boundary between `sim` and `world` is hard.**

- `sim/` owns and mutates all simulation state. It must never `import` three.js, directly or transitively. This is what makes the Django model testable in Vitest without a GPU.
- `world/` and `engine/` read `SimState` and never write to it.
- `ui/` and `observability/` read state and dispatch intents through the event bus. They never mutate directly.

A lint rule or test should enforce the no-three.js-in-sim constraint. Do not rely on discipline for something a check can catch.

## The contract

`SimState` in `src/core/types.ts` is the single interface between simulation and presentation. Changing it is a deliberate act that touches both sides — treat it as an API, not a convenience bag.

## One geography owner

`src/world/layout.ts` holds every anchor, district bound, route, and building footprint. **Nothing else invents a *cross-district* coordinate.** If a module needs to know where it sits in the city, it asks layout. This is the rule that keeps the city from drifting into incoherence over many sessions.

Detail *inside* a building is different, and the distinction matters because dense modelling is thousands of local offsets:

- A district module builds its detail in **local space** on a root `Group`.
- That root `Group`'s position comes from layout and nowhere else.
- `world/anchoring.test.ts` asserts, for every district builder, that the returned object sits on its layout anchor. That is a stronger claim than a string search can make, so it is the one that must stay green.

The earlier wording was "nothing else invents a coordinate", enforced by `findHardCodedCoordinates` in `core/guards.ts`. Taken literally it bans the local offsets any detailed building needs, so it would have blocked the geometry work outright. The rule was never about local detail; it was about a module quietly deciding where a district lives.

## Model honesty

This is the principle the project lives or dies by.

- Every building is a **factual claim about the Django 6.0 source**. It must be defensible.
- Preserve the real algorithms and, especially, the **real ordering**. Middleware really does run in reverse on the way out; `full_clean` really does call `_clean_fields` then `_clean_form` then `_post_clean`. Never reorder for visual convenience.
- Scale for human observability — time, counts, distances. Never scale away a mechanism.
- **Disclose every simplification** in `SPEC.md` §6 and in-app.
- **Never guess a symbol.** If you cannot verify a class, method, or attribute against `django/django` at `stable/6.0.x`, do not put it in the city. A wrong class name in an internals-forward project is worse than an omission, because the audience cannot tell it's wrong.

## Vocabulary discipline

Use Django's own words. Never invent a term where Django has one, and never blur two that Django distinguishes:

- view ≠ viewset (and viewsets are DRF, which is out of scope)
- middleware ≠ decorator
- model ≠ table — a model is a class, a table is at the Harbor Wall
- `QuerySet` ≠ `Manager` — `Product.objects` is a Manager, `Product.objects.all()` is a QuerySet
- template ≠ component
- `makemigrations` ≠ `migrate`
- app ≠ project
- `URLconf` is one word Django uses; use it

The label on a building is the class name. The inspector may add plain-language explanation *underneath* the real name, never instead of it.

## Geometry teaches

A building's size, position, and adjacency are assertions. View Quarter is small **on purpose** — that is a claim about how much of Django is your code. Middleware Row is two-sided **on purpose**.

Therefore: geometry changes need measurement tests (assert the footprint, the ordering, the adjacency) *and* rendered inspection. A passing test does not mean it looks right.

## Rendering rules

- **No allocation in frame loops.** Reuse vectors, colors, arrays, materials. Allocate at build time, mutate at frame time.
- **Meaning controls appearance.** Color is semantic per `SPEC.md` §4, never decorative. Night mode: matte structure, neon meaning. Day mode: saturated hue and value.
- Anything unevaluated renders with the `lazy` token — cold and hollow. Evaluation is a visible transition.
- **Two material families, and only two.** `materials.mat()` for matte structure, `materials.neon()` for emissive meaning. Nothing hand-rolls a material, because a one-off material is how the semantic palette stops being semantic. The factories live in `world/materials.ts`, not `core/theme.ts`: `core/theme.ts` stays free of three.js so `sim/` and headless tests can read the palette, and it owns the *numbers* the factories build from.
- **Only emissive intensity above 1.0 crosses the bloom threshold.** Glow therefore carries information and is never decoration. (PGSimCity's rule, and it is the right one.) A test asserts the threshold sits above the matte family's ceiling, so `mat()` can never bloom and `neon()` always can.
- **Every post-processing pass is semantic**: ambient occlusion for form, bloom for meaning, anti-aliasing for legibility. No pass is added for mood. The tone-mapping operator is per-mode and stated in `SPEC.md` §4 with its reason.
- **Districts are decks, not blocks.** A district's own massing must never hide the machinery standing on it. Rendering a district as one solid box at full height is what made the city read as a diagram on a void.
- **Judge visible work at the scale and camera angle a reader will actually meet.** Review screenshots, not coordinates. Geometry authored under bad lighting gets judged wrong, and the misjudgement survives the commit.

## Wiring counts

An unimported module is not delivered. A subsystem that exists in `src/` but is not reachable from the running app does not count as done, and must not be reported as done.

## Testing

**Red/green TDD is mandatory.** Every bug fix begins with a deterministic test that reproduces the failure. Watch it fail. Then fix it. Then watch it pass.

- Tests assert **behavior and properties**, not existence. `expect(middleware.length).toBe(7)` is nearly worthless; `expect(responseOrder).toEqual(requestOrder.reverse())` is the test that matters.
- Simulation logic is pure TypeScript and must be fully testable headlessly.
- Determinism: no wall-clock time, no unseeded randomness in `sim/`. The trace of a given request must be byte-identical across runs.

## Definition of done

Every unit of work:

- [ ] `npm test` green, with a test that was red before the change
- [ ] `npm run typecheck` green
- [ ] `npm run build` green
- [ ] Visual changes verified by a rendered screenshot via `tools/shoot.mjs`
- [ ] New code imported and wired
- [ ] Any new Django symbol verified against `stable/6.0.x`, and `SPEC.md` updated
- [ ] Conventional Commit, subject < 50 chars, present tense

## Screenshots

Visual verification runs through `tools/shoot.mjs`. **No parallel browsers** — a single-instance semaphore guards it, because concurrent headless GPU contexts exhaust memory and produce confusing failures. One shoot at a time.

## Debug surface

`window.DJANGOSIMCITY` exposes `{ sim, bus, registry, camera, renderer, flows, layout }`. Keep it current; it is the primary tool for diagnosing a scene by hand.

## Pyodide containment

Ground-truth execution (real Django in the browser via Pyodide) is confined to `src/observability/`:

- **Opt-in** behind an explicit user click. Never automatic.
- **Lazy-loaded.** Never part of the main bundle. A regression here costs every visitor tens of megabytes — guard it with a bundle-size test.
- The city never depends on it. If Pyodide fails to load, the city is unaffected.

## Commits

Conventional Commits. Subject under 50 characters, present tense, no trailing period.

```
feat: add reverse pass to middleware row
fix: clear result cache on queryset clone
test: assert full_clean station order
docs: disclose flattened concurrency
```

## Legal

Independent, non-commercial, educational. Not affiliated with or endorsed by the Django Software Foundation; Django is a registered trademark of the DSF. Inspired by [PGSimCity](https://github.com/NikolayS/PGSimCity) — credit it, and keep the Harbor Wall hand-off link intact.

SimCity is a trademark of Electronic Arts Inc. DjangoSimCity is not affiliated with, sponsored, endorsed, or approved by Electronic Arts Inc., and contains no SimCity code, assets, artwork, logos, characters, audio, or game content.

Do not add assets you cannot license. Do not vendor Django source into the repo.
