import { describe, expect, it } from 'vitest'
import { BOOT_SEQUENCE } from './boot'
import { TOUR, stopIndex } from './tour'
import { traceRequest } from './trace'

const trace = traceRequest('GET', '/p/aeron-chair/')

describe('TOUR', () => {
  it('narrates every chapter', () => {
    for (const chapter of TOUR) {
      expect(chapter.narration.length, chapter.id).toBeGreaterThan(80)
      expect(chapter.title.length, chapter.id).toBeGreaterThan(3)
    }
  })

  it('has a unique id per chapter', () => {
    const ids = TOUR.map((chapter) => chapter.id)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('gives every chapter a stop it can actually reach', () => {
    // The exit test for M6: no chapter may wait for a moment that never
    // comes. A tour that hangs is worse than no tour.
    for (const chapter of TOUR) {
      const { stop } = chapter
      if (stop.kind === 'boot') {
        expect(
          BOOT_SEQUENCE.some((step) => step.id === stop.step),
          chapter.id,
        ).toBe(true)
        continue
      }
      expect(stopIndex(chapter, trace), chapter.id).toBeGreaterThanOrEqual(0)
    }
  })

  it('follows the request rather than jumping about', () => {
    // Chapters that stop at a stage must do so in trace order, or the tour
    // would run the request backwards and forwards.
    const indices = TOUR.map((chapter) => stopIndex(chapter, trace)).filter(
      (index) => index >= 0,
    )
    expect(indices).toEqual([...indices].sort((a, b) => a - b))
  })

  it('opens with the city assembling and closes at the Gateway', () => {
    expect(TOUR[0]?.stop.kind).toBe('boot')
    expect(TOUR[TOUR.length - 1]?.district).toBe('gateway')
  })

  it('distinguishes the two passes through the same arch', () => {
    // The return journey visits XFrameOptionsMiddleware again. Without a
    // direction the tour would stop at the inbound one and show nothing.
    const outbound = TOUR.find((chapter) => chapter.id === 'the-return')!
    const inboundIndex = trace.stages.findIndex(
      (stage) => stage.symbol === 'XFrameOptionsMiddleware',
    )
    expect(stopIndex(outbound, trace)).toBeGreaterThan(inboundIndex)
  })

  it('visits the reversal, which is the point of the whole thing', () => {
    const returning = TOUR.find((chapter) => chapter.id === 'the-return')!
    expect(returning.narration).toContain('reverse')
  })
})
