import { describe, expect, it } from 'vitest'
import { createEngine, parse, tokenize } from './templates'

describe('Lexer.tokenize', () => {
  it('splits source into text, variables, blocks and comments', () => {
    const tokens = tokenize('Hi {{ name }}{% if x %}!{% endif %}{# note #}')
    expect(tokens.map((token) => token.type)).toEqual([
      'text',
      'var',
      'block',
      'text',
      'block',
      'comment',
    ])
  })

  it('keeps the contents without the delimiters', () => {
    const [, variable] = tokenize('Hi {{ product.name }}')
    expect(variable?.content).toBe('product.name')
  })
})

describe('Parser.parse', () => {
  it('turns tokens into a NodeList', () => {
    const nodelist = parse(tokenize('Hi {{ name }}'))
    expect(nodelist.nodes.map((node) => node.type)).toEqual(['text', 'variable'])
  })

  it('nests a for loop into a single node', () => {
    const nodelist = parse(tokenize('{% for p in products %}{{ p.name }}{% endfor %}'))
    expect(nodelist.nodes).toHaveLength(1)
    expect(nodelist.nodes[0]?.type).toBe('for')
  })

  it('drops comments, which never reach the output', () => {
    // Asserted on the rendered result, not the node types: the parser having
    // no comment node is guaranteed by the types, so checking it proves
    // nothing. What matters is that the text does not come out.
    const engine = createEngine({ t: 'a{# hidden #}b' })
    expect(engine.getTemplate('t').render({})).toBe('ab')
  })
})

describe('Engine.get_template', () => {
  it('compiles a template exactly once, however often it renders', () => {
    // Compilation is cached. The first request pays for it; later ones do not.
    const engine = createEngine({ greeting: 'Hi {{ name }}' })
    engine.getTemplate('greeting').render({ name: 'Ada' })
    engine.getTemplate('greeting').render({ name: 'Ren' })
    engine.getTemplate('greeting').render({ name: 'Mira' })

    expect(engine.compilations).toBe(1)
  })

  it('compiles each distinct template separately', () => {
    const engine = createEngine({ a: 'one', b: 'two' })
    engine.getTemplate('a').render({})
    engine.getTemplate('b').render({})
    expect(engine.compilations).toBe(2)
  })

  it('raises for a template it cannot find', () => {
    const engine = createEngine({})
    expect(() => engine.getTemplate('nope')).toThrow(/TemplateDoesNotExist/)
  })
})

describe('rendering', () => {
  it('resolves a variable by reaching back into the Context', () => {
    const engine = createEngine({ t: 'Hello {{ name }}' })
    expect(engine.getTemplate('t').render({ name: 'Ada' })).toBe('Hello Ada')
  })

  it('follows a dotted lookup', () => {
    const engine = createEngine({ t: '{{ product.name }}' })
    expect(engine.getTemplate('t').render({ product: { name: 'Aeron Chair' } })).toBe(
      'Aeron Chair',
    )
  })

  it('renders a missing variable as empty rather than raising', () => {
    // string_if_invalid is '' by default, which is why typos fail silently.
    const engine = createEngine({ t: 'x{{ nope }}y' })
    expect(engine.getTemplate('t').render({})).toBe('xy')
  })

  it('autoescapes by default', () => {
    const engine = createEngine({ t: '{{ bio }}' })
    expect(engine.getTemplate('t').render({ bio: '<script>' })).toBe('&lt;script&gt;')
  })

  it('loops over a sequence', () => {
    const engine = createEngine({ t: '{% for p in items %}[{{ p }}]{% endfor %}' })
    expect(engine.getTemplate('t').render({ items: ['a', 'b'] })).toBe('[a][b]')
  })

  it('records every variable it resolved', () => {
    // A template that reaches for a relation is where an N+1 begins, so the
    // reach-backs are worth counting.
    const engine = createEngine({ t: '{% for o in orders %}{{ o.customer }}{% endfor %}' })
    const template = engine.getTemplate('t')
    template.render({ orders: [{ customer: 'Ada' }, { customer: 'Ren' }] })

    expect(template.resolutions.filter((name) => name === 'o.customer')).toHaveLength(2)
  })
})
