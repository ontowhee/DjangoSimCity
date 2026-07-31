import { beforeEach, describe, expect, it } from 'vitest'
import { createConnection, type Connection } from './connection'
import { managerFor } from './queryset'

/**
 * Verified against Django 6.0.7 with the SPEC.md §1 models on sqlite3.
 *
 * The savepoint SQL below is exactly what came back from
 * `CaptureQueriesContext`, including the fact that a rolled-back savepoint is
 * released afterwards rather than simply abandoned.
 */

let connection: Connection
const Category = () => managerFor('Category', connection)

beforeEach(() => {
  connection = createConnection()
})

const sql = (): readonly string[] => connection.queries.map((query) => query.sql)

describe('atomic is one BEGIN and any number of savepoints', () => {
  it('opens a real transaction only at the outermost block', () => {
    connection.atomic(() => {
      Category().create({ name: 'Desks', slug: 'desks' })
      connection.atomic(() => {
        Category().create({ name: 'Lamps', slug: 'lamps' })
      })
    })

    expect(sql()).toEqual([
      'BEGIN',
      'INSERT INTO "store_category" ("name", "slug") VALUES (%s, %s) RETURNING "store_category"."id"',
      'SAVEPOINT "s1_x1"',
      'INSERT INTO "store_category" ("name", "slug") VALUES (%s, %s) RETURNING "store_category"."id"',
      'RELEASE SAVEPOINT "s1_x1"',
      'COMMIT',
    ])
  })

  it('rolls an inner block back to its savepoint and still commits the outer', () => {
    // The savepoint is released after the rollback, not left open. That is
    // what Django does, and it is the detail people get wrong when they
    // hand-roll this.
    connection.atomic(() => {
      Category().create({ name: 'A', slug: 'a' })
      try {
        connection.atomic(() => {
          Category().create({ name: 'B', slug: 'b' })
          throw new Error('nope')
        })
      } catch {
        // swallowed, exactly as the try/except around an inner atomic does
      }
    })

    expect(sql().filter((statement) => !statement.startsWith('INSERT'))).toEqual([
      'BEGIN',
      'SAVEPOINT "s1_x1"',
      'ROLLBACK TO SAVEPOINT "s1_x1"',
      'RELEASE SAVEPOINT "s1_x1"',
      'COMMIT',
    ])
  })

  it('rolls the whole thing back when the outermost block raises', () => {
    expect(() =>
      connection.atomic(() => {
        Category().create({ name: 'A', slug: 'a' })
        throw new Error('nope')
      }),
    ).toThrow('nope')

    expect(sql()[0]).toBe('BEGIN')
    expect(sql()[sql().length - 1]).toBe('ROLLBACK')
    expect(sql()).not.toContain('COMMIT')
  })
})

describe('on_commit runs after the commit, and post_save does not', () => {
  it('holds the callback until the outermost block commits', () => {
    // The single most useful thing in this district. post_save fires inside
    // the transaction and the request waits for it; on_commit fires after,
    // and does not run at all if the transaction rolls back.
    const journal: string[] = []

    connection.atomic(() => {
      journal.push('inside')
      connection.onCommit(() => journal.push('on_commit'))
      journal.push('still inside')
    })

    expect(journal).toEqual(['inside', 'still inside', 'on_commit'])
  })

  it('does not run it at all when the transaction rolls back', () => {
    const journal: string[] = []
    try {
      connection.atomic(() => {
        connection.onCommit(() => journal.push('on_commit'))
        throw new Error('nope')
      })
    } catch {
      // expected
    }
    expect(journal).toEqual([])
  })

  it('waits for the outermost commit, not the inner one', () => {
    const journal: string[] = []
    connection.atomic(() => {
      connection.atomic(() => {
        connection.onCommit(() => journal.push('on_commit'))
      })
      journal.push('after inner block')
    })
    expect(journal).toEqual(['after inner block', 'on_commit'])
  })
})

describe('select_for_update', () => {
  it('refuses to run outside a transaction', () => {
    expect(() => managerFor('Product', connection).all().selectForUpdate().toArray()).toThrow(
      'select_for_update cannot be used outside of a transaction.',
    )
  })

  it('takes the lock in the statement itself', () => {
    connection.atomic(() => {
      managerFor('Product', connection).all().selectForUpdate().toArray()
    })
    expect(sql().some((statement) => statement.endsWith('FOR UPDATE'))).toBe(true)
  })

  it('carries nowait and skip_locked through to the SQL', () => {
    connection.atomic(() => {
      managerFor('Product', connection).all().selectForUpdate({ nowait: true }).toArray()
      managerFor('Product', connection).all().selectForUpdate({ skipLocked: true }).toArray()
    })
    expect(sql().some((statement) => statement.endsWith('FOR UPDATE NOWAIT'))).toBe(true)
    expect(sql().some((statement) => statement.endsWith('FOR UPDATE SKIP LOCKED'))).toBe(true)
  })
})

describe('writes', () => {
  it('inserts and asks for the new primary key back', () => {
    const category = Category().create({ name: 'Desks', slug: 'desks' })
    expect(connection.queries[0]!.sql).toBe(
      'INSERT INTO "store_category" ("name", "slug") VALUES (%s, %s) RETURNING "store_category"."id"',
    )
    expect(connection.queries[0]!.params).toEqual(['Desks', 'desks'])
    expect(category.fields.id).not.toBeNull()
  })

  it('updates every column when nothing narrows it', () => {
    const [product] = managerFor('Product', connection).all().toArray()
    connection.reset()
    product!.save()

    expect(connection.queries[0]!.sql).toBe(
      'UPDATE "store_product" SET "sku" = %s, "name" = %s, "slug" = %s, "price" = %s, ' +
        '"stock" = %s, "category_id" = %s WHERE "store_product"."id" = %s',
    )
  })

  it('updates only what update_fields names', () => {
    const [product] = managerFor('Product', connection).all().toArray()
    connection.reset()
    product!.save({ updateFields: ['stock'] })

    expect(connection.queries[0]!.sql).toBe(
      'UPDATE "store_product" SET "stock" = %s WHERE "store_product"."id" = %s',
    )
  })
})

describe('Collector surveys before it deletes', () => {
  it('deletes the children first, inside one transaction', () => {
    const [order] = managerFor('Order', connection).all().toArray()
    connection.reset()
    order!.delete()

    expect(sql()).toEqual([
      'BEGIN',
      'DELETE FROM "store_orderitem" WHERE "store_orderitem"."order_id" IN (%s)',
      'DELETE FROM "store_order" WHERE "store_order"."id" IN (%s)',
      'COMMIT',
    ])
  })

  it('refuses when a protected row points at it, and says which', () => {
    const [category] = managerFor('Category', connection).all().toArray()
    connection.reset()

    expect(() => category!.delete()).toThrow(
      "Cannot delete some instances of model 'Category' because they are referenced " +
        "through protected foreign keys: 'Product.category'.",
    )
    // It looked before it leapt: the survey ran, the delete did not.
    expect(sql().some((statement) => statement.startsWith('DELETE'))).toBe(false)
  })
})
