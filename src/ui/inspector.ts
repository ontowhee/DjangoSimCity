import { docsUrl, lookup, sourceUrl } from '../sim/catalogue'
import { disclosureFor } from '../sim/disclosures'

export interface Inspector {
  show(id: string | null): void
  dispose(): void
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  node.className = className
  if (text !== undefined) node.textContent = text
  return node
}

/**
 * What you get when you click a building.
 *
 * The real class name leads; the explanation goes underneath it. An inspector
 * that says "the router" instead of URLResolver is the thing this project
 * exists not to be.
 */
export function createInspector(container: HTMLElement): Inspector {
  const root = el('aside', 'inspector')
  root.hidden = true

  const close = el('button', 'inspector__close', '×')
  const name = el('h2', 'inspector__name')
  const spec = el('div', 'inspector__spec')
  const summary = el('p', 'inspector__summary')
  const symbolsTitle = el('div', 'inspector__label', 'symbols')
  const symbols = el('ul', 'inspector__symbols')
  const moduleTitle = el('div', 'inspector__label', 'source')
  const module = el('a', 'inspector__module')
  module.target = '_blank'
  module.rel = 'noreferrer noopener'
  const refsTitle = el('div', 'inspector__label', 'documentation')
  const refs = el('ul', 'inspector__refs')
  const caveat = el('p', 'inspector__caveat')

  root.append(
    close,
    name,
    spec,
    summary,
    symbolsTitle,
    symbols,
    moduleTitle,
    module,
    refsTitle,
    refs,
    caveat,
  )
  container.appendChild(root)

  /** A link out, opened in a new tab so the city keeps its state. */
  const link = (href: string, text: string): HTMLLIElement => {
    const item = el('li', 'inspector__ref')
    const anchor = el('a', 'inspector__ref-link', text)
    anchor.href = href
    anchor.target = '_blank'
    anchor.rel = 'noreferrer noopener'
    item.appendChild(anchor)
    return item
  }

  const hide = (): void => {
    root.hidden = true
  }
  close.addEventListener('click', hide)

  return {
    show(id) {
      const entry = id ? lookup(id) : undefined
      if (!entry) {
        hide()
        return
      }

      root.hidden = false
      name.textContent = entry.name
      spec.textContent = `SPEC.md ${entry.spec}`
      summary.textContent = entry.summary

      symbols.replaceChildren()
      symbolsTitle.hidden = entry.symbols.length === 0
      symbols.hidden = entry.symbols.length === 0
      for (const symbol of entry.symbols) {
        symbols.append(el('li', 'inspector__symbol', symbol))
      }

      // Every symbol above is a claim about Django's source, and this is the
      // file where a reader goes to check it — pinned to the branch the city
      // models, so what they read is what the city is describing.
      const hasModule = entry.module !== null
      moduleTitle.hidden = !hasModule
      module.hidden = !hasModule
      module.textContent = entry.module ?? ''
      module.href = entry.module === null ? '' : sourceUrl(entry.module)

      refs.replaceChildren()
      for (const path of entry.docs ?? []) {
        refs.append(link(docsUrl(path), path))
      }
      const hasRefs = refs.childElementCount > 0
      refsTitle.hidden = !hasRefs
      refs.hidden = !hasRefs

      // A simplification is worth naming where it is felt, not only in a list
      // somewhere else. This is the disclosure for the district you are in.
      const disclosure = entry.kind === 'note' ? undefined : disclosureFor(entry.district)
      caveat.hidden = disclosure === undefined
      caveat.textContent = disclosure
        ? `Simplified here — ${disclosure.title} ${disclosure.detail}`
        : ''
    },

    dispose() {
      close.removeEventListener('click', hide)
      root.remove()
    },
  }
}
