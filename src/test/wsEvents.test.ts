import { describe, expect, it } from 'vitest'
import {
  SUPPORTED_EVENT_TYPES,
  availabilityPushFromEvent,
  isSupportedSchema,
  nextBackoff,
  parseStompMessage,
  statePushFromEvent,
  telemetryPushFromEvent,
} from '@/services/wsEvents'
import type { WsEvent } from '@/types/contracts'

const occurredAt = '2026-12-22T12:00:00.000Z'

function wsEvent(overrides: Partial<WsEvent> = {}): WsEvent {
  return {
    eventId: 'evt-1',
    type: 'telemetry.reading',
    schemaVersion: '1.0',
    epoch: 'epoch-1',
    sequence: 1,
    occurredAt,
    deviceId: 'device-1',
    data: {},
    ...overrides,
  }
}

describe('STOMP message parsing', () => {
  it('rejects malformed JSON and envelopes without an eventId', () => {
    expect(parseStompMessage('not json')).toBeNull()
    expect(parseStompMessage('{"type":"device.state"}')).toBeNull()
  })

  it('parses an envelope and fills the default schema version', () => {
    const raw = { ...wsEvent(), eventId: 'evt-7' }
    delete (raw as Partial<WsEvent>).schemaVersion
    const parsed = parseStompMessage(JSON.stringify(raw))
    expect(parsed?.eventId).toBe('evt-7')
    expect(parsed?.schemaVersion).toBe('1.0')
  })

  it('recognises only the compatible schema major version', () => {
    expect(isSupportedSchema('1.0')).toBe(true)
    expect(isSupportedSchema('1.3')).toBe(true)
    expect(isSupportedSchema('2.0')).toBe(false)
  })

  it('lists the seven shared event types', () => {
    expect(SUPPORTED_EVENT_TYPES.size).toBe(7)
    expect(SUPPORTED_EVENT_TYPES.has('automation.log')).toBe(true)
  })
})

describe('reconnect backoff', () => {
  it('applies the ±20% jitter to the documented schedule', () => {
    expect(nextBackoff(1, () => 0)).toBe(800)
    expect(nextBackoff(1, () => 1)).toBe(1200)
    expect(nextBackoff(2, () => 0.5)).toBe(2000)
    expect(nextBackoff(3, () => 0.5)).toBe(4000)
    expect(nextBackoff(4, () => 0.5)).toBe(8000)
    expect(nextBackoff(5, () => 0.5)).toBe(16000)
  })

  it('caps at 30 seconds for later and out-of-range attempt numbers', () => {
    expect(nextBackoff(6, () => 0.5)).toBe(30000)
    expect(nextBackoff(99, () => 0)).toBe(24000)
    expect(nextBackoff(0, () => 0.5)).toBe(1000)
  })
})

describe('typed event projections', () => {
  it('projects telemetry points with their recorded timestamps', () => {
    const event = wsEvent({
      data: {
        deviceId: 'device-2',
        messageId: 'msg-1',
        recordedAt: '2026-12-22T11:58:00.000Z',
        receivedAt: '2026-12-22T11:58:01.000Z',
        points: [{ metric: 'temperature', value: 24.5, unit: '°C' }],
      },
    })
    expect(telemetryPushFromEvent(event)).toEqual({
      deviceId: 'device-2',
      messageId: 'msg-1',
      recordedAt: '2026-12-22T11:58:00.000Z',
      receivedAt: '2026-12-22T11:58:01.000Z',
      points: [{ metric: 'temperature', value: 24.5, unit: '°C' }],
    })
  })

  it('parses a state push using the shared nested payload mapping', () => {
    const push = statePushFromEvent(
      wsEvent({
        type: 'device.state',
        data: {
          state: {
            mode: 'manual',
            fan: { power: true },
            ambient_light: { power: true, brightness: 73, color: { r: 1, g: 2, b: 3 } },
          },
          reportedAt: '2026-12-22T11:59:00.000Z',
        },
      }),
    )
    expect(push.deviceId).toBe('device-1')
    expect(push.reportedAt).toBe('2026-12-22T11:59:00.000Z')
    expect(push.receivedAt).toBe(occurredAt)
    expect(push.state.mode).toBe('manual')
    expect(push.state.fanPower).toBe(true)
    expect(push.state.lightBrightness).toBe(73)
    expect(push.state.lightR).toBe(1)
    expect(push.state.lightG).toBe(2)
    expect(push.state.lightB).toBe(3)
  })

  it('maps availability defaults to UNKNOWN without inventing last-seen values', () => {
    const push = availabilityPushFromEvent(wsEvent({ type: 'device.availability', data: {} }))
    expect(push.deviceId).toBe('device-1')
    expect(push.availability).toBe('UNKNOWN')
    expect(push.online).toBe(false)
    expect(push.lastSeenAt).toBeNull()
    expect(push.offlineThresholdMs).toBeNull()
  })
})
