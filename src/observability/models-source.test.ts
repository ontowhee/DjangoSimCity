import { describe, expect, it } from 'vitest'
import { FIXTURES, MODELS, type ModelName } from '../sim/orm'
import { MODELS_SOURCE, fixturesSource } from './models-source'

/**
 * The same six models are declared twice — once in TypeScript for the city,
 * once in Python for the real Django that runs beside it. There is no way
 * around that: Django builds model classes with a metaclass at import time.
 *
 * So the two are pinned to each other here. If the schema grows a field and
 * the Python does not, the build fails rather than the panel quietly
 * comparing two different projects.
 */

/** Every `class Foo(models.Model)` in the Python, in order. */
const pythonModels = (): readonly string[] =>
  [...MODELS_SOURCE.matchAll(/^class (\w+)\(models\.Model\):/gm)].map((match) => match[1]!)

/** The field assignments inside one model's block. */
function pythonFields(model: string): readonly { name: string; type: string }[] {
  const start = MODELS_SOURCE.indexOf(`class ${model}(models.Model):`)
  const rest = MODELS_SOURCE.slice(start)
  const end = rest.indexOf('\nclass ', 1)
  const block = end === -1 ? rest : rest.slice(0, end)

  return [...block.matchAll(/^ {4}(\w+) = models\.(\w+)\(/gm)].map((match) => ({
    name: match[1]!,
    type: match[2]!,
  }))
}

/** `store`'s own models. auth.User belongs to another app. */
const storeModels = Object.values(MODELS).filter((meta) => meta.table.startsWith('store_'))

describe('the Python models match the city schema', () => {
  it('declares the same models, in the same order', () => {
    expect(pythonModels()).toEqual(storeModels.map((meta) => meta.name))
  })

  it('declares the same fields, with the same types, in the same order', () => {
    for (const meta of storeModels) {
      // `id` is implicit in Python: Django adds the auto primary key itself.
      const expected = meta.fieldDefs
        .filter((field) => field.name !== 'id')
        .map((field) => ({ name: field.name, type: field.type }))

      expect(pythonFields(meta.name), meta.name).toEqual(expected)
    }
  })

  it('points every relation at the same model, with the same on_delete', () => {
    for (const meta of storeModels) {
      for (const field of meta.fieldDefs) {
        if (!field.to) continue
        const block = MODELS_SOURCE.slice(MODELS_SOURCE.indexOf(`    ${field.name} = models.`))
        const declaration = block.slice(0, block.indexOf('\n'))

        expect(declaration, `${meta.name}.${field.name}`).toContain(
          `on_delete=models.${field.onDelete}`,
        )
        // auth.User is referenced through the setting, as Django asks.
        const target = field.to === 'User' ? 'settings.AUTH_USER_MODEL' : field.to
        expect(declaration, `${meta.name}.${field.name}`).toContain(target)
        if (field.relatedName) {
          expect(declaration).toContain(`related_name="${field.relatedName}"`)
        }
      }
    }
  })
})

describe('the fixtures are the same rows', () => {
  const source = fixturesSource()

  it('inserts every store row the city has', () => {
    const total = (Object.keys(FIXTURES) as ModelName[])
      .filter((model) => model !== 'User')
      .reduce((count, model) => count + FIXTURES[model].length, 0)
    expect(source.split('INSERT INTO').length - 1).toBe(total)
  })

  it('creates auth users through the ORM, not through raw SQL', () => {
    // auth_user has NOT NULL columns the city has no opinion about. Letting
    // auth fill its own defaults beats encoding a table we do not model.
    expect(source).not.toContain('INSERT INTO \\"auth_user\\"')
    for (const row of FIXTURES.User) {
      expect(source).toContain(`User.objects.create(id=${String(row.id)}`)
    }
  })

  it('inserts parents before children, so foreign keys hold', () => {
    // Django's sqlite backend turns PRAGMA foreign_keys on, so an OrderItem
    // inserted before its Order really does fail.
    const at = (table: string): number => source.indexOf(`INSERT INTO \\"${table}\\"`)
    expect(source.indexOf('User.objects.create')).toBeLessThan(at('store_customer'))
    expect(at('store_category')).toBeLessThan(at('store_product'))
    expect(at('store_customer')).toBeLessThan(at('store_order'))
    expect(at('store_order')).toBeLessThan(at('store_orderitem'))
  })

  it('puts store rows in through a cursor rather than through save()', () => {
    // Order.placed_at is auto_now_add, so save() would stamp the wall clock
    // and the run would stop being reproducible. Only auth's users go through
    // the ORM, and nothing compares their timestamps.
    expect(source).toContain('with connection.cursor() as cursor:')
    for (const model of ['Category', 'Product', 'Customer', 'Order', 'OrderItem']) {
      expect(source).not.toContain(`${model}.objects.create(`)
    }
  })

  it('parameterises every value', () => {
    // Django's sqlite cursor takes %s and rewrites it; a literal in the
    // statement would also break last_executed_query, which does sql % params.
    expect(source).not.toContain("'aeron-chair')")
    expect(source).toContain('%s')
  })
})
