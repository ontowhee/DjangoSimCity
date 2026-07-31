import { describe, expect, it, vi } from 'vitest'
import { createSignal, saveInsideAtomic } from './signals'

const signals = () => ({
  preSave: createSignal('pre_save'),
  postSave: createSignal('post_save'),
})

describe('Signal.send', () => {
  it('calls every receiver, in the order they connected', () => {
    const signal = createSignal('post_save')
    const order: string[] = []
    signal.connect(() => order.push('first'))
    signal.connect(() => order.push('second'))

    signal.send('Order', { insideTransaction: false })
    expect(order).toEqual(['first', 'second'])
  })

  it('blocks until every receiver has returned', () => {
    // Not a background job. The caller waits, and so does the request.
    const signal = createSignal('post_save')
    const done = vi.fn()
    signal.connect(done)

    signal.send('Order', { insideTransaction: false })
    expect(done).toHaveBeenCalledOnce()
  })

  it('connects a receiver once when given a dispatch_uid', () => {
    const signal = createSignal('post_save')
    const receiver = vi.fn()
    signal.connect(receiver, { dispatchUid: 'audit' })
    signal.connect(receiver, { dispatchUid: 'audit' })

    expect(signal.receiverCount).toBe(1)
  })

  it('connects it twice without one', () => {
    // Which is why a module imported twice fires its receivers twice.
    const signal = createSignal('post_save')
    const receiver = vi.fn()
    signal.connect(receiver)
    signal.connect(receiver)

    signal.send('Order', { insideTransaction: false })
    expect(receiver).toHaveBeenCalledTimes(2)
  })
})

describe('saving inside atomic', () => {
  it('runs post_save receivers inside the transaction', () => {
    // The exit test. A receiver that thinks it is running after the commit
    // is wrong, and any slow work it does holds the transaction open.
    const s = signals()
    let sawTransaction: boolean | null = null
    s.postSave.connect((event) => {
      sawTransaction = event.insideTransaction
    })

    saveInsideAtomic('Order', s)
    expect(sawTransaction).toBe(true)
  })

  it('fires pre_save before the INSERT and post_save after it', () => {
    const s = signals()
    s.postSave.connect(() => {})

    const { journal } = saveInsideAtomic('Order', s)
    expect(journal.indexOf('pre_save')).toBeLessThan(journal.indexOf('INSERT'))
    expect(journal.indexOf('INSERT')).toBeLessThan(journal.indexOf('post_save'))
  })

  it('commits only after every receiver has finished', () => {
    const s = signals()
    s.postSave.connect(() => {}, { dispatchUid: 'audit' })

    const { journal } = saveInsideAtomic('Order', s)
    expect(journal.indexOf('receiver:audit')).toBeLessThan(journal.indexOf('COMMIT'))
    expect(journal[journal.length - 1]).toBe('COMMIT')
  })

  it('rolls the save back when the work inside fails', () => {
    const s = signals()
    s.postSave.connect(() => {})

    const { journal, committed } = saveInsideAtomic('Order', s, { fail: true })
    expect(committed).toBe(false)
    expect(journal).toContain('ROLLBACK')
    expect(journal).not.toContain('COMMIT')
  })

  it('opens with BEGIN', () => {
    expect(saveInsideAtomic('Order', signals()).journal[0]).toBe('BEGIN')
  })
})
