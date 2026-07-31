import type { ThemeMode } from '../core/theme'
import type { CameraMode, CameraRig } from '../engine/cameras'

export interface ModeBar {
  /** Called when the theme changes elsewhere — the D key, or the URL. */
  syncTheme(mode: ThemeMode): void
  dispose(): void
}

const MODES: readonly { mode: CameraMode; key: string; label: string }[] = [
  { mode: 'orbit', key: 'o', label: 'Orbit' },
  { mode: 'fly', key: 'f', label: 'Fly' },
  { mode: 'walk', key: 'g', label: 'Walk' },
]

/*
 * Icons, hand-authored rather than vendored — CLAUDE.md forbids assets we cannot
 * license, and these are two arcs and nine strokes. Both are stroke-only so they
 * carry the same visual weight and inherit the button's colour.
 */
const MOON_ICON =
  '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
  '<path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a6.8 6.8 0 0 0 10.5 10.5z"/></svg>'

const SUN_ICON =
  '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
  '<circle cx="12" cy="12" r="4.2"/>' +
  '<line x1="12" y1="5" x2="12" y2="2.4"/><line x1="12" y1="19" x2="12" y2="21.6"/>' +
  '<line x1="5" y1="12" x2="2.4" y2="12"/><line x1="19" y1="12" x2="21.6" y2="12"/>' +
  '<line x1="16.95" y1="7.05" x2="18.79" y2="5.21"/>' +
  '<line x1="7.05" y1="7.05" x2="5.21" y2="5.21"/>' +
  '<line x1="16.95" y1="16.95" x2="18.79" y2="18.79"/>' +
  '<line x1="7.05" y1="16.95" x2="5.21" y2="18.79"/></svg>'

/**
 * One toggle, showing the mode you will *get* rather than the one you are in.
 *
 * That is the convention — a sun while it is dark means "click for light" — and it
 * is also the only way a single icon can be unambiguous. The accessible name says
 * it in words as well, because an icon alone cannot: the button announces "Switch
 * to day theme", not "night".
 *
 * SPEC.md §4 calls the modes night and day and the palette is specified in those
 * terms, so the wording stays night/day. They are the two modes a reader would
 * call dark and light.
 */
const NEXT: Readonly<Record<ThemeMode, ThemeMode>> = { night: 'day', day: 'night' }
const ICON: Readonly<Record<ThemeMode, string>> = { night: MOON_ICON, day: SUN_ICON }

export interface ThemeControl {
  current(): ThemeMode
  set(mode: ThemeMode): void
}

/** Orbit to survey, fly to travel, walk to stand in the street. */
export function createModeBar(
  container: HTMLElement,
  rig: CameraRig,
  theme: ThemeControl,
): ModeBar {
  const root = document.createElement('div')
  root.className = 'modebar'

  // First in the bar, so the one control that changes how everything looks is not
  // buried between the camera modes.
  const themeButton = document.createElement('button')
  themeButton.className = 'btn modebar__theme'
  themeButton.addEventListener('click', () => theme.set(NEXT[theme.current()]))
  root.append(themeButton)

  const paintTheme = (active: ThemeMode): void => {
    const next = NEXT[active]
    // The icon is the destination, and so is the name.
    themeButton.innerHTML = ICON[next]
    themeButton.title = `Switch to ${next} theme (D)`
    themeButton.setAttribute('aria-label', `Switch to ${next} theme`)
  }
  paintTheme(theme.current())

  const cameraGroup = document.createElement('div')
  cameraGroup.className = 'modebar__group'
  cameraGroup.setAttribute('role', 'group')
  cameraGroup.setAttribute('aria-label', 'Camera')

  const buttons = MODES.map(({ mode, key, label }) => {
    const button = document.createElement('button')
    button.className = 'btn'
    button.textContent = `${label} (${key.toUpperCase()})`
    button.addEventListener('click', () => rig.setMode(mode))
    cameraGroup.append(button)
    return { mode, button }
  })
  root.append(cameraGroup)

  const hint = document.createElement('div')
  hint.className = 'modebar__hint'
  hint.textContent = 'T tour · / search · space play · ←→ step · D theme'
  root.append(hint)
  container.appendChild(root)

  const paint = (active: CameraMode): void => {
    for (const { mode, button } of buttons) {
      button.classList.toggle('is-active', mode === active)
    }
  }
  paint(rig.mode())
  const unsubscribe = rig.onModeChange(paint)

  const onKey = (event: KeyboardEvent): void => {
    const match = MODES.find((entry) => entry.key === event.key.toLowerCase())
    if (match) rig.setMode(match.mode)
  }
  window.addEventListener('keydown', onKey)

  return {
    syncTheme: paintTheme,
    dispose() {
      window.removeEventListener('keydown', onKey)
      unsubscribe()
      root.remove()
    },
  }
}
