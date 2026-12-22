import { describe, expect, it } from 'vitest'
import type { TelemetryHistory, TelemetryHistoryPoint } from '@/types/contracts'
import {
  buildHistoryOption,
  downsamplePlotPoints,
  historyToPlotPoints,
  historyUnit,
  validPlotCount,
} from '@/utils/chart'

function point(overrides: Partial<TelemetryHistoryPoint> = {}): TelemetryHistoryPoint {
  return {
    time: '2026-12-22T12:00:00.000Z',
    value: null,
    avg: null,
    min: null,
    max: null,
    count: null,
    trueCount: null,
    totalCount: null,
    trueRatio: null,
    ...overrides,
  }
}

function history(overrides: Partial<TelemetryHistory> = {}): TelemetryHistory {
  return {
    deviceId: 'device-1',
    metric: 'temperature',
    unit: '°C',
    interval: '1m',
    from: '2026-12-22T11:00:00.000Z',
    to: '2026-12-22T12:00:00.000Z',
    points: [],
    ...overrides,
  }
}

describe('history to plot points', () => {
  it('sorts by parsed timestamp, skips unusable values and keeps samples', () => {
    const result = historyToPlotPoints(
      history({
        points: [
          point({ time: '2026-12-22T12:10:00.000Z', value: 2.5, count: 3 }),
          point({ time: '2026-12-22T12:00:00.000Z', value: 1.5, count: 2 }),
          point({ time: '2026-12-22T12:05:00.000Z', value: 'invalid' }),
          point({ time: 'not-a-time', value: 9 }),
        ],
      }),
    )
    expect(result).toEqual([
      { time: Date.parse('2026-12-22T12:00:00.000Z'), value: 1.5, samples: 2 },
      { time: Date.parse('2026-12-22T12:10:00.000Z'), value: 2.5, samples: 3 },
    ])
  })

  it('converts presence ratios to percent and scales raw booleans once', () => {
    const result = historyToPlotPoints(
      history({
        metric: 'presence',
        unit: '',
        points: [
          point({ time: '2026-12-22T12:00:00.000Z', trueRatio: 0.25 }),
          point({ time: '2026-12-22T12:01:00.000Z', value: true }),
          point({ time: '2026-12-22T12:02:00.000Z', value: false }),
        ],
      }),
    )
    expect(result.map((item) => item.value)).toEqual([25, 100, 0])
  })

  it('prefers the aggregate average when both avg and a raw value exist', () => {
    const result = historyToPlotPoints(
      history({ points: [point({ value: 40, avg: 12.5, min: 10, max: 15, count: 4 })] }),
    )
    expect(result[0].value).toBe(12.5)
    expect(result[0].samples).toBe(4)
  })
})

describe('downsampling keeping the chart responsive', () => {
  it('leaves short series and a non-positive limit untouched', () => {
    const short = [{ time: 1, value: 2, samples: 1 }]
    expect(downsamplePlotPoints(short, 800)).toBe(short)
    expect(downsamplePlotPoints(short, 0)).toBe(short)
  })

  it('averages buckets, sums sample counts and uses the bucket midpoint', () => {
    const points = Array.from({ length: 10 }, (_, index) => ({
      time: index * 1000,
      value: index + 1,
      samples: 1,
    }))
    const sampled = downsamplePlotPoints(points, 4)
    expect(sampled).toHaveLength(4)
    expect(sampled[0]).toEqual({ time: 1000, value: 2, samples: 3 })
    expect(sampled[1]).toEqual({ time: 4000, value: 5, samples: 3 })
    expect(sampled[2]).toEqual({ time: 7000, value: 8, samples: 3 })
    expect(sampled[3]).toEqual({ time: 9000, value: 10, samples: 1 })
  })

  it('caps a large 5000-point series to at most the requested limit', () => {
    const points = Array.from({ length: 5000 }, (_, index) => ({
      time: index * 60_000,
      value: index % 101,
      samples: 1,
    }))
    const sampled = downsamplePlotPoints(points, 800)
    expect(sampled.length).toBeLessThanOrEqual(800)
    // ceil(5000 / 800) = 7 points per bucket → 715 buckets (always ≤ limit).
    expect(sampled.length).toBe(715)
    expect(sampled.reduce((sum, item) => sum + item.samples, 0)).toBe(5000)
  })
})

describe('ECharts option builder', () => {
  it('builds an axis-time line chart from normalised points', () => {
    const source = history({
      points: [
        point({ time: '2026-12-22T12:00:00.000Z', value: 20 }),
        point({ time: '2026-12-22T12:01:00.000Z', value: 22 }),
      ],
    })
    const option = buildHistoryOption(source, true, 800)
    const series = option.series as Array<{ type: string; data: unknown[] }>
    expect(series[0].type).toBe('line')
    expect(series[0].data).toEqual([
      [Date.parse('2026-12-22T12:00:00.000Z'), 20],
      [Date.parse('2026-12-22T12:01:00.000Z'), 22],
    ])
    const xAxis = option.xAxis as { type: string; min: number; max: number }
    expect(xAxis.type).toBe('time')
    expect(xAxis.min).toBe(Date.parse('2026-12-22T12:00:00.000Z'))
    expect(xAxis.max).toBe(Date.parse('2026-12-22T12:01:00.000Z'))
    expect(option.animation).toBe(true)
  })

  it('honours the point limit and handles an empty history without throwing', () => {
    const many = history({
      points: Array.from({ length: 20 }, (_, index) =>
        point({ time: new Date(Date.UTC(2026, 11, 22, 12, index)).toISOString(), value: index }),
      ),
    })
    const limited = buildHistoryOption(many, false, 5)
    const series = limited.series as Array<{ data: unknown[] }>
    expect(series[0].data.length).toBeLessThanOrEqual(5)

    const empty = buildHistoryOption(history({ points: [] }), true)
    expect((empty.series as Array<{ data: unknown[] }>)[0].data).toEqual([])
  })

  it('uses percent for presence and the unit supplied by the backend otherwise', () => {
    expect(historyUnit(history({ metric: 'presence', unit: '' }))).toBe('%')
    expect(historyUnit(history({ unit: 'rH%' }))).toBe('rH%')
  })

  it('counts only finite plottable points', () => {
    expect(
      validPlotCount([
        point({ value: 1 }),
        point({ value: null }),
        point({ trueRatio: 0.5 }),
        point({ value: 'bad' }),
      ]),
    ).toBe(2)
  })
})
