import type { WsEvent } from '@/types/contracts'

export interface TrackerDecision {
  /** Whether the event should be projected into the UI. */
  accepted: boolean
  /** A reconnect-style REST snapshot is needed to close a sequence gap. */
  needsResync: boolean
  /** A duplicate eventId or an already-seen/reordered sequence. */
  duplicate: boolean
}

/**
 * Pure sequence / epoch / dedupe state for the shared realtime contract.
 * Keeping the bookkeeping outside the socket lets us unit test it without a
 * broker and makes the socket code only responsible for transport.
 */
export class RealtimeSequenceTracker {
  epoch: string | null = null
  lastSequence = 0
  private readonly seen: string[] = []
  private readonly seenSet = new Set<string>()

  reset(): void {
    this.epoch = null
    this.lastSequence = 0
    this.seen.length = 0
    this.seenSet.clear()
  }

  accept(event: WsEvent): TrackerDecision {
    if (this.seenSet.has(event.eventId)) {
      return { accepted: false, needsResync: false, duplicate: true }
    }
    this.seen.push(event.eventId)
    this.seenSet.add(event.eventId)
    if (this.seen.length > 1000) {
      const evicted = this.seen.shift()
      if (evicted) this.seenSet.delete(evicted)
    }

    let needsResync = false
    if (this.epoch === null) {
      this.epoch = event.epoch
      this.lastSequence = event.sequence
      needsResync = event.sequence !== 1
    } else if (event.epoch !== this.epoch) {
      this.epoch = event.epoch
      this.lastSequence = event.sequence
      needsResync = event.sequence !== 1
    } else if (event.sequence <= this.lastSequence) {
      // Replayed or reordered older event: never rewind projection state.
      return { accepted: false, needsResync: false, duplicate: true }
    } else if (event.sequence !== this.lastSequence + 1) {
      this.lastSequence = event.sequence
      needsResync = true
    } else {
      this.lastSequence = event.sequence
    }
    return { accepted: true, needsResync, duplicate: false }
  }
}
