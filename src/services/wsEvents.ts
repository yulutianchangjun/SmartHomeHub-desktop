import {
  parseWsEvent,
  telemetryPushFromEvent,
  statePushFromEvent,
  availabilityPushFromEvent,
  type WsEvent,
} from '@/types/contracts'

export const SUPPORTED_EVENT_TYPES = new Set([
  'device.state',
  'device.availability',
  'command.status',
  'telemetry.reading',
  'device.event',
  'automation.log',
  'config.status',
])

export function parseStompMessage(body: string): WsEvent | null {
  try {
    const decoded: unknown = JSON.parse(body)
    const event = parseWsEvent(decoded)
    if (!event.eventId) return null
    return event
  } catch {
    return null
  }
}

export function isSupportedSchema(version: string): boolean {
  return version.startsWith('1.')
}

export { telemetryPushFromEvent, statePushFromEvent, availabilityPushFromEvent }

/** Recovery backoff from the shared contract: 1,2,4,8,16,30s ±20%. */
export function nextBackoff(failedAttempt: number, random: () => number = Math.random): number {
  const schedule = [1, 2, 4, 8, 16, 30]
  const index = Math.min(Math.max(failedAttempt - 1, 0), schedule.length - 1)
  const factor = 0.8 + random() * 0.4
  return Math.round(schedule[index] * 1000 * factor)
}
