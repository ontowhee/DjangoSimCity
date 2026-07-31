# Plan: DjangoSimCity starter kit

## Context

The starter repo is empty. The goal is a **repo starter kit** — a set of authoring documents that an autonomous Claude Code agent can build from over many sessions — for **DjangoSimCity** (working title), an explorable 3D city that shows how Django actually works, modeled on [NikolayS/PGSimCity](https://github.com/NikolayS/PGSimCity).

The problem it solves: Django's request pipeline, ORM laziness, app-registry boot, and middleware ordering are all *sequential machinery* that documentation flattens into prose. A technically capable engineer who is new to Django can read the docs and still not have a mental model of what happens between `runserver` and HTML. A spatial, time-scrubbable model fixes that.

This session's deliverable is the documents, not the application.

### Decisions already made

| Axis | Decision |
|---|---|
| Deliverable | Repo starter kit: `PROMPT.md`, `CLAUDE.md`, `SPEC.md`, `ROADMAP.md` |
| Stack | TypeScript (strict, ES2022) + three.js + Vite + Vitest, Node 20+, static bundle, no app server |
| Audience | Technically capable engineers **new to Django** — not complete beginners |
| Altitude | **Internals-forward**: name the real machinery (`BaseHandler`, `ResolverMatch`, `SQLCompiler`, `Apps.populate`) |
| Django target | **6.0.x, pinned**; version stated in-app; bumps are an explicit maintenance task |
| Scope | Core Django only. DRF / async / deployment topology deferred to ROADMAP |
| Districts | All four clusters: request spine, ORM, forms+auth+admin, startup+plumbing |
| Demo app | **E-commerce store** (`Product`/`Order`/`OrderItem`/`Customer`) — gives real `atomic()`, `select_for_update`, and N+1 material |
| Interaction | Trace-a-request is the core primitive; then explore+inspector; then guided tour; then scenarios |
| Realness | Hand-written model, plus **opt-in lazy-loaded Pyodide+Django** in an isolated folder, late milestone |
| Rigor | Mirror PGSimCity: red/green TDD, typecheck+build before handoff, screenshot verification, conventional commits |
| Fidelity | PGSimCity's "model honesty" rule — real algorithms, real ordering, scale only for observability, disclose simplifications |
| Look | PGSimCity's *discipline* (night = matte structure + neon meaning; color is semantic, never decorative), own Django palette |
| Name | Working title **DjangoSimCity**; final name is an open item in ROADMAP |
| Builder | Claude Code, long autonomous runs |

## Files to create

All four in the repo root. They are layered: `PROMPT.md` is the pitch and the starting instruction, `SPEC.md` is the domain truth, `CLAUDE.md` is the standing law, `ROADMAP.md` is the work queue.

### 1. `PROMPT.md` — the master build prompt

The document to hand an agent cold. Contains:

- **What we're building**, in one paragraph, and the one-sentence thesis: *Django is a pipeline a request travels through; if you watch one request traverse it slowly, with the real class names on the buildings, you understand Django.*
- **Who it's for** and what may be assumed (competent engineer, no Django knowledge, will not tolerate hand-waving).
- **Hard constraints**: static bundle, Node 20+, three.js sole runtime dep, no application server, Django 6.0.x as the modeled version, core Django only.
- **The non-negotiables** (model honesty, semantic color, sim/world boundary) with a pointer to `CLAUDE.md`.
- **Where to start**: milestone M0 in `ROADMAP.md`; read `SPEC.md` first.
- **Definition of done for any unit of work** — the same checklist `CLAUDE.md` enforces, restated so the prompt stands alone.
- **Legal note**: not affiliated with Electronic Arts; no SimCity code, assets, or content. Not affiliated with or endorsed by the Django Software Foundation. Django is a registered trademark of the DSF.

### 2. `SPEC.md` — the Django → city mapping

The heart of the kit, and the longest document. A table-driven mapping where **every row names a real Django 6.0 symbol**. Structure:

- **The demo app** — full source of the e-commerce models, `urls.py`, views, and templates that the city is built around. The city is not generic; it is *this project*, rendered.
- **Districts**, each with: city form, the Django symbols it models, what animates, what the inspector shows, and disclosed simplifications.

  1. **Client Sky** — inbound requests, above the city.
  2. **The Gateway** — `get_wsgi_application()`, `WSGIHandler.__call__`, `WSGIRequest` construction from `environ`.
  3. **Middleware Row** — the colonnade. `BaseHandler.load_middleware()` builds `_middleware_chain`; request descends, response climbs back in reverse. One arch per `MIDDLEWARE` entry (Security, Session, Common, Csrf, Authentication, Message, Clickjacking). The onion made literal and walkable.
  4. **Resolver Junction** — `URLResolver.resolve()` walking `urlpatterns`, path converters, `include()` as branching track, emitting `ResolverMatch` (`func`, `args`, `kwargs`, `url_name`, `route`).
  5. **View Quarter** — function views and `View.as_view()` → `dispatch()` → `get()`/`post()`. Deliberately a *small* building: your code is a tiny part of the machine.
  6. **ORM District** — QuerySet Yard (chaining builds nothing; `_result_cache` empty; `_fetch_all` is the moment of truth), Compiler Works (`Query` → `SQLCompiler.as_sql()`), Connection Gate (`django.db.connections`, cursor, `atomic()` as an airlock with savepoints). The database is a harbor wall at the city edge — an explicit hand-off to PGSimCity.
  7. **Template Works** — `Engine.get_template` → `Template.compile_nodelist` → `NodeList.render(Context)`; context processors as feeder pipes.
  8. **Validation Hall** — `is_valid()` → `full_clean()` → `to_python` / `validate` / `run_validators` → `clean_<field>()` → `clean()`, and `ValidationError` propagation.
  9. **Auth & Sessions Precinct** — session backend store, `AuthenticationMiddleware` attaching a `SimpleLazyObject` `request.user`, auth backends, CSRF token lifecycle.
  10. **Admin Annex** — `admin.autodiscover()`, `ModelAdmin`, generated CRUD.
  11. **City Hall (Startup Plaza)** — `django.setup()`, `LazySettings` resolving `DJANGO_SETTINGS_MODULE`, `apps.populate()` in its three phases, `ModelBase.__new__` creating model classes, `AppConfig.ready()`. The city literally assembles itself at boot — the opening tour chapter.
  12. **Signals Network** — broadcast tower and wires; `Signal.send`, `pre_save`/`post_save`/`m2m_changed`.
  13. **Migrations Yard** — construction crews; autodetector diffing model state against migration state, `migrate` applying operations, `django_migrations` as the ledger.
  14. **Depots** — static files (`collectstatic`, storages), cache framework, management commands (`execute_from_command_line`, `BaseCommand`).

- **Palette**: Django green (`#0C4B33` / `#44B78B`) as brand; semantic assignments — violet = middleware, amber = SQL/ORM, cyan = template render, blue = auth/session, magenta = signal pulse, orange = migration work, red = exception. Color means something or it isn't used.
- **Scenario catalogue** with the teaching point for each: QuerySet laziness, N+1 → `select_related`, middleware ordering bug (`AuthenticationMiddleware` above `SessionMiddleware`), missing migration, CSRF rejection, 500 climbing back out the middleware stack, `atomic()` rollback.
- **Disclosed simplifications** section — a running list, mirrored in-app.

> Authoring requirement: every Django symbol named in `SPEC.md` must be verified against the Django 6.0 source before it is written down. No remembered API names.

### 3. `CLAUDE.md` — standing law for the agent

Mirrors PGSimCity's conventions, adapted:

- **Layer map**: `core/` (contracts, event bus, registry, theme), `sim/` (pure TS Django model, **no three.js import**), `world/` (geometry, districts), `engine/` (renderer, camera, flows, labels, picking), `ui/` + `observability/` (read state, never mutate).
- **The contract**: `SimState` in `src/core/types.ts` is the sim↔presentation boundary.
- **One geography owner**: `src/world/layout.ts` holds every anchor, district bound, and route. Nothing else invents coordinates.
- **Model honesty**: preserve real algorithms and real ordering; scale only for human observability; disclose every simplification in-app and in `SPEC.md`.
- **Vocabulary discipline** (Django-specific): use Django's own words and never invent one where Django has one. Keep distinct: view vs. viewset, middleware vs. decorator, model vs. table, `QuerySet` vs. `Manager`, template vs. component, `migrate` vs. `makemigrations`.
- **Geometry teaches**: every building is a factual claim about `django/` and needs a measurement test plus rendered inspection.
- **No garbage in frame loops**: reuse vectors, colors, arrays, materials.
- **Wiring counts**: an unimported subsystem is not delivered.
- **Testing**: red/green TDD is mandatory — a deterministic failing test precedes every fix. `npm test`, `npm run typecheck`, `npm run build` all green before handoff. Visual changes verified by screenshot via `tools/shoot.mjs`, single-instance semaphore, no parallel browsers.
- **Debug surface**: `window.DJANGOSIMCITY` exposing sim, bus, registry, camera, renderer, flow controller.
- **Pyodide containment**: restricted to `observability/`, opt-in behind an explicit click, lazy-loaded, never bundled with the city.
- **Commits**: Conventional Commits, subject under 50 chars, present tense.

### 4. `ROADMAP.md` — phased milestones

Each milestone sized as an agent-completable unit with an explicit exit test.

- **M0 Scaffold** — Vite + TS strict + Vitest + CI; layer folders; ground plane, camera, one placeholder block. Exit: `npm test && npm run typecheck && npm run build` green, screenshot renders.
- **M1 Contracts** — `SimState`, event bus, registry, `layout.ts` as sole geography owner, theme/palette. Exit: geometry-from-layout tests.
- **M2 The Spine** *(first real teaching artifact)* — Gateway → Middleware Row → Resolver Junction → View Quarter → response, plus the **trace engine**: one request as a moving convoy, scrubbable timeline, pause-and-inspect at any stage. Exit: a traced request produces the correct ordered stage list, and the reverse middleware order is asserted in tests.
- **M3 Explore** — orbit/fly/walk cameras, picking, inspector panels, command palette (`/`).
- **M4 ORM District** — QuerySet Yard, Compiler Works, Connection Gate; laziness and N+1 scenarios.
- **M5 Template Works + Validation Hall**.
- **M6 City Hall + Guided Tour** — boot sequence animation; chapter tour (`T`) as scripted camera + narration over the trace engine.
- **M7 Auth/Sessions/Admin, Signals, Migrations Yard**.
- **M8 Scenario library** — the remaining catalogue; independent, ship-one-at-a-time forever.
- **M9 Ground Truth panel** — opt-in Pyodide + Django in `observability/`: run a real request, show the real middleware list, real `ResolverMatch`, real `connection.queries`.
- **M10 Polish & publish** — day/night, accessibility, `README.md`, `CONTRIBUTING.md`, Pages deploy, final name decision.

Open items tracked at the bottom: final project name, license choice, whether DRF / ASGI / production-topology districts ever get built.

## Verification

Documents, not code, so verification is review-based:

1. **Symbol accuracy** — spot-check every Django symbol in `SPEC.md` against the Django 6.0 source or `docs.djangoproject.com/en/6.0/`. Any symbol that cannot be confirmed gets cut, not guessed.
2. **Standalone test** — `PROMPT.md` should be sufficient to start work without this conversation. Read it cold and check that M0 is unambiguous.
3. **Internal consistency** — district names, palette entries, and file paths must agree across all four documents; `CLAUDE.md`'s layer map must match `ROADMAP.md`'s M0/M1 folder creation.
4. **First-run smoke** (optional, after approval) — execute M0 and confirm the toolchain assumptions hold: Node 20+, Vite, three.js r18x, Vitest, `npm run build` produces a static bundle.
