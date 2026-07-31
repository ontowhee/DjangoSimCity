/**
 * The demo project's root URLconf, and a model of `URLResolver.resolve`.
 *
 * The resolver walks `urlpatterns` top to bottom and the first match wins.
 * Everything it tried on the way is kept, because `tried` is what the 404
 * debug page shows you. See SPEC.md §3.4.
 */

export interface UrlPattern {
  /** The route exactly as written in urls.py. */
  readonly route: string
  /** The view it points at. */
  readonly view: string
  /** The `name=` argument — what reverse() and {% url %} use. */
  readonly name: string
}

export const URLPATTERNS: readonly UrlPattern[] = [
  { route: '', view: 'storefront', name: 'storefront' },
  { route: 'c/<slug:slug>/', view: 'category_detail', name: 'category-detail' },
  { route: 'p/<slug:slug>/', view: 'product_detail', name: 'product-detail' },
  { route: 'cart/', view: 'cart', name: 'cart' },
  { route: 'checkout/', view: 'CheckoutView', name: 'checkout' },
  { route: 'orders/<int:pk>/', view: 'OrderDetailView', name: 'order-detail' },
  { route: 'admin/', view: 'admin.site.urls', name: 'admin' },
]

/** Django's built-in path converters, as regex fragments. */
const CONVERTERS: Readonly<Record<string, { pattern: string; toPython: (raw: string) => string | number }>> = {
  str: { pattern: '[^/]+', toPython: (raw) => raw },
  int: { pattern: '[0-9]+', toPython: (raw) => Number(raw) },
  slug: { pattern: '[-a-zA-Z0-9_]+', toPython: (raw) => raw },
  uuid: {
    pattern: '[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}',
    toPython: (raw) => raw,
  },
  path: { pattern: '.+', toPython: (raw) => raw },
}

const PARAMETER = /<(?:(?<converter>[^:>]+):)?(?<name>\w+)>/g

interface CompiledRoute {
  readonly regex: RegExp
  readonly converters: Readonly<Record<string, string>>
}

/**
 * Compiles a `path()` route into a regex, the way `RoutePattern` does.
 *
 * Anchored at both ends: a leaf pattern must consume the whole remaining
 * path, which is why <slug:...> cannot swallow a slash.
 */
function compileRoute(route: string): CompiledRoute {
  const converters: Record<string, string> = {}
  let pattern = ''
  let lastIndex = 0

  for (const match of route.matchAll(PARAMETER)) {
    const { converter = 'str', name } = match.groups as {
      converter?: string
      name: string
    }
    const spec = CONVERTERS[converter]
    if (!spec) throw new Error(`Unknown path converter: ${converter}`)

    pattern += escapeLiteral(route.slice(lastIndex, match.index))
    pattern += `(?<${name}>${spec.pattern})`
    converters[name] = converter
    lastIndex = match.index + match[0].length
  }

  pattern += escapeLiteral(route.slice(lastIndex))
  return { regex: new RegExp(`^${pattern}$`), converters }
}

function escapeLiteral(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

export interface ResolverMatch {
  readonly func: string
  readonly args: readonly string[]
  readonly kwargs: Readonly<Record<string, string | number>>
  readonly captured_kwargs: Readonly<Record<string, string | number>>
  readonly url_name: string
  readonly route: string
  /** Every route tried, in order, including the one that matched. */
  readonly tried: readonly string[]
  readonly view_name: string
}

export class Resolver404 extends Error {
  constructor(
    readonly path: string,
    readonly tried: readonly string[],
  ) {
    super(`Resolver404: no urlpattern matched ${path}`)
    this.name = 'Resolver404'
  }
}

const COMPILED = new Map<string, CompiledRoute>(
  URLPATTERNS.map((pattern) => [pattern.route, compileRoute(pattern.route)]),
)

export function resolve(path: string): ResolverMatch {
  // URLResolver works on the path with the leading slash stripped.
  const remainder = path.replace(/^\//, '')
  const tried: string[] = []

  for (const pattern of URLPATTERNS) {
    tried.push(pattern.route)
    const compiled = COMPILED.get(pattern.route)!
    const match = compiled.regex.exec(remainder)
    if (!match) continue

    const kwargs: Record<string, string | number> = {}
    for (const [name, raw] of Object.entries(match.groups ?? {})) {
      const converter = compiled.converters[name] ?? 'str'
      kwargs[name] = CONVERTERS[converter]!.toPython(raw!)
    }

    return {
      func: pattern.view,
      args: [],
      kwargs,
      captured_kwargs: kwargs,
      url_name: pattern.name,
      route: pattern.route,
      tried: [...tried],
      // With no namespace, view_name is just the url_name.
      view_name: pattern.name,
    }
  }

  throw new Resolver404(path, tried)
}

/** Renders kwargs the way Python would print the dict, for the inspector. */
export function formatKwargs(kwargs: Readonly<Record<string, string | number>>): string {
  const entries = Object.entries(kwargs).map(([key, value]) =>
    typeof value === 'number' ? `'${key}': ${value}` : `'${key}': '${value}'`,
  )
  return `{${entries.join(', ')}}`
}
