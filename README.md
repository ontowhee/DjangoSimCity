# DjangoSimCity

WIP. A project to help me learn Django and at the same time explore using LLMs/agents for building software projects.

Inspired by [PGSimCity](https://github.com/NikolayS/PGSimCity), which does this for PostgreSQL.

**How Django works, in 3D.**

An explorable city where the buildings are Django's internals. Middleware are arches on a boulevard, the URL resolver is a railway switchyard, the ORM is a foundry where nothing happens until it must. Watch a single HTTP request travel the whole thing in slow motion, stopping wherever you like.

DjangoSimCity is an independent, non-commercial educational visualization of Django internals. It is not affiliated with, sponsored, endorsed, or approved by Electronic Arts Inc. SimCity is a trademark of Electronic Arts Inc.

## The idea

**Django is a pipeline that a request travels through.**

```
WSGIHandler.__call__
  → BaseHandler._middleware_chain      descend, in MIDDLEWARE order
    → URLResolver.resolve()            walk urlpatterns → ResolverMatch
      → your view                      a small building, deliberately
        → QuerySet._fetch_all()        the moment the database is touched
        → NodeList.render()            the page
      ← HttpResponse
  ← the same middleware, in REVERSE    the part everyone gets wrong
```

Documentation flattens that into prose. A city keeps it a shape you can walk around.

## Is it accurate?

Ask it yourself. The **Ground truth** panel downloads a Python runtime and runs **real Django 6.0** in your browser tab — against the same six models, with the same rows — serves an actual request through an actual `WSGIHandler`, and diffs the result against what the city claims.

At the time of writing it reports:

```
Django 6.0.7 · The city matches Django exactly.
```

Same seven middleware in the same order, same `ResolverMatch.url_name`, `route` and `kwargs` — and the SQL the city compiles is **identical to Django's, character for character**, for every view that queries: quoting, column order, and where the `%s` placeholders fall.

That last one is the claim worth having. It is not "the shapes agree": it is the exact string `SQLCompiler.as_sql()` returns, compared statement for statement. Nothing is downloaded until you press the button.

## Running it

```bash
npm install
npm run dev
```

| | |
|---|---|
| `npm test` | Unit tests |
| `npm run typecheck` | TypeScript, strict |
| `npm run build` | Production bundle |
| `npm run shoot` | Render a screenshot |
| `npm run probe` | Drive the UI and check it responds |
| `npm run truth` | Run real Django and diff it against the model |

Node 20+.

## Getting around

| | |
|---|---|
| `T` | The guided tour — ten chapters, start here |
| `/` | Search districts, Django classes, and scenarios |
| `Space` | Play or pause the trace |
| `←` `→` | Step one stage |
| `O` `F` `G` | Orbit, fly, walk |
| `D` | Day or night |
| click | Inspect any building |

Search knows Django's vocabulary, not just the city's: type `CsrfViewMiddleware` or `_fetch_all` and it will find the right building.

## Scenarios

Eleven situations you can run, most of them things going wrong — press `/` and search for them.

QuerySet laziness · N+1 query storm · `select_related` · `prefetch_related` · middleware in the wrong order · CSRF rejection · an exception on the way out · `atomic` rollback · `select_for_update` contention · signals in-band · the migration you forgot

Each states what it teaches and reports its own characteristic number: the N+1 says `6 queries`, `select_related` says `1`.

## Without a GPU, or without a mouse

The full trace is rendered as text in the page at all times, for screen readers, and becomes visible if WebGL is unavailable. Everything is reachable from the keyboard, and `prefers-reduced-motion` turns off autoplay, camera glides, and the boot animation.

## How it is built

TypeScript (strict) and three.js, built with Vite. A static bundle — there is no server.

```
src/core/           contracts, event bus, theme, guards
src/sim/            the Django model — pure TS, never imports three.js
src/world/          geometry; layout.ts owns every coordinate
src/engine/         renderer, cameras, the request mote, labels
src/ui/             panels, palette, tour, transcript
src/observability/  opt-in real Django, lazily loaded
```

Two rules do most of the work, and both are enforced by tests that fail the build: `sim/` may never import three.js, and only `layout.ts` may contain a coordinate. See [CLAUDE.md](CLAUDE.md).

The domain truth — which building is which Django symbol — lives in [SPEC.md](SPEC.md). Every symbol in it was read off the Django 6.0 source rather than remembered.

## Accuracy, and its limits

The city is a **model, not an emulator**. Real algorithms and real ordering are preserved; time and counts are scaled so a human can watch them. Every simplification is written down in [SPEC.md §6](SPEC.md) — chiefly that time is stretched, concurrency is flattened, and everything past the Harbor Wall is out of scope. For what happens beyond that wall, see [PGSimCity](https://nikolays.github.io/PGSimCity/).

Modelled against **Django 6.0**.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). The short version: buildings are factual claims, and colour means something or it is not used.

## Licence and trademarks

Code is licensed under the [Apache License 2.0](LICENSE); see [NOTICE](NOTICE) for the attribution and third-party notices.

Independent, non-commercial, and educational. Not affiliated with or endorsed by the Django Software Foundation. Django is a registered trademark of the DSF.

DjangoSimCity is likewise not affiliated with, sponsored, endorsed, or approved by Electronic Arts Inc. SimCity is a trademark of Electronic Arts Inc., and this project contains no SimCity code, assets, artwork, logos, characters, audio, or game content.
