# Contributing to DjangoSimCity

The city only works if everyone building it agrees on a few things. These are those things. [CLAUDE.md](CLAUDE.md) is the full engineering law; this is the part outside contributors need.

## The one rule everything else follows from

**A building is a factual claim about the Django source.**

If a building says `URLResolver.resolve`, then somewhere in `django/urls/resolvers.py` there is a method by that name doing roughly what the building shows. If you cannot verify a symbol against Django 6.0, cut it — do not guess it. A wrong class name is worse than an omission here, because the audience is precisely the people who cannot yet tell it is wrong.

The mapping lives in [SPEC.md](SPEC.md). Changing what a building does means changing SPEC.md in the same commit.

## Name things the way Django names them

Use Django's own words, and never blur two that Django distinguishes:

- view ≠ viewset — and viewsets are DRF, which is out of scope
- model ≠ table — a model is a class; a table is at the Harbor Wall
- `QuerySet` ≠ `Manager` — `Product.objects` is a Manager
- `makemigrations` ≠ `migrate`

The label on a building is the class name. Plain-language explanation goes *underneath* it in the inspector, never instead of it. Someone new to Django is not helped by "the router" — they are trying to learn what it is called.

## Preserve the order

The response really does climb back through the middleware in reverse. `full_clean` really does run `_clean_fields`, then `_clean_form`, then `_post_clean`. `Apps.populate` really does have three phases. **Never reorder any of it to make an animation nicer.** Scale time and counts freely; scale away a mechanism and the city is lying.

Every simplification goes in [SPEC.md §6](SPEC.md).

## Colour means something

The palette in [SPEC.md §4](SPEC.md) is semantic. Amber is SQL. Violet is middleware. Grey is *unevaluated* — a cold QuerySet, a `SimpleLazyObject`, a middleware that does nothing on the way out. If a colour does not mean something, do not use it.

## Geometry teaches

Size, position and adjacency are assertions, and they are tested. View Quarter is the smallest building on the Boulevard because your code is a small part of the machine; there is a test that fails if it grows. Arches straddle both lanes because a middleware you could walk around would be a lie.

If you change geometry, expect to change a measurement test — and think about whether the old test was making a claim worth keeping.

## Where code goes

```
core/           contracts, event bus, theme
sim/            the Django model — pure TypeScript
world/          geometry
engine/         renderer, cameras, flows
ui/             panels
observability/  opt-in real Django
```

Two boundaries are enforced by tests that fail the build:

1. **`sim/` may never import three.js**, so the model stays testable without a GPU.
2. **Only `world/layout.ts` may contain a coordinate.** Everything else asks layout. A city drifts into incoherence one convenient literal at a time.

## Tests

Red/green, and tests assert behaviour rather than existence. `expect(middleware.length).toBe(7)` is nearly worthless; `expect(responseOrder).toEqual(requestOrder.reverse())` is the test the project exists for.

Watch out for tests that pass while asserting nothing — comparing against an export that does not exist yet, or against a union member the types already rule out. Both have happened here.

Before opening a pull request:

```bash
npm test && npm run typecheck && npm run build
npm run shoot     # then actually look at the image
npm run probe     # if you touched the UI
npm run truth     # if you touched the request pipeline or the URLconf
```

**Look at the screenshot.** A passing build is not evidence that anything looks right. Several real defects here — an invisible Harbor Wall, seven arch labels collapsed into a smear, a tower blocking the whole street — were caught only by looking.

## Commits

Conventional Commits, subject under 50 characters, present tense.

## Scope

Core Django only: `django.*`, modelled against 6.0. No DRF, no Celery, no third-party packages. Async and the deployment topology are noted as possible future districts in [ROADMAP.md](ROADMAP.md), not current work.

## Legal

By contributing you agree your work is licensed under the Apache License 2.0. Do not add assets you cannot license, and do not vendor Django source into the repository.
