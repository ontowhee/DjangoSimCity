/**
 * The Django model. Pure TypeScript — this layer must never import three.js,
 * directly or transitively, so the simulation stays testable without a GPU.
 * A guard in `src/architecture.test.ts` enforces it.
 */
export {
  AVAILABLE_MIDDLEWARE,
  MIDDLEWARE,
  type MiddlewareEntry,
} from './middleware'
export {
  Resolver404,
  URLPATTERNS,
  formatKwargs,
  resolve,
  type ResolverMatch,
  type UrlPattern,
} from './urlconf'
export { traceRequest } from './trace'
export {
  createTracePlayer,
  type TracePlayer,
  type TracePlayerOptions,
} from './player'
export {
  CATALOGUE,
  archEntryId,
  isBuilding,
  lookup,
  search,
  trackEntryId,
  type CatalogueEntry,
} from './catalogue'
export {
  COMPILER_STATIONS,
  FIXTURES,
  MODELS,
  createConnection,
  nestedAtomicFrames,
  managerFor,
  type Alias,
  type CompiledQuery,
  type CompilerStation,
  type Connection,
  type Instance,
  type Manager,
  type ModelName,
  type Plan,
  type QuerySet,
  type Row,
} from './orm'
export { ALL_SCENARIOS, SCENARIOS, lookupScenario, type Scenario } from './scenarios'
export {
  TEMPLATES,
  createEngine,
  parse,
  tokenize,
  type Engine,
  type Template,
  type Token,
} from './templates'
export {
  CHECKOUT_FORM,
  CHECKOUT_PAYLOAD,
  createForm,
  type FieldSpec,
  type Form,
  type FormSpec,
} from './forms'
export { BOOT_SEQUENCE, INSTALLED_APPS, districtsReadyAt, type BootStep } from './boot'
export { TOUR, stopIndex, type Stop, type TourChapter } from './tour'
export {
  ANONYMOUS_USER,
  ImproperlyConfigured,
  attachUser,
  createSession,
  type LazyUser,
  type Session,
  type User,
} from './auth'
export { createSignal, saveInsideAtomic, type Signal } from './signals'
export {
  APPLIED_STATE,
  MIGRATION_LEDGER,
  MODEL_STATE,
  detectChanges,
  type Operation,
  type ProjectState,
} from './migrations'
export { KNOBS, defaultSettings, knobFor, type Knob, type Settings } from './settings'
