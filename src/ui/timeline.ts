import type { TraceStage } from '../core/types'
import type { TracePlayer } from '../sim/player'

export interface Timeline {
  sync(player: TracePlayer): void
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
  if (stage.kind === 'hook') return 'side-door, off the main flow'
  if (!stage.acts) {
    // Two different kinds of nothing, and calling both "middleware" was a
    // vocabulary bug: an arch is *traversed* without acting, while the ORM's
    // first three works are where laziness lives. Never blur the two.
    return stage.kind === 'orm'
      ? 'nothing leaves the city here'
      : 'traversed — this middleware does nothing here'
  }
  return stage.direction === 'inbound' ? 'on the way in' : 'on the way out'
}

/**
 * The transport and the inspector.
 *
 * Reads player state and dispatches intent; it never mutates the trace
 * itself. Rebuilt only when the active stage changes, not every frame.
 */
export function createTimeline(container: HTMLElement, player: TracePlayer): Timeline {
  const trace = player.state()
  const last = trace.stages.length - 1

  const root = el('div', 'panel')

  const title = el('div', 'panel__title')
  title.append(
    el('span', 'panel__method', trace.method),
    el('span', 'panel__path', trace.path),
  )

  const transport = el('div', 'transport')
  const back = el('button', 'btn', '‹')
  const toggle = el('button', 'btn btn--play', '▶')
  const forward = el('button', 'btn', '›')

  const scrubber = el('input', 'scrubber') as HTMLInputElement
  scrubber.type = 'range'
  scrubber.min = '-1'
  scrubber.max = String(last)
  scrubber.step = '1'
  scrubber.value = '-1'

  transport.append(back, toggle, forward, scrubber)

  const counter = el('div', 'counter')
  const symbol = el('div', 'stage__symbol')
  const meta = el('div', 'stage__meta')
  const detail = el('dl', 'stage__detail')

  root.append(title, transport, counter, symbol, meta, detail)
  container.appendChild(root)

  back.addEventListener('click', () => player.step(-1))
  forward.addEventListener('click', () => player.step(1))
  toggle.addEventListener('click', () => player.toggle())
  scrubber.addEventListener('input', () => player.seek(Number(scrubber.value)))

  const onKey = (event: KeyboardEvent): void => {
    if (event.key === ' ') {
      event.preventDefault()
      player.toggle()
    }
    if (event.key === 'ArrowRight') player.step(1)
    if (event.key === 'ArrowLeft') player.step(-1)
  }
  window.addEventListener('keydown', onKey)

  let renderedIndex: number | null = null
  let renderedPlaying: boolean | null = null

  return {
    sync(player) {
      const playing = player.playing()
      if (playing !== renderedPlaying) {
        toggle.textContent = playing ? '❚❚' : '▶'
        renderedPlaying = playing
      }

      const index = player.state().activeIndex
      if (index === renderedIndex) return
      renderedIndex = index

      scrubber.value = String(index)
      counter.textContent =
        index < 0 ? 'waiting outside the city' : `stage ${index + 1} of ${last + 1}`

      const stage = player.currentStage()
      detail.replaceChildren()

      if (!stage) {
        symbol.textContent = ''
        meta.textContent = ''
        return
      }

      symbol.textContent = stage.symbol
      meta.textContent = describe(stage)
      meta.dataset.direction = stage.direction
      meta.dataset.acts = String(stage.acts)

      for (const [key, value] of Object.entries(stage.detail)) {
        if (!value) continue
        detail.append(el('dt', 'stage__key', key), el('dd', 'stage__value', value))
      }
    },

    dispose() {
      window.removeEventListener('keydown', onKey)
      root.remove()
    },
  }
}
