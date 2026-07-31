import { describe, expect, it } from 'vitest'
import { createRegistry } from './registry'

describe('createRegistry', () => {
  it('returns what was registered', () => {
    const registry = createRegistry<number>('thing')
    registry.register('a', 1)
    expect(registry.get('a')).toBe(1)
  })

  it('returns undefined for an unknown id', () => {
    const registry = createRegistry<number>('thing')
    expect(registry.get('missing')).toBeUndefined()
  })

  it('refuses a duplicate id', () => {
    const registry = createRegistry<number>('district')
    registry.register('gateway', 1)

    // Two districts claiming one id is a layout bug, and a silent overwrite
    // would hide it until something rendered in the wrong place.
    expect(() => registry.register('gateway', 2)).toThrow(/gateway/)
  })

  it('throws a named error when a required id is absent', () => {
    const registry = createRegistry<number>('district')
    expect(() => registry.require('gateway')).toThrow(/district.*gateway/i)
  })

  it('reports ids in registration order', () => {
    const registry = createRegistry<number>('thing')
    registry.register('b', 2)
    registry.register('a', 1)
    expect(registry.ids()).toEqual(['b', 'a'])
  })

  it('exposes ids as a snapshot, not a live view', () => {
    const registry = createRegistry<number>('thing')
    registry.register('a', 1)
    const before = registry.ids()
    registry.register('b', 2)
    expect(before).toEqual(['a'])
  })
})
