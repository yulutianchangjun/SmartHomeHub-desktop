import type { EChartsOption } from 'echarts'
import { chartValue, type TelemetryHistory, type TelemetryHistoryPoint } from '@/types/contracts'
import { metricColor, metricLabel, metricUnit } from './format'

export interface PlotPoint {
  time: number
  value: number
  samples: number
}

export function historyToPlotPoints(history: TelemetryHistory): PlotPoint[] {
  const points: PlotPoint[] = []
  for (const point of history.points) {
    const value = chartValue(point)
    if (value === null) continue
    const time = Date.parse(point.time)
    if (!Number.isFinite(time)) continue
    let plotted = value
    if (history.metric === 'presence' && point.trueRatio === null) plotted *= 100
    points.push({ time, value: plotted, samples: point.count ?? 1 })
  }
  points.sort((a, b) => a.time - b.time)
  return points
}

/** Keep charts responsive for large windows without inventing new extrema. */
export function downsamplePlotPoints(points: PlotPoint[], limit = 800): PlotPoint[] {
  if (limit < 1 || points.length <= limit) return points
  const bucketSize = Math.ceil(points.length / limit)
  const output: PlotPoint[] = []
  for (let start = 0; start < points.length; start += bucketSize) {
    const bucket = points.slice(start, start + bucketSize)
    if (bucket.length === 0) continue
    const total = bucket.reduce((sum, point) => sum + point.value, 0)
    const samples = bucket.reduce((sum, point) => sum + (point.samples ?? 0), 0)
    output.push({
      time: Math.round((bucket[0].time + bucket[bucket.length - 1].time) / 2),
      value: total / bucket.length,
      samples: samples || bucket.length,
    })
  }
  return output
}

function axisLabel(value: number, spanMs: number): string {
  const date = new Date(value)
  const two = (n: number) => String(n).padStart(2, '0')
  if (spanMs <= 24 * 3600 * 1000) {
    return `${two(date.getHours())}:${two(date.getMinutes())}`
  }
  return `${two(date.getMonth() + 1)}-${two(date.getDate())} ${two(date.getHours())}:${two(date.getMinutes())}`
}

export function historyUnit(history: TelemetryHistory): string {
  if (history.metric === 'presence') return '%'
  return history.unit || metricUnit(history.metric)
}

export function buildHistoryOption(
  history: TelemetryHistory,
  dark: boolean,
  limit = 800,
): EChartsOption {
  const all = historyToPlotPoints(history)
  const points = downsamplePlotPoints(all, limit)
  const color = metricColor(history.metric)
  const text = dark ? '#a5b9b1' : '#64756e'
  const grid = dark ? 'rgba(148, 181, 169, 0.12)' : 'rgba(15, 60, 48, 0.10)'
  const spanMs = points.length > 0 ? points[points.length - 1].time - points[0].time : 3600000
  const unit = historyUnit(history)
  const isPresence = history.metric === 'presence'
  const valueText = (value: unknown): string => {
    const n = Number(value)
    if (!Number.isFinite(n)) return String(value)
    if (isPresence) return `${n.toFixed(n === 0 || n === 100 ? 0 : 1)}%`
    return `${n.toLocaleString('zh-CN', { maximumFractionDigits: 2 })}${unit ? ` ${unit}` : ''}`
  }
  return {
    animation: points.length <= limit,
    grid: { left: 10, right: 18, top: 26, bottom: 12, containLabel: true },
    tooltip: {
      trigger: 'axis',
      confine: true,
      backgroundColor: dark ? '#10211c' : '#ffffff',
      borderColor: dark ? '#29443b' : '#d7e6df',
      textStyle: { color: dark ? '#e7f3ee' : '#162c24', fontSize: 12 },
      valueFormatter: (value) => valueText(value),
    },
    xAxis: {
      type: 'time',
      min: points.length ? points[0].time : undefined,
      max: points.length ? points[points.length - 1].time : undefined,
      axisLine: { lineStyle: { color: grid } },
      axisTick: { show: false },
      axisLabel: { color: text, hideOverlap: true, formatter: (value: number) => axisLabel(value, spanMs) },
      splitLine: { show: false },
    },
    yAxis: {
      type: 'value',
      scale: true,
      min: isPresence ? 0 : undefined,
      max: isPresence ? 100 : undefined,
      name: unit,
      nameTextStyle: { color: text, align: 'left' },
      axisLabel: { color: text },
      splitLine: { lineStyle: { color: grid, type: 'dashed' } },
    },
    series: [
      {
        name: metricLabel(history.metric),
        type: 'line',
        data: points.map((point) => [point.time, point.value]),
        smooth: false,
        showSymbol: points.length <= 60,
        symbolSize: 5,
        lineStyle: { color, width: 2 },
        itemStyle: { color },
        areaStyle: { color, opacity: 0.12 },
        emphasis: { focus: 'series' },
      },
    ],
  }
}

export function validPlotCount(points: TelemetryHistoryPoint[]): number {
  return points.reduce((count, point) => (chartValue(point) === null ? count : count + 1), 0)
}
