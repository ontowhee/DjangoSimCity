import { GROUND_TRUTH_PATH, type GroundTruth } from './compare'
import { MODELS_SOURCE, fixturesSource } from './models-source'

/**
 * Real Django, in the browser, on demand.
 *
 * Everything here is lazy and opt-in. Pyodide and the Django wheel are only
 * fetched after an explicit click, never at load, and never as part of the
 * main bundle — see CLAUDE.md. If this fails or is blocked, the city is
 * unaffected, which is the contract.
 */

const PYODIDE_VERSION = '0.28.0'
const PYODIDE_URL = `https://cdn.jsdelivr.net/pyodide/v${PYODIDE_VERSION}/full/pyodide.mjs`

export type Progress = (message: string) => void

/**
 * Configures Django and serves one request, entirely in the browser.
 *
 * Deliberately the same URLconf shape as the city's demo project, so the two
 * are answering the same question.
 */
const PROGRAM = String.raw`
import json, os, sys, types
import django
from django.conf import settings

# store, as a real app on the import path, written to Pyodide's filesystem.
#
# It cannot be a module object assembled by hand: ModelBase builds the model
# classes at *import* time, and Apps.populate() does that importing in its
# second phase. Defining them any earlier raises AppRegistryNotReady — which
# is exactly the lesson City Hall teaches, met here in person.
# Pyodide runs this inside a browser event loop, and Django's @async_unsafe
# guard refuses database access from an async context. This is Django's own
# documented escape hatch (django/utils/asyncio.py checks exactly this
# variable) and it is an artefact of *where* we are running, not a change to
# what Django does: the guard exists to catch a blocking call inside an async
# view, and there is no async view here.
#
# It is also why connection.queries came back empty before: no query could run
# at all, models or no models.
os.environ['DJANGO_ALLOW_ASYNC_UNSAFE'] = 'true'

os.makedirs('/home/pyodide/store', exist_ok=True)
with open('/home/pyodide/store/__init__.py', 'w') as handle:
    handle.write('')
with open('/home/pyodide/store/models.py', 'w') as handle:
    handle.write(MODELS_SOURCE)
sys.path.insert(0, '/home/pyodide')

settings.configure(
    DEBUG=True,
    SECRET_KEY='django_simcity',
    ROOT_URLCONF='django_simcity_urls',
    ALLOWED_HOSTS=['*'],
    DATABASES={'default': {'ENGINE': 'django.db.backends.sqlite3', 'NAME': ':memory:'}},
    INSTALLED_APPS=[
        'django.contrib.contenttypes',
        'django.contrib.auth',
        'django.contrib.sessions',
        'django.contrib.messages',
        'store',
    ],
    MIDDLEWARE=[
        'django.middleware.security.SecurityMiddleware',
        'django.contrib.sessions.middleware.SessionMiddleware',
        'django.middleware.common.CommonMiddleware',
        'django.middleware.csrf.CsrfViewMiddleware',
        'django.contrib.auth.middleware.AuthenticationMiddleware',
        'django.contrib.messages.middleware.MessageMiddleware',
        'django.middleware.clickjacking.XFrameOptionsMiddleware',
    ],
    TEMPLATES=[{
        'BACKEND': 'django.template.backends.django.DjangoTemplates',
        'APP_DIRS': True,
        'OPTIONS': {'context_processors': []},
    }],
)
django.setup()

from django.http import HttpResponse
from django.urls import path, resolve
from store.models import Category, Customer, Order, OrderItem, Product

def storefront(request):
    return HttpResponse(str(len(Product.objects.select_related('category').order_by('name'))))

def category_detail(request, slug):
    return HttpResponse(str(len(Product.objects.filter(category__slug=slug))))

def product_detail(request, slug):
    return HttpResponse(str(len(Product.objects.filter(slug=slug))))

urls = types.ModuleType('django_simcity_urls')
urls.urlpatterns = [
    path('', storefront, name='storefront'),
    path('c/<slug:slug>/', category_detail, name='category-detail'),
    path('p/<slug:slug>/', product_detail, name='product-detail'),
]
sys.modules['django_simcity_urls'] = urls

from django.db import connection
from django.test import Client
from django.contrib.auth.models import User

# Real tables, so the request below runs a real query against real rows.
with connection.schema_editor() as editor:
    for model in (User, Category, Product, Customer, Order, OrderItem):
        editor.create_model(model)
exec(FIXTURES_SOURCE, {'connection': connection, 'User': User})

# What as_sql() produces for each of the city's view querysets. This is the
# comparable form: %s placeholders and params kept apart, exactly as
# SQLCompiler returns them. connection.queries below is the interpolated
# statement the cursor saw, which is a different and also useful thing.
CASES = {
    'product_detail': Product.objects.filter(slug='aeron-chair'),
    'storefront': Product.objects.select_related('category').order_by('name'),
    'category_detail': Product.objects.filter(category__slug='seating'),
}
compiled = {}
for name, queryset in CASES.items():
    sql, params = queryset.query.get_compiler('default').as_sql()
    compiled[name] = {'sql': sql, 'params': [str(value) for value in params]}

connection.queries_log.clear()
response = Client().get(PATH)
match = resolve(PATH)

json.dumps({
    'version': django.get_version(),
    'status': response.status_code,
    'middleware': list(settings.MIDDLEWARE),
    'urlName': match.url_name,
    'route': match.route,
    'kwargs': dict(match.kwargs),
    'queries': [entry['sql'] for entry in connection.queries],
    'compiled': compiled,
})
`

interface PyodideRuntime {
  loadPackage(names: string[]): Promise<void>
  pyimport(name: string): { install(pkg: string): Promise<void> }
  runPythonAsync(code: string): Promise<string>
  globals: { set(name: string, value: unknown): void }
}

let cached: Promise<GroundTruth> | null = null

/**
 * Runs the real thing. Cached, because it costs a Python distribution.
 *
 * `sqlite3` is unvendored from Pyodide's standard library and must be loaded
 * explicitly — without it django.setup() fails on the database backend.
 */
export function runGroundTruth(onProgress: Progress = () => {}): Promise<GroundTruth> {
  cached ??= (async () => {
    onProgress('Fetching Pyodide…')
    const { loadPyodide } = (await import(/* @vite-ignore */ PYODIDE_URL)) as {
      loadPyodide: () => Promise<PyodideRuntime>
    }
    const pyodide = await loadPyodide()

    onProgress('Loading sqlite3…')
    await pyodide.loadPackage(['micropip', 'sqlite3'])

    onProgress('Installing Django…')
    const micropip = pyodide.pyimport('micropip')
    await micropip.install('django')

    onProgress('Serving a request…')
    pyodide.globals.set('PATH', GROUND_TRUTH_PATH)
    // The models and rows come from the city's own schema, so neither side is
    // answering a question the other was not asked.
    pyodide.globals.set('MODELS_SOURCE', MODELS_SOURCE)
    pyodide.globals.set('FIXTURES_SOURCE', fixturesSource())
    const raw = await pyodide.runPythonAsync(PROGRAM)
    return JSON.parse(raw) as GroundTruth
  })().catch((error: unknown) => {
    // Let a later attempt try again rather than caching the failure.
    cached = null
    throw error
  })

  return cached
}
