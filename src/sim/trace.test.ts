import { describe, expect, it } from 'vitest'
import { MIDDLEWARE } from './middleware'
import { ORM_SLOT } from '../core/types'
import { traceRequest } from './trace'

const trace = traceRequest('GET', '/p/aeron-chair/')
// Traversals only: the process_view side-door also happens at an arch, but
// passing through an arch and being called at one are different events.
const archStages = trace.stages.filter(
  (stage) => stage.district === 'middleware-row' && stage.kind === 'traversal',
)
const inbound = archStages.filter((stage) => stage.direction === 'inbound')
const outbound = archStages.filter((stage) => stage.direction === 'outbound')

describe('traceRequest', () => {
  it('walks the pipeline in order', () => {
    expect(trace.stages.map((stage) => stage.symbol)).toEqual([
      'WSGIHandler.__call__',
      // close_old_connections is connected to request_started, so it runs
      // before any middleware does — and again on request_finished.
      'close_old_connections',
      'SecurityMiddleware',
      'SessionMiddleware',
      'CommonMiddleware',
      'CsrfViewMiddleware',
      'AuthenticationMiddleware',
      'MessageMiddleware',
      'XFrameOptionsMiddleware',
      'URLResolver.resolve',
      'CsrfViewMiddleware.process_view',
      'product_detail',
      // The view dispatches south to the ORM and waits. Five stops, and the
      // first three of them do nothing at all.
      'BaseManager.get_queryset',
      'QuerySet._chain',
      'Query.add_q',
      'SQLCompiler.as_sql',
      'QuerySet._fetch_all',
      // Then north to Template Works, and back out.
      'Template.compile_nodelist',
      // The template asks whether the user is logged in.
      'SimpleLazyObject',
      'NodeList.render',
      'XFrameOptionsMiddleware',
      'MessageMiddleware',
      'AuthenticationMiddleware',
      'CsrfViewMiddleware',
      'CommonMiddleware',
      'SessionMiddleware',
      'SecurityMiddleware',
      'close_old_connections',
      'WSGIHandler.__call__',
    ])
  })

  it('starts before the request has entered the city', () => {
    expect(trace.activeIndex).toBe(-1)
    expect(trace.method).toBe('GET')
    expect(trace.path).toBe('/p/aeron-chair/')
  })

  it('returns the response through every arch in reverse', () => {
    // The whole project rests on this. A response is not a fresh journey —
    // it climbs back out through the same middleware, backwards.
    expect(outbound.map((stage) => stage.symbol)).toEqual(
      inbound.map((stage) => stage.symbol).reverse(),
    )
  })

  it('passes through every arch exactly twice', () => {
    expect(inbound).toHaveLength(MIDDLEWARE.length)
    expect(outbound).toHaveLength(MIDDLEWARE.length)
  })

  it('keeps each arch in its own slot, both ways', () => {
    expect(inbound.map((stage) => stage.slot)).toEqual(
      MIDDLEWARE.map((_, index) => index),
    )
    expect(outbound.map((stage) => stage.slot)).toEqual(
      MIDDLEWARE.map((_, index) => index).reverse(),
    )
  })
})

describe('what each arch actually does', () => {
  it('leaves AuthenticationMiddleware inert on the way out', () => {
    // It defines process_request and no process_response, so the response
    // passes through the arch without it doing anything. Traversal and
    // effect are different things, and the city must show both.
    const auth = (direction: 'inbound' | 'outbound') =>
      archStages.find(
        (stage) =>
          stage.symbol === 'AuthenticationMiddleware' && stage.direction === direction,
      )
    expect(auth('inbound')?.acts).toBe(true)
    expect(auth('outbound')?.acts).toBe(false)
  })

  it('leaves XFrameOptionsMiddleware inert on the way in', () => {
    const xframe = (direction: 'inbound' | 'outbound') =>
      archStages.find(
        (stage) =>
          stage.symbol === 'XFrameOptionsMiddleware' && stage.direction === direction,
      )
    expect(xframe('inbound')?.acts).toBe(false)
    expect(xframe('outbound')?.acts).toBe(true)
  })

  it('fires process_view after the resolver and before the view', () => {
    const symbols = trace.stages.map((stage) => stage.symbol)
    const resolver = symbols.indexOf('URLResolver.resolve')
    const hook = symbols.indexOf('CsrfViewMiddleware.process_view')
    const view = symbols.indexOf('product_detail')

    expect(resolver).toBeLessThan(hook)
    expect(hook).toBeLessThan(view)
  })

  it('fires process_view only for the middleware that implements it', () => {
    const hooks = trace.stages.filter((stage) => stage.hook === 'process_view')
    expect(hooks).toHaveLength(1)
    expect(hooks[0]?.symbol).toBe('CsrfViewMiddleware.process_view')
  })
})

describe('determinism', () => {
  it('produces an identical trace every time', () => {
    // A trace that varies between runs cannot be tested, taught, or trusted.
    expect(traceRequest('GET', '/p/aeron-chair/')).toEqual(
      traceRequest('GET', '/p/aeron-chair/'),
    )
  })
})

describe('the resolved match', () => {
  it('carries the resolver result into the stage detail', () => {
    const resolver = trace.stages.find(
      (stage) => stage.symbol === 'URLResolver.resolve',
    )
    expect(resolver?.detail).toMatchObject({
      url_name: 'product-detail',
      kwargs: `{'slug': 'aeron-chair'}`,
    })
  })
})

describe('the ORM detour', () => {
  // The query's own stops. close_old_connections is also an ORM-district
  // stage — it happens at the Connection Gate — but it belongs to the
  // request's lifecycle rather than to this query.
  const orm = trace.stages.filter(
    (stage) => stage.kind === 'orm' && stage.symbol !== 'close_old_connections',
  )

  it('walks the read row west to east, in the order a query passes through it', () => {
    expect(orm.map((stage) => stage.slot)).toEqual([
      ORM_SLOT.manager,
      ORM_SLOT.yard,
      ORM_SLOT.assembly,
      ORM_SLOT.compiler,
      ORM_SLOT.gate,
    ])
  })

  it('does nothing at all until the gate', () => {
    // The Manager hands out a QuerySet, chaining clones it, and resolving the
    // lookups builds a tree. None of it sends anything. Only the last two
    // stops act, and only the last one reaches the water.
    expect(orm.map((stage) => stage.acts)).toEqual([false, false, false, true, true])
    const yard = orm.find((stage) => stage.symbol === 'QuerySet._chain')
    expect(yard?.detail._result_cache).toBe('None')
  })

  it('keeps parameters out of the compiled SQL', () => {
    const compile = orm.find((stage) => stage.symbol === 'SQLCompiler.as_sql')
    expect(compile?.detail.sql).toContain('%s')
    expect(compile?.detail.sql).not.toContain('aeron-chair')
    expect(compile?.detail.params).toContain('aeron-chair')
  })

  it('reaches the database exactly once', () => {
    const execute = orm.find((stage) => stage.symbol === 'QuerySet._fetch_all')
    expect(execute?.acts).toBe(true)
    expect(execute?.detail['connection.queries']).toBe('1')
  })

  it('carries the query as structure, not only as a printed string', () => {
    // detail is strings and cannot hold a join table. Anything that wants to
    // draw the query rather than print it reads stage.orm.
    const compile = orm.find((stage) => stage.symbol === 'SQLCompiler.as_sql')
    expect(compile?.orm?.compiler).toBe('SQLCompiler')
    expect(compile?.orm?.aliases).toEqual([
      {
        alias: 'store_product',
        table: 'store_product',
        join: 'BASE',
        // The base table is the one alias nothing hangs off, and saying so is
        // what lets geometry draw alias_map as a graph without guessing an edge.
        parentAlias: null,
        parentColumn: null,
      },
    ])
    // Still None at compile time: nothing has been fetched.
    expect(compile?.orm?.resultCache).toBeNull()

    const execute = orm.find((stage) => stage.symbol === 'QuerySet._fetch_all')
    expect(execute?.orm?.resultCache).toBe(1)
  })

  it('never lets a parameter into the SQL it sits beside', () => {
    for (const stage of orm) {
      for (const param of stage.orm?.params ?? []) {
        expect(stage.orm?.sql).not.toContain(param.replaceAll('"', ''))
      }
    }
  })
})

describe('a query that spans a relation', () => {
  const spanning = traceRequest('GET', '/c/seating/').stages.filter(
    (stage) => stage.kind === 'orm' && stage.symbol !== 'close_old_connections',
  )

  it('walks to the far table and joins it', () => {
    // setup_joins() turns `category__slug` into a join, and the condition
    // lands on store_category rather than on store_product.
    const compile = spanning.find((stage) => stage.symbol === 'SQLCompiler.as_sql')
    expect(compile?.orm?.aliases.map((alias) => alias.alias)).toEqual([
      'store_product',
      'store_category',
    ])
    expect(compile?.orm?.aliases[1]?.join).toBe('INNER')
    expect(compile?.orm?.sql).toContain('"store_category"."slug" = %s')
  })
})

describe('rendering', () => {
  it('compiles the template on the way through', () => {
    const compile = trace.stages.find(
      (stage) => stage.symbol === 'Template.compile_nodelist',
    )
    expect(compile?.acts).toBe(true)
    expect(compile?.detail.compilations).toBe('1')
  })

  it('records what the template reached back for', () => {
    const render = trace.stages.find((stage) => stage.symbol === 'NodeList.render')
    expect(render?.detail.resolved).toContain('product.name')
  })
})

describe('a write path', () => {
  const post = traceRequest('POST', '/checkout/')

  it('goes through Validation Hall in station order', () => {
    const stations = post.stages
      .filter((stage) => stage.district === 'validation-hall')
      .map((stage) => stage.symbol)

    expect(stations.slice(0, 3)).toEqual([
      'Form._clean_fields',
      'Form._clean_form',
      'Form._post_clean',
    ])
  })

  it('validates before the response starts back out', () => {
    const symbols = post.stages.map((stage) => stage.symbol)
    expect(symbols.indexOf('Form._clean_fields')).toBeLessThan(
      symbols.lastIndexOf('WSGIHandler.__call__'),
    )
  })
})

describe('the lazy user', () => {
  it('is filled in by the template, not by the middleware', () => {
    // The arch attached a hollow shell. The query happens later, during
    // render, which is why a read-only page still hits the database.
    const symbols = trace.stages.map((stage) => stage.symbol)
    expect(symbols.indexOf('AuthenticationMiddleware')).toBeLessThan(
      symbols.indexOf('SimpleLazyObject'),
    )

    const lazy = trace.stages.find((stage) => stage.symbol === 'SimpleLazyObject')
    expect(lazy?.detail.sql).toContain('auth_user')
    expect(lazy?.detail['connection.queries']).toBe('1')
  })
})

describe('a save', () => {
  const post = traceRequest('POST', '/checkout/')

  it('fires post_save inside the transaction', () => {
    const symbols = post.stages.map((stage) => stage.symbol)
    expect(symbols.indexOf('transaction.atomic')).toBeLessThan(
      symbols.indexOf('post_save.send'),
    )
  })

  it('says that the request waits for the receivers', () => {
    const signal = post.stages.find((stage) => stage.symbol === 'post_save.send')
    expect(signal?.detail.note).toContain('waits')
  })

  it('commits only after the receivers have run', () => {
    const atomic = post.stages.find((stage) => stage.symbol === 'transaction.atomic')
    const journal = atomic?.detail.journal ?? ''
    expect(journal.indexOf('receiver:')).toBeLessThan(journal.indexOf('COMMIT'))
  })
})
