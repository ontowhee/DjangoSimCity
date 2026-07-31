import type { TourChapter } from '../sim/tour'
import { TOUR } from '../sim/tour'

export interface TourHost {
  /** Look at a district. */
  goTo(chapter: TourChapter): void
  /** Hold the trace at this chapter's moment. */
  stopAt(chapter: TourChapter): void
  /** Run the boot animation to the chapter's step, then resolve. */
  boot(chapter: TourChapter): void
}

export interface Tour {
  start(): void
  stop(): void
  next(): void
  previous(): void
  readonly running: boolean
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

/** Press T. Fourteen minutes later you know how Django works. */
export function createTour(container: HTMLElement, host: TourHost): Tour {
  const root = el('div', 'tour')
  root.hidden = true

  const counter = el('div', 'tour__counter')
  const title = el('h2', 'tour__title')
  const narration = el('p', 'tour__narration')
  const controls = el('div', 'tour__controls')
  const previous = el('button', 'btn', '‹ back')
  const next = el('button', 'btn btn--play', 'next ›')
  const quit = el('button', 'btn', 'exit')
  controls.append(previous, next, quit)

  root.append(counter, title, narration, controls)
  container.appendChild(root)

  let index = -1

  const show = (at: number): void => {
    index = Math.min(Math.max(at, 0), TOUR.length - 1)
    const chapter = TOUR[index]!

    counter.textContent = `chapter ${index + 1} of ${TOUR.length}`
    title.textContent = chapter.title
    narration.textContent = chapter.narration
    next.textContent = index === TOUR.length - 1 ? 'done' : 'next ›'

    host.goTo(chapter)
    if (chapter.stop.kind === 'boot') host.boot(chapter)
    else host.stopAt(chapter)
  }

  const start = (): void => {
    root.hidden = false
    show(0)
  }

  const stop = (): void => {
    root.hidden = true
    index = -1
  }

  const advance = (): void => {
    if (index >= TOUR.length - 1) stop()
    else show(index + 1)
  }

  next.addEventListener('click', advance)
  previous.addEventListener('click', () => show(index - 1))
  quit.addEventListener('click', stop)

  const onKey = (event: KeyboardEvent): void => {
    if (event.key === 't' || event.key === 'T') {
      if (root.hidden) start()
      else stop()
      return
    }
    if (root.hidden) return
    if (event.key === 'Escape') stop()
    if (event.key === 'n') advance()
    if (event.key === 'p') show(index - 1)
  }
  window.addEventListener('keydown', onKey)

  return {
    start,
    stop,
    next: advance,
    previous: () => show(index - 1),
    get running() {
      return !root.hidden
    },
    dispose() {
      window.removeEventListener('keydown', onKey)
      root.remove()
    },
  }
}
