/**
 * A model of Django's template engine. See SPEC.md §3.7.
 *
 * Source becomes Tokens, Tokens become Nodes, and a NodeList renders against
 * a Context. Compilation happens once per template and is cached — the first
 * request pays for it and later ones do not.
 */

export type TokenType = 'text' | 'var' | 'block' | 'comment'

export interface Token {
  readonly type: TokenType
  readonly content: string
}

const TAG = /(\{\{.*?\}\}|\{%.*?%\}|\{#.*?#\})/s

/** `Lexer.tokenize` — regex-splits the source into Token objects. */
export function tokenize(source: string): readonly Token[] {
  return source
    .split(TAG)
    .filter((piece) => piece !== '')
    .map((piece) => {
      if (piece.startsWith('{{')) {
        return { type: 'var' as const, content: piece.slice(2, -2).trim() }
      }
      if (piece.startsWith('{%')) {
        return { type: 'block' as const, content: piece.slice(2, -2).trim() }
      }
      if (piece.startsWith('{#')) {
        return { type: 'comment' as const, content: piece.slice(2, -2).trim() }
      }
      return { type: 'text' as const, content: piece }
    })
}

export type Node =
  | { readonly type: 'text'; readonly text: string }
  | { readonly type: 'variable'; readonly path: string }
  | {
      readonly type: 'for'
      readonly item: string
      readonly source: string
      readonly body: NodeList
    }

export interface NodeList {
  readonly nodes: readonly Node[]
}

/** `Parser.parse` — walks the tokens, building Node subclasses. */
export function parse(tokens: readonly Token[]): NodeList {
  let index = 0

  const walk = (until?: string): NodeList => {
    const nodes: Node[] = []
    while (index < tokens.length) {
      const token = tokens[index]!
      index += 1

      if (token.type === 'comment') continue
      if (token.type === 'text') {
        nodes.push({ type: 'text', text: token.content })
        continue
      }
      if (token.type === 'var') {
        nodes.push({ type: 'variable', path: token.content })
        continue
      }

      const [tag, ...rest] = token.content.split(/\s+/)
      if (tag === until) return { nodes }
      if (tag === 'for') {
        // {% for item in source %}
        const item = rest[0] ?? 'item'
        const source = rest[2] ?? ''
        nodes.push({ type: 'for', item, source, body: walk('endfor') })
        continue
      }
      // Unknown tags render as nothing; this model only needs {% for %}.
    }
    return { nodes }
  }

  return walk()
}

export type ContextValue = unknown

export interface Context {
  readonly [name: string]: ContextValue
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#x27;')
}

function resolvePath(path: string, context: Context): ContextValue {
  let value: ContextValue = context
  for (const part of path.split('.')) {
    if (value === null || value === undefined) return undefined
    value = (value as Record<string, ContextValue>)[part]
  }
  return value
}

export interface Template {
  render(context: Context): string
  /**
   * Every variable this template reached back for, in order.
   * A template reaching for a relation is where an N+1 begins.
   */
  readonly resolutions: readonly string[]
}

function createTemplate(nodelist: NodeList): Template {
  const resolutions: string[] = []

  const renderNodes = (nodes: NodeList, context: Context): string => {
    let output = ''
    for (const node of nodes.nodes) {
      if (node.type === 'text') {
        output += node.text
        continue
      }
      if (node.type === 'variable') {
        resolutions.push(node.path)
        const value = resolvePath(node.path, context)
        // string_if_invalid defaults to '', which is why a typo in a
        // template fails silently instead of raising.
        output += value === undefined || value === null ? '' : escapeHtml(String(value))
        continue
      }

      const iterable = resolvePath(node.source, context)
      if (!Array.isArray(iterable)) continue
      for (const item of iterable) {
        output += renderNodes(node.body, { ...context, [node.item]: item })
      }
    }
    return output
  }

  return {
    resolutions,
    render(context) {
      resolutions.length = 0
      return renderNodes(nodelist, context)
    },
  }
}

export interface Engine {
  getTemplate(name: string): Template
  /** How many templates have actually been compiled. */
  readonly compilations: number
}

/** `Engine.get_template` plus the loader cache that makes it cheap. */
export function createEngine(sources: Readonly<Record<string, string>>): Engine {
  const cache = new Map<string, Template>()
  let compilations = 0

  return {
    get compilations() {
      return compilations
    },
    getTemplate(name) {
      const cached = cache.get(name)
      if (cached) return cached

      const source = sources[name]
      if (source === undefined) {
        throw new Error(`TemplateDoesNotExist: ${name}`)
      }

      // Template.__init__ → compile_nodelist. Once per template, ever.
      compilations += 1
      const template = createTemplate(parse(tokenize(source)))
      cache.set(name, template)
      return template
    },
  }
}

/** The demo project's templates. */
export const TEMPLATES: Readonly<Record<string, string>> = {
  'store/product_detail.html':
    '<h1>{{ product.name }}</h1><p>{{ product.price }}</p>' +
    '<ul>{% for item in related %}<li>{{ item.name }}</li>{% endfor %}</ul>',
  'store/storefront.html':
    '{% for product in products %}<li>{{ product.name }} — {{ product.category }}</li>{% endfor %}',
}
