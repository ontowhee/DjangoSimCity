/**
 * @local-space — offsets are relative to each district's own group.
 *
 * Template Works and Validation Hall: districts you pass through in stages.
 *
 * Template Works climbs — source, then nodes, then output — because compilation
 * is a pipeline that produces something more finished at each step. Validation
 * Hall is level, because its three stations are peers: `_clean_fields`,
 * `_clean_form`, `_post_clean` run in that order and none outranks the others.
 * The difference in silhouette is the claim. See SPEC.md §3.7 and §3.8.
 */
import { Group } from 'three'
import type { ThemeMode } from '../../core/theme'
import type { DistrictId } from '../../core/types'
import {
  TEMPLATE_SLOTS,
  TEMPLATE_WORKS,
  type Vec3Like,
} from '../layout'
import { localTo, onDeck, plot, type DistrictModule, envelope } from './shared'

function stageRow(
  id: DistrictId,
  names: readonly string[],
  slots: readonly Vec3Like[],
  heights: readonly number[],
  theme: ThemeMode,
): Group {
  const { group, district } = plot(id, theme)

  const footprint = (district.size.width / slots.length) * 0.62
  const depth = district.size.depth * 0.5

  names.forEach((name, index) => {
    const height = envelope(district) * heights[index]!
    const { x, z } = localTo(district, slots[index]!)
    group.add(onDeck(theme, x, z, footprint, height, depth, district.token, name))
  })

  return group
}

export const templateWorks: DistrictModule = {
  build: (theme) =>
    stageRow('template-works', TEMPLATE_WORKS, TEMPLATE_SLOTS, [0.5, 0.75, 1], theme),
}

