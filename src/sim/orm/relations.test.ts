import { beforeEach, describe, expect, it } from 'vitest'
import { createConnection, type Connection } from './connection'
import { managerFor } from './queryset'
import { reverseRelations } from './schema'

/**
 * Verified against Django 6.0.7 running the SPEC.md §1 models.
 *
 * Two of these close real defects. `prefetch_related` was modelled over
 * *forward* foreign keys, which is not the case Django's docs or SPEC.md §5
 * are about; and the demo schema had no reverse accessor at all, so
 * `order.items.all()` — the single most common shape of an N+1 in a Django
 * template — could not be shown.
 */

let connection: Connection
const Order = () => managerFor('Order', connection)
const Product = () => managerFor('Product', connection)

beforeEach(() => {
  connection = createConnection()
})

describe('reverse relations', () => {
  it('derives the accessor from related_name on the other side', () => {
    // OrderItem.order has related_name="items", so Order grows `items`.
    // Nothing declares it on Order; it exists because of the child.
    expect(reverseRelations('Order').map((relation) => relation.name)).toEqual(['items'])
    expect(reverseRelations('Category').map((relation) => relation.name)).toEqual(['products'])
    expect(reverseRelations('OrderItem')).toEqual([])
  })

  it('queries the child table, filtered by the parent key', () => {
    const [order] = Order().all().toArray()
    const items = order!.reverse('items')

    expect(items.query().sql).toBe(
      'SELECT "store_orderitem"."id", "store_orderitem"."order_id", ' +
        '"store_orderitem"."product_id", "store_orderitem"."quantity", ' +
        '"store_orderitem"."unit_price" FROM "store_orderitem" ' +
        'WHERE "store_orderitem"."order_id" = %s',
    )
  })

  it('is a Manager, so it hands out a fresh QuerySet each time', () => {
    const [order] = Order().all().toArray()
    expect(order!.reverse('items') === order!.reverse('items')).toBe(false)
  })

  it('costs one query per parent when walked in a loop', () => {
    // The reverse N+1: a {% for item in order.items.all %} inside a loop
    // over orders. One query for the orders, then one per order.
    const orders = Order().all().toArray()
    const before = connection.queries.length
    for (const order of orders) order.reverse('items').toArray()

    expect(connection.queries.length - before).toBe(orders.length)
    expect(connection.queries[before]!.sql).toContain('"store_orderitem"."order_id" = %s')
  })
})

describe('prefetch_related over a reverse relation', () => {
  it('fires exactly two queries, whatever the row count', () => {
    const orders = Order().all().prefetchRelated('items')
    for (const order of orders) order.reverse('items').toArray()

    expect(connection.queries).toHaveLength(2)
  })

  it('asks for the children with one IN, then joins in Python', () => {
    Order().all().prefetchRelated('items').toArray()

    expect(connection.queries[1]!.sql).toContain('"store_orderitem"."order_id" IN (')
    expect(connection.queries[1]!.params.length).toBeGreaterThan(1)
  })

  it('returns the same children either way', () => {
    const lazy = Order()
      .all()
      .toArray()
      .map((order) => order.reverse('items').toArray().length)

    const eager = managerFor('Order', createConnection())
      .all()
      .prefetchRelated('items')
      .toArray()
      .map((order) => order.reverse('items').toArray().length)

    expect(eager).toEqual(lazy)
  })

  it('cannot be done with select_related, and does not say so until you look', () => {
    // A JOIN would multiply the parent rows, so select_related is for the
    // single-valued side only. Verified against Django 6.0.7: building the
    // QuerySet succeeds and it is *evaluation* that raises — laziness again,
    // and the reason a typo here survives until the template renders.
    const query = Order().all().selectRelated('items')
    expect(connection.queries).toEqual([])

    expect(() => query.toArray()).toThrow(
      "Invalid field name(s) given in select_related: 'items'. Choices are: customer",
    )
  })
})

describe('_iterable_class', () => {
  it('yields model instances by default', () => {
    expect(Product().all().iterableClass).toBe('ModelIterable')
  })

  it('yields dicts and aliases the columns for values()', () => {
    const query = Product().all().values('name', 'price')
    expect(query.iterableClass).toBe('ValuesIterable')
    expect(query.query().sql).toBe(
      'SELECT "store_product"."name" AS "name", "store_product"."price" AS "price" ' +
        'FROM "store_product"',
    )
    expect(query.toArray()[0]).toEqual({ name: 'Aeron Chair', price: 1395 })
  })

  it('yields tuples for values_list', () => {
    const query = Product().all().valuesList(['name', 'price'])
    expect(query.iterableClass).toBe('ValuesListIterable')
    expect(query.toArray()[0]).toEqual(['Aeron Chair', 1395])
  })

  it('yields bare scalars for flat', () => {
    const query = Product().all().valuesList(['name'], { flat: true })
    expect(query.iterableClass).toBe('FlatValuesListIterable')
    expect(query.toArray()[0]).toBe('Aeron Chair')
  })

  it('refuses flat with more than one field, in Django words', () => {
    expect(() => Product().all().valuesList(['name', 'price'], { flat: true })).toThrow(
      "'flat' is not valid when values_list is called with more than one field.",
    )
  })
})

describe('only() and defer()', () => {
  it('selects the primary key even when you did not ask for it', () => {
    // Django always loads the pk: without it there is nothing to go back to
    // the database *with* when a deferred field is touched.
    expect(Product().all().only('name').query().sql).toBe(
      'SELECT "store_product"."id", "store_product"."name" FROM "store_product"',
    )
  })

  it('drops exactly the columns defer names', () => {
    const { sql } = Product().all().defer('price', 'stock').query()
    expect(sql).not.toContain('"price"')
    expect(sql).not.toContain('"stock"')
    expect(sql).toContain('"store_product"."sku"')
  })

  it('costs a query per row when a deferred field is touched', () => {
    // The second N+1, and nobody expects this one. only() looks like an
    // optimisation right up until a template touches the field you dropped.
    const rows = Product().all().only('name').toArray()
    const before = connection.queries.length
    for (const product of rows) product.get('price')

    expect(connection.queries.length - before).toBe(rows.length)
    expect(connection.queries[before]!.sql).toBe(
      'SELECT "store_product"."id", "store_product"."price" FROM "store_product" ' +
        'WHERE "store_product"."id" = %s',
    )
  })

  it('costs nothing for a field that was loaded', () => {
    const rows = Product().all().only('name').toArray()
    const before = connection.queries.length
    for (const product of rows) product.get('name')
    expect(connection.queries).toHaveLength(before)
  })

  it('caches the deferred field once it has been fetched', () => {
    const [product] = Product().all().only('name').toArray()
    product!.get('price')
    const after = connection.queries.length
    product!.get('price')
    expect(connection.queries).toHaveLength(after)
  })
})
