# DjangoSimCity — Build Prompt

> **How Django works, in 3D.**

## What we are building

An explorable 3D city that shows how Django actually works. You land in a city, and the city *is* a Django project: middleware are arches on a boulevard, the URL resolver is a switchyard, the ORM is a foundry, the app registry is a city hall that assembles the city at boot. You can fly around it, click any building to learn what class it is, and — the central act — watch a single HTTP request travel the whole city in slow motion, pausing at any stage to inspect the real objects.

It is modeled on [PGSimCity](https://github.com/NikolayS/PGSimCity), which does the same for PostgreSQL internals. We borrow its architecture, its discipline, and its honesty rules. We do not borrow its palette or its domain.

## The thesis

**Django is a pipeline that a request travels through.**

This is the single sentence the whole project exists to deliver. Postgres deserves a city because its interesting behavior is *state over time* — pages going dirty, WAL accumulating, a checkpoint firing. Django's interesting behavior is *one request, descending through a stack of machinery, and climbing back out*:

```
WSGIHandler.__call__
  → BaseHandler._middleware_chain      (descend, in MIDDLEWARE order)
    → URLResolver.resolve()            (walk urlpatterns → ResolverMatch)
      → your view                      (a small building, deliberately)
        → QuerySet._fetch_all()        (the moment the database is finally touched)
        → Template render
      ← HttpResponse
  ← middleware, in REVERSE order       (this is the part everyone gets wrong)
```

If an engineer watches that once, at human speed, with the real class names on the buildings, they understand Django. Everything else in this project is scaffolding around that moment.

**One honest correction to the paragraph above.** An earlier draft said "Django has no autovacuum humming in the background." That is too strong, and verifying it against `stable/6.0.x` showed why. Django does hold real state between requests: `django_session` rows accumulate until `clearsessions` runs, `LocMemCache` keys `_caches` at module level and culls at `MAX_ENTRIES`, `cached.Loader.get_template_cache` stays warm for the life of the process, and a connection carries a `close_at` deadline. What Django genuinely lacks is a *background process* — none of that state advances unless a request arrives to advance it. That is the real reason this city is trace-driven rather than a running world, and it is a better reason than the one it replaced. See `ROADMAP.md` → Deferred for what a load-driven city would take.

## Who this is for

A **technically capable engineer who is new to Django**. Assume they can read code, know HTTP, and have used *some* web framework. Do not assume they know what a URLconf is, why `QuerySet` is lazy, or that middleware runs twice.

This means: **internals-forward**. Name the real machinery. The building is labeled `URLResolver`, not "the router." The inspector says `ResolverMatch(func=..., url_name='product-detail')`, not "Django figured out which page you wanted." Precision is the product. An engineer who is new to Django is insulted by hand-waving, not helped by it.

## Hard constraints

| | |
|---|---|
| Language | TypeScript, `strict`, target ES2022 |
| Rendering | three.js — the **only** bundled runtime dependency |
| Build / test | Vite, Vitest, Node 20+ |
| Output | Static browser bundle. **No application server.** Deployable to GitHub Pages |
| Target | WebGL2 |
| Modeled version | **Django 6.0.x**, pinned. Stated in-app. Bumping it is an explicit, tracked task |
| Scope | **Core Django only** — `django.*`. No DRF, no Celery, no third-party packages |
| Demo domain | An e-commerce store (see `SPEC.md`) |

## The non-negotiables

Full rules live in `CLAUDE.md`. The three that decide whether this project is any good:

1. **Model honesty.** Every building is a factual claim about the Django 6.0 source. Preserve the real algorithms and the real ordering. Scale only for human observability — never for convenience. Every simplification is disclosed, in-app and in `SPEC.md`. If you cannot verify a symbol against the Django source, cut it; do not guess it.

2. **Meaning controls appearance.** Color is semantic, never decorative. Amber means SQL. Violet means middleware. Red means exception. If a color doesn't mean something, it isn't used.

3. **The `sim` / `world` boundary is hard.** `sim/` owns and mutates state and never imports three.js. `world/` reads `SimState` and never mutates it. This is what keeps the simulation testable without a GPU.

## Where to start

1. Read `SPEC.md` — the district-by-district mapping from Django symbols to city geography. This is the domain truth.
2. Read `CLAUDE.md` — the standing engineering law.
3. Execute `ROADMAP.md` milestone **M0**, then M1, then M2. Do not skip ahead; M2 (the request spine and the trace engine) is the first milestone that teaches anything, and everything after it is built on the trace engine.

## Definition of done — for every unit of work

No task is complete until all of these hold:

- [ ] `npm test` green — including a deterministic test that failed *before* the change (red/green TDD is mandatory)
- [ ] `npm run typecheck` green
- [ ] `npm run build` green
- [ ] Visual changes verified by an actual rendered screenshot via `tools/shoot.mjs` — a successful build is not evidence that anything looks right
- [ ] New subsystems are *imported and wired*. An unimported module is not delivered
- [ ] Any Django symbol introduced is verified against the Django 6.0 source, and `SPEC.md` is updated to match
- [ ] Commit follows Conventional Commits, subject under 50 characters, present tense

## Credit and legal

DjangoSimCity is inspired by [PGSimCity](https://github.com/NikolayS/PGSimCity) by NikolayS, which does this for PostgreSQL internals. The layered architecture, the hard simulation/presentation boundary, and the model-honesty discipline all come from there. Credit it prominently.

This project is independent, non-commercial, and educational. It is not affiliated with or endorsed by the Django Software Foundation. Django is a registered trademark of the DSF. The [DSF Trademark License Agreement](https://www.djangoproject.com/trademarks/) has been obtained for the Django mark in the product name; the "SimCity" half is handled by the PGSimCity-style non-affiliation disclaimer. Both disclaimers ship in `NOTICE`. Licensed under the Apache License 2.0.
