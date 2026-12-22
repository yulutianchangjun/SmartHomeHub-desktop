<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import * as echarts from 'echarts'
import type { TelemetryHistory } from '@/types/contracts'
import { buildHistoryOption, historyToPlotPoints, downsamplePlotPoints } from '@/utils/chart'
import { metricLabel } from '@/utils/format'
import { useAppearanceStore } from '@/stores/appearance'

type ChartInstance = ReturnType<typeof echarts.init>

const props = withDefaults(
  defineProps<{
    history: TelemetryHistory | null
    height?: number
    limit?: number
  }>(),
  { height: 300, limit: 800 },
)

const appearance = useAppearanceStore()
const container = ref<HTMLDivElement | null>(null)
let chart: ChartInstance | null = null
let observer: ResizeObserver | null = null

function render() {
  if (!chart) return
  if (!props.history) {
    chart.clear()
    return
  }
  chart.setOption(buildHistoryOption(props.history, appearance.isDark, props.limit), { notMerge: true })
}

onMounted(() => {
  if (!container.value) return
  chart = echarts.init(container.value, undefined, { renderer: 'canvas' })
  observer = new ResizeObserver(() => chart?.resize())
  observer.observe(container.value)
  render()
})

watch(
  () => [props.history, props.limit, appearance.isDark] as const,
  () => render(),
)

onBeforeUnmount(() => {
  observer?.disconnect()
  observer = null
  chart?.dispose()
  chart = null
})
</script>

<template>
  <div
    ref="container"
    class="telemetry-chart"
    :style="{ height: `${height}px` }"
    role="img"
    :aria-label="history ? `${metricLabel(history.metric)}历史曲线，共 ${downsamplePlotPoints(historyToPlotPoints(history), limit).length} 个展示点` : '历史曲线'"
  />
</template>

<style scoped>
.telemetry-chart {
  width: 100%;
  min-width: 0;
}
</style>
