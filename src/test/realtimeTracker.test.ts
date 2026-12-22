import { describe, expect, it } from 'vitest'
import { RealtimeSequenceTracker } from '@/services/realtimeTracker'
import type { WsEvent } from '@/types/contracts'

let nextId = 1
function event(sequence: number, epoch = 'epoch-1'): WsEvent {
  return {
    eventId: `event-${nextId++}`,
    type: 'device.state',
    schemaVersion: '1.0',
    epoch,
    sequence,
    occurredAt: '2026-12-22T12:00:00.000Z',
    deviceId: 'device-1',
    data: {},
  }
}

describe('RealtimeSequenceTracker', () => {
  it('accepts consecutive events and does not ask for a resync', () => {
    const tracker = new RealtimeSequenceTracker()
    expect(tracker.accept(event(1))).toEqual({ accepted: true, needsResync: false, duplicate: false })
    expect(tracker.accept(event(2))).toEqual({ accepted: true, needsResync: false, duplicate: false })
    expect(tracker.lastSequence).toBe(2)
  })

  it('rejects a repeated eventId and an already-seen sequence', () => {
    const tracker = new RealtimeSequenceTracker()
    const first = event(1)
    expect(tracker.accept(first).accepted).toBe(true)
    expect(tracker.accept(first).duplicate).toBe(true)

    const decision = tracker.accept(event(1))
    expect(decision.accepted).toBe(false)
    expect(decision.duplicate).toBe(true)
    expect(tracker.lastSequence).toBe(1)
  })

  it('flags a sequence gap once and reports the new sequence', () => {
    const tracker = new RealtimeSequenceTracker()
    tracker.accept(event(1))
    const gap = tracker.accept(event(5))
    expect(gap).toEqual({ accepted: true, needsResync: true, duplicate: false })
    expect(tracker.lastSequence).toBe(5)
    expect(tracker.accept(event(6)).needsResync).toBe(false)
  })

  it('requests a snapshot when the first event is not sequence one', () => {
    const tracker = new RealtimeSequenceTracker()
    expect(tracker.accept(event(3)).needsResync).toBe(true)
    expect(tracker.lastSequence).toBe(3)
  })

  it('resets sequence state when a new epoch starts', () => {
    const tracker = new RealtimeSequenceTracker()
    tracker.accept(event(12, 'epoch-1'))
    expect(tracker.accept(event(1, 'epoch-2'))).toEqual({
      accepted: true,
      needsResync: false,
      duplicate: false,
    })
    expect(tracker.epoch).toBe('epoch-2')
    expect(tracker.lastSequence).toBe(1)
    expect(tracker.accept(event(4, 'epoch-3')).needsResync).toBe(true)
  })

  it('clears sequence and dedupe state on reset', () => {
    const tracker = new RealtimeSequenceTracker()
    const first = event(1)
    tracker.accept(first)
    tracker.reset()
    expect(tracker.epoch).toBeNull()
    expect(tracker.lastSequence).toBe(0)
    expect(tracker.accept(first).accepted).toBe(true)
  })
})
