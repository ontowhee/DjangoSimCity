import { describe, expect, it } from 'vitest'
import { ORM_SLOT } from '../core/types'
import { FIXTURES } from './orm'
import { search } from './catalogue'
import { ALL_SCENARIOS, lookupScenario } from './scenarios'

const N = FIXTURES.Order.length
const countQueries = (id: string): number => {
  const trace = lookupScenario(id)!.build()
  return trace.stages.filter((stage) => stage.acts && stage.kind === 'orm').length
}

describe('SCENARIOS', () => {
  it('states a teaching point for every scenario', () => {
    for (const scenario of ALL_SCENARIOS) {
      expect(scenario.teaches.length, scenario.id).toBeGreaterThan(30)
      expect(scenario.python.length, scenario.id).toBeGreaterThan(10)
    }
  })

  it('is deterministic', () => {
    for (const scenario of ALL_SCENARIOS) {
      expect(scenario.build()).toEqual(scenario.build())
    }
  })

  it('builds a trace with somewhere to go for every scenario', () => {
    for (const scenario of ALL_SCENARIOS) {
      const trace = scenario.build()
      expect(trace.stages.length, scenario.id).toBeGreaterThan(2)
      expect(trace.activeIndex, scenario.id).toBe(-1)
    }
  })

  it('reports its characteristic observable in the title', () => {
    // The number or verdict that makes the scenario worth watching should be
    // visible without pressing play.
    for (const scenario of ALL_SCENARIOS) {
      expect(scenario.build().path, scenario.id).toMatch(/·/)
    }
  })

  it('is reachable from the command palette', () => {
    // The exit test: every scenario must be findable, or it may as well not
    // exist. Searched by name, since that is what someone would type.
    for (const scenario of ALL_SCENARIOS) {
      const found = search(scenario.name).map((entry) => entry.id)
      expect(found, scenario.id).toContain(scenario.id)
    }
  })

  it('names every stage after something real', () => {
    for (const scenario of ALL_SCENARIOS) {
      for (const stage of scenario.build().stages) {
        expect(stage.symbol.length, `${scenario.id}/${stage.id}`).toBeGreaterThan(2)
        expect(
          Object.keys(stage.detail).length,
          `${scenario.id}/${stage.id}`,
        ).toBeGreaterThan(0)
      }
    }
  })
})

describe('the failure scenarios', () => {
  const build = (id: string) => lookupScenario(id)!.build()

  it('stops the misordered middleware before the view', () => {
    const trace = build('scenario-middleware-order')
    const symbols = trace.stages.map((stage) => stage.symbol)

    expect(symbols).toContain('ImproperlyConfigured')
    // Never reaches the resolver, so the view is never even looked up.
    expect(symbols).not.toContain('URLResolver.resolve')
    expect(
      trace.stages.find((stage) => stage.symbol === 'AuthenticationMiddleware')?.detail
        .message,
    ).toContain('SessionMiddleware')
  })

  it('rejects the CSRF request in process_view, before the view', () => {
    const trace = build('scenario-csrf')
    const csrf = trace.stages.find((stage) => stage.hook === 'process_view')

    expect(csrf?.detail.responds).toBe('403 Forbidden')
    expect(trace.stages.some((stage) => stage.district === 'view-quarter')).toBe(false)
    expect(trace.path).toContain('view never ran')
  })

  it('sends the 500 back out through the arches that already ran', () => {
    const trace = build('scenario-exception')
    const outbound = trace.stages.filter((stage) => stage.direction === 'outbound')

    expect(outbound.length).toBeGreaterThan(0)
    expect(trace.stages.some((stage) => stage.hook === 'process_exception')).toBe(true)
  })

  it('rolls back rather than committing', () => {
    const trace = build('scenario-rollback')
    const labels = trace.stages.map((stage) => stage.label)

    expect(labels).toContain('ROLLBACK')
    expect(labels).not.toContain('COMMIT')
    expect(trace.path).toContain('rolled back')
  })

  it('makes the second writer wait', () => {
    const trace = build('scenario-select-for-update')
    const waiting = trace.stages.find((stage) => stage.label === 'B waits')

    // Waiting is the one stage where nothing happens, so it renders cold.
    expect(waiting?.acts).toBe(false)
    const labels = trace.stages.map((stage) => stage.label)
    expect(labels.indexOf('B waits')).toBeLessThan(labels.indexOf('A commits'))
    expect(labels.indexOf('A commits')).toBeLessThan(labels.indexOf('B resumes'))
  })

  it('costs two queries with prefetch_related, whatever the row count', () => {
    const trace = build('scenario-prefetch')
    expect(trace.path).toContain('2 queries')

    // And, like select_related, the loop itself is free.
    const follows = trace.stages.filter((stage) => stage.id.startsWith('follow-'))
    expect(follows.some((stage) => stage.acts)).toBe(false)
  })

  it('runs the signal receivers before the commit', () => {
    const trace = build('scenario-signals')
    const labels = trace.stages.map((stage) => stage.label)
    expect(labels.findIndex((label) => label.startsWith('receiver:'))).toBeLessThan(
      labels.indexOf('COMMIT'),
    )
  })

  it('finds the missing migration only at the waterline', () => {
    const trace = build('scenario-missing-migration')
    const diff = trace.stages.find((stage) => stage.symbol === 'MigrationAutodetector')

    expect(diff?.detail.pending).toContain('AddField Product.stock')
    // The failure surfaces at the database, not at the model change.
    expect(trace.stages[trace.stages.length - 1]?.district).toBe('harbor-wall')
    expect(trace.path).toContain('unapplied')
  })
})

describe('the N+1 scenario', () => {
  const trace = lookupScenario('scenario-n-plus-one')!.build()

  it('follows the relation once per row', () => {
    const follows = trace.stages.filter((stage) => stage.id.startsWith('follow-'))
    expect(follows).toHaveLength(N)
  })

  it('costs a query on every single row', () => {
    const follows = trace.stages.filter((stage) => stage.id.startsWith('follow-'))
    expect(follows.every((stage) => stage.acts)).toBe(true)
  })

  it('reports the total in the path', () => {
    expect(trace.path).toContain(`${1 + N} queries`)
  })
})

describe('the select_related scenario', () => {
  const trace = lookupScenario('scenario-select-related')!.build()

  it('costs nothing on any row', () => {
    const follows = trace.stages.filter((stage) => stage.id.startsWith('follow-'))
    expect(follows).toHaveLength(N)
    expect(follows.some((stage) => stage.acts)).toBe(false)
  })

  it('collapses the storm to a single query', () => {
    expect(trace.path).toContain('1 queries')
  })

  it('does strictly less work than the N+1 version', () => {
    // The comparison is the lesson, so assert the comparison.
    expect(countQueries('scenario-select-related')).toBeLessThan(
      countQueries('scenario-n-plus-one'),
    )
  })
})

describe('the laziness scenario', () => {
  const trace = lookupScenario('scenario-laziness')!.build()

  it('does nothing while chaining', () => {
    const chaining = trace.stages.slice(0, 3)
    expect(chaining.every((stage) => !stage.acts)).toBe(true)
    expect(chaining.every((stage) => stage.detail['connection.queries'] === '0')).toBe(
      true,
    )
  })

  it('makes the second pass free', () => {
    const again = trace.stages.find((stage) => stage.id === 'again')
    expect(again?.acts).toBe(false)
    expect(again?.detail.note).toContain('free')
  })

  it('runs exactly one query in total', () => {
    expect(trace.path).toContain('1 queries')
  })
})

describe('where in the district a scenario stops', () => {
  const stagesOf = (id: string) =>
    ALL_SCENARIOS.find((scenario) => scenario.id === id)!.build().stages

  it('follows a relation at the sidings, not in the read row', () => {
    // The spur exists to make the loop visible. If following a relation
    // reported the same slot as fetching, the N+1 would read as one more
    // step along the row rather than as a trip back to the gate.
    const follows = stagesOf('scenario-n-plus-one').filter((stage) =>
      stage.id.startsWith('follow-'),
    )
    expect(follows.length).toBeGreaterThan(0)
    for (const stage of follows) expect(stage.slot).toBe(ORM_SLOT.sidings)
  })

  it('crosses the water at the gate', () => {
    const fetch = stagesOf('scenario-n-plus-one').find(
      (stage) => stage.symbol === 'QuerySet._fetch_all',
    )
    expect(fetch?.slot).toBe(ORM_SLOT.gate)
  })

  it('builds the query in the yard, where nothing happens', () => {
    const build = stagesOf('scenario-laziness').filter((stage) => !stage.acts)
    expect(build.length).toBeGreaterThan(0)
    expect(build[0]?.slot).toBe(ORM_SLOT.yard)
  })
})

describe('the reverse side of a relation', () => {
  const stagesOf = (id: string) =>
    ALL_SCENARIOS.find((scenario) => scenario.id === id)!.build()

  it('prefetches a reverse relation in exactly two queries', () => {
    // prefetch_related was modelled over a *forward* foreign key, which is
    // not the case Django's docs or SPEC.md §5 are about. A JOIN cannot do
    // this one: it would multiply the orders.
    const trace = stagesOf('scenario-prefetch')
    expect(trace.path).toContain('2 queries')
    expect(trace.stages.filter((stage) => stage.id.startsWith('follow-')).every((s) => !s.acts)).toBe(true)
  })

  it('costs one query per parent without it', () => {
    const trace = stagesOf('scenario-reverse-n-plus-one')
    const follows = trace.stages.filter((stage) => stage.id.startsWith('follow-'))
    expect(follows.length).toBeGreaterThan(0)
    expect(follows.every((stage) => stage.acts)).toBe(true)
  })

  it('makes only() cost a query per row when the dropped field is touched', () => {
    const trace = stagesOf('scenario-deferred')
    const deferred = trace.stages.filter((stage) => stage.id.startsWith('deferred-'))
    expect(deferred.length).toBeGreaterThan(0)
    expect(deferred.every((stage) => stage.acts)).toBe(true)
    expect(deferred[0]?.symbol).toBe('DeferredAttribute.__get__')
  })

  it('follows a reverse relation at the sidings, like any other relation', () => {
    for (const id of ['scenario-reverse-n-plus-one', 'scenario-deferred']) {
      const follows = stagesOf(id).stages.filter(
        (stage) => stage.id.startsWith('follow-') || stage.id.startsWith('deferred-'),
      )
      for (const stage of follows) expect(stage.slot).toBe(ORM_SLOT.sidings)
    }
  })
})

describe('the write path', () => {
  const traceOf = (id: string) => ALL_SCENARIOS.find((scenario) => scenario.id === id)!.build()

  it('opens one transaction and takes a savepoint for the inner block', () => {
    const sql = traceOf('scenario-nested-atomic').stages.map((stage) => stage.detail.sql)
    expect(sql.filter((statement) => statement === 'BEGIN')).toHaveLength(1)
    expect(sql.some((statement) => statement?.startsWith('SAVEPOINT'))).toBe(true)
    expect(sql[sql.length - 1]).toBe('COMMIT')
  })

  it('rolls the inner block back but still commits the outer', () => {
    const sql = traceOf('scenario-nested-atomic').stages.map((stage) => stage.detail.sql ?? '')
    const rollback = sql.findIndex((statement) => statement.startsWith('ROLLBACK TO SAVEPOINT'))
    const commit = sql.indexOf('COMMIT')
    expect(rollback).toBeGreaterThan(-1)
    expect(commit).toBeGreaterThan(rollback)
  })

  it('deletes the children before the row you asked about', () => {
    const sql = traceOf('scenario-cascade-delete').stages.map((stage) => stage.detail.sql ?? '')
    const child = sql.findIndex((statement) => statement.includes('DELETE FROM "store_orderitem"'))
    const parent = sql.findIndex((statement) => statement.includes('DELETE FROM "store_order"'))
    expect(child).toBeGreaterThan(-1)
    expect(child).toBeLessThan(parent)
  })

  it('never issues a DELETE when PROTECT refuses', () => {
    const trace = traceOf('scenario-protect')
    expect(trace.stages.some((stage) => (stage.detail.sql ?? '').startsWith('DELETE'))).toBe(false)
    expect(trace.stages[trace.stages.length - 1]?.detail.error).toContain('protected foreign keys')
  })

  it('puts the transaction control at the airlock and the demolition at the yard', () => {
    for (const stage of traceOf('scenario-cascade-delete').stages) {
      const expected = (stage.detail.sql ?? '').startsWith('DELETE')
        ? ORM_SLOT.collector
        : ORM_SLOT.airlock
      expect(stage.slot).toBe(expected)
    }
  })
})
