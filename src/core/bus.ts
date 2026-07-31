import type { DistrictId, SimState } from './types'

/** Every topic the app can publish. Adding one is a contract change. */
export interface EventMap {
  'sim:changed': SimState
  'district:picked': DistrictId
  'trace:advanced': { readonly index: number }
}

export type Unsubscribe = () => void

export interface EventBus {
  on<K extends keyof EventMap>(
    topic: K,
    listener: (payload: EventMap[K]) => void,
  ): Unsubscribe
  emit<K extends keyof EventMap>(topic: K, payload: EventMap[K]): void
}

type AnyListener = (payload: never) => void

export function createEventBus(): EventBus {
  const topics = new Map<keyof EventMap, Set<AnyListener>>()

  return {
    on(topic, listener) {
      let listeners = topics.get(topic)
      if (!listeners) {
        listeners = new Set()
        topics.set(topic, listeners)
      }
      // A Set, so registering the same listener twice still delivers once.
      listeners.add(listener as AnyListener)
      return () => {
        listeners.delete(listener as AnyListener)
      }
    },

    emit(topic, payload) {
      const listeners = topics.get(topic)
      if (!listeners) return

      // Snapshot: a listener may unsubscribe itself, or others, mid-delivery.
      for (const listener of [...listeners]) {
        try {
          ;(listener as (value: EventMap[typeof topic]) => void)(payload)
        } catch (error) {
          // One broken panel must not silence the rest of the UI.
          console.error(`Listener for "${String(topic)}" threw:`, error)
        }
      }
    },
  }
}
