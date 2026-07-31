import { describe, expect, it } from 'vitest'
import { BOOT_SEQUENCE, INSTALLED_APPS, districtsReadyAt } from './boot'

describe('Apps.populate', () => {
  it('never reports a later phase before an earlier one', () => {
    // apps_ready, then models_ready, then ready. Never out of order, and
    // never skipped — see SPEC.md §3.11.
    for (const step of BOOT_SEQUENCE) {
      if (step.progress.modelsReady) expect(step.progress.appsReady).toBe(true)
      if (step.progress.ready) expect(step.progress.modelsReady).toBe(true)
    }
  })

  it('sets each flag exactly once, in order', () => {
    const flips = BOOT_SEQUENCE.flatMap((step, index) => {
      const previous = BOOT_SEQUENCE[index - 1]?.progress
      const flipped: string[] = []
      if (step.progress.appsReady && !previous?.appsReady) flipped.push('appsReady')
      if (step.progress.modelsReady && !previous?.modelsReady) flipped.push('modelsReady')
      if (step.progress.ready && !previous?.ready) flipped.push('ready')
      return flipped
    })
    expect(flips).toEqual(['appsReady', 'modelsReady', 'ready'])
  })

  it('ends with everything ready', () => {
    const last = BOOT_SEQUENCE[BOOT_SEQUENCE.length - 1]!
    expect(last.progress).toEqual({
      appsReady: true,
      modelsReady: true,
      ready: true,
    })
  })

  it('runs its three phases in order', () => {
    const phases = BOOT_SEQUENCE.map((step) => step.phase)
    expect(phases).toEqual([...phases].sort((a, b) => a - b))
    expect(new Set(phases)).toEqual(new Set([0, 1, 2, 3]))
  })

  it('touches every installed app in phase 1 and phase 2', () => {
    for (const phase of [1, 2] as const) {
      const apps = BOOT_SEQUENCE.filter((step) => step.phase === phase).map(
        (step) => step.app,
      )
      expect(apps.filter(Boolean)).toHaveLength(INSTALLED_APPS.length)
    }
  })
})

describe('what exists when', () => {
  const phaseStart = (phase: number): number =>
    BOOT_SEQUENCE.findIndex((step) => step.phase === phase)

  it('leaves the ORM District empty until models are imported', () => {
    // The exit test: model classes do not exist until phase 2, which is why
    // you cannot query the database at import time.
    const beforeModels = districtsReadyAt(phaseStart(2) - 1)
    expect(beforeModels.has('orm-district')).toBe(false)

    const afterModels = districtsReadyAt(BOOT_SEQUENCE.length - 1)
    expect(afterModels.has('orm-district')).toBe(true)
  })

  it('raises City Hall first, before anything else', () => {
    expect(districtsReadyAt(0).has('city-hall')).toBe(true)
  })

  it('builds the Admin Annex only in phase 3, when ready() runs', () => {
    // admin.autodiscover() happens in AdminConfig.ready().
    expect(districtsReadyAt(phaseStart(3) - 1).has('admin-annex')).toBe(false)
    expect(districtsReadyAt(BOOT_SEQUENCE.length - 1).has('admin-annex')).toBe(true)
  })

  it('only ever adds, never removes', () => {
    let previous = districtsReadyAt(0)
    for (let index = 1; index < BOOT_SEQUENCE.length; index += 1) {
      const current = districtsReadyAt(index)
      for (const id of previous) expect(current.has(id), `${id} at ${index}`).toBe(true)
      previous = current
    }
  })

  it('has the whole city standing by the end', () => {
    expect(districtsReadyAt(BOOT_SEQUENCE.length - 1).size).toBeGreaterThan(10)
  })
})

describe('every step', () => {
  it('names a real Django symbol and explains itself', () => {
    for (const step of BOOT_SEQUENCE) {
      expect(step.symbol, step.id).toMatch(/^[A-Za-z_][\w.]*$/)
      expect(step.detail.note?.length ?? 0, step.id).toBeGreaterThan(20)
    }
  })

  it('has a unique id', () => {
    const ids = BOOT_SEQUENCE.map((step) => step.id)
    expect(new Set(ids).size).toBe(ids.length)
  })
})
