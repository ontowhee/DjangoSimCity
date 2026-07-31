import type { TracePlayer, TraceStage } from '../core/types'

export interface Transcript {
  sync(player: TracePlayer): void
  /** Bring it out of the screen-reader-only layer and show it. */
  reveal(reason: string): void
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

function describe(stage: TraceStage): string {
  const direction = stage.direction === 'inbound' ? 'on the way in' : 'on the way out'
  if (stage.kind === 'hook') return 'side-door, off the main flow'
  if (!stage.acts) return `${direction} — traversed, but nothing happens here`
  return direction
}

/**
 * The whole trace, as text.
 *
 * The city is a 3D scene, which means the thing it exists to explain would
 * otherwise be unreachable without a GPU, a mouse, or sight. This renders the
 * same trace as an ordered list: every stage, its real Django symbol, and its
 * detail. It is always in the DOM for screen readers, and becomes visible
 * when WebGL is unavailable.
 */
export function createTranscript(container: HTMLElement): Transcript {
  const root = el('section', 'transcript')
  root.setAttribute('aria-label', 'Request trace, as text')

  const notice = el('p', 'transcript__notice')
  notice.hidden = true

  const heading = el('h2', 'transcript__heading')
  const list = el('ol', 'transcript__list')
  root.append(notice, heading, list)
  container.appendChild(root)

  let renderedStages: readonly TraceStage[] | null = null
  let renderedIndex: number | null = null
  const items: HTMLLIElement[] = []

  const rebuild = (player: TracePlayer): void => {
    const state = player.state()
    renderedStages = state.stages
    items.length = 0
    list.replaceChildren()

    heading.textContent = `${state.method} ${state.path} — ${state.stages.length} stages`

    state.stages.forEach((stage, index) => {
      const item = el('li', 'transcript__stage')
      item.id = `stage-${index}`
      item.append(
        el('strong', 'transcript__symbol', stage.symbol),
        el('span', 'transcript__where', ` in ${stage.district} · ${describe(stage)}`),
      )

      const details = el('dl', 'transcript__detail')
      for (const [key, value] of Object.entries(stage.detail)) {
        if (!value) continue
        details.append(el('dt', 'transcript__key', key), el('dd', 'transcript__value', value))
      }
      item.append(details)

      list.append(item)
      items.push(item)
    })
  }

  return {
    sync(player) {
      const state = player.state()
      if (state.stages !== renderedStages) {
        rebuild(player)
        renderedIndex = null
      }

      if (state.activeIndex === renderedIndex) return
      if (renderedIndex !== null) {
        items[renderedIndex]?.removeAttribute('aria-current')
      }
      renderedIndex = state.activeIndex
      const current = items[state.activeIndex]
      if (current) {
        current.setAttribute('aria-current', 'step')
        // Announced by screen readers, and visible in text mode.
        root.setAttribute(
          'aria-describedby',
          current.id,
        )
      }
    },

    reveal(reason) {
      root.classList.add('transcript--visible')
      notice.hidden = false
      notice.textContent = reason
    },

    dispose() {
      root.remove()
    },
  }
}
