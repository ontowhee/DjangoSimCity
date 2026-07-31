import type { BootProgress, DistrictId } from '../core/types'

/**
 * The city assembling itself. See SPEC.md §3.11.
 *
 * `Apps.populate()` runs in three phases and the order is the lesson: app
 * configs and app modules first, then models, then ready(). Nothing may query
 * the database until the last of them, which is why importing models at
 * module scope in apps.py breaks.
 */

export interface BootStep {
  readonly id: string
  /** 0 is settings; 1–3 are the phases of Apps.populate. */
  readonly phase: 0 | 1 | 2 | 3
  readonly symbol: string
  readonly label: string
  readonly district: DistrictId
  /** Which app this step is working on, when it is per-app. */
  readonly app: string | null
  /** Districts that exist once this step has run. */
  readonly raises: readonly DistrictId[]
  readonly progress: BootProgress
  readonly detail: Readonly<Record<string, string>>
}

export const INSTALLED_APPS: readonly string[] = [
  'django.contrib.admin',
  'django.contrib.auth',
  'django.contrib.contenttypes',
  'django.contrib.sessions',
  'django.contrib.messages',
  'django.contrib.staticfiles',
  'store',
]

/** Which district each app lights up as its models are imported. */
const APP_DISTRICTS: Readonly<Record<string, readonly DistrictId[]>> = {
  'django.contrib.auth': ['auth-precinct'],
  'django.contrib.sessions': ['auth-precinct'],
  'django.contrib.staticfiles': ['static-depot'],
  store: ['orm-district', 'harbor-wall'],
}

function buildSequence(): readonly BootStep[] {
  const steps: BootStep[] = []
  let progress: BootProgress = {
    appsReady: false,
    modelsReady: false,
    ready: false,
  }

  const push = (step: Omit<BootStep, 'progress'>): void => {
    steps.push({ ...step, progress })
  }

  push({
    id: 'settings',
    phase: 0,
    symbol: 'LazySettings',
    label: 'Read the settings',
    district: 'city-hall',
    app: null,
    raises: ['city-hall'],
    detail: {
      note: 'DJANGO_SETTINGS_MODULE is resolved and the project settings overlay global_settings. Nothing is read until first access.',
    },
  })

  push({
    id: 'setup',
    phase: 0,
    symbol: 'django.setup',
    label: 'django.setup()',
    district: 'city-hall',
    app: null,
    raises: ['city-hall'],
    detail: {
      note: 'Configures logging and hands off to apps.populate(INSTALLED_APPS). Almost every management command calls this first.',
    },
  })

  // Phase 1 — create the AppConfigs and import each application module.
  for (const app of INSTALLED_APPS) {
    push({
      id: `phase1-${app}`,
      phase: 1,
      symbol: 'AppConfig.create',
      label: `import ${app}`,
      district: 'city-hall',
      app,
      raises: ['city-hall', 'command-depot'],
      detail: {
        app,
        note: 'Creates the AppConfig and imports the application module. Duplicate labels or names raise ImproperlyConfigured here.',
      },
    })
  }
  progress = { ...progress, appsReady: true }
  push({
    id: 'apps-ready',
    phase: 1,
    symbol: 'Apps.apps_ready',
    label: 'apps_ready = True',
    district: 'city-hall',
    app: null,
    raises: ['city-hall', 'command-depot'],
    detail: {
      note: 'Phase 1 is done. The app registry knows what is installed, but no model class exists yet.',
    },
  })

  // Phase 2 — import models. This is where model classes come into being.
  for (const app of INSTALLED_APPS) {
    push({
      id: `phase2-${app}`,
      phase: 2,
      symbol: 'AppConfig.import_models',
      label: `models: ${app}`,
      district: 'orm-district',
      app,
      raises: ['city-hall', 'command-depot', ...(APP_DISTRICTS[app] ?? [])],
      detail: {
        app,
        note: 'Imports the app\'s models module. ModelBase.__new__ runs per model, collecting fields into _meta and wiring reverse relations.',
      },
    })
  }
  progress = { ...progress, modelsReady: true }
  push({
    id: 'models-ready',
    phase: 2,
    symbol: 'Apps.models_ready',
    label: 'models_ready = True',
    district: 'orm-district',
    app: null,
    raises: ['city-hall', 'command-depot', 'orm-district', 'harbor-wall', 'auth-precinct', 'static-depot'],
    detail: {
      note: 'Phase 2 is done. Model classes now exist — but nothing has queried anything, and nothing may.',
    },
  })

  // Phase 3 — ready(). Signals get connected; the admin discovers itself.
  const phase3: DistrictId[] = [
    'city-hall',
    'command-depot',
    'orm-district',
    'harbor-wall',
    'auth-precinct',
    'static-depot',
    'signals-tower',
    'migrations-yard',
    'cache-warehouse',
  ]
  for (const app of INSTALLED_APPS) {
    if (app === 'django.contrib.admin') phase3.push('admin-annex')
    push({
      id: `phase3-${app}`,
      phase: 3,
      symbol: 'AppConfig.ready',
      label: `ready(): ${app}`,
      district: app === 'django.contrib.admin' ? 'admin-annex' : 'signals-tower',
      app,
      raises: [...phase3],
      detail: {
        app,
        note:
          app === 'django.contrib.admin'
            ? 'AdminConfig.ready() calls admin.autodiscover(), importing every app\'s admin module. The Annex builds itself from the register() calls it finds.'
            : 'The only correct place to connect signals, because the models they refer to now exist.',
      },
    })
  }

  progress = { ...progress, ready: true }
  push({
    id: 'ready',
    phase: 3,
    symbol: 'Apps.ready',
    label: 'ready = True',
    district: 'city-hall',
    app: null,
    raises: [
      ...phase3,
      'gateway',
      'middleware-row',
      'resolver-junction',
      'view-quarter',
      'template-works',
      'validation-hall',
      'client-sky',
    ],
    detail: {
      note: 'The city is open. Only now can a request be served, or a query run.',
    },
  })

  return steps
}

export const BOOT_SEQUENCE: readonly BootStep[] = buildSequence()

/** Everything standing once the given step has run. */
export function districtsReadyAt(index: number): ReadonlySet<DistrictId> {
  const clamped = Math.min(Math.max(index, 0), BOOT_SEQUENCE.length - 1)
  const raised = new Set<DistrictId>()
  for (let step = 0; step <= clamped; step += 1) {
    for (const id of BOOT_SEQUENCE[step]!.raises) raised.add(id)
  }
  return raised
}
