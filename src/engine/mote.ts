import { Mesh, PointLight, SphereGeometry, Vector3 } from 'three'
import { Group } from 'three'
import { THEMES, type ThemeMode } from '../core/theme'
import type { TracePlayer } from '../sim/player'
import { stageAnchor } from '../world/layout'
import { neon } from '../world/materials'

export interface Mote {
  readonly object: Group
  update(player: TracePlayer): void
  setTheme(mode: ThemeMode): void
}

const RADIUS = 1.6

/**
 * The request, as one moving thing.
 *
 * Colour carries meaning: inbound and outbound differ, and a stage where the
 * middleware does nothing renders cold — AuthenticationMiddleware defines no
 * process_response, so the response passes through it unchanged.
 */
export function createMote(theme: ThemeMode): Mote {
  let colors = THEMES[theme].colors

  // The mote is the clearest case of a meaning material in the city: the whole
  // point is that a reader cannot miss it. 1.2 is deliberate and already clears
  // the bloom threshold, so it is passed rather than left to the house default.
  const material = neon(theme, 'flow.request', 1.2)

  const group = new Group()
  group.name = 'request-mote'

  const body = new Mesh(new SphereGeometry(RADIUS, 24, 16), material)
  group.add(body)

  const glow = new PointLight(colors['flow.request'], 260, 60)
  group.add(glow)

  // Reused every frame. The frame loop allocates nothing — see CLAUDE.md.
  const from = new Vector3()
  const to = new Vector3()

  return {
    object: group,

    setTheme(mode) {
      colors = THEMES[mode].colors
    },

    update(player) {
      const position = player.position()
      const { stages } = player.state()

      if (position < 0 || stages.length === 0) {
        group.visible = false
        return
      }
      group.visible = true

      const index = Math.min(Math.floor(position), stages.length - 1)
      const stage = stages[index]!
      const next = stages[Math.min(index + 1, stages.length - 1)]!

      const a = stageAnchor(stage)
      const b = stageAnchor(next)
      from.set(a.x, a.y, a.z)
      to.set(b.x, b.y, b.z)
      group.position.copy(from).lerp(to, position - index)

      const token = !stage.acts
        ? 'lazy'
        : stage.direction === 'inbound'
          ? 'flow.request'
          : 'flow.response'
      material.color.setHex(colors[token])
      material.emissive.setHex(colors[token])
      glow.color.setHex(colors[token])
    },
  }
}
