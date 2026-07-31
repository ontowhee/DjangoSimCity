/**
 * Migrations. See SPEC.md §3.13.
 *
 * `makemigrations` does not look at your database. It diffs two *states*: the
 * models as currently defined, against a ProjectState rebuilt by replaying
 * the existing migration files. The difference becomes Operations.
 */

import { MODELS } from './orm'

/** `store`'s own models. `auth.User` belongs to another app's migrations. */
const STORE_MODELS = Object.values(MODELS).filter((meta) => meta.table.startsWith('store_'))

export interface FieldState {
  readonly name: string
  readonly type: string
  readonly null?: boolean
}

export interface ModelState {
  readonly name: string
  readonly fields: readonly FieldState[]
}

export interface ProjectState {
  readonly models: readonly ModelState[]
}

export type Operation =
  | { readonly kind: 'CreateModel'; readonly model: string }
  | { readonly kind: 'DeleteModel'; readonly model: string }
  | { readonly kind: 'AddField'; readonly model: string; readonly field: string }
  | { readonly kind: 'RemoveField'; readonly model: string; readonly field: string }
  | { readonly kind: 'AlterField'; readonly model: string; readonly field: string }

const byName = (models: readonly ModelState[]): Map<string, ModelState> =>
  new Map(models.map((model) => [model.name, model]))

/**
 * `MigrationAutodetector.changes` — from-state against to-state.
 *
 * Operations come out in dependency order: models are created before their
 * fields are touched, and dropped last.
 */
export function detectChanges(from: ProjectState, to: ProjectState): readonly Operation[] {
  const before = byName(from.models)
  const after = byName(to.models)
  const operations: Operation[] = []

  for (const model of to.models) {
    if (!before.has(model.name)) operations.push({ kind: 'CreateModel', model: model.name })
  }

  for (const model of to.models) {
    const old = before.get(model.name)
    if (!old) continue

    const oldFields = new Map(old.fields.map((field) => [field.name, field]))
    for (const field of model.fields) {
      const previous = oldFields.get(field.name)
      if (!previous) {
        operations.push({ kind: 'AddField', model: model.name, field: field.name })
        continue
      }
      if (previous.type !== field.type || (previous.null ?? false) !== (field.null ?? false)) {
        operations.push({ kind: 'AlterField', model: model.name, field: field.name })
      }
    }

    const newFields = new Set(model.fields.map((field) => field.name))
    for (const field of old.fields) {
      if (!newFields.has(field.name)) {
        operations.push({ kind: 'RemoveField', model: model.name, field: field.name })
      }
    }
  }

  for (const model of from.models) {
    if (!after.has(model.name)) operations.push({ kind: 'DeleteModel', model: model.name })
  }

  return operations
}

/**
 * The models as `store/models.py` defines them right now.
 *
 * Read off the one schema in `orm.ts` rather than restated here. Two copies of
 * the same models drift, and a Migrations Yard that diffs a private copy of
 * the truth is diffing nothing.
 */
export const MODEL_STATE: ProjectState = {
  models: STORE_MODELS.map((meta) => ({
    name: meta.name,
    fields: meta.fieldDefs.map((field) => ({
      name: field.name,
      type: field.type,
      ...(field.null === undefined ? {} : { null: field.null }),
    })),
  })),
}

/**
 * What the migration files on disk have actually built.
 *
 * `OrderItem` has never been migrated and `Product.stock` was added to the
 * model without a migration — so the autodetector has exactly two things to
 * say, and the Harbor Wall is missing a table and a column.
 */
const PENDING_MODELS: ReadonlySet<string> = new Set(['OrderItem'])
const PENDING_FIELDS: ReadonlySet<string> = new Set(['Product.stock'])

export const APPLIED_STATE: ProjectState = {
  models: MODEL_STATE.models
    .filter((model) => !PENDING_MODELS.has(model.name))
    .map((model) => ({
      ...model,
      fields: model.fields.filter((field) => !PENDING_FIELDS.has(`${model.name}.${field.name}`)),
    })),
}

/** The `django_migrations` table: the ledger of what has been applied. */
export const MIGRATION_LEDGER: readonly { app: string; name: string }[] = [
  { app: 'store', name: '0001_initial' },
  { app: 'store', name: '0002_product_category' },
]
