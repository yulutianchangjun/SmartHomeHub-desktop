import { describe, expect, it } from 'vitest'
import {
  ACTION_OPTIONS,
  actionKeyOf,
  actionToRow,
  defaultActionValue,
  describeAutomationAction,
  describeRuleCondition,
  hexToRgb,
  isActionKey,
  newActionRow,
  operatorOptions,
  operatorSymbol,
  rgbToHex,
  rowToAction,
  type ActionKey,
} from '@/utils/automation'

describe('colour conversion helpers', () => {
  it('round-trips a six-digit colour with or without a hash', () => {
    expect(hexToRgb('#ffd166')).toEqual({ r: 255, g: 209, b: 102 })
    expect(hexToRgb('00ff10')).toEqual({ r: 0, g: 255, b: 16 })
    expect(rgbToHex(255, 209, 102)).toBe('#ffd166')
  })

  it('rejects invalid colour text and clamps numeric channels', () => {
    expect(hexToRgb('#12345')).toBeNull()
    expect(hexToRgb('not-a-colour')).toBeNull()
    expect(rgbToHex(-20, 999, 12.6)).toBe('#00ff0d')
  })
})

describe('rule action row conversion', () => {
  it('offers exactly the six automation whitelist actions', () => {
    expect(ACTION_OPTIONS.map((option) => option.key)).toEqual([
      'fan.setPower',
      'ambient_light.setPower',
      'ambient_light.setBrightness',
      'ambient_light.setColor',
      'buzzer.setPower',
      'display.setPower',
    ])
    expect(isActionKey('device.setMode')).toBe(false)
  })

  it('creates sensible defaults for each kind of value', () => {
    expect(defaultActionValue('fan.setPower')).toBe(true)
    expect(defaultActionValue('ambient_light.setBrightness')).toBe(60)
    expect(defaultActionValue('ambient_light.setColor')).toBe('#ffd166')
    expect(newActionRow('display.setPower')).toEqual({ key: 'display.setPower', value: true })
  })

  it('rounds brightness and converts hex back to an RGB object', () => {
    const brightness = rowToAction({ key: 'ambient_light.setBrightness', value: 72.6 })
    expect(brightness).toEqual({
      component: 'ambient_light',
      action: 'setBrightness',
      params: { value: 73 },
    })
    const colour = rowToAction({ key: 'ambient_light.setColor', value: '#00ff10' })
    expect(colour).toEqual({
      component: 'ambient_light',
      action: 'setColor',
      params: { value: { r: 0, g: 255, b: 16 } },
    })
    expect(rowToAction({ key: 'ambient_light.setColor', value: 'bad' })).toBeNull()
    expect(rowToAction({ key: 'ambient_light.setBrightness', value: 'nope' })).toBeNull()
  })

  it('normalises booleans and maps API colours to editable hex rows', () => {
    expect(rowToAction({ key: 'fan.setPower', value: 0 })).toEqual({
      component: 'fan',
      action: 'setPower',
      params: { value: false },
    })
    expect(
      actionToRow({
        component: 'ambient_light',
        action: 'setColor',
        params: { value: { r: 1, g: 2, b: 3 } },
      }),
    ).toEqual({ key: 'ambient_light.setColor', value: '#010203' })
    expect(
      actionToRow({
        component: 'ambient_light',
        action: 'setBrightness',
        params: { value: '80' },
      }),
    ).toEqual({ key: 'ambient_light.setBrightness', value: 80 })
    expect(actionToRow({ component: 'device', action: 'setMode', params: { value: 'manual' } })).toBeNull()
  })

  it('builds the dotted action key and describes actions', () => {
    expect(actionKeyOf({ component: 'fan', action: 'setPower' })).toBe('fan.setPower')
    expect(describeAutomationAction({ component: 'fan', action: 'setPower', params: { value: true } })).toBe(
      '打开风扇',
    )
    expect(describeAutomationAction({ component: 'fan', action: 'setPower', params: { value: false } })).toBe(
      '关闭风扇',
    )
    expect(
      describeAutomationAction({
        component: 'ambient_light',
        action: 'setBrightness',
        params: { value: 65 },
      }),
    ).toBe('亮度 65%')
    expect(
      describeAutomationAction({
        component: 'ambient_light',
        action: 'setColor',
        params: { value: { r: 255, g: 0, b: 16 } },
      }),
    ).toBe('灯光颜色 #FF0010')
  })
})

describe('condition helpers', () => {
  it('maps all six operators to readable symbols', () => {
    for (const operator of ['gt', 'gte', 'lt', 'lte', 'eq', 'ne']) expect(operatorSymbol(operator)).not.toBe('')
    expect(operatorSymbol('gt')).toBe('>')
    expect(operatorSymbol('gte')).toBe('≥')
    expect(operatorSymbol('custom')).toBe('custom')
  })

  it('restricts presence to equality/inequality and offers six numeric operators', () => {
    expect(operatorOptions('presence').map((option) => option.value)).toEqual(['eq', 'ne'])
    expect(operatorOptions('temperature')).toHaveLength(6)
  })

  it('describes numeric hysteresis and presence conditions', () => {
    const hot = describeRuleCondition(
      { metric: 'temperature' },
      { operator: 'gt', value: 30, hysteresis: 2 },
    )
    expect(hot).toContain('温度')
    expect(hot).toContain('>')
    expect(hot).toContain('30')
    expect(hot).toContain('回差 2')

    const noHysteresis = describeRuleCondition(
      { metric: 'humidity' },
      { operator: 'lt', value: 40, hysteresis: 0 },
    )
    expect(noHysteresis).not.toContain('回差')

    const presence = describeRuleCondition(
      { metric: 'presence' },
      { operator: 'eq', value: true, hysteresis: null },
    )
    expect(presence).toContain('有人')
  })

  it('guards the action keys accepted by the editor', () => {
    const keys: string[] = ['fan.setPower', 'device.setMode']
    expect(keys.filter(isActionKey)).toEqual(['fan.setPower'])
    const key: ActionKey = 'buzzer.setPower'
    expect(defaultActionValue(key)).toBe(true)
  })
})
