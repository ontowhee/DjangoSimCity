import { search, type CatalogueEntry } from '../sim/catalogue'

export interface Palette {
  open(): void
  close(): void
  dispose(): void
}

const MAX_RESULTS = 8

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
 * Jump to anything by name — press `/`.
 *
 * Searches symbols as well as district names, because someone who has just
 * read a traceback types `URLResolver`, not a district name they have never
 * heard of.
 */
export function createPalette(
  container: HTMLElement,
  onChoose: (entry: CatalogueEntry) => void,
): Palette {
  const root = el('div', 'palette')
  root.hidden = true

  const input = el('input', 'palette__input') as HTMLInputElement
  input.placeholder = 'Search districts, classes, concepts…'
  const list = el('ul', 'palette__results')
  root.append(input, list)
  container.appendChild(root)

  let results: readonly CatalogueEntry[] = []
  let highlighted = 0

  const render = (): void => {
    results = search(input.value).slice(0, MAX_RESULTS)
    highlighted = Math.min(highlighted, Math.max(results.length - 1, 0))

    list.replaceChildren()
    results.forEach((entry, index) => {
      const item = el('li', 'palette__result')
      if (index === highlighted) item.classList.add('is-highlighted')
      item.append(
        el('span', 'palette__name', entry.name),
        el('span', 'palette__hint', entry.symbols[0] ?? entry.spec),
      )
      item.addEventListener('mousedown', (event) => {
        event.preventDefault()
        choose(entry)
      })
      list.append(item)
    })
  }

  const open = (): void => {
    root.hidden = false
    input.value = ''
    highlighted = 0
    render()
    input.focus()
  }

  const close = (): void => {
    root.hidden = true
    input.blur()
  }

  const choose = (entry: CatalogueEntry): void => {
    close()
    onChoose(entry)
  }

  input.addEventListener('input', render)

  input.addEventListener('keydown', (event) => {
    // While the palette has focus, keys belong to it — not to the transport
    // or the walk controls listening on the window.
    event.stopPropagation()

    if (event.key === 'Escape') {
      close()
      return
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      const delta = event.key === 'ArrowDown' ? 1 : -1
      highlighted = (highlighted + delta + results.length) % Math.max(results.length, 1)
      render()
      return
    }
    if (event.key === 'Enter') {
      const entry = results[highlighted]
      if (entry) choose(entry)
    }
  })

  const onKey = (event: KeyboardEvent): void => {
    if (event.key === '/' && root.hidden) {
      event.preventDefault()
      open()
    }
  }
  window.addEventListener('keydown', onKey)

  return {
    open,
    close,
    dispose() {
      window.removeEventListener('keydown', onKey)
      root.remove()
    },
  }
}
