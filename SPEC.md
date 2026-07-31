# SPEC — the Django → city mapping

**Modeled version: Django 6.0.x.** Every symbol named in this document has been verified against `django/django` branch `stable/6.0.x`. If you add a symbol, verify it first and cite the module path.

This is the domain truth for the project. `world/layout.ts` owns the exact coordinates; this document owns the topology and the meaning.

---

## 1. The demo project

The city is not a generic diagram. It is **one specific Django project**, rendered. Everything in the city — every table, road, and building — belongs to this codebase, and the inspector can always show you the source it corresponds to.

**Project: `meridian`** — a small e-commerce store. Chosen because it produces genuine `atomic()` blocks, real `select_for_update` contention, and the most instructive N+1 problem in web development.

### `store/models.py`

```python
class Category(models.Model):
    name = models.CharField(max_length=100)
    slug = models.SlugField(unique=True)

class Product(models.Model):
    sku = models.CharField(max_length=32, unique=True)
    name = models.CharField(max_length=200)
    slug = models.SlugField(unique=True)
    price = models.DecimalField(max_digits=10, decimal_places=2)
    stock = models.PositiveIntegerField(default=0)
    category = models.ForeignKey(Category, on_delete=models.PROTECT, related_name="products")

class Customer(models.Model):
    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    shipping_address = models.TextField()

class Order(models.Model):
    class Status(models.TextChoices):
        PENDING = "pending", "Pending"
        PAID = "paid", "Paid"
        SHIPPED = "shipped", "Shipped"

    customer = models.ForeignKey(Customer, on_delete=models.PROTECT, related_name="orders")
    status = models.CharField(max_length=16, choices=Status, default=Status.PENDING)
    placed_at = models.DateTimeField(auto_now_add=True)

class OrderItem(models.Model):
    order = models.ForeignKey(Order, on_delete=models.CASCADE, related_name="items")
    product = models.ForeignKey(Product, on_delete=models.PROTECT)
    quantity = models.PositiveIntegerField()
    unit_price = models.DecimalField(max_digits=10, decimal_places=2)
```

### `meridian/urls.py`

```python
urlpatterns = [
    path("", views.storefront, name="storefront"),
    path("c/<slug:slug>/", views.category_detail, name="category-detail"),
    path("p/<slug:slug>/", views.product_detail, name="product-detail"),
    path("cart/", views.cart, name="cart"),
    path("checkout/", views.CheckoutView.as_view(), name="checkout"),
    path("orders/<int:pk>/", views.OrderDetailView.as_view(), name="order-detail"),
    path("admin/", admin.site.urls),
]
```

### The two canonical traces

Every camera path, tour chapter, and scenario is built on one of these.

- **`GET /p/aeron-chair/`** — the **read path**. Function view, one `Product` lookup, template render. This is the tour's first trace and the simplest complete journey through the city.
- **`POST /checkout/`** — the **write path**. Class-based view, `Form.full_clean()`, `atomic()` with a savepoint, `select_for_update` on stock, `INSERT` into `Order` and `OrderItem`, `post_save` signals firing, then a redirect. This is where the city gets interesting.

---

## 2. City topology

The request travels along **+X**, the Boulevard. Read the city west→east and you are reading the request pipeline in order.

```
                 CLIENT SKY (above, y > 40)
                        │
   CITY HALL      ┌─────▼─────────────────────────────────────────────┐
   (west, -X)     │  GATEWAY → MIDDLEWARE ROW → RESOLVER → VIEW QTR  │  → RESPONSE
   boot only      └──┬──────────────┬────────────────┬───────────────┘
                     │              │                │
        SIGNALS TOWER (center, wires to everything)  │
                     │                               │
              AUTH & SESSIONS              TEMPLATE WORKS (north, +Z)
              (behind arches 2 & 5)        VALIDATION HALL (north)
                     │
              ORM DISTRICT (south, -Z)
                     │
              HARBOR WALL — the database. The city ends here.
              MIGRATIONS YARD (dockside)
```

Peripheral, off the main spine: **Admin Annex** (branches from the Resolver), **Static Depot**, **Cache Warehouse**, **Command Depot**.

---

## 3. Districts

Each district lists: what it looks like, the Django symbols it models, what animates, and what the inspector shows.

### 3.1 Client Sky

**Form.** Open air above the city. Requests arrive as descending motes, one per HTTP request.

**Models.** The WSGI server (gunicorn, `runserver`) is deliberately *outside* the city, at the horizon. The city begins where Django begins.

**Disclosed simplification.** Real concurrency is flattened. By default one request is in flight so it can be followed; scenarios can raise the count.

---

### 3.2 The Gateway

**Form.** A single arch at the city's west edge. Everything enters here.

**Models.**
- `django.core.wsgi.get_wsgi_application()` — the `application` object the server calls
- `django.core.handlers.wsgi.WSGIHandler.__call__` — the entry point
- `django.core.handlers.wsgi.WSGIRequest` — constructed from the raw `environ` dict

**Animation.** A mote descends from Client Sky as a raw `environ` — an unstructured cloud of strings. Passing through the arch it *crystallizes* into a structured `HttpRequest` object. This transition is the point: Django's first act is turning a CGI-era dictionary into a Python object.

**Inspector.** `request.method`, `request.path`, `request.GET`, `request.META`, `request.headers`. Show that `request.user` does **not exist yet** — it is attached later, in Middleware Row. This absence is a teaching moment; make it visible.

---

### 3.3 Middleware Row

The most important district in the city. Get this one right.

**Form.** A colonnade of seven arches along the Boulevard, in `MIDDLEWARE` order. Each arch is **two-sided**: the west face is the request path, the east face is the response path. A request passes *through* every arch going east, reaches the far end, and returns *back through every arch* going west. The onion, made walkable.

**Models.**
- `django.core.handlers.base.BaseHandler.load_middleware()` — builds the chain at startup by wrapping each middleware around the previous handler, **in reverse**, so that the first entry in `MIDDLEWARE` ends up outermost
- `BaseHandler._middleware_chain` — the resulting single callable
- `BaseHandler._view_middleware`, `_template_response_middleware`, `_exception_middleware` — the three side-lists collected during loading
- `BaseHandler.get_response()` / `get_response_async()` — public entry
- `BaseHandler.adapt_method_mode()` — the sync/async adaptation, using `sync_to_async` / `async_to_sync`

The default seven arches, in order:

| # | Arch | Class |
|---|---|---|
| 1 | Security | `django.middleware.security.SecurityMiddleware` |
| 2 | Sessions | `django.contrib.sessions.middleware.SessionMiddleware` |
| 3 | Common | `django.middleware.common.CommonMiddleware` |
| 4 | CSRF | `django.middleware.csrf.CsrfViewMiddleware` |
| 5 | Authentication | `django.contrib.auth.middleware.AuthenticationMiddleware` |
| 6 | Messages | `django.contrib.messages.middleware.MessageMiddleware` |
| 7 | Clickjacking | `django.middleware.clickjacking.XFrameOptionsMiddleware` |

Django 6.0 also ships `django.middleware.csp.ContentSecurityPolicyMiddleware` (new in 6.0), but it is **not** in the default `startproject` template. Model it as a *dark, unbuilt* eighth arch the user can switch on — a nice way to show what adding middleware does.

**Animation.**
- **Descent (eastbound):** the request mote passes through arches 1→7. Arch 2 attaches `request.session`. Arch 5 attaches `request.user` — render it as a `SimpleLazyObject`, a *hollow* shell that only fills in when something touches it. Arch 4 checks the CSRF token on unsafe methods.
- **Three side-hooks:** after the resolver has matched but before the view runs, `_view_middleware` fires (`process_view`); on the way back, `_template_response_middleware` fires (`process_template_response`) for responses that have a `render()` method; on an exception, `_exception_middleware` fires (`process_exception`). Show these as *side doors* on the arches, not part of the main flow, because that is exactly what they are.
- **Ascent (westbound):** the response climbs back through 7→1. Arch 7 stamps `X-Frame-Options`. Arch 2 writes the session cookie. **The reversal is the lesson.** Make it unmissable: the camera should be able to sit at arch 1 and watch the same mote pass twice.

**Inspector.** For each arch: the class, which hooks it implements, what it reads from the request, what it writes to the response.

---

### 3.4 Resolver Junction

**Form.** A railway switchyard. One track in from the west; a fan of tracks out, one per `urlpatterns` entry. `include()` is a track that leads to *another switchyard* — nesting is spatial.

**Models.**
- `django.urls.resolvers.URLResolver.resolve(path)` — walks `url_patterns` in order, first match wins
- `URLResolver.url_patterns` — a `cached_property`; the URLconf is parsed once, not per request
- `django.urls.resolvers.URLPattern.resolve(path)`
- `RoutePattern` — what `path()` builds; `RegexPattern` — what `re_path()` builds. Both expose `match(path)`
- `django.urls.resolvers.ResolverMatch` — the output, with attributes `func`, `args`, `kwargs`, `url_name`, `app_names`, `app_name`, `namespaces`, `namespace`, `route`, `tried`, `captured_kwargs`, `extra_kwargs`, `view_name`, `_func_path`
- `django.urls.exceptions.Resolver404` when nothing matches

**Animation.** The mote enters and the switch points **test each track in order**, visibly rejecting non-matches. `/p/aeron-chair/` bounces off `""`, off `c/<slug:slug>/`, then latches onto `p/<slug:slug>/`. Show the `slug` converter *extracting* `"aeron-chair"` from the path and depositing it into `kwargs` — this is where a URL becomes a function argument, and it should look like it.

On a 404, show `tried` — the full list of everything that was attempted. That list is the debug page everyone has stared at.

**Inspector.** The resulting `ResolverMatch`, fully expanded. Emphasize `url_name` and `route`, because those are what `reverse()` and `{% url %}` use — and draw the reverse arrow to show `reverse()` running the switchyard backwards.

---

### 3.5 View Quarter

**Form.** A small, plain building. **Deliberately small.** Every other district dwarfs it.

This is the most important design decision in the city: *your code is a tiny part of the machine.* An engineer new to Django writes views and assumes views are Django. Standing in View Quarter and looking back down the Boulevard at seven arches and a switchyard corrects that in one glance.

**Models.**
- The plain function view: `def product_detail(request, slug): ...`
- The class-based view: `View.as_view()` → `View.setup()` → `View.dispatch()` → `get()` / `post()`, with method resolution via `http_method_names`
- `BaseHandler.make_view_atomic()` — wraps the view in a transaction when `ATOMIC_REQUESTS` is set. Render as an optional dome over the whole quarter
- `BaseHandler.check_response()` — the guard that raises when a view returns `None`

**Animation.** The mote enters, the view body executes, and any ORM or template work is dispatched as *outbound traffic* to the districts south and north. The view sits and waits — visibly blocked — until they return.

**Inspector.** The view source, the `args`/`kwargs` it received, and for CBVs the MRO chain, since class-based view inheritance is a known cliff for newcomers.

---

### 3.6 ORM District

South of the Boulevard, and the largest plot in the city. A read walks a row of five works west to east, in the order a query passes through them; following a relation is a **spur** to the north, because it goes *back* to the gate rather than onward.

| Slot | Work | Label | Owns |
|---|---|---|---|
| 0 | Manager Gatehouse | `Manager` | `BaseManager`, `from_queryset`, `ManagerDescriptor` |
| 1 | QuerySet Yard | `QuerySet` | `_chain`, `_clone`, `_result_cache`, `_fetch_all` |
| 2 | Query Assembly | `Query` | `add_q`, `solve_lookup_type`, `setup_joins`, `alias_map`, `WhereNode` |
| 3 | Compiler Works | `SQLCompiler` | the stations, and `as_sql()` |
| 4 | Connection Gate | `CursorWrapper` | `connections`, `execute()`, `connection.queries` |
| 5 | Relation Sidings *(spur)* | `ForwardManyToOneDescriptor` | following a relation on a loaded instance |
| 6 | The Atomic Airlock *(write row)* | `transaction.atomic` | `BEGIN`/`COMMIT`, savepoints, `on_commit` |
| 7 | The Barred Gate *(write row)* | `select_for_update` | a held row lock |
| 8 | Collector Yard *(write row)* | `Collector` | the cascade survey, and what refuses |

The slot indices are a contract between `sim` and `world` and are named in `ORM_SLOT` (`src/core/types.ts`), because neither layer may import the other and a bare `slot: 2` silently changes meaning when a work is inserted.

**Geometry is the claim.** Heights climb west to east and the first three works are painted with the `lazy` token: everything up to and including building the `Query` is free, and the district only turns amber where SQL is produced and sent. The sidings stand low and behind the row, because a relation followed on an instance you already have is a detour, not a step.

**The write row**, south of the read row, is where `POST /checkout/` goes.

The **Atomic Airlock** is nested chambers, literally: the outermost `atomic()` is `BEGIN`/`COMMIT` and everything inside it is `SAVEPOINT "s1_x1"` / `RELEASE SAVEPOINT`. An inner block that raises emits `ROLLBACK TO SAVEPOINT` *and then releases it* — the savepoint does not linger — while the outer block still commits. `on_commit()` callbacks wait on a shelf outside the chamber and run only after the outermost `COMMIT`; they do not run at all if it rolls back. That is the contrast worth the adjacency to the Signals Tower: `post_save` fires **inside** the transaction and the request waits for it.

The **Barred Gate** adds `FOR UPDATE` and refuses to run outside a transaction — a lock released the instant the statement finished would protect nothing. See the disclosure in §6 about what sqlite3 does here.

The **Collector Yard** surveys before it demolishes. `Collector.collect()` walks every relation pointing at the row *before* a single `DELETE`, which is why one delete can take out a table you forgot about and why `PROTECT` stops it dead — in Django, in the collector, not at the database. `can_fast_delete()` is the shortcut: when nothing cascades on from the children and no signal receiver needs them in hand, they go in one bulk `DELETE` keyed on the parent and are never fetched at all. Verified against 6.0.7:

```sql
BEGIN
DELETE FROM "store_orderitem" WHERE "store_orderitem"."order_id" IN (%s)
DELETE FROM "store_order" WHERE "store_order"."id" IN (%s)
COMMIT
```

#### 3.6.1 QuerySet Yard and the Manager Gatehouse

**`_iterable_class`.** `values()` and `values_list()` swap what `_fetch_all` builds, and the SQL changes with them: a values query aliases every column (`SELECT "store_product"."name" AS "name"`) and yields dicts, tuples or bare scalars rather than model instances. `values_list(..., flat=True)` with more than one field raises — verified message: *"'flat' is not valid when values_list is called with more than one field."*

**`only()` / `defer()` and `DeferredAttribute`.** `only('name')` selects `id, name` — the primary key always comes, because without it there is nothing to go back to the database *with*. Touching a column that was left behind costs one query per row: `SELECT "id", "price" ... WHERE "id" = %s`. This is a second N+1 and it surprises people, because `only()` was supposed to make things faster.

**Reverse relations.** Nothing on `Order` declares `items`; it exists because `OrderItem.order` says `related_name="items"`. `order.items` is a *Manager* (`create_reverse_many_to_one_manager`), so `order.items.all()` is a fresh QuerySet per parent — one query each in a loop. `select_related` refuses this side outright, and does so at **evaluation**, not when it was called: *"Invalid field name(s) given in select_related: 'items'. Choices are: customer"*.

`Product.objects` is a **Manager**, not a QuerySet, and the city has to say so with two buildings rather than one. `Manager = BaseManager.from_queryset(QuerySet)` copies the QuerySet methods onto the Manager, which is the only reason `Product.objects.filter(...)` exists; `get_queryset()` returns a brand new QuerySet on every access; and `ManagerDescriptor.__get__` refuses to work through an instance — *"Manager isn't accessible via Product instances"*.

**Form.** An assembly yard where a query is *built* but nothing moves. Conveyor belts run, parts attach, and no truck leaves the gate.

**Models.**
- `QuerySet._result_cache` — `None` until evaluation
- `QuerySet._iterable_class` — `ModelIterable` by default; also `ValuesIterable`, `ValuesListIterable`, `NamedValuesListIterable`, `FlatValuesListIterable`
- `QuerySet._chain()` / `_clone()` — every `filter()`, `exclude()`, `order_by()` returns a **new** QuerySet and touches no database
- `QuerySet._fetch_all()` — the moment of truth:
  ```python
  def _fetch_all(self):
      if self._result_cache is None:
          self._result_cache = list(self._iterable_class(self))
      if self._prefetch_related_lookups and not self._prefetch_done:
          self._prefetch_related_objects()
  ```
- The triggers that call it: `__iter__`, `__len__`, `__bool__`, `__repr__`, slicing with a step, `list()`
- `"Cannot filter a query once a slice has been taken."` — the exception that teaches that slicing is a boundary

**Animation.** This is the single best animation in the project. Chain five operations and watch the yard build a bigger and bigger machine with **zero outbound traffic**. Then iterate — and the gate opens, one truck leaves, and `_result_cache` fills. Then iterate *again* and watch **nothing happen**, because the cache is warm. Laziness and caching, in ten seconds, with no prose.

#### 3.6.2 Compiler Works

**Form.** A foundry that takes the assembled query object and casts it into a SQL string.

**Models.**
- `django.db.models.sql.query.Query` — the tree of `WhereNode`, joins, and annotations
- `Query.alias_map` — one entry per table, `BaseTable` or `Join`. The first use of a table is aliased to the table's own name; a second use of the same table gets `T2`, `T3`, per `Query.table_alias()`
- `Query.get_compiler()` and the stations, in the order Django runs them: `pre_sql_setup` → `get_select` → `get_from_clause` → `get_group_by` → `get_order_by` → `as_sql` → `execute_sql` → `results_iter` → `apply_converters`
- `django.db.models.sql.compiler.SQLCompiler.as_sql()` — produces `(sql, params)`
- The compiler variants: `SQLInsertCompiler`, `SQLUpdateCompiler`, `SQLDeleteCompiler`, `SQLAggregateCompiler`
- Join promotion — `Query.promote_joins()` turning `INNER JOIN` into `LEFT OUTER JOIN`

**Join promotion, corrected.** An earlier version of this document said that `exclude()` may force a `LEFT OUTER JOIN`. That was checked against Django 6.0.7 and it is **not** what happens in the `meridian` schema. `Product.objects.exclude(category__name="Seating")` compiles to an `INNER JOIN` with `WHERE NOT (...)`: because `Product.category` cannot be null, there is no row an outer join would rescue, so the join is not promoted.

What actually produces a `LEFT OUTER JOIN` here is a **reverse** relation, where the row on the near side must survive having nothing on the far side:

- `Category.objects.order_by("products__name")`
- `Category.objects.annotate(Count("products"))`

And `exclude()` across a reverse relation does not join at all — it compiles to `NOT (EXISTS(SELECT 1 ... LIMIT 1))`, a correlated subquery. Both are modelled with reverse relations; see ROADMAP M11.

**Animation.** The query tree visibly flattens into a SQL string, with the `params` kept *separate* — parameters travel in their own sealed channel. That separation is what makes Django SQL-injection-resistant, and it should be visible, not stated. The clearest case is `icontains`, which renders as `LIKE %s ESCAPE '\'` and puts its wildcards in the *parameter* (`'%seat%'`), never in the string.

#### 3.6.3 Connection Gate

**Form.** A harbor gate with an airlock, opening onto the Harbor Wall.

**Models.**
- `django.db.connections` — the `ConnectionHandler`, and why `connection` is per-thread
- `CursorWrapper.execute()` — where SQL actually leaves Django
- `django.db.transaction.atomic` — the airlock. The **outermost** `atomic` is a real `BEGIN`/`COMMIT`; nested ones are `SAVEPOINT` / `RELEASE SAVEPOINT`. Model this literally as an outer lock chamber containing inner chambers
- `connection.queries` — the ledger board, only populated when `DEBUG=True`, which is itself worth saying out loud
- `select_for_update()` — a held lock, rendered as a physically barred gate

**Checked against the real thing.** The Ground Truth panel runs Django 6.0 in the browser against these same models and the same rows, and compares `SQLCompiler.as_sql()` output character for character with the city's — quoting, column order, and where the `%s` placeholders fall. `connection.queries` is reported alongside it, but it is the *interpolated* statement the cursor saw and is not the comparable form; that difference is the whole reason the two channels are drawn apart.

**Beyond the Harbor Wall** is the database. The city stops at the waterline. Put a sign there: *what happens past this wall is [PGSimCity](https://nikolays.github.io/PGSimCity/).* This is a deliberate, friendly hand-off and it makes both projects better.

---

### 3.7 Template Works

**Form.** A print works north of View Quarter. Raw template on one side, rendered HTML on the other.

**Models.**
- `django.template.engine.Engine.get_template()` and the loaders (`FilesystemLoader`, `AppDirectoriesLoader`) searching `DIRS` then app `templates/` dirs in order
- `django.template.base.Template.__init__` → `compile_nodelist()`
- `Lexer.tokenize()` — source into `Token` objects: TEXT, VAR, BLOCK, COMMENT
- `Parser.parse()` — tokens into `Node` subclasses (`TextNode`, `VariableNode`, `IfNode`, `ForNode`)
- `NodeList` — the compiled tree
- `Template.render(context)` → `Template._render()` → `NodeList.render()` → per-node `Node.render_annotated()` → `Node.render()`
- `Context` / `RequestContext`, and context processors as feeder pipes injecting `request`, `user`, `messages`
- Autoescaping and `SafeString` — render escaping as a filter the output passes through by default
- **New in 6.0:** template partials — `{% partialdef %}` / `{% partial %}`, and the `template_name#partial_name` loading syntax. Also `forloop.length`

**Animation.** Compilation happens **once** and is cached — show the first request paying for compilation and later requests reusing the `NodeList`. Then rendering walks the tree, and `VariableNode` reaches back into the `Context` to resolve each name. When a variable resolves to a `QuerySet` inside a `{% for %}` loop, that reach-back becomes a *query* — which is the exact mechanism behind N+1, and the reason Template Works and ORM District must be visible in the same camera shot.

---

### 3.8 Validation Hall

**Form.** A hall of sequential inspection stations, north of View Quarter. Used only on the write path.

**Models.** The exact order in `Form.full_clean()`:

```python
self._errors = ErrorDict(renderer=self.renderer)
if not self.is_bound:
    return
self.cleaned_data = {}
if self.empty_permitted and not self.has_changed():
    return
self._clean_fields()
self._clean_form()
self._post_clean()
```

- `Form.is_valid()` → `return self.is_bound and not self.errors`
- `Form.errors` — a property that lazily calls `full_clean()`. **Validation is lazy too**, exactly like a QuerySet
- `_clean_fields()` — per field: `Field.to_python()` → `Field.validate()` → `Field.run_validators()` → then the form's own `clean_<fieldname>()` if defined
- `_clean_form()` — the form-wide `clean()`, for cross-field rules
- `_post_clean()` — a no-op on plain `Form`; on `ModelForm` this is where model validation happens and where a great many people are surprised
- `ValidationError`, `add_error()`, `ErrorDict`, `ErrorList`

**Animation.** Data walks the stations. A failure at any station diverts into `_errors` and the item continues — because Django collects *all* errors rather than stopping at the first. Show `cleaned_data` filling up field by field, and show that a field which failed is **absent** from `cleaned_data`, not present-and-null.

---

### 3.9 Auth & Sessions Precinct

**Form.** A records office directly behind arches 2 and 5, connected to them by service tunnels.

**Models.**
- `SessionMiddleware` reading `settings.SESSION_COOKIE_NAME`, and `SessionStore` (`django.contrib.sessions.backends.db` by default) — the session is a *row*, the cookie holds only a key
- `AuthenticationMiddleware` setting `request.user = SimpleLazyObject(lambda: get_user(request))` — nothing is fetched until something touches `request.user`
- `django.contrib.auth.get_user()`, `authenticate()`, `login()`, `logout()`
- `AUTHENTICATION_BACKENDS`, `ModelBackend`
- CSRF: `get_token()`, the `csrftoken` cookie vs. the `{% csrf_token %}` form field, and the rotation on login

**Animation.** The lazy user is the point. `request.user` arrives as a hollow outline; the instant a template does `{% if user.is_authenticated %}`, a query fires *from the template* back to this precinct. Newcomers do not expect templates to trigger queries; make them watch it happen.

---

### 3.10 Admin Annex

**Form.** A complete secondary district that grows off one branch of the Resolver Junction — a whole town from a single line in `urls.py`.

**Models.**
- `django.contrib.admin.apps.AdminConfig.ready()` → `admin.autodiscover()` importing every app's `admin` module
- `AdminSite.get_urls()` — URLs generated *per registered model*, not hand-written
- `ModelAdmin`, `list_display`, `list_filter`, `get_queryset()`
- The `add`/`change`/`delete`/`view` permissions auto-created per model by `django.contrib.auth`

**Animation.** During boot, watch `autodiscover()` sweep the apps and the Annex *construct itself* from `admin.site.register()` calls. Django's most famous feature, shown as what it is: code generation at import time.

---

### 3.11 City Hall — the boot sequence

**Form.** A plaza west of the Gateway, behind the request's entry point. Active only during startup.

This district is the opening tour chapter. **The city assembles itself while you watch**, then the first request arrives.

**Models.**
- `django.setup()`
- `django.conf.LazySettings` resolving `DJANGO_SETTINGS_MODULE`, overlaying `global_settings` with the project's module. Nothing is read until first access
- `django.apps.registry.Apps.populate(installed_apps)`, in its three phases:
  - **Phase 1** — for each entry, `AppConfig.create(entry)`; import each app module; check for duplicate labels and names (`ImproperlyConfigured` on collision). Sets `apps_ready = True`
  - **Phase 2** — `app_config.import_models()` for every app; clear caches. Sets `models_ready = True`
  - **Phase 3** — `app_config.ready()` for every app. Sets `ready = True`
  - Guarded by `self.loading` to make re-entrancy an error
- `django.db.models.base.ModelBase.__new__` — the metaclass. Model *classes* are constructed at import time: fields are collected into `_meta` (`Options`), the manager is attached, reverse relations are wired
- Why `AppConfig.ready()` is the only correct place to connect signals — and why importing models at module top level in `apps.py` breaks

**Animation.** Three visible waves sweep the city. Wave 1 raises the district shells. Wave 2 populates ORM District with tables as `import_models()` runs and `ModelBase.__new__` fires per model. Wave 3 lights the Signals Tower and builds the Admin Annex. The order is the lesson: this is *why* you cannot query the database at import time.

---

### 3.12 Signals Tower

**Form.** A broadcast tower at the city center, with wires to every district.

**Models.**
- `django.dispatch.Signal`, `Signal.connect()`, `Signal.send()`, `send_robust()`
- Weak references by default, and why a locally-defined receiver silently disappears
- The model signals and their real firing order around a save: `pre_save`, `post_save`, `pre_delete`, `post_delete`, `m2m_changed`
- `request_started` / `request_finished`
- `@receiver` decorator, `dispatch_uid`

**Animation.** On the `POST /checkout/` trace, watch `post_save` fire from ORM District and pulse out along the wires to every connected receiver — **synchronously, inside the same transaction.** That signals are not background jobs is the most valuable and least-known fact here. Show the request *waiting* for its receivers.

---

### 3.13 Migrations Yard

**Form.** A dockside construction yard between ORM District and the Harbor Wall.

**Models.**
- `makemigrations` → `MigrationAutodetector` diffing two states: the models as currently defined vs. `ProjectState` rebuilt from existing migration files
- The `Operation` classes: `CreateModel`, `AddField`, `AlterField`, `RunPython`, `RunSQL`
- `MigrationLoader`, the dependency graph, and `migrate` walking it in order
- The `django_migrations` table — the ledger of what has been applied
- Django 6.0: squashing of already-squashed migrations is supported

**Animation.** Change a model and watch the autodetector compare the two states side by side, emit an operation, and the crew build the column at the Harbor Wall. Then the **missing migration** scenario: change the model, *skip* the crew, and watch the next query hit a column that does not exist.

---

### 3.14 The Depots (periphery)

Smaller, lower-priority districts. Model them accurately but briefly.

- **Static Depot** — `django.contrib.staticfiles`, `collectstatic`, `STATIC_URL` / `STATIC_ROOT` / `STATICFILES_DIRS`, `ManifestStaticFilesStorage` and content-hashed filenames, and the fact that `runserver` serves static files but production does not.
- **Cache Warehouse** — `django.core.cache.caches`, `LocMemCache` default, `cache_page`, and the fact that the per-site cache middleware sits at *both ends* of Middleware Row (`UpdateCacheMiddleware` first, `FetchFromCacheMiddleware` last) — which is a beautiful thing to show spatially.
- **Command Depot** — `manage.py`, `execute_from_command_line()`, `ManagementUtility`, command discovery from each app's `management/commands/`, `BaseCommand.handle()`, and why almost every command calls `django.setup()` first.
- **Task Sidings** *(new in 6.0)* — the built-in background tasks framework: `django.tasks`, the `@task` decorator, `.enqueue()`, and backends. Model it as a siding where work leaves the request/response cycle. Low priority; include only after M8.

---

## 4. Palette

Django brand green anchors the identity; every other color is a semantic assignment. **If a color does not mean something, it is not used.**

Every token is stated per mode, night first. **A single hex cannot serve both** — the two grounds sit at opposite ends of the value range, so a colour tuned against one disappears against the other. `theme.test.ts` measures every token's contrast against its own mode's `structure` and fails the build below **3.0**. That is not a WCAG text threshold; these are large filled solids. It is the point below which a building stops separating from the plate at a distance.

| Token | Night | Day | Meaning |
|---|---|---|---|
| `structure` | `#0D1714` | `#DBE5E0` | The ground plate and the district decks. Matte, and never competing with meaning |
| `brand.dark` | `#2F8F68` | `#0C4B33` | Django green — chrome, roads, and districts that carry no semantic of their own |
| `brand.light` | `#5FCFA2` | `#1F7A58` | Django light green — highlights, active path, an accepted value |
| `flow.request` | `#7DD3FC` | `#0284C7` | A request travelling east |
| `flow.response` | `#A5F3B0` | `#15803D` | A response travelling west |
| `middleware` | `#A78BFA` | `#7C3AED` | Middleware arches and their hooks |
| `sql` | `#FBBF24` | `#B45309` | SQL, queries, the connection gate |
| `template` | `#22D3EE` | `#0E7490` | Template compilation and rendering |
| `auth` | `#60A5FA` | `#2563EB` | Sessions, users, CSRF |
| `signal` | `#F472B6` | `#DB2777` | Signal pulses |
| `migration` | `#FB923C` | `#C2410C` | Migration operations, construction |
| `error` | `#EF4444` | `#DC2626` | Exceptions, validation failures, 404/500 |
| `lazy` | `#7D8CA3` | `#64748B` | Unevaluated things — cold QuerySets, `SimpleLazyObject`, a declared field |

Five of these were re-measured rather than chosen. `brand.dark` was one hex shared by both modes: it scored 7.87 against the day plate and **1.87** against the night one, so every road and every unsemantic district was effectively invisible after dark. `lazy` scored 1.99 by day — and it is the token the QuerySet Yard uses to say nothing has happened yet, which is the most important state the city shows. `structure` at night was `#05130E`, close enough to black that a building's shadowed faces merged into the plate and the city lost its silhouette.

The ground needs its own token rather than borrowing `brand.dark`: when it did, the Harbor Wall and the depots were painted the exact colour of the ground they stood on and vanished, readable only by their shadows. `layout.ts` exports `GROUND_TOKEN`, and a test asserts no district ever matches it.

`lazy` is the most important token after the flow colors. Anything not yet evaluated is rendered cold and hollow; evaluation is a visible transition from grey to color. Laziness is Django's defining trait and the palette should carry it.

**Night mode**: matte structure, neon meaning. **Day mode**: saturated hue and value. (PGSimCity's rule, and it is correct.)

### 4.1 Materials — two families, and only two

Hue alone does not make a city legible; a token has to arrive as a *surface*. Every mesh takes its material from one of two factories in `core/theme.ts`, and nothing hand-rolls one:

| Family | Factory | Emissive | Carries |
|---|---|---|---|
| Structure | `theme.mat(token)` | ≤ 1.0, usually 0 | Roads, decks, shells, ground, anything the eye should read as built form. Rough, non-metallic |
| Meaning | `theme.neon(token)` | > 1.0 | Flow, SQL, signals, errors, evaluation — the things a reader is meant to notice. Unlit by tone mapping so the colour survives |

The threshold at 1.0 is the whole point: **only emissive above it blooms**, so glow is information. A test asserts the bloom threshold sits above the structure family's ceiling, which makes "decorative glow" impossible rather than merely discouraged.

### 4.2 Lighting and tone mapping

| | Night | Day |
|---|---|---|
| Tone mapping | `ACESFilmicToneMapping` | `NeutralToneMapping` (Khronos PBR Neutral) |
| Key | cool, low intensity | warm, low sun with long raking shadows |
| Fill | ambient-adjacent cool bounce | sky-dominant bounce |
| Bloom | load-bearing, threshold just above 1.0 | nearly off — hue and value do the work |

Both modes take their indirect light from a generated environment map, **not** an `AmbientLight`. Ambient light has no direction, so it gives `MeshStandardMaterial` no specular response and no form; a city lit that way reads as flat cutouts regardless of how good the geometry is. This was the single largest cause of the pre-M12 look.

`NeutralToneMapping` by day is a deliberate choice, not a default: ACES at daylight exposure desaturates saturated hues toward pastel, which is precisely the failure day mode exists to avoid, since day mode's whole legibility strategy is hue and value.

### 4.3 Depth, density, and what the reader can see

- **Districts are decks, not blocks.** A district contributes a low platform with a legible edge; it never renders as a solid box at its own full height, because that hides the machinery standing on it. District `height` in `layout.ts` is the *envelope* its buildings may occupy, not the height of a slab.
- **Aerial perspective.** Fog tuned so the far side of the city sits behind measurable haze. Depth is what makes a model read as a place rather than a diagram. Stated in **multiples of `CITY_RADIUS`**, not world units, and resolved in `world/sky.ts`: `core/theme.ts` must not import `layout.ts`, and hard-coded distances put the near plane of the haze *inside* a city of radius 195 and greyed out the middle of it.
- **Ambient occlusion is sized to the buildings.** The pass takes a world-unit radius, and its default is tuned for a scene measured in single digits. At that default the occlusion falls within a quarter-unit of every surface: the pass runs, costs its frame time, and changes nothing visible. It is set to roughly a building base instead.
- **The near plane is 0.5, not 0.1.** Depth precision is distributed hyperbolically, so a very near plane against a far plane of 4000 spends most of the buffer on the first few metres — which both the occlusion and the shadow map then have to fight. Walk mode puts the eye at 5 units, so nothing legitimate is ever closer.
- **Roads are chrome, not meaning.** `layout.ts` owns `ROUTES`, and each is a real code path: the Boulevard, the ORM and template spurs leaving View Quarter in opposite directions, and the harbor spur, the only road out. They use `brand.dark` — never `structure`, which is the ground's own token and made the first attempt invisible, and never a semantic token, which would assert that a street is middleware.
- **Level of detail** keyed to camera altitude, so density is affordable. Only geometry that adds nothing at a distance may be marked — a buttress, a porch, a collar. Anything a district's claim depends on is unmarkable, and a test enforces it: culling the seven arches would be a legibility bug wearing an optimisation's clothes.
- **Labels cull by distance and by occlusion.** Dense labels drop first, district labels last. Only opaque geometry occludes — testing against everything made Client Sky's translucent sheet swallow every label on the Boulevard beneath it.
- **Two quality tiers**, `full` and `plain`, and `plain` bypasses the composer entirely rather than running a shorter chain. This is not only a low-end concession: `tools/shoot.mjs` rasterises WebGL in software, so headless selects `plain` by itself, and without the bypass the screenshot that proves the work becomes too slow to take. `?quality=full` forces the chain so the composed result can still be photographed.

---

## 5. Scenario catalogue

Each is independently shippable. Each has one teaching point, stated in-app.

| Scenario | Teaching point |
|---|---|
| **QuerySet laziness** | Chaining builds; only iteration executes. Watch `_result_cache` fill, then watch a second iteration do nothing |
| **N+1 → `select_related`** | A `{% for %}` over orders, each touching `order.customer`, fires one query per row. Add `select_related("customer")` and watch the traffic collapse to a single JOIN |
| **`prefetch_related`** | The other shape: two queries and a Python-side join, for reverse FK and M2M. Modelled over `Order.objects.prefetch_related('items')` — the reverse side, which is the case that needs it, because a JOIN would multiply the parent rows |
| **N+1 across a reverse relation** | `{% for item in order.items.all %}` inside a loop over orders. `select_related` cannot help; this is what `prefetch_related` exists for |
| **`only()` and the second N+1** | `only()` looks like an optimisation until something touches the field it dropped. `DeferredAttribute` then goes back once per row |
| **Middleware ordering** | Move `AuthenticationMiddleware` above `SessionMiddleware`; `request.user` fails because the session isn't attached yet. The arches are visibly in the wrong order |
| **Missing migration** | Model changed, table didn't. The query reaches for a column that isn't at the Harbor Wall |
| **CSRF rejection** | A POST without a token is turned away at arch 4 — *before* the resolver, so the view never runs |
| **Exception propagation** | An uncaught exception in the view climbs back through `_exception_middleware`, then becomes a 500. Show which arches still get to touch the response |
| **`atomic` rollback** | An error inside `atomic()` rolls back to the savepoint. Watch the writes un-happen |
| **`select_for_update` contention** | Two concurrent checkouts on the last unit of stock; one waits at a barred gate |
| **A field that fails validation** | It is *deleted* from `cleaned_data`, not left empty — `cleaned_data['quantity']` raises `KeyError` rather than returning `None`. Two fields fail for different reasons, one in `to_python` and one in `validate`, and `full_clean` reports both rather than stopping at the first. Validation Hall's three racks show it: every field still declared, one value through, two empty slots and two error cards |
| **Signals in-band** | `post_save` receivers run synchronously inside the transaction, and the request waits for them |

---

### 3.6.4 The settings the city can feel

Four knobs reach the ORM District. Each is modelled to change something a reader can point at; a knob whose only effect is that it exists is decoration, and `honesty.test.ts` rejects one.

| Setting | Read in | What changes |
|---|---|---|
| `DEBUG` | `django/db/backends/utils.py` | The `connection.queries` ledger goes dark. `CursorDebugWrapper` is what records them, and it is only installed when `DEBUG` is True |
| `DATABASES['default']['ATOMIC_REQUESTS']` | `django/core/handlers/base.py` | A dome closes over View Quarter. `make_view_atomic` wraps the **view**, so the template's queries are inside the transaction too and the `COMMIT` waits for the response |
| `DATABASES['default']['CONN_MAX_AGE']` | `django/db/__init__.py` | Whether the Connection Gate shuts between requests. `close_old_connections` fires on `request_started` and `request_finished` either way; at 0 it actually closes |
| `DATABASES['default']['AUTOCOMMIT']` | `django/db/backends/base/base.py` | Whether a statement outside an atomic block is its own transaction |

**What `DEBUG` does not do.** It is widely repeated that `DEBUG = True` leaks memory by growing `connection.queries` without bound. In a request/response app that is false, and the city must not imply it. `django/db/__init__.py` connects `reset_queries` to the `request_started` signal, and it calls `conn.queries_log.clear()` — so the ledger is emptied at the start of *every* request. It is also a `deque(maxlen=queries_limit)` with `queries_limit = 9000` on `BaseDatabaseWrapper`, and the `queries` property warns rather than growing past it: *"Limit for query logging exceeded, only the last 9000 queries will be returned."* The ledger is therefore per-request and bounded twice over. It is disclosed in §6 because it is a plausible claim that happens to be wrong, and the audience cannot tell which is which.

---

## 6. Disclosed simplifications

Maintained here and mirrored in-app. Add to this list whenever you simplify — that is the price of the model-honesty rule.

1. **Time is scaled.** A request that takes ~20ms is stretched to seconds. Relative durations are indicative, not measured.
2. **Concurrency is flattened.** One request in flight by default. Real deployments run many workers; only the contention scenarios show more than one.
3. **The database is opaque.** Everything past the Harbor Wall is out of scope by design. PGSimCity is the answer to what happens there.
4. **The demo project is small.** Six models, seven URLs. Real projects have hundreds; the city's proportions would not survive that.
5. **Not every middleware hook is animated.** The three side-hooks are shown structurally; per-middleware internals are summarized in the inspector rather than animated.
6. **Async is out of scope for now.** `adapt_method_mode` and the ASGI path are named in the inspector but the city models the synchronous path. Deferred to ROADMAP.
7. **No third-party packages.** Real Django projects run DRF, Celery, and a dozen others. Core only.
8. **The SQL is one backend's, except for the lock.** SQL is backend-specific: `icontains` compiles to `LIKE ... ESCAPE` on sqlite3 and to `UPPER(...) LIKE UPPER(...)` on PostgreSQL. The city renders what the sqlite3 backend produces, because that is what the Ground Truth panel runs — with one deliberate exception. sqlite3 sets `has_select_for_update = False`, so `select_for_update()` emits **no lock clause at all** and Django even skips the outside-a-transaction check. Rendering that faithfully would make the contention scenario a no-op teaching nothing, so the Barred Gate shows `FOR UPDATE` as PostgreSQL renders it. Every other statement in the city is sqlite3's.
9. **The query ledger is per-request, not cumulative.** The city shows `connection.queries` filling as a request proceeds, and a reader could reasonably conclude it keeps filling forever — the usual telling of "`DEBUG = True` leaks memory". It does not. `reset_queries` is connected to `request_started` and clears the log at the start of every request, and `queries_log` is a `deque(maxlen=9000)` whose `queries` property warns rather than growing past it. The city models one request at a time, so it never reaches either bound. Disclosed because the false version of this is more widely believed than the true one. See §3.6.4.
