import { Color, Mesh, MeshStandardMaterial, type Scene } from 'three'
import { PALETTE_TOKENS, THEMES, type PaletteToken, type ThemeMode } from '../core/theme'

const isPaletteToken = (value: unknown): value is PaletteToken =>
  typeof value === 'string' && (PALETTE_TOKENS as readonly string[]).includes(value)

/**
 * Repaints the city for a theme, in place.
 *
 * Every mesh carries the palette token it was built from, so switching themes
 * is a recolour rather than a rebuild — no geometry is discarded and nothing
 * loses its place.
 *
 * A meaning material carries its token in *two* channels, colour and emissive,
 * so both have to move. Repainting only colour would leave the glow the previous
 * theme's hue — a bug that would surface on whichever district first used
 * `neon()` and look like a problem with that district rather than with this.
 * Emissive is only touched where it is already in use, so repainting can never
 * hand a matte surface a glow it was not built with.
 */
export function applyTheme(scene: Scene, mode: ThemeMode): void {
  const theme = THEMES[mode]

  if (scene.background instanceof Color) scene.background.setHex(theme.background)
  else scene.background = new Color(theme.background)

  scene.traverse((object) => {
    if (!(object instanceof Mesh)) return
    const token = object.userData.token
    if (!isPaletteToken(token)) return

    const material = object.material
    if (Array.isArray(material)) return

    const hex = theme.colors[token]
    if ('color' in material && material.color instanceof Color) {
      material.color.setHex(hex)
    }
    if (material instanceof MeshStandardMaterial && material.emissiveIntensity > 0) {
      material.emissive.setHex(hex)
    }
  })
}

/** Everything in the city that a theme swap will repaint. */
export function themedMeshCount(scene: Scene): number {
  let count = 0
  scene.traverse((object) => {
    if (object instanceof Mesh && isPaletteToken(object.userData.token)) count += 1
  })
  return count
}
