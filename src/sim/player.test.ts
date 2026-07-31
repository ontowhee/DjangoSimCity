import { describe, expect, it } from 'vitest'
import { createTracePlayer } from './player'
import { traceRequest } from './trace'

const newPlayer = () =>
  createTracePlayer(traceRequest('GET', '/p/aeron-chair/'), { secondsPerStage: 1 })

describe('createTracePlayer', () => {
  it('waits outside the city until told to start', () => {
    const player = newPlayer()
    expect(player.playing()).toBe(false)
    expect(player.state().activeIndex).toBe(-1)
  })

  it('ignores time while paused', () => {
    const player = newPlayer()
    player.advance(5)
    expect(player.position()).toBe(-1)
  })

  it('moves one stage per second once playing', () => {
    const player = newPlayer()
    player.play()
    player.advance(1)
    expect(player.position()).toBeCloseTo(0)
    player.advance(2)
    expect(player.position()).toBeCloseTo(2)
    expect(player.state().activeIndex).toBe(2)
  })

  it('stops at the last stage instead of running off the end', () => {
    const player = newPlayer()
    const last = player.state().stages.length - 1
    player.play()
    player.advance(1000)

    expect(player.position()).toBe(last)
    expect(player.state().activeIndex).toBe(last)
    expect(player.playing()).toBe(false)
  })

  it('clamps a seek to the stages that exist', () => {
    const player = newPlayer()
    const last = player.state().stages.length - 1

    player.seek(9999)
    expect(player.state().activeIndex).toBe(last)
    player.seek(-9999)
    expect(player.state().activeIndex).toBe(-1)
  })

  it('steps back and forward a stage at a time', () => {
    const player = newPlayer()
    player.seek(4)
    player.step(1)
    expect(player.state().activeIndex).toBe(5)
    player.step(-2)
    expect(player.state().activeIndex).toBe(3)
  })

  it('pauses when scrubbed, so the view stays where it was put', () => {
    const player = newPlayer()
    player.play()
    player.seek(3)
    expect(player.playing()).toBe(false)
  })

  it('replays from outside the city', () => {
    const player = newPlayer()
    player.seek(10)
    player.reset()
    expect(player.position()).toBe(-1)
    expect(player.playing()).toBe(false)
  })

  it('advances identically for identical input', () => {
    const a = newPlayer()
    const b = newPlayer()
    a.play()
    b.play()
    for (let i = 0; i < 10; i += 1) {
      a.advance(0.3)
      b.advance(0.3)
    }
    expect(a.position()).toBe(b.position())
  })

  it('reports the stage it is currently at', () => {
    const player = newPlayer()
    player.seek(0)
    expect(player.currentStage()?.symbol).toBe('WSGIHandler.__call__')
    player.seek(-1)
    expect(player.currentStage()).toBeUndefined()
  })
})
