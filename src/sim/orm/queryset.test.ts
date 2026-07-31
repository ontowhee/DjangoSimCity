import { beforeEach, describe, expect, it } from 'vitest'
import { FIXTURES, MODELS, createConnection, managerFor, type Connection } from './index'

let connection: Connection

beforeEach(() => {
  connection = createConnection()
})

describe('the demo schema', () => {
  it('defines Customer the way store/models.py does', () => {
    // SPEC.md §1: a OneToOneField to the user model, and a shipping address.
    // A `Customer.name` field would be a building the source does not have,
    // which is the one thing this project must never ship.
    expect(MODELS.Customer.fieldDefs.map((field) => field.name)).toEqual([
      'id',
      'user',
      'shipping_address',
    ])
  })

  it('names the column after attname, not after the field', () => {
    // Field.name is `category`; Field.attname — the column the SQL says — is
    // `category_id`. Blurring the two is how a model gets mistaken for a table.
    expect(MODELS.Product.fields).toContain('category_id')
    expect(MODELS.Product.fields).not.toContain('category')
    expect(MODELS.Product.foreignKeys.category?.column).toBe('category_id')
  })

  it('carries the field types the migration state needs', () => {
    const price = MODELS.Product.fieldDefs.find((field) => field.name === 'price')
    expect(price?.type).toBe('DecimalField')
  })
})

describe('building a QuerySet', () => {
  it('touches the database for nothing while you chain', () => {
    // The single most misunderstood thing in Django: filter(), exclude() and
    // order_by() each return a new QuerySet and execute nothing.
    const query = managerFor('Order', connection).all()
      .filter({ status: 'paid' })
      .exclude({ id: 1 })
      .orderBy('-placed_at')

    expect(connection.queries).toEqual([])
    expect(query.resultCache).toBeNull()
  })

  it('returns a new QuerySet from every operation', () => {
    const base = managerFor('Order', connection).all()
    const filtered = base.filter({ status: 'paid' })

    // Compared by identity rather than handed to expect(): passing a QuerySet
    // to a pretty-printer iterates it, and iterating it runs it. See below.
    expect(filtered === base).toBe(false)
    expect(base.resultCache).toBeNull()
  })

  it('runs as soon as anything tries to print it', () => {
    // Django's QuerySet.__repr__ calls _fetch_all, which is why typing a
    // queryset into the shell — or logging one — quietly runs the query.
    const query = managerFor('Order', connection).all()
    void [...query]

    expect(connection.queries).toHaveLength(1)
  })

  it('leaves an already-evaluated QuerySet alone when you chain off it', () => {
    const base = managerFor('Order', connection).all()
    base.toArray()
    const before = connection.queries.length

    base.filter({ status: 'paid' })
    expect(connection.queries).toHaveLength(before)
  })
})

describe('evaluating a QuerySet', () => {
  it('fires exactly one query on first iteration', () => {
    const query = managerFor('Order', connection).all()
    for (const _ of query) void _
    expect(connection.queries).toHaveLength(1)
    expect(query.resultCache).not.toBeNull()
  })

  it('fires nothing on the second iteration', () => {
    // _result_cache is the whole reason a second loop is free.
    const query = managerFor('Order', connection).all()
    query.toArray()
    query.toArray()
    expect(connection.queries).toHaveLength(1)
  })

  it('is triggered by len() as surely as by a loop', () => {
    const query = managerFor('Order', connection).all()
    expect(query.count()).toBe(FIXTURES.Order.length)
    expect(connection.queries).toHaveLength(1)
  })

  it('counts in the database rather than dragging every row back', () => {
    // Query.get_count() adds a Count("*") annotation and asks the database.
    // The rows never travel, so _result_cache is still None afterwards — and
    // a later loop over the same QuerySet therefore costs a second query.
    const query = managerFor('Order', connection).all()
    expect(query.count()).toBe(FIXTURES.Order.length)

    expect(connection.queries[0]!.sql).toContain('COUNT(*)')
    expect(query.resultCache).toBeNull()
  })

  it('counts from the result cache for free once it is warm', () => {
    // QuerySet.count() short-circuits to len(self._result_cache) when the
    // rows are already here. Only the cold path reaches the database.
    const query = managerFor('Order', connection).all()
    query.toArray()
    const after = connection.queries.length

    expect(query.count()).toBe(FIXTURES.Order.length)
    expect(connection.queries).toHaveLength(after)
  })

  it('does not share a cache between two QuerySets', () => {
    const first = managerFor('Order', connection).all()
    const second = managerFor('Order', connection).all()
    first.toArray()
    second.toArray()
    expect(connection.queries).toHaveLength(2)
  })
})

describe('compiling to SQL', () => {
  it('keeps parameters out of the SQL string', () => {
    // SQLCompiler.as_sql() returns (sql, params). The separation is what
    // makes Django SQL-injection-resistant, so it must be visible.
    const { sql, params } = managerFor('Order', connection).all()
      .filter({ status: 'paid' })
      .query()

    expect(sql).toContain('%s')
    expect(sql).not.toContain('paid')
    expect(params).toEqual(['paid'])
  })

  it('names the table and the columns', () => {
    const { sql } = managerFor('Order', connection).all().query()
    expect(sql).toContain('FROM "store_order"')
    expect(sql).toContain('"store_order"."status"')
  })

  it('renders ordering and negation the way Django does', () => {
    const { sql } = managerFor('Order', connection).all().orderBy('-placed_at').query()
    expect(sql).toContain('ORDER BY "store_order"."placed_at" DESC')
  })

  it('compiles a query without running it', () => {
    managerFor('Order', connection).all().filter({ status: 'paid' }).query()
    expect(connection.queries).toEqual([])
  })

  it('selects exactly the columns the plan describes', () => {
    // SQLCompiler.get_select() decides the columns and results_iter() slices
    // each row by exactly those positions. If the SQL and the rows can be
    // built from separate descriptions, the SQL on screen is decoration.
    for (const query of [
      managerFor('Order', connection).all(),
      managerFor('Order', connection).all().filter({ status: 'paid' }),
      managerFor('Order', connection).all().selectRelated('customer'),
      managerFor('OrderItem', connection).all().selectRelated('order', 'product'),
    ]) {
      const { sql } = query.query()
      const rendered = sql.slice(sql.indexOf('SELECT ') + 7, sql.indexOf(' FROM ')).split(', ')

      expect(rendered).toEqual(query.plan().columns.map((c) => `"${c.alias}"."${c.column}"`))
    }
  })

  it('returns rows exactly as wide as the select list', () => {
    // The cursor hands back positional tuples. A row that is not the width of
    // the select list means the two were never derived from the same thing.
    const query = managerFor('Order', connection).all().selectRelated('customer')
    const width = query.plan().columns.length

    for (const row of query.cursorRows()) expect(row).toHaveLength(width)
  })
})

describe('the N+1 problem', () => {
  const N = FIXTURES.Order.length

  it('fires one query per row when you follow a foreign key', () => {
    const orders = managerFor('Order', connection).all()
    for (const order of orders) order.related('customer')

    // One for the orders, then one more for every single row.
    expect(connection.queries).toHaveLength(1 + N)
  })

  it('collapses to a single query with select_related', () => {
    const orders = managerFor('Order', connection).all().selectRelated('customer')
    for (const order of orders) order.related('customer')

    expect(connection.queries).toHaveLength(1)
  })

  it('does the collapsing with a JOIN', () => {
    const { sql } = managerFor('Order', connection).all().selectRelated('customer').query()
    expect(sql).toContain('INNER JOIN "store_customer"')
  })

  it('still returns the same objects either way', () => {
    const lazy = managerFor('Order', connection).all()
      .toArray()
      .map((order) => order.related('customer').fields.id)

    const eager = managerFor('Order', createConnection()).all()
      .selectRelated('customer')
      .toArray()
      .map((order) => order.related('customer').fields.id)

    expect(eager).toEqual(lazy)
  })

  it('caches a followed relation on the instance', () => {
    const [order] = managerFor('Order', connection).all().toArray()
    order!.related('customer')
    const after = connection.queries.length
    order!.related('customer')
    expect(connection.queries).toHaveLength(after)
  })
})

describe('connection.queries', () => {
  it('records nothing when DEBUG is off', () => {
    // A detail worth saying out loud: the query log people rely on only
    // exists because DEBUG is True.
    const quiet = createConnection({ debug: false })
    const rows = managerFor('Order', quiet).all().toArray()

    expect(rows.length).toBeGreaterThan(0)
    expect(quiet.queries).toEqual([])
  })
})
