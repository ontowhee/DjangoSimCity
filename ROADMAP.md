# ROADMAP

Milestones are sized as agent-completable units. Each has an **exit test** — an objective condition, not a feeling. Do not start a milestone before its predecessor's exit test passes.

`SPEC.md` section references tell you where the domain truth lives for each milestone.

---

## M0 — Scaffold ✅ complete

Vite + TypeScript (strict, ES2022) + Vitest + three.js. Node 20+. The layer folders from `CLAUDE.md`, each with an index module. CI running test + typecheck + build. `tools/shoot.mjs` with its single-instance semaphore. A ground plane, an orbit camera, one placeholder block.

**Exit test.** `npm test && npm run typecheck && npm run build` all green in CI, and `tools/shoot.mjs` produces a PNG showing the placeholder block on the ground plane.

---

## M1 — Contracts ✅ complete

`SimState` in `src/core/types.ts`. The event bus. The registry. `src/world/layout.ts` as the sole geography owner, with the full district topology from `SPEC.md` §2 laid out as anchors and bounds (empty shells, no detail). The theme module with the palette from `SPEC.md` §4, day and night. The lint/test guard that fails if `sim/` imports three.js.

**Exit test.** Every district shell is positioned from `layout.ts` and nothing else; a test asserts no hard-coded coordinates outside layout; the three.js-in-sim guard fails when deliberately violated.

---

## M2 — The Spine ✅ complete ← *first milestone that teaches anything*

The core of the entire project. Build `SPEC.md` §3.2–§3.5: Gateway, Middleware Row, Resolver Junction, View Quarter, and the response path back out.

Plus the **trace engine**: a request modeled as an ordered sequence of stages, rendered as a mote travelling the Boulevard, with a scrubbable timeline. Pause at any stage and inspect the state at that point. `GET /p/aeron-chair/` is the canonical trace.

The trace engine is infrastructure — M3 through M8 are all built on it. Get its shape right before decorating anything.

**Exit tests.**
- A traced request produces the correct ordered stage list for `GET /p/aeron-chair/`.
- **The response stage order is exactly the reverse of the request stage order** through the arches. This is the assertion the project exists for.
- `URLResolver.resolve()` visibly rejects `""` and `c/<slug:slug>/` before matching `p/<slug:slug>/`, and the resulting `ResolverMatch` carries `kwargs={'slug': 'aeron-chair'}` and `url_name='product-detail'`.
- Traces are deterministic — identical across runs.
- Screenshot shows the mote mid-boulevard with legible arch labels.

---

## M3 — Explore ✅ complete

Orbit, fly, and walk cameras. Picking. The inspector panel — click any building, get the class, what it does, its `django/` module path, and its `SPEC.md` section. Command palette (`/`) searching every district, class, and concept by name.

**Exit test.** Every building placed by `layout.ts` is pickable and returns a non-placeholder inspector payload. A test enumerates buildings and asserts none has missing inspector content — no orphans.

---

## M4 — ORM District ✅ complete

`SPEC.md` §3.6. QuerySet Yard, Compiler Works, Connection Gate, Harbor Wall. The `lazy` palette token doing its job.

Ship the **QuerySet laziness** and **N+1 → `select_related`** scenarios with it; they are the district's reason for existing.

**Exit tests.**
- Chaining `filter().exclude().order_by()` produces zero outbound traffic and leaves `_result_cache` empty.
- First iteration fires exactly one query; second iteration fires zero.
- The N+1 scenario fires exactly `1 + N` queries; with `select_related` it fires exactly 1.
- Query parameters render in a channel separate from the SQL string.

---

## M5 — Template Works and Validation Hall ✅ complete

`SPEC.md` §3.7 and §3.8. Compile-once-then-cache. Variable resolution reaching back into `Context`. The `full_clean` station order.

**Exit tests.**
- Template compilation occurs once across repeated renders of the same template.
- Validation station order asserted as `_clean_fields` → `_clean_form` → `_post_clean`.
- A field that fails validation is **absent** from `cleaned_data`, and all errors are collected rather than stopping at the first.

---

## M6 — City Hall and the Guided Tour ✅ complete

`SPEC.md` §3.11 — the three-phase boot, animated as waves across the city. Then the chapter tour (`T`): scripted camera moves and narration layered over the M2 trace engine, ending with the first request arriving.

Tour chapters: the city assembles → a request arrives → the arches → the switchyard → your small building → the lazy foundry → the print works → the return journey → the reversal, revisited.

**Exit tests.**
- The boot sequence follows `apps_ready` → `models_ready` → `ready` in order, and ORM District is empty until phase 2.
- The tour runs start to finish without a stuck camera or a missing narration string; every chapter has an exit condition.

---

## M7 — Auth, Admin, Signals, Migrations ✅ complete

`SPEC.md` §3.9, §3.10, §3.12, §3.13. The lazy `request.user`. The Admin Annex constructing itself during `autodiscover()`. The Signals Tower firing in-band. The Migrations Yard diffing two states.

**Exit tests.**
- `request.user` stays hollow until touched, and touching it from a template fires a query.
- `post_save` receivers run inside the transaction and the request visibly waits.
- The autodetector diff produces the correct `Operation` list for a known model change.

---

## M8 — Scenario library ✅ complete

The remaining scenarios from `SPEC.md` §5: middleware ordering, missing migration, CSRF rejection, exception propagation, `atomic` rollback, `select_for_update` contention, `prefetch_related`, signals in-band.

Independent and incremental — ship one at a time, indefinitely.

**Exit test.** Each scenario states its teaching point in-app, is reachable from the command palette, and has a test asserting its characteristic observable (query count, stage order, or failure point).

---

## M9 — Ground Truth panel ✅ complete

`src/observability/`. Opt-in, lazy-loaded Pyodide running **real Django 6.0**. Run a real request through a real `WSGIHandler` and show the actual middleware list, the actual `ResolverMatch`, and the actual `connection.queries` — side by side with what the city modeled.

This is the analog of PGSimCity's PGlite panel, and it is the strongest possible answer to "is this thing accurate?" It also turns any modeling error into a visible, reportable diff.

**Exit tests.**
- Bundle-size test proves Pyodide is absent from the main bundle.
- The city loads and functions normally with Pyodide blocked at the network level.
- For the canonical trace, the real middleware list matches the modeled one.

---

## M10 — Polish and publish ✅ complete (deploy pending)

Day/night refinement. Accessibility: keyboard navigation, reduced-motion, contrast, and a text-mode fallback for the trace so the content is reachable without WebGL. `README.md`, `CONTRIBUTING.md` (the metaphor rules, so outside PRs stay coherent), license, Pages deploy.

**Exit test.** Reduced-motion honored ✅; the full trace is comprehensible without a mouse or a GPU ✅; entry bundle 635 kB / 166 kB gzipped, guarded by a test ✅. **Deployment itself is not done** — GitHub Pages has never been enabled, so the Pages workflow failed on every push and nothing has been published. See Open items → Publishing state.

---

## M11 — ORM Depth ✅ complete

The ORM District was the largest plot in the city and held three boxes on bare ground, while `SPEC.md` §3.6 already promised `_iterable_class`, a `Query` tree, join promotion, `ConnectionHandler`, nested `atomic` chambers and a barred gate. This closed that gap, and added the machinery the rest of the city can now borrow.

**What landed.** One schema shared with the Migrations Yard. A `QueryPlan` that both the SQL renderer and the row executor derive from, so the statement on screen cannot disagree with the rows. `Manager` as a building distinct from `QuerySet`. Thirteen lookups, `Q` objects, `alias_map`, and the compiler's stations in Django's order. Nine works across a read row, a spur and a write row. Buildings that react to the request. A 2D Query Anatomy panel. Reverse relations, `prefetch_related` done over the side that needs it, `only()`/`defer()` and the second N+1. `save()`, `delete()`, `Collector`, and `atomic` as literal nested chambers. Four settings that change the trace.

**What it corrected.** Verifying against a real Django 6.0.7 rather than from memory caught three claims that were wrong:

- `exclude()` across a non-null foreign key does **not** force a `LEFT OUTER JOIN` — §3.6.2 said it did. In this schema `LEFT OUTER` comes from reverse relations, and `exclude()` across one compiles to `NOT EXISTS` rather than a join at all.
- `prefetch_related` was modelled over a *forward* foreign key, which is not the case it exists for.
- `count()` fetched every row and filled `_result_cache`.

**Enforcement added.** `honesty.test.ts` fails the build when a building names a symbol without citing a source file and a documentation page, when a citation pins itself off `stable/6.0.x`, when SPEC §6 and the in-app disclosures disagree, when a stage outside Middleware Row says "middleware", or when a settings knob describes itself rather than what it changes.

**Exit tests.** All green: 398 tests, `typecheck`, `build`, 38/38 `probe` checks, and `npm run truth` reports *"Django 6.0.7 · The city matches Django exactly."* (Counts were recorded as 383 and 37/37 when M11 landed and had drifted; re-measured 2026-07-31.)

**The Ground Truth panel now compares SQL.** It writes `store/models.py` to Pyodide's filesystem as a real app on the import path, creates the tables, loads the city's own fixtures, and compares `SQLCompiler.as_sql()` output **character for character** for every view the city says makes a query. As of 2026-07-31 all three are identical, including quoting, column order and where the placeholders fall.

Two things had to be fixed to get there, and neither was about models. The app has to be a real module on `sys.path`, because `ModelBase` builds the classes at import time and `Apps.populate()` does that importing in its second phase — assembling a module by hand raises `AppRegistryNotReady`, which is the City Hall lesson met in person. And `connection.queries` had been empty for a more basic reason than missing models: Pyodide runs inside a browser event loop, so Django's `@async_unsafe` guard refused every database call. No query could run at all.

---

## M12 — The render pipeline ✅ complete

The city's model is accurate and its renderer is not built. `engine/viewer.ts` calls `renderer.render(scene, camera)` under an `AmbientLight(0.6)` plus one directional light, with output colour space and tone mapping unset. Ambient light has no direction, so `MeshStandardMaterial` gets no specular response and no form — which is why the arches read as flat purple cutouts rather than objects. This milestone builds no new geometry; everything already standing looks better the moment it lands, and everything built afterwards inherits it. See `SPEC.md` §4.1–§4.3.

**What lands.** Indirect light from a generated environment map rather than an `AmbientLight`, plus a key and a fill. Output colour space and a per-mode tone-mapping operator. An `EffectComposer` chain — render, ambient occlusion, bloom, anti-aliasing, output with the colour grade fused in so it costs no extra fullscreen pass. A sky dome and fog for aerial perspective. And `theme.mat()` / `theme.neon()` in `core/theme.ts`, without which bloom cannot carry meaning.

Everything needed ships inside the `three` package, so the one-runtime-dependency rule holds.

**Day mode is tuned first.** Night's legibility rides entirely on bloom threshold and emissive discipline; day's does not, because hue and value do the work. `structure` is `#05130E` at night — near-black — which is why the current shots read as diagram-on-void. Night keeps working and gets its own pass in M13. Cheap to reverse: the operator is one line per mode.

**Two hazards, both known before starting.**

- `bundle.test.ts` fails over 1.2 MB and the entry chunk is 675,686 B today. The post passes add roughly 100–150 kB. It should fit — verify rather than assume.
- `tools/shoot.mjs` rasterises WebGL in software. A multi-pass composer will make screenshots crawl or time out, so the lowest quality tier must bypass the composer entirely. Without that, the screenshot that proves the work is the thing the work breaks.

**Exit tests.** All green: 418 tests, `typecheck`, `build`, 42/42 `probe`. Entry chunk 792.70 kB — up 115.84 kB for the post chain, against a 1.2 MB cap. `renderer.test.ts` asserts the pass order and the tier table; `probe` asserts the *running* composer matches that table, because a composer needs a GPU and Vitest cannot build one.

**What it corrected.** Four things were wrong on the first pass, and three of them only showed up in a rendered frame:

- **The fill light ignored its own colour.** `RigSpec` declares `fill.color`, and the code set the fill from `sky.zenith` instead. Day's zenith is a saturated blue, so every up-facing surface — above all the 306 × 242 ground plate — turned pale blue and read as haze rather than as ground. The city looked *worse* than before the milestone.
- **Fog started inside the city.** Hard-coded `near: 220` against a city of radius 195. Now stated in radii and resolved against `CITY_RADIUS`, which makes "outside the city" a property of the numbers rather than a coincidence.
- **Ambient occlusion did nothing.** `GTAOPass`'s default radius is 0.25 world units, meant for a scene measured in single digits. The pass ran, cost its frame time, and changed nothing. Sized to a building base instead.
- **The reported pass chain was minified nonsense.** `passNames()` read `constructor.name`, which the production bundle mangles — `GTAOPass` and `UnrealBloomPass` both came back as `e`. The debug surface was useless in exactly the artefact readers load. Names are now recorded as passes are added, and cross-checked against `composer.passes.length`.

**What is honestly still thin.** Ambient occlusion is measurable but subtle: the composer changes 44.7% of pixels with a max delta of 177, yet the city is eleven solid boxes on a flat plane and occlusion needs corners. It will earn its cost in M13. And the night rig had to be lifted above where the "matte structure, neon meaning" principle would put it, because night is `DEFAULT_THEME` and almost nothing uses `neon()` yet — lower it again as M13 and M14 give the city things that are meant to glow.

---

## M13 — Layout, massing, and density ✅ complete

`world/scene.ts:43` renders every district without a builder as one solid `BoxGeometry` at full district height — City Hall is a 40×24×40 block. Eleven of seventeen districts are that box, and a district's own massing hiding its contents is the second reason the city reads as a diagram. For scale: PGSimCity's `world/` is roughly 30,000 lines against our 1,134, and its four largest district modules are each over 1,900.

**What lands.** Districts become decks — a low platform with a legible edge, per `SPEC.md` §4.3 — so `height` in `layout.ts` becomes the envelope buildings may occupy rather than the height of a slab. The eleven bare districts get real geometry. Roads along the existing `ROUTES`. Level of detail keyed to camera altitude. Label occlusion, which `engine/labels.ts` does not do today. Night mode's pass, deferred from M12.

**The guard has to change first, and get stronger.** `core/guards.ts:28` bans coordinate literals anywhere in `world/**` outside `layout.ts`, which as written blocks the thousands of local offsets detailed modelling needs. Per the amended rule in `CLAUDE.md`, district modules build detail in local space on a root `Group` whose position comes from layout, `findHardCodedCoordinates` permits literals in a file marked `@local-space`, and a new `world/anchoring.test.ts` asserts every district builder returns an object sitting on its layout anchor. That is a stronger claim than the string search made — trade a weak guard for a real one, and land it with a red case.

**What landed.** 462 tests, `typecheck`, `build`, 42/42 `probe`. Entry 796.00 kB.

`world/` is now one module per district under `world/districts/`, each exporting `{ build, animate? }`, assembled by a `Record<DistrictId, DistrictModule>` — so a district added to layout without geometry is a type error. `spine.ts`, `works.ts` and `orm.ts` are retired, and the animators moved to live beside the geometry they drive rather than in a single file reaching into districts other modules built. `world/parts.ts` holds the shared `block` and `deck`.

Every district is now a deck — a low platform with a legible kerb in the district's own colour — and all eleven that were bare boxes have real geometry: City Hall's three boot phases as three climbing tiers, Signals Tower as a mast with collars, Admin Annex as a grid of small uneven buildings (a whole town from one line in `urls.py`), Harbor Wall buttressed, the depots as shed rows.

**The guard swap.** `findHardCodedCoordinates` now permits literals in a file that declares `@local-space`, and the price is `world/anchoring.test.ts`: every district's root group must sit on its layout anchor and its geometry must stay inside its plot. That is a stronger claim than the string search made — it checks where geometry lands rather than how source is spelled — and it immediately earned its keep by catching ten districts pushed through their own ceiling by the deck's height. `architecture.test.ts` restricts the marker to `world/districts/` and `world/parts.ts`, so the hatch cannot spread.

**Roads, level of detail, and labels.** 474 tests, 46/46 `probe`.

`ROUTES` is new in `layout.ts` — the milestone's original text said "roads along the existing `ROUTES`", but there was no such thing; that was borrowed from PGSimCity's layout. Four routes, each a real code path rather than a decorative street: the Boulevard, the two spurs that leave View Quarter in opposite directions because a query and a render both start there, and the harbor spur, the only road out of the city. Derived from the districts they connect, so a district that moves takes its road with it.

`engine/lod.ts` culls detail above an altitude — buttresses, porches, mast collars. A test asserts it can never mark anything a district's claim depends on: culling the seven arches would be a legibility bug wearing an optimisation's clothes.

`engine/labels.ts` gained distance culling in city radii, round-robin occlusion testing, and screen-space collision resolution. Staggering the arch labels' heights was never going to be enough — seven class names within a few metres overlapped each other and the buildings behind them, and a smear of overlapping text says less than one name would. The nearest label wins its space, ranked by distance as a fraction of its own reach so a district label read from far away and an arch label read from the street each compete on their own terms.

**What it corrected.** Two defects that only a rendered frame could show, both found after the tests were green:

- **Client Sky was occluding half the city's labels.** Ray-testing the whole scene made its translucent sheet an occluder, and it spans the entire Boulevard at y = 60 — so from any overhead camera every label beneath it vanished, taking all seven middleware names, the resolver, the view and the template works with them. Occluders are now collected once and exclude anything transparent: something you can see through cannot hide anything.
- **The roads were invisible.** Painted `structure`, which is the ground plate's own token, so every road was drawn in exactly the colour of the surface it lay on. They are `brand.dark` now — SPEC §4 already reserves that for chrome, and a road must not borrow a token that means something else or the city starts asserting that the Boulevard is middleware.

---

## M14 — Data structures as shapes 🔶 four of eight shapes built

The thing PGSimCity does best is render actual structures: 1,024 buffer tiles whose height is `usage_count`, real B-trees with a doubly-linked leaf chain, lock partitions with wait-for edges. Django's equivalents are already modelled in `sim/` and currently reach the reader only as flat rows in a 2D panel, so this milestone is **geometry, not new Django claims** — which is why it is cheap and why it carries no honesty risk.

Candidates, all already in `sim/`:

| Shape | Modelled in | Why it teaches |
|---|---|---|
| `Query.alias_map` as a join graph | `sim/orm/query.ts` | Base table as a plinth, one bridge per join, INNER solid vs LOUTER hollow, the `T2` self-alias as a visibly duplicated plinth |
| The `Q` / `WhereNode` tree | `sim/orm/query.ts` | A real branching tree, AND/OR/NOT, over Compiler Works |
| `Context.dicts` as a literal stack | `sim/templates.ts` | Resolution is a probe descending from the top tray until it hits. It genuinely is a stack, and it is one of Django's best aha moments |
| The template `NodeList` | `sim/templates.ts` | An actual AST, with `{% for %}`'s child `NodeList` as a subtree |
| `fields` / `cleaned_data` / `errors` | `sim/forms.ts` | Three racks side by side. A field that fails validation is *absent* from `cleaned_data`, so its slot is visibly empty while a card appears in `errors` — the lesson becomes geometric |
| `_result_cache` as rows | `sim/orm/store.ts` | Positional tuples arriving as pallets. `None` versus filled is laziness made literal |
| `_prefetched_objects_cache` | `sim/orm/queryset.ts` | Each parent row physically carries its own bucket of children, which is exactly what a Python-side join is |
| The savepoint stack | `sim/orm/connection.ts` | Real depth and real names; `SPEC.md` §3.6 already promises nested chambers and nothing builds them |

Deliberately **not** on the list: `MigrationGraph` as a DAG, which would be the best-looking of the lot but needs simulation work first — `sim/migrations.ts` is a flat state diff with no dependency graph. And re-shaping `_middleware_chain` into an onion, because SPEC §3.3 makes Middleware Row two-sided arches on purpose and geometry is a claim.

Order is deliberately left open until M12 has landed, because geometry authored under untrustworthy lighting gets judged wrong.

**Exit test.** Each shape asserts its structure, not its existence: the join graph's edge count and join kinds match `alias_map`; the context stack's depth matches `Context.dicts`; the empty `cleaned_data` slot corresponds to exactly the field that failed. Plus rendered inspection, per `CLAUDE.md`.

### What landed

491 tests, `typecheck`, `build`, 46/46 `probe`. `world/shapes/` holds the layout algorithms as pure functions with no three.js, which is what makes the exit condition checkable at all — geometry built from a wrong layout renders perfectly well.

**`Query.alias_map` as a join graph**, south of the row that produces it: a plinth per alias, a bridge per join, INNER solid and LEFT OUTER hollow because that difference belongs to the join and not to the table. Built from the richest `alias_map` the city's own traces contain — `GET /c/seating/`, whose `category__slug` lookup spans a relation — taken from a real trace so the graph cannot describe a query the city does not run.

**The three form racks** in Validation Hall: `fields`, `cleaned_data`, `errors` in parallel, every slot keeping its base plate whether filled or not. That is what makes an absence legible — a missing block over a present plate reads as "nothing came through here", where drawing nothing at all would read as "there was never a field here".

**A contract change, deliberately.** `OrmAlias` in `core/types.ts` gained `parentAlias` and `parentColumn`. `alias_map` is a graph and a `Join` knows which alias it hangs off; the contract dropped that, which is fine for printing rows and not fine for drawing them. Without a parent, geometry would have to guess which table a join attaches to, and a guessed edge is a confident false statement a reader cannot distinguish from a true one. `sim/orm/query.ts` had recorded both all along.

### What it corrected

Validation Hall's own district token **is** `error` — SPEC §4 gives red to validation failure and this is the hall where it happens. So a red error card would have been a red block in a red district. The contrast now comes from the other two racks instead: `fields` is `lazy` (a `FieldSpec` is inert until bound data arrives), `cleaned_data` is `brand.light` (a value that got through), and `errors` keeps `error`.

**`transaction.atomic` as nested chambers.** SPEC §3.6 has promised this since M11 and nothing built it — the Atomic Airlock was one box, so a nested `atomic()` looked exactly like a flat one. Three chambers now, each strictly inside the last, and the airlock's geometry *is* the nesting rather than containing it. Containment rather than a row, because a savepoint is a marker inside a transaction and rolling back to one leaves the transaction open. The walls are open enclosures: a solid outer chamber encloses its children completely and you see one block, which is the reading the shape exists to prevent.

The statements and savepoint names are observed, not written down — `nestedAtomicFrames` runs the real `atomic` and reports `BEGIN`, then `SAVEPOINT "s1_x1"`, then `"s1_x2"`. A list in the geometry would be a second, unverified account of something the model already does.

**`_result_cache` as pallets in the QuerySet Yard.** SPEC §3.6.1 calls this the best animation in the project, and until now the yard only changed *colour* when `_fetch_all` ran — colour says something happened, pallets say what. Built to capacity and revealed by the animator, in a fixed fill order so a pallet never shifts as its neighbours arrive; allocating on evaluation would allocate in the frame loop. Latched, because the second pass over the same `QuerySet` costs nothing *precisely* because the rows are still there.

`None` and an empty list are kept apart in code and in the shape. Both draw zero pallets, so the yard's own colour carries the difference — an evaluated query that matched nothing has still been executed, and collapsing the two would undo the district's central lesson.

**Honest limitation:** the canonical trace is `filter(slug='aeron-chair')` on a unique slug, so it fills exactly *one* pallet. The storefront query returns several, but `GET /` has no UI entry point — the same gap already recorded for `POST /checkout/`. The shape is capacity-12 and tested against the trace's own numbers; the city simply never asks it for more than one yet.

### Still to build

Four of the eight candidates: the `Q`/`WhereNode` tree, the template `NodeList` as an AST, `Context.dicts` as a literal stack, and `_prefetched_objects_cache` as buckets each parent carries.

**`Context.dicts` needs simulation work first.** `sim/templates.ts` does not model `Context` as a stack at all — a `{% for %}` copies the context object and adds the loop variable rather than pushing a `ContextDict`. Django's `Context` has `dicts`, `push()`, `pop()`, and resolves from the top down. The shape cannot be drawn honestly until the model has the structure, so this is an ORM-Depth-style task rather than a geometry one.

**The racks now teach it.** They read a `form` snapshot carried on the trace's stages — a new channel on `TraceStage`, parallel to `orm` and added for the same reason: `detail` is strings, and strings cannot tell geometry which of three racks a field is missing from. A new scenario, *the invalid form*, fails `quantity` in `to_python` and `address` in `validate`, and the city shows three fields declared, one value through, two empty slots and two error cards. Before a form is bound both derived racks are empty, which is honest — `form.errors` is a lazy property and touching it is what runs `full_clean`.

Two defects surfaced doing it. Every scenario was catalogued under `orm-district`, so choosing a form scenario flew the reader to the wrong district; `Scenario` now names its own. And LOD and the rack animator both drove `.visible` on the same objects, so LOD overwrote the animator and lit all nine slots — the suite was green and the frame was wrong. The racks are no longer marked as detail, and a test asserts nothing is ever owned by both.

---

## Open items

- **Trademark licenses.** **Resolved.** The name is **DjangoSimCity**. The [DSF Trademark License Agreement](https://www.djangoproject.com/trademarks/) has been obtained; the "SimCity" half is handled by the PGSimCity-style non-affiliation disclaimer in `NOTICE`. Both disclaimers ship in the repo — see [NOTICE](NOTICE).
- **Publishing state.** The repo is fresh: a new `origin` remote and a first commit, with `ci.yml` and `pages.yml` both live. GitHub Pages must be enabled once in **Settings → Pages → Source: GitHub Actions**; after that, pushes to `main` build and deploy. The old private-repo history and the deliberate disable are gone with the previous repository.
- **License.** **Resolved.** Apache-2.0 for the whole repo, mirroring PGSimCity. Attribution line deliberately left blank for now — a decision deferred, not forgotten.
- **Django version bumps.** 6.1 is at RC. Decide whether to track releases or pin to 6.0 long-term. Model honesty means a bump is a real audit of `SPEC.md`, not a version-string edit.

## Deferred — possible future districts

Deliberately out of scope for now. Revisit only after M10.

- **A load-driven city** — the PGSimCity-shaped version: a fixed-step world tick, requests arriving on their own, and consequences that persist while you watch. **Parked deliberately**, with the research recorded here so it does not have to be redone.

  The thesis it would need is *"Django is the middle of a sandwich — a pool of workers it does not own runs it, a database it does not own serves it."* Pressure comes from arrival rate × queries-per-request against workers × connections, and the payoff is the N+1 lesson at deployment scale: drop `select_related` and watch throughput collapse rather than watch a query counter change.

  **Why it is parked.** Every mechanism below only advances *because a request arrived*. Django has no background process — nothing analogous to autovacuum, bgwriter or the checkpointer — so the only honest source of continuous motion is traffic, and traffic means many workers. But how many `WSGIHandler`s exist is gunicorn's business, not Django's, and `SPEC.md` §3.1 puts the WSGI server outside the city on purpose. It is not unprecedented — PGSimCity brings `archive_command`, pgBackRest and Patroni inside a clearly labelled ownership boundary, and the Harbor Wall is already that boundary on the other side — but it is a real change to what the city claims to be, and it should be chosen, not drifted into.

  **What was verified against `stable/6.0.x`, and is true regardless:**

  - `django_session` rows accumulate. Only `clearsessions` removes them, via `SessionStore.clear_expired()` → `get_model_class().objects.filter(expire_date__lt=timezone.now()).delete()`. Its own help text says *"Can be run as a cronjob."* This is the closest thing Django has to a vacuum analogue.
  - `LocMemCache` is **per-process**: `_caches`, `_expire_info` and `_locks` are module-level dicts keyed by name, so N workers means N independent caches. `_set()` checks `len(self._cache) >= self._max_entries` then `_cull()` drops `len(self._cache) // self._cull_frequency`. `BaseCache` defaults are `TIMEOUT` 300, `MAX_ENTRIES` 300, `CULL_FREQUENCY` 3.
  - Connections carry an age: `close_at = None if max_age is None else time.monotonic() + max_age`, and `close_old_connections` runs on **both** `request_started` and `request_finished`.
  - `cached.Loader.__init__` sets `self.get_template_cache = {}` — per-process, and warm for the life of the process.

  Convenient plots that turned out to be false, and must not be built: `connection.queries` growing without bound under `DEBUG` (see §6.9 — it is cleared every request and capped at 9000).

  A trap worth inheriting from PGSimCity if this is ever unparked: its `batch = tps / NOMINAL_TRIPS` is *deliberately not* a controller, because sizing it from the measured trip rate closed a feedback loop that cancelled every bottleneck in the model — achieved throughput tracked the knob at 0.90–1.00 even with `shared_buffers` starved. Achieved throughput has to be an output.

- **Async / ASGI** — `ASGIHandler`, async views, `sync_to_async` / `async_to_sync`, Channels, modeled as a parallel transit system alongside the sync Boulevard. The highest-value deferred item; the sync/async boundary confuses everyone.
- **Django REST Framework** — a serializers/viewsets/routers quarter. Realistic for most Django jobs, but DRF is not Django and roughly doubles the surface.
- **Production topology** — gunicorn, nginx, Redis, Postgres as outer districts, showing where Django actually sits.
- **Point-it-at-my-project** — generate a city from an arbitrary Django codebase rather than the built-in demo. A different product, but the layout engine would already be most of the way there.
