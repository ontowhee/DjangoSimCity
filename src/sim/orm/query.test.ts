import { beforeEach, describe, expect, it } from 'vitest'
import { createConnection, type Connection } from './connection'
import { COMPILER_STATIONS } from './compiler'
import { managerFor } from './queryset'

/**
 * Every expectation in this file was read off Django 6.0.7.
 *
 * The models from SPEC.md §1 were put in a real app, and the SQL below is
 * what `SQLCompiler.as_sql()` produced for the sqlite3 backend. Where the
 * city used to guess, it now matches something that was actually run.
 */

let connection: Connection
const Product = () => managerFor('Product', connection)
const Order = () => managerFor('Order', connection)

beforeEach(() => {
  connection = createConnection()
})

describe('Manager is not a QuerySet', () => {
  it('hands out a new QuerySet on every access', () => {
    // `Product.objects` is a Manager. `Product.objects.all()` is a QuerySet.
    // BaseManager.get_queryset() builds a fresh one each time, which is why
    // one view's filtering cannot leak into another's.
    const manager = Product()
    expect(manager.all() === manager.all()).toBe(false)
  })

  it('is reached through a descriptor that refuses instances', () => {
    // ManagerDescriptor.__get__ raises when you touch it on an instance:
    // "Manager isn't accessible via Product instances".
    const [product] = Product().all().toArray()
    expect(() => Product().objectsVia(product!)).toThrow(/isn't accessible via Product instances/)
  })

  it('does not pretend a Manager is iterable', () => {
    // Manager has no __iter__. You have to ask it for a QuerySet first.
    expect(Symbol.iterator in Product()).toBe(false)
  })
})

describe('lookups', () => {
  it('spans a relation with a join and a LIKE', () => {
    const { sql, params } = Product().all().filter({ category__name__icontains: 'seat' }).query()

    expect(sql).toBe(
      'SELECT "store_product"."id", "store_product"."sku", "store_product"."name", ' +
        '"store_product"."slug", "store_product"."price", "store_product"."stock", ' +
        '"store_product"."category_id" FROM "store_product" ' +
        'INNER JOIN "store_category" ON ("store_product"."category_id" = "store_category"."id") ' +
        'WHERE "store_category"."name" LIKE %s ESCAPE \'\\\'',
    )
    // The wildcards travel as part of the parameter, never as part of the
    // SQL. That is the whole reason a LIKE built this way is safe.
    expect(params).toEqual(['%seat%'])
  })

  it('puts the wildcard in the parameter for startswith too', () => {
    const { sql, params } = Product().all().filter({ name__startswith: 'Aer' }).query()
    expect(sql).toContain('"store_product"."name" LIKE %s')
    expect(params).toEqual(['Aer%'])
  })

  it('renders comparisons as operators', () => {
    const { sql, params } = Product().all().filter({ price__gt: 500, stock__gte: 1 }).query()
    expect(sql).toContain('("store_product"."price" > %s AND "store_product"."stock" >= %s)')
    expect(params).toEqual([500, 1])
  })

  it('renders IN with one placeholder per value', () => {
    const { sql, params } = Product().all().filter({ sku__in: ['AER-01', 'STL-02'] }).query()
    expect(sql).toContain('"store_product"."sku" IN (%s, %s)')
    expect(params).toEqual(['AER-01', 'STL-02'])
  })

  it('trims the join away for isnull on a foreign key', () => {
    // The alias exists in alias_map, but the SQL asks about the local column
    // rather than joining: there is nothing on the other side to look at.
    const { sql } = Product().all().filter({ category__isnull: true }).query()
    expect(sql).toContain('"store_product"."category_id" IS NULL')
    expect(sql).not.toContain('JOIN')
  })

  it('actually filters the rows it claims to', () => {
    const cheap = Product().all().filter({ price__lt: 500 }).toArray()
    expect(cheap.map((product) => product.fields.sku)).toEqual(['STL-02', 'SIT-09'])
  })
})

describe('Q objects', () => {
  it('combines with OR', () => {
    const { sql, params } = Order()
      .all()
      .filter(Order().Q({ status: 'paid' }).or(Order().Q({ status: 'shipped' })))
      .query()

    expect(sql).toContain('("store_order"."status" = %s OR "store_order"."status" = %s)')
    expect(params).toEqual(['paid', 'shipped'])
  })

  it('negates a whole branch', () => {
    const { sql } = Product().all().exclude({ stock: 0 }).query()
    expect(sql).toContain('WHERE NOT ("store_product"."stock" = %s)')
  })

  it('keeps the join INNER when excluding across a non-null foreign key', () => {
    // Verified against Django 6.0.7: because Product.category cannot be null,
    // there is no row the outer join would rescue, so the join is not
    // promoted. SPEC.md §3.6.2 used to claim otherwise.
    const { sql } = Product().all().exclude({ category__name: 'Seating' }).query()
    expect(sql).toContain('INNER JOIN "store_category"')
    expect(sql).not.toContain('LEFT OUTER JOIN')
    expect(sql).toContain('WHERE NOT ("store_category"."name" = %s)')
  })
})

describe('aliases', () => {
  it('names the first use of a table after the table', () => {
    const plan = Product().all().filter({ category__name: 'Seating' }).plan()
    expect(plan.aliases.map((alias) => alias.alias)).toEqual(['store_product', 'store_category'])
    expect(plan.aliases.map((alias) => alias.join)).toEqual(['BASE', 'INNER'])
  })

  it('walks two relations deep without inventing a table', () => {
    const { sql } = managerFor('OrderItem', connection)
      .all()
      .filter({ order__customer__shipping_address: 'x', product__category__name: 'y' })
      .query()

    expect(sql).toContain('INNER JOIN "store_order" ON ("store_orderitem"."order_id" = "store_order"."id")')
    expect(sql).toContain(
      'INNER JOIN "store_customer" ON ("store_order"."customer_id" = "store_customer"."id")',
    )
    expect(sql).toContain('INNER JOIN "store_category"')
  })
})

describe('the compiler runs its stations in Django order', () => {
  it('sets up before it selects, and selects before it orders', () => {
    // The same discipline the middleware reversal gets. Reordering these to
    // make an animation nicer would be a lie about how Django works.
    expect([...COMPILER_STATIONS]).toEqual([
      'SQLCompiler.pre_sql_setup',
      'SQLCompiler.get_select',
      'SQLCompiler.get_from_clause',
      'SQLCompiler.get_group_by',
      'SQLCompiler.get_order_by',
      'SQLCompiler.as_sql',
      'SQLCompiler.execute_sql',
      'SQLCompiler.results_iter',
      'SQLCompiler.apply_converters',
    ])
  })
})

describe('terminal methods each have their own SQL', () => {
  it('asks for a count rather than for rows', () => {
    Product().all().filter({ stock__gt: 0 }).count()
    expect(connection.queries[0]!.sql).toBe(
      'SELECT COUNT(*) AS "__count" FROM "store_product" WHERE "store_product"."stock" > %s',
    )
  })

  it('asks only whether anything is there', () => {
    Product().all().filter({ stock__gt: 0 }).exists()
    expect(connection.queries[0]!.sql).toBe(
      'SELECT 1 AS "a" FROM "store_product" WHERE "store_product"."stock" > %s LIMIT 1',
    )
  })

  it('takes a slice with LIMIT', () => {
    const { sql } = Product().all().slice(0, 3).query()
    expect(sql).toContain('LIMIT 3')
  })

  it('refuses to filter a query once a slice has been taken', () => {
    // The exception that teaches that slicing is a boundary, not a step.
    expect(() => Product().all().slice(0, 3).filter({ stock: 1 })).toThrow(
      'Cannot filter a query once a slice has been taken.',
    )
  })
})
