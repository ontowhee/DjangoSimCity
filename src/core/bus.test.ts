import { describe, expect, it, vi } from 'vitest'
import { createEventBus } from './bus'

describe('createEventBus', () => {
  it('delivers an event to every subscriber of that topic', () => {
    const bus = createEventBus()
    const first = vi.fn()
    const second = vi.fn()
    bus.on('district:picked', first)
    bus.on('district:picked', second)

    bus.emit('district:picked', 'gateway')

    expect(first).toHaveBeenCalledExactlyOnceWith('gateway')
    expect(second).toHaveBeenCalledExactlyOnceWith('gateway')
  })

  it('does not deliver an event to subscribers of other topics', () => {
    const bus = createEventBus()
    const listener = vi.fn()
    bus.on('trace:advanced', listener)

    bus.emit('district:picked', 'gateway')

    expect(listener).not.toHaveBeenCalled()
  })

  it('stops delivering after unsubscribe', () => {
    const bus = createEventBus()
    const listener = vi.fn()
    const off = bus.on('district:picked', listener)

    off()
    bus.emit('district:picked', 'gateway')

    expect(listener).not.toHaveBeenCalled()
  })

  it('delivers to a subscriber exactly once even if it registers twice', () => {
    const bus = createEventBus()
    const listener = vi.fn()
    bus.on('district:picked', listener)
    bus.on('district:picked', listener)

    bus.emit('district:picked', 'gateway')

    expect(listener).toHaveBeenCalledOnce()
  })

  it('keeps delivering to later subscribers when an earlier one throws', () => {
    const bus = createEventBus()
    const thrower = vi.fn(() => {
      throw new Error('subscriber exploded')
    })
    const survivor = vi.fn()
    bus.on('district:picked', thrower)
    bus.on('district:picked', survivor)

    // One broken panel must not silence the rest of the UI.
    expect(() => bus.emit('district:picked', 'gateway')).not.toThrow()
    expect(survivor).toHaveBeenCalledOnce()
  })

  it('is unaffected by a subscriber unsubscribing mid-emit', () => {
    const bus = createEventBus()
    const second = vi.fn()
    const off = bus.on('district:picked', () => off())
    bus.on('district:picked', second)

    expect(() => bus.emit('district:picked', 'gateway')).not.toThrow()
    expect(second).toHaveBeenCalledOnce()
  })
})
