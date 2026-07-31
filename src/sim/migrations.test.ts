import { describe, expect, it } from 'vitest'
import { APPLIED_STATE, MODEL_STATE, detectChanges, type ProjectState } from './migrations'

/**
 * States invented for the unit tests below.
 *
 * `detectChanges` is a pure function over two states, so its edge cases supply
 * their own inputs. The project's real states are derived from the one schema
 * in `orm.ts` and are exercised separately, further down.
 */
const CATEGORY: ProjectState = {
  models: [
    {
      name: 'Category',
      fields: [
        { name: 'id', type: 'BigAutoField' },
        { name: 'name', type: 'CharField' },
        { name: 'slug', type: 'SlugField' },
      ],
    },
    {
      name: 'Product',
      fields: [
        { name: 'id', type: 'BigAutoField' },
        { name: 'name', type: 'CharField' },
      ],
    },
  ],
}

const withCategoryName = (field: Partial<{ type: string; null: boolean }>): ProjectState => ({
  models: [
    {
      name: 'Category',
      fields: [
        { name: 'id', type: 'BigAutoField' },
        { name: 'name', type: 'CharField', ...field },
        { name: 'slug', type: 'SlugField' },
      ],
    },
    CATEGORY.models[1]!,
  ],
})

describe('MigrationAutodetector', () => {
  it('sees nothing to do when the states already agree', () => {
    // Running makemigrations twice must not invent a second migration.
    expect(detectChanges(CATEGORY, CATEGORY)).toEqual([])
  })

  it('notices a removed field', () => {
    const trimmed: ProjectState = {
      models: [{ name: 'Category', fields: [{ name: 'id', type: 'BigAutoField' }] }],
    }
    expect(detectChanges(CATEGORY, trimmed)).toEqual([
      { kind: 'RemoveField', model: 'Category', field: 'name' },
      { kind: 'RemoveField', model: 'Category', field: 'slug' },
      { kind: 'DeleteModel', model: 'Product' },
    ])
  })

  it('notices a changed field type', () => {
    expect(detectChanges(CATEGORY, withCategoryName({ type: 'TextField' }))).toEqual([
      { kind: 'AlterField', model: 'Category', field: 'name' },
    ])
  })

  it('notices a field becoming nullable', () => {
    expect(detectChanges(CATEGORY, withCategoryName({ null: true }))).toEqual([
      { kind: 'AlterField', model: 'Category', field: 'name' },
    ])
  })

  it('drops models last, after their fields are dealt with', () => {
    const operations = detectChanges(CATEGORY, {
      models: [{ name: 'Category', fields: [{ name: 'id', type: 'BigAutoField' }] }],
    })
    expect(operations[operations.length - 1]?.kind).toBe('DeleteModel')
  })
})

describe("the demo project's pending migration", () => {
  it('produces the right operations for the known change', () => {
    // The exit test. OrderItem has never been migrated and Product grew a
    // stock field without one, so the autodetector must say exactly that —
    // nothing more, nothing less.
    expect(detectChanges(APPLIED_STATE, MODEL_STATE)).toEqual([
      { kind: 'CreateModel', model: 'OrderItem' },
      { kind: 'AddField', model: 'Product', field: 'stock' },
    ])
  })

  it('creates a model before touching any of its fields', () => {
    const operations = detectChanges(APPLIED_STATE, MODEL_STATE)
    const create = operations.findIndex((op) => op.kind === 'CreateModel')
    const add = operations.findIndex((op) => op.kind === 'AddField')
    expect(create).toBeLessThan(add)
  })

  it('compares states, never the database', () => {
    // makemigrations does not connect to anything. Both inputs are states,
    // which is why a missing migration is invisible until a query runs.
    expect(detectChanges(APPLIED_STATE, MODEL_STATE).length).toBeGreaterThan(0)
  })

  it('reads its field types from the one schema the ORM queries', () => {
    // Two registries of the same models drift, and they had. The Migrations
    // Yard must diff the models the ORM actually uses.
    const product = MODEL_STATE.models.find((model) => model.name === 'Product')
    expect(product?.fields.find((field) => field.name === 'price')?.type).toBe('DecimalField')
    expect(MODEL_STATE.models.map((model) => model.name)).toEqual([
      'Category',
      'Product',
      'Customer',
      'Order',
      'OrderItem',
    ])
  })

  it('leaves auth.User out of the store migration state', () => {
    // User is django.contrib.auth's model. Its migrations are not store's.
    expect(MODEL_STATE.models.map((model) => model.name)).not.toContain('User')
  })
})
