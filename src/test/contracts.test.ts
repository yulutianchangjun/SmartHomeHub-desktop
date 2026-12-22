import { describe, expect, it } from 'vitest'
import { chartValue, parseHistory, parseWsEvent, parseDeviceState } from '@/types/contracts'

describe('defensive contract parsers', () => {
  it('maps history bucketStart to time and accepts numeric strings', () => {
    const parsed = parseHistory({
      deviceId: 'device-1',
      metric: 'temperature',
      unit: '°C',
      interval: '1m',
      from: '2026-12-22T11:00:00Z',
      to: '2026-12-22T12:00:00Z',
      points: [{ bucketStart: '2026-12-22T11:01:00Z', avg: '21.5', min: '20', max: 22, count: '3' }],
    })
    expect(parsed.points).toHaveLength(1)
    expect(parsed.points[0].time).toBe('2026-12-22T11:01:00Z')
    expect(parsed.points[0].avg).toBe(21.5)
    expect(parsed.points[0].count).toBe(3)
  })

  it('normalises missing ws event fields without emitting undefined', () => {
    const event = parseWsEvent({ eventId: 'e1', type: 'device.state' })
    expect(event.schemaVersion).toBe('1.0')
    expect(event.deviceId).toBe('')
    expect(event.data).toEqual({})
    expect(Number.isFinite(Date.parse(event.occurredAt))).toBe(true)
  })

  it('safely parses nested device state and clamps ranges', () => {
    const state = parseDeviceState({
      mode: 'manual',
      fan: { power: true },
      ambient_light: { brightness: 180, color: { r: -2, g: 128, b: 256 } },
      buzzer: {},
      display: { power: false },
    })
    expect(state.mode).toBe('manual')
    expect(state.fanPower).toBe(true)
    expect(state.lightBrightness).toBe(100)
    expect(state.lightR).toBe(0)
    expect(state.lightG).toBe(128)
    expect(state.lightB).toBe(255)
    expect(parseDeviceState({ mode: 'other' }).mode).toBe('automatic')
  })

  it('uses presence trueRatio before avg before raw value', () => {
    const base = {
      time: '2026-12-22T12:00:00Z',
      value: null,
      avg: null,
      min: null,
      max: null,
      count: null,
      trueCount: null,
      totalCount: null,
      trueRatio: null,
    }
    expect(chartValue({ ...base, trueRatio: 0.4, avg: 99 })).toBe(40)
    expect(chartValue({ ...base, avg: 0 })).toBe(0)
    expect(chartValue({ ...base, value: true })).toBe(1)
    expect(chartValue({ ...base, value: false })).toBe(0)
    expect(chartValue({ ...base, value: 'bad' })).toBeNull()
  })
})
