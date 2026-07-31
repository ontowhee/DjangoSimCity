import type { Value } from './schema'

/**
 * `django.db.models.lookups` — the registry of things a field can be asked.
 *
 * Two halves that must agree: how the lookup renders into SQL, and what it
 * sends as parameters. `icontains` is the one worth staring at. It renders as
 * `LIKE %s ESCAPE '\'` and puts the wildcards in the *parameter*:
 *
 *     WHERE "store_category"."name" LIKE %s ESCAPE '\'   params: ('%seat%',)
 *
 * The percent signs never touch the SQL string. That is what makes a Django
 * LIKE safe, and it is only visible if the two channels are kept apart.
 *
 * Rendered as the sqlite3 backend renders them — see SPEC.md §6.
 */

export type LookupName =
  | 'exact'
  | 'iexact'
  | 'contains'
  | 'icontains'
  | 'startswith'
  | 'istartswith'
  | 'endswith'
  | 'iendswith'
  | 'gt'
  | 'gte'
  | 'lt'
  | 'lte'
  | 'in'
  | 'isnull'
  | 'range'

export interface Lookup {
  readonly name: LookupName
  /** The Django class, for the inspector. */
  readonly klass: string
  /** `lhs` is the qualified column; returns the whole condition. */
  render(lhs: string, count: number): string
  /** What travels in the parameter channel. Empty for IS NULL. */
  params(value: unknown): readonly Value[]
  /** The same question, asked of a row the store already holds. */
  test(left: Value, value: unknown): boolean
}

const values = (value: unknown): readonly Value[] =>
  Array.isArray(value) ? (value as Value[]) : [value as Value]

const text = (value: Value): string => (value === null ? '' : String(value))

/** `LIKE %s ESCAPE '\'` — one shape, four lookups, wildcards in the param. */
function like(
  name: LookupName,
  klass: string,
  wrap: (needle: string) => string,
  insensitive: boolean,
): Lookup {
  return {
    name,
    klass,
    render: (lhs) => `${lhs} LIKE %s ESCAPE '\\'`,
    params: (value) => [wrap(String(value))],
    test(left, value) {
      const haystack = insensitive ? text(left).toLowerCase() : text(left)
      const needle = insensitive ? String(value).toLowerCase() : String(value)
      if (name === 'contains' || name === 'icontains') return haystack.includes(needle)
      if (name === 'startswith' || name === 'istartswith') return haystack.startsWith(needle)
      if (name === 'endswith' || name === 'iendswith') return haystack.endsWith(needle)
      return haystack === needle
    },
  }
}

function comparison(name: LookupName, klass: string, op: string): Lookup {
  return {
    name,
    klass,
    render: (lhs) => `${lhs} ${op} %s`,
    params: (value) => [value as Value],
    test(left, value) {
      const right = value as Value
      if (left === null || right === null) return false
      if (op === '>') return left > right
      if (op === '>=') return left >= right
      if (op === '<') return left < right
      return left <= right
    },
  }
}

const LOOKUPS: readonly Lookup[] = [
  {
    name: 'exact',
    klass: 'Exact',
    render: (lhs) => `${lhs} = %s`,
    params: (value) => [value as Value],
    test: (left, value) => left === (value as Value),
  },
  {
    name: 'iexact',
    klass: 'IExact',
    render: (lhs) => `${lhs} LIKE %s ESCAPE '\\'`,
    params: (value) => [String(value)],
    test: (left, value) => text(left).toLowerCase() === String(value).toLowerCase(),
  },
  like('contains', 'Contains', (needle) => `%${needle}%`, false),
  like('icontains', 'IContains', (needle) => `%${needle}%`, true),
  like('startswith', 'StartsWith', (needle) => `${needle}%`, false),
  like('istartswith', 'IStartsWith', (needle) => `${needle}%`, true),
  like('endswith', 'EndsWith', (needle) => `%${needle}`, false),
  like('iendswith', 'IEndsWith', (needle) => `%${needle}`, true),
  comparison('gt', 'GreaterThan', '>'),
  comparison('gte', 'GreaterThanOrEqual', '>='),
  comparison('lt', 'LessThan', '<'),
  comparison('lte', 'LessThanOrEqual', '<='),
  {
    name: 'in',
    klass: 'In',
    render: (lhs, count) => `${lhs} IN (${Array.from({ length: count }, () => '%s').join(', ')})`,
    params: values,
    test: (left, value) => values(value).includes(left),
  },
  {
    // IS NULL takes no parameter: there is no value to send.
    name: 'isnull',
    klass: 'IsNull',
    render: (lhs, _count, ) => `${lhs} IS NULL`,
    params: () => [],
    test: (left) => left === null,
  },
  {
    name: 'range',
    klass: 'Range',
    render: (lhs) => `${lhs} BETWEEN %s AND %s`,
    params: values,
    test(left, value) {
      const [low, high] = values(value)
      if (left === null || low === null || high === null) return false
      if (low === undefined || high === undefined) return false
      return left >= low && left <= high
    },
  },
]

const BY_NAME = new Map(LOOKUPS.map((lookup) => [lookup.name, lookup]))

export const isLookupName = (name: string): name is LookupName => BY_NAME.has(name as LookupName)

export function lookupFor(name: LookupName): Lookup {
  const lookup = BY_NAME.get(name)
  if (!lookup) throw new Error(`Unsupported lookup: ${name}`)
  return lookup
}

/** `isnull=False` inverts, which is why it is not simply a negated IS NULL. */
export function renderLookup(
  name: LookupName,
  lhs: string,
  value: unknown,
): { readonly sql: string; readonly params: readonly Value[] } {
  const lookup = lookupFor(name)
  const params = lookup.params(value)
  if (name === 'isnull' && value === false) return { sql: `${lhs} IS NOT NULL`, params: [] }
  return { sql: lookup.render(lhs, params.length), params }
}

export function testLookup(name: LookupName, left: Value, value: unknown): boolean {
  if (name === 'isnull') return (left === null) === Boolean(value)
  return lookupFor(name).test(left, value)
}
