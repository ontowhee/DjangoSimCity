import type { DistrictId } from '../core/types'
import { MIDDLEWARE } from './middleware'
import { ALL_SCENARIOS } from './scenarios'
import { DISCLOSURES } from './disclosures'
import { KNOBS } from './settings'
import { URLPATTERNS } from './urlconf'

/**
 * What each building in the city actually is.
 *
 * Every symbol here was read off the Django 6.0 source. The inspector is
 * internals-forward: it names `URLResolver`, not "the router". Plain-language
 * explanation goes underneath the real name, never instead of it.
 *
 * Every entry that names a symbol also carries the two links a reader needs
 * to check it — see `honesty.test.ts`, which fails the build if one does not.
 */

/**
 * The Django the city models, pinned in exactly one place.
 *
 * A citation that points at `main` stops being evidence the moment Django
 * moves. Bumping these two constants is what makes a version bump an audit
 * rather than a string edit — every link in the city moves with them, and
 * `honesty.test.ts` fails if anything pins itself independently.
 */
export const DJANGO_BRANCH = 'stable/6.0.x'
export const DJANGO_DOCS_VERSION = '6.0'

/** `django/db/models/query.py` → the file on the branch the city models. */
export function sourceUrl(module: string): string {
  return `https://github.com/django/django/blob/${DJANGO_BRANCH}/${module}`
}

/** `ref/models/querysets/` → the docs page for the version the city models. */
export function docsUrl(path: string): string {
  return `https://docs.djangoproject.com/en/${DJANGO_DOCS_VERSION}/${path}`
}

export interface CatalogueEntry {
  readonly id: string
  readonly district: DistrictId
  readonly name: string
  /** Real Django symbols, exactly as spelled in the source. */
  readonly symbols: readonly string[]
  /** Where to read it. Null when the thing is not Django code. */
  readonly module: string | null
  /**
   * Documentation paths, relative to the version root — `ref/models/querysets/`.
   * Relative on purpose: the version belongs to `docsUrl`, not to the entry.
   */
  readonly docs?: readonly string[]
  /** Section of SPEC.md that owns this building. */
  readonly spec: string
  readonly summary: string
  /** Extra search terms someone might type. */
  readonly keywords?: readonly string[]
  /**
   * Buildings exist in the city; scenarios are things to run; notes are
   * neither, and say something about the model itself. Only buildings are
   * required to have geometry — see the no-orphans test.
   */
  readonly kind?: 'building' | 'scenario' | 'note'
}

export const archEntryId = (index: number): string => `arch-${index}`

/** `django.middleware.csrf.CsrfViewMiddleware` → `django/middleware/csrf.py` */
function moduleOf(dottedPath: string): string {
  const parts = dottedPath.split('.').slice(0, -1)
  return `${parts.join('/')}.py`
}

const DISTRICT_ENTRIES: readonly CatalogueEntry[] = [
  {
    id: 'client-sky',
    district: 'client-sky',
    name: 'Client Sky',
    symbols: [],
    module: null,
    spec: '§3.1',
    summary:
      'Where requests come from. The WSGI server — gunicorn, or runserver in development — sits outside the city entirely: the city begins where Django begins.',
    keywords: ['browser', 'http', 'gunicorn', 'runserver', 'wsgi server'],
  },
  {
    id: 'city-hall',
    district: 'city-hall',
    name: 'City Hall',
    symbols: [
      'django.setup',
      'LazySettings',
      'Apps.populate',
      'AppConfig.create',
      'AppConfig.ready',
      'ModelBase.__new__',
    ],
    module: 'django/apps/registry.py',
    spec: '§3.11',
    summary:
      'Startup. Apps.populate() runs in three phases: create the AppConfigs and import each app, then import_models() for every app, then ready() for every app. Model classes are built at import time by the ModelBase metaclass, which is why you cannot query the database from module scope.',
    keywords: ['boot', 'startup', 'settings', 'installed_apps', 'app registry'],
  },
  {
    id: 'gateway',
    district: 'gateway',
    name: 'The Gateway',
    symbols: ['get_wsgi_application', 'WSGIHandler.__call__', 'WSGIRequest'],
    module: 'django/core/handlers/wsgi.py',
    spec: '§3.2',
    summary:
      "Django's first act: turning a CGI-era environ dict of strings into a WSGIRequest object. Note what is not here yet — request.user is attached later, by AuthenticationMiddleware.",
    keywords: ['wsgi', 'environ', 'httprequest', 'entry point'],
  },
  {
    id: 'middleware-row',
    district: 'middleware-row',
    name: 'Middleware Row',
    symbols: [
      'BaseHandler.load_middleware',
      'BaseHandler._middleware_chain',
      'BaseHandler._view_middleware',
      'BaseHandler.get_response',
    ],
    module: 'django/core/handlers/base.py',
    spec: '§3.3',
    summary:
      'One arch per entry in MIDDLEWARE. load_middleware() wraps each one around the previous handler at startup — in reverse, so the first entry ends up outermost. A request descends through all of them and the response climbs back out through the same ones, backwards.',
    keywords: ['onion', 'chain', 'process_request', 'process_response', 'order'],
  },
  {
    id: 'resolver-junction',
    district: 'resolver-junction',
    name: 'Resolver Junction',
    symbols: [
      'URLResolver.resolve',
      'URLPattern.resolve',
      'ResolverMatch',
      'RoutePattern',
      'RegexPattern',
      'Resolver404',
    ],
    module: 'django/urls/resolvers.py',
    spec: '§3.4',
    summary:
      'One track per entry in urlpatterns, tried top to bottom until one matches. The winner produces a ResolverMatch carrying func, args, kwargs, url_name and route. This is where a URL segment becomes a function argument.',
    keywords: ['urlconf', 'urlpatterns', 'path', 'reverse', '404', 'converter'],
  },
  {
    id: 'view-quarter',
    district: 'view-quarter',
    name: 'View Quarter',
    symbols: [
      'View.as_view',
      'View.setup',
      'View.dispatch',
      'BaseHandler.check_response',
      'BaseHandler.make_view_atomic',
    ],
    module: 'django/views/generic/base.py',
    spec: '§3.5',
    summary:
      'Your code. Deliberately the smallest building on the Boulevard: stand here, look back down the street at seven arches and a switchyard, and the proportion is the point.',
    keywords: ['view', 'cbv', 'dispatch', 'get', 'post', 'your code'],
  },
  {
    id: 'template-works',
    district: 'template-works',
    name: 'Template Works',
    symbols: [
      'Engine.get_template',
      'Template.compile_nodelist',
      'Lexer.tokenize',
      'Parser.parse',
      'NodeList.render',
      'Context',
    ],
    module: 'django/template/base.py',
    spec: '§3.7',
    summary:
      'Source becomes Tokens, Tokens become Nodes, and the NodeList renders against a Context. Compilation happens once and is cached. When a variable in a {% for %} loop resolves to a QuerySet, that reach-back is what an N+1 actually is.',
    keywords: ['template', 'render', 'context processor', 'autoescape', 'partial'],
  },
  {
    id: 'validation-hall',
    district: 'validation-hall',
    name: 'Validation Hall',
    symbols: [
      'Form.is_valid',
      'Form.full_clean',
      'Form._clean_fields',
      'Form._clean_form',
      'Form._post_clean',
      'ValidationError',
    ],
    module: 'django/forms/forms.py',
    spec: '§3.8',
    summary:
      'full_clean() runs _clean_fields, then _clean_form, then _post_clean, in that order. Validation is lazy: Form.errors calls full_clean() the first time you look. A field that failed is absent from cleaned_data rather than present and empty.',
    keywords: ['form', 'clean', 'cleaned_data', 'modelform', 'errors'],
  },
  {
    id: 'auth-precinct',
    district: 'auth-precinct',
    name: 'Auth & Sessions Precinct',
    symbols: [
      'SessionMiddleware',
      'AuthenticationMiddleware',
      'SimpleLazyObject',
      'get_user',
      'ModelBackend',
    ],
    module: 'django/contrib/auth/middleware.py',
    spec: '§3.9',
    summary:
      'request.user = SimpleLazyObject(lambda: get_user(request)) — a hollow shell until something touches it, at which point a query fires. The session cookie holds only a key; the data is a row. AuthenticationMiddleware raises ImproperlyConfigured if the session is not already attached, which is why its order matters.',
    keywords: ['session', 'login', 'csrf', 'request.user', 'lazy', 'backend'],
  },
  {
    id: 'admin-annex',
    district: 'admin-annex',
    name: 'Admin Annex',
    symbols: [
      'AdminConfig.ready',
      'AdminSite.get_urls',
      'ModelAdmin',
      'admin.autodiscover',
    ],
    module: 'django/contrib/admin/sites.py',
    spec: '§3.10',
    summary:
      "A whole town grown from one line in urls.py. autodiscover() imports every app's admin module at startup, and AdminSite.get_urls() generates URLs per registered model. Django's most famous feature is code generation at import time.",
    keywords: ['admin', 'autodiscover', 'modeladmin', 'list_display', 'crud'],
  },
  {
    id: 'signals-tower',
    district: 'signals-tower',
    name: 'Signals Tower',
    symbols: [
      'Signal',
      'Signal.connect',
      'Signal.send',
      'pre_save',
      'post_save',
      'm2m_changed',
    ],
    module: 'django/dispatch/dispatcher.py',
    spec: '§3.12',
    summary:
      'Signals are not background jobs. Receivers run synchronously, inside the same transaction, and the request waits for them. Connections are weak by default, which is why a receiver defined inside a function quietly disappears.',
    keywords: ['signal', 'receiver', 'post_save', 'dispatch_uid', 'hooks'],
  },
  {
    id: 'orm-district',
    district: 'orm-district',
    name: 'ORM District',
    symbols: [
      'QuerySet._fetch_all',
      'QuerySet._result_cache',
      'QuerySet._chain',
      'SQLCompiler.as_sql',
      'CursorWrapper.execute',
      'transaction.atomic',
    ],
    module: 'django/db/models/query.py',
    spec: '§3.6',
    summary:
      'filter(), exclude() and order_by() build and return new QuerySets without touching the database. Nothing happens until _fetch_all() runs, which is triggered by iteration, len(), bool() or repr(). Then SQLCompiler.as_sql() casts the query into SQL, with the parameters kept in their own channel.',
    keywords: ['queryset', 'lazy', 'sql', 'n+1', 'select_related', 'atomic', 'orm'],
  },
  {
    id: 'migrations-yard',
    district: 'migrations-yard',
    name: 'Migrations Yard',
    symbols: [
      'MigrationAutodetector',
      'MigrationLoader',
      'CreateModel',
      'AddField',
      'AlterField',
      'RunPython',
    ],
    module: 'django/db/migrations/autodetector.py',
    spec: '§3.13',
    summary:
      'makemigrations diffs two states: your models as currently defined, against a ProjectState rebuilt from the existing migration files. The difference becomes Operations. The django_migrations table is the ledger of what has actually been applied.',
    keywords: ['migrate', 'makemigrations', 'schema', 'autodetector', 'operations'],
  },
  {
    id: 'harbor-wall',
    district: 'harbor-wall',
    name: 'Harbor Wall',
    symbols: [],
    module: null,
    spec: '§3.6.3',
    summary:
      'The database, and the edge of this city. What happens past this wall is deliberately out of scope — that is what PGSimCity is for.',
    keywords: ['database', 'postgres', 'sqlite', 'pgsimcity', 'boundary'],
  },
  {
    id: 'static-depot',
    district: 'static-depot',
    name: 'Static Depot',
    symbols: ['collectstatic', 'StaticFilesStorage', 'ManifestStaticFilesStorage'],
    module: 'django/contrib/staticfiles/storage.py',
    spec: '§3.14',
    summary:
      'collectstatic gathers static files from every app into STATIC_ROOT, and ManifestStaticFilesStorage renames them with a content hash. runserver serves these for you; production does not.',
    keywords: ['static', 'collectstatic', 'staticfiles', 'assets'],
  },
  {
    id: 'cache-warehouse',
    district: 'cache-warehouse',
    name: 'Cache Warehouse',
    symbols: [
      'caches',
      'cache_page',
      'LocMemCache',
      'UpdateCacheMiddleware',
      'FetchFromCacheMiddleware',
    ],
    module: 'django/core/cache/__init__.py',
    spec: '§3.14',
    summary:
      'The per-site cache is unusual in that its two halves sit at opposite ends of Middleware Row: UpdateCacheMiddleware first, FetchFromCacheMiddleware last.',
    keywords: ['cache', 'cache_page', 'redis', 'locmem', 'memcached'],
  },
  {
    id: 'command-depot',
    district: 'command-depot',
    name: 'Command Depot',
    symbols: ['execute_from_command_line', 'ManagementUtility', 'BaseCommand.handle'],
    module: 'django/core/management/__init__.py',
    spec: '§3.14',
    summary:
      "manage.py hands off to execute_from_command_line, which discovers commands from every app's management/commands/ directory. Almost every command calls django.setup() before it does anything.",
    keywords: ['manage.py', 'command', 'basecommand', 'shell', 'migrate'],
  },
]

const ARCH_ENTRIES: readonly CatalogueEntry[] = MIDDLEWARE.map((entry, index) => ({
  id: archEntryId(index),
  district: 'middleware-row' as const,
  name: entry.name,
  symbols: [
    entry.name,
    ...(entry.processRequest ? [`${entry.name}.process_request`] : []),
    ...(entry.processView ? [`${entry.name}.process_view`] : []),
    ...(entry.processResponse ? [`${entry.name}.process_response`] : []),
  ],
  module: moduleOf(entry.path),
  spec: '§3.3',
  summary: [
    `Arch ${index + 1} of ${MIDDLEWARE.length}.`,
    entry.inbound ? `On the way in: ${entry.inbound}` : 'Nothing happens on the way in — it defines no process_request.',
    entry.outbound
      ? `On the way out: ${entry.outbound}`
      : 'Nothing happens on the way out — it defines no process_response, so the response passes through unchanged.',
  ].join(' '),
  keywords: [entry.label.toLowerCase(), 'middleware'],
}))

/** The three works inside the ORM District, west to east. */
const ORM_ENTRIES: readonly CatalogueEntry[] = [
  {
    id: 'manager-gatehouse',
    district: 'orm-district',
    name: 'Manager Gatehouse',
    symbols: [
      'BaseManager',
      'BaseManager.from_queryset',
      'BaseManager._get_queryset_methods',
      'BaseManager.get_queryset',
      'Manager',
      'ManagerDescriptor',
    ],
    module: 'django/db/models/manager.py',
    spec: '§3.6.1',
    summary:
      'Product.objects is a Manager, not a QuerySet — the two are different things and Django keeps them apart. Manager = BaseManager.from_queryset(QuerySet), which copies the QuerySet methods onto the Manager, and that is the only reason Product.objects.filter(...) exists at all. get_queryset() builds a brand new QuerySet on every access, so no view can inherit another view’s filtering. Touch it on an instance and ManagerDescriptor refuses: "Manager isn’t accessible via Product instances".',
    keywords: ['manager', 'objects', 'get_queryset', 'descriptor', 'from_queryset'],
  },
  {
    id: 'query-assembly',
    district: 'orm-district',
    name: 'Query Assembly',
    symbols: [
      'Query',
      'Query.add_q',
      'Query.build_filter',
      'Query.solve_lookup_type',
      'Query.setup_joins',
      'Query.build_lookup',
      'Query.promote_joins',
      'Query.table_alias',
      'WhereNode',
      'Q',
      'Join',
      'BaseTable',
    ],
    module: 'django/db/models/sql/query.py',
    spec: '§3.6.2',
    summary:
      "Where a keyword argument becomes a tree. solve_lookup_type splits category__name__icontains into a path and a lookup; setup_joins walks the path, adding one alias_map entry per table; build_lookup places the condition on the table it actually belongs to rather than on the one you started from. The first use of a table is aliased to the table's own name, and a second use of the same table becomes T2. Nothing here is SQL yet — that happens next door.",
    keywords: ['query', 'alias_map', 'join', 'lookup', 'where', 'q object', 'promote'],
  },
  {
    id: 'relation-sidings',
    district: 'orm-district',
    name: 'Relation Sidings',
    symbols: [
      'ForwardManyToOneDescriptor',
      'ForwardManyToOneDescriptor.__get__',
      'ReverseManyToOneDescriptor',
      'create_reverse_many_to_one_manager',
      'ManyToManyDescriptor',
      'DeferredAttribute',
      'prefetch_related_objects',
    ],
    module: 'django/db/models/fields/related_descriptors.py',
    spec: '§3.6.1',
    summary:
      'Following a relation on an instance you already have. order.customer is not an attribute lookup — it is a descriptor, and if select_related did not already fetch the row it goes back to the Connection Gate for one more query. Do that inside a loop and the track you can see looping back is the N+1. The reverse side works the other way round: order.items is a Manager, so order.items.all() is a whole QuerySet per row, and select_related cannot help because a JOIN would multiply the orders — that is what prefetch_related is for. only() and defer() leave the same trap behind for plain columns: touching one they dropped is a query per row.',
    keywords: ['n+1', 'descriptor', 'related', 'select_related', 'lazy', 'follow'],
  },
  {
    id: 'queryset-yard',
    district: 'orm-district',
    name: 'QuerySet Yard',
    symbols: [
      'BaseManager.get_queryset',
      'ManagerDescriptor',
      'QuerySet._chain',
      'QuerySet._clone',
      'QuerySet._result_cache',
      'QuerySet._fetch_all',
    ],
    module: 'django/db/models/query.py',
    spec: '§3.6.1',
    summary:
      'Where a query is assembled and nothing leaves. Product.objects is a Manager, and get_queryset() hands out a brand new QuerySet every time it is touched; filter(), exclude() and order_by() then each clone and return another one, with _result_cache still None. Rendered cold on purpose — this is the district where nothing happens.',
    keywords: ['lazy', 'chain', 'clone', 'queryset', 'manager', 'filter'],
  },
  {
    id: 'compiler-works',
    district: 'orm-district',
    name: 'Compiler Works',
    symbols: [
      'Query.get_compiler',
      'SQLCompiler.pre_sql_setup',
      'SQLCompiler.get_select',
      'SQLCompiler.get_from_clause',
      'SQLCompiler.get_order_by',
      'SQLCompiler.as_sql',
      'SQLCompiler.execute_sql',
      'SQLCompiler.results_iter',
      'SQLInsertCompiler',
      'SQLUpdateCompiler',
      'SQLDeleteCompiler',
      'SQLAggregateCompiler',
    ],
    module: 'django/db/models/sql/compiler.py',
    spec: '§3.6.2',
    summary:
      'Casts the query tree into a SQL string, in a fixed order: pre_sql_setup, then get_select, get_from_clause, get_group_by, get_order_by, then as_sql. as_sql() returns (sql, params) — the parameters travel in their own sealed channel, and that separation is what makes Django resistant to SQL injection. Look at icontains: it renders as LIKE %s ESCAPE and puts its wildcards in the parameter, never in the string.',
    keywords: ['sql', 'compiler', 'as_sql', 'join', 'params', 'like', 'station'],
  },
  {
    id: 'connection-gate',
    district: 'orm-district',
    name: 'Connection Gate',
    symbols: [
      'QuerySet._fetch_all',
      'CursorWrapper.execute',
      'connections',
      'transaction.atomic',
    ],
    module: 'django/db/models/query.py',
    spec: '§3.6.3',
    summary:
      'The moment of truth. _fetch_all() runs the SQL, fills _result_cache, and a second pass over the same QuerySet costs nothing. Past this gate is the Harbor Wall and the database. connection.queries only records any of it when DEBUG is True.',
    keywords: ['fetch_all', 'cursor', 'execute', 'atomic', 'connection.queries'],
  },
  {
    id: 'atomic-airlock',
    district: 'orm-district',
    name: 'The Atomic Airlock',
    symbols: [
      'transaction.atomic',
      'Atomic.__enter__',
      'Atomic.__exit__',
      'transaction.savepoint',
      'transaction.savepoint_rollback',
      'transaction.on_commit',
      'transaction.set_rollback',
      'TransactionManagementError',
    ],
    module: 'django/db/transaction.py',
    spec: '§3.6.3',
    summary:
      'Nested chambers, and only the outer one is a real transaction. The outermost atomic() block is BEGIN and COMMIT; every block inside it is a SAVEPOINT and a RELEASE SAVEPOINT. An error in an inner block rolls back to its savepoint and the outer block can still commit. on_commit() callbacks wait on the shelf outside the chamber and run only after the outermost COMMIT — which is the difference that matters, because post_save receivers run inside it and the request waits for them.',
    keywords: ['transaction', 'atomic', 'savepoint', 'rollback', 'commit', 'on_commit'],
  },
  {
    id: 'barred-gate',
    district: 'orm-district',
    name: 'The Barred Gate',
    symbols: [
      'QuerySet.select_for_update',
      'SQLCompiler.get_select_for_update_of_arguments',
      'TransactionManagementError',
    ],
    module: 'django/db/models/query.py',
    spec: '§3.6.3',
    summary:
      'A held row lock, rendered as a gate that is physically barred. select_for_update() adds FOR UPDATE to the statement and refuses to run outside a transaction — a lock released the instant the statement finished would protect nothing. nowait raises instead of waiting; skip_locked walks past the locked rows instead.',
    keywords: ['lock', 'select_for_update', 'contention', 'nowait', 'skip_locked'],
  },
  {
    id: 'collector-yard',
    district: 'orm-district',
    name: 'Collector Yard',
    symbols: [
      'Collector',
      'Collector.collect',
      'Collector.can_fast_delete',
      'Collector.sort',
      'Collector.delete',
      'CASCADE',
      'PROTECT',
      'SET_NULL',
      'RESTRICT',
      'ProtectedError',
    ],
    module: 'django/db/models/deletion.py',
    spec: '§3.6.3',
    summary:
      'A demolition crew that surveys the whole block before touching anything. collect() walks every relation pointing at the row first, because it has to know what will cascade, what will be nulled and what will refuse — which is why deleting one row can take out a table you had forgotten about, and why PROTECT can stop it dead. can_fast_delete() is the shortcut: when nothing cascades on from the children and no signal receiver needs them in hand, they go in one bulk DELETE keyed on the parent, never fetched at all.',
    keywords: ['delete', 'cascade', 'protect', 'collector', 'on_delete', 'fast delete'],
  },
]

/** Template Works, in the order source becomes output. */
const TEMPLATE_ENTRIES: readonly CatalogueEntry[] = [
  {
    id: 'template-lexer',
    district: 'template-works',
    name: 'Lexer',
    symbols: ['Lexer.tokenize', 'Token', 'DebugLexer'],
    module: 'django/template/base.py',
    spec: '§3.7',
    summary:
      'Splits the template source into Token objects by regex: TEXT, VAR, BLOCK and COMMENT. Comments are dropped here and never reach the output.',
    keywords: ['token', 'lexer', 'tokenize', 'template'],
  },
  {
    id: 'template-parser',
    district: 'template-works',
    name: 'Parser',
    symbols: ['Parser.parse', 'NodeList', 'TextNode', 'VariableNode', 'ForNode'],
    module: 'django/template/base.py',
    spec: '§3.7',
    summary:
      'Turns the tokens into Node subclasses and assembles them into a NodeList. This is the compiled form, and it is cached — the first request pays for compilation and later ones reuse it.',
    keywords: ['parser', 'nodelist', 'compile', 'nodes'],
  },
  {
    id: 'template-render',
    district: 'template-works',
    name: 'Render',
    symbols: ['Template.render', 'Template._render', 'NodeList.render', 'Context'],
    module: 'django/template/base.py',
    spec: '§3.7',
    summary:
      'Walks the NodeList, and each VariableNode reaches back into the Context to resolve its name. When that reach-back lands on a relation inside a {% for %} loop, it becomes a query — which is what an N+1 actually is. Missing names render empty, because string_if_invalid defaults to the empty string.',
    keywords: ['render', 'context', 'autoescape', 'variable', 'n+1'],
  },
]

/** Validation Hall, in the order full_clean() runs them. */
const VALIDATION_ENTRIES: readonly CatalogueEntry[] = [
  {
    id: 'clean-fields',
    district: 'validation-hall',
    name: '_clean_fields',
    symbols: [
      'Form._clean_fields',
      'Field.to_python',
      'Field.validate',
      'Field.run_validators',
    ],
    module: 'django/forms/forms.py',
    spec: '§3.8',
    summary:
      'Per field: to_python, then validate, then run_validators, then the form\'s own clean_<fieldname>. A field that fails is deleted from cleaned_data rather than left empty, so reading it afterwards raises instead of lying. Every field is attempted — errors are collected, not stopped at.',
    keywords: ['clean', 'to_python', 'validators', 'cleaned_data', 'field'],
  },
  {
    id: 'clean-form',
    district: 'validation-hall',
    name: '_clean_form',
    symbols: ['Form._clean_form', 'Form.clean', 'ValidationError'],
    module: 'django/forms/forms.py',
    spec: '§3.8',
    summary:
      'Calls the form\'s own clean(), where rules spanning several fields live. Its errors are not attached to any one field: they land under __all__.',
    keywords: ['clean', 'cross-field', '__all__', 'non_field_errors'],
  },
  {
    id: 'post-clean',
    district: 'validation-hall',
    name: '_post_clean',
    symbols: ['Form._post_clean', 'ModelForm._post_clean', 'Model.full_clean'],
    module: 'django/forms/models.py',
    spec: '§3.8',
    summary:
      'A no-op on a plain Form. On a ModelForm this is where model validation happens — which surprises a great many people, because it runs after clean() rather than before.',
    keywords: ['post_clean', 'modelform', 'model validation'],
  },
]

export const trackEntryId = (index: number): string => `track-${index}`

/** One track per entry in urlpatterns, tried in exactly this order. */
const TRACK_ENTRIES: readonly CatalogueEntry[] = URLPATTERNS.map((pattern, index) => ({
  id: trackEntryId(index),
  district: 'resolver-junction' as const,
  name: pattern.route === '' ? "path('')" : `path('${pattern.route}')`,
  symbols: ['RoutePattern', 'URLPattern.resolve'],
  module: 'django/urls/resolvers.py',
  spec: '§3.4',
  summary: `Entry ${index + 1} of ${URLPATTERNS.length} in urlpatterns, routing to ${pattern.view} under the name '${pattern.name}'. The resolver tries the patterns in this order and the first match wins, so everything above this one is tested first.`,
  keywords: [pattern.name, pattern.view.toLowerCase(), 'url', 'route'],
}))

const SCENARIO_ENTRIES: readonly CatalogueEntry[] = ALL_SCENARIOS.map((scenario) => ({
  id: scenario.id,
  // Most of these are about queries, so the ORM District is the right default —
  // but a scenario that changes Validation Hall has to send the camera there.
  district: scenario.district ?? ('orm-district' as const),
  name: scenario.name,
  symbols: [],
  module: null,
  spec: '§5',
  summary: `${scenario.teaches} Run it with: ${scenario.python}`,
  // Derived per scenario. Sharing one generic keyword list across all of them
  // made every scenario match every query, so searching "migration" ranked a
  // district above the scenario actually about migrations.
  keywords: [
    'scenario',
    ...scenario.name.toLowerCase().split(/[^a-z0-9_+]+/).filter(Boolean),
    ...scenario.python.toLowerCase().match(/[a-z_]{4,}/g)?.slice(0, 6) ?? [],
  ],
  kind: 'scenario' as const,
}))

/**
 * Where to read the documentation for each building, by id.
 *
 * Paths only — `docsUrl` supplies the version, so a Django bump moves every
 * link at once. Kept in one table rather than beside each entry so the whole
 * set of claims can be audited in a single screen, which is the point.
 */
const DOCS: Readonly<Record<string, readonly string[]>> = {
  'city-hall': ['ref/applications/', 'topics/settings/'],
  gateway: ['howto/deployment/wsgi/', 'ref/request-response/'],
  'middleware-row': ['topics/http/middleware/', 'ref/middleware/'],
  'resolver-junction': ['topics/http/urls/', 'ref/urlresolvers/'],
  'view-quarter': ['topics/class-based-views/', 'ref/class-based-views/base/'],
  'template-works': ['topics/templates/', 'ref/templates/api/'],
  'validation-hall': ['ref/forms/validation/', 'ref/forms/api/'],
  'auth-precinct': ['topics/auth/default/', 'topics/http/sessions/'],
  'admin-annex': ['ref/contrib/admin/'],
  'signals-tower': ['topics/signals/', 'ref/signals/'],
  'orm-district': ['topics/db/queries/', 'ref/models/querysets/'],
  'migrations-yard': ['topics/migrations/', 'ref/migration-operations/'],
  'static-depot': ['howto/static-files/', 'ref/contrib/staticfiles/'],
  'cache-warehouse': ['topics/cache/'],
  'command-depot': ['ref/django-admin/', 'howto/custom-management-commands/'],

  'arch-0': ['ref/middleware/', 'topics/security/'],
  'arch-1': ['topics/http/sessions/', 'ref/middleware/'],
  'arch-2': ['ref/middleware/'],
  'arch-3': ['ref/csrf/'],
  'arch-4': ['topics/auth/default/', 'ref/middleware/'],
  'arch-5': ['ref/contrib/messages/'],
  'arch-6': ['ref/clickjacking/'],

  'manager-gatehouse': ['topics/db/managers/', 'ref/models/class/'],
  'queryset-yard': ['ref/models/querysets/', 'topics/db/queries/'],
  'query-assembly': ['topics/db/queries/', 'ref/models/lookups/'],
  'compiler-works': ['topics/db/sql/', 'ref/models/querysets/'],
  'connection-gate': ['topics/db/transactions/', 'ref/databases/'],
  'relation-sidings': ['topics/db/optimization/', 'ref/models/relations/'],
  'atomic-airlock': ['topics/db/transactions/'],
  'barred-gate': ['ref/models/querysets/', 'topics/db/transactions/'],
  'collector-yard': ['ref/models/fields/', 'topics/db/queries/'],

  'template-lexer': ['ref/templates/api/'],
  'template-parser': ['ref/templates/api/', 'howto/custom-template-tags/'],
  'template-render': ['ref/templates/api/', 'topics/templates/'],

  'clean-fields': ['ref/forms/validation/'],
  'clean-form': ['ref/forms/validation/'],
  'post-clean': ['topics/forms/modelforms/', 'ref/models/instances/'],
}

/** Every URLconf entry is the same claim about the same machinery. */
const TRACK_DOCS: readonly string[] = ['topics/http/urls/', 'ref/urlresolvers/']

function withDocs(entry: CatalogueEntry): CatalogueEntry {
  const docs = DOCS[entry.id] ?? (entry.id.startsWith('track-') ? TRACK_DOCS : undefined)
  return docs ? { ...entry, docs } : entry
}

/**
 * SPEC.md §6, made findable.
 *
 * The document says these are "mirrored in-app", and the mirror has to be
 * somewhere a reader can reach: typing "async" or "concurrency" into the
 * palette should surface what the city does not model, not nothing.
 */
const DISCLOSURE_ENTRIES: readonly CatalogueEntry[] = DISCLOSURES.map((disclosure, index) => ({
  id: `disclosure-${index}`,
  district: (disclosure.district ?? 'client-sky') as DistrictId,
  name: disclosure.title.replace(/\.$/, ''),
  symbols: [],
  module: null,
  spec: '§6',
  summary: `A disclosed simplification. ${disclosure.detail}`,
  keywords: [
    'simplification',
    'disclosed',
    'honesty',
    ...disclosure.title.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean),
  ],
  kind: 'note' as const,
}))

/**
 * The settings the city can feel, made findable.
 *
 * PGSimCity audited twenty-three knobs and found ten modelled wrongly. These
 * are notes rather than buildings: a setting is not a place, but someone who
 * has just read CONN_MAX_AGE in a config file should be able to type it here
 * and be told what it changes.
 */
const KNOB_ENTRIES: readonly CatalogueEntry[] = KNOBS.map((knob) => ({
  id: `knob-${knob.name.toLowerCase()}`,
  district: 'orm-district' as DistrictId,
  name: knob.setting,
  symbols: [],
  module: null,
  spec: '§3.6.3',
  summary: `A setting the city can feel. ${knob.observable} Read in ${knob.module}.`,
  keywords: ['setting', 'settings.py', 'knob', knob.name.toLowerCase()],
  kind: 'note' as const,
}))

/** Entries that must exist as geometry in the city. */
export const isBuilding = (entry: CatalogueEntry): boolean =>
  entry.kind === undefined || entry.kind === 'building'


export const CATALOGUE: readonly CatalogueEntry[] = [
  ...DISTRICT_ENTRIES,
  ...ARCH_ENTRIES,
  ...TRACK_ENTRIES,
  ...ORM_ENTRIES,
  ...TEMPLATE_ENTRIES,
  ...VALIDATION_ENTRIES,
  ...SCENARIO_ENTRIES,
  ...DISCLOSURE_ENTRIES,
  ...KNOB_ENTRIES,
].map(withDocs)

const BY_ID = new Map(CATALOGUE.map((entry) => [entry.id, entry]))

export function lookup(id: string): CatalogueEntry | undefined {
  return BY_ID.get(id)
}

/**
 * Finds a building by anything someone might reasonably type.
 *
 * Someone who has just read a traceback searches for the class name, not for
 * a district name they have never heard of — so symbols rank as highly as
 * names, and above a passing mention in the summary.
 */
export function search(query: string): readonly CatalogueEntry[] {
  const needle = query.trim().toLowerCase()
  if (!needle) return CATALOGUE

  const scored: { entry: CatalogueEntry; score: number }[] = []
  for (const entry of CATALOGUE) {
    const score = scoreEntry(entry, needle)
    if (score > 0) scored.push({ entry, score })
  }

  return scored
    .sort((a, b) => b.score - a.score || a.entry.id.localeCompare(b.entry.id))
    .map((result) => result.entry)
}

function scoreEntry(entry: CatalogueEntry, needle: string): number {
  const name = entry.name.toLowerCase()
  if (name === needle) return 100
  if (name.startsWith(needle)) return 80
  if (name.includes(needle)) return 60

  for (const symbol of entry.symbols) {
    const lowered = symbol.toLowerCase()
    if (lowered === needle) return 90
    if (lowered.includes(needle)) return 70
  }

  for (const keyword of entry.keywords ?? []) {
    if (keyword.includes(needle)) return 40
  }

  if (entry.summary.toLowerCase().includes(needle)) return 20
  if (entry.id.includes(needle)) return 30
  return 0
}
