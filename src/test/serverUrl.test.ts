import { describe, expect, it } from 'vitest'
import { apiBaseFor, normalizeServerUrl, wsUrlFor } from '@/services/serverUrl'

describe('server URL normalisation', () => {
  it('adds a missing scheme and drops trailing slashes', () => {
    expect(normalizeServerUrl('192.168.1.8:8080/')).toBe('http://192.168.1.8:8080')
    expect(normalizeServerUrl('  demo.example.com  ')).toBe('http://demo.example.com')
  })

  it('accepts https and removes one /api/v1 suffix', () => {
    expect(normalizeServerUrl('https://demo.example.com/api/v1/')).toBe('https://demo.example.com')
    expect(apiBaseFor('https://demo.example.com/api/v1')).toBe('https://demo.example.com/api/v1')
  })

  it('keeps a deployment sub-path and builds both endpoints from it', () => {
    expect(apiBaseFor('https://demo.example.com/smart-env')).toBe(
      'https://demo.example.com/smart-env/api/v1',
    )
    expect(wsUrlFor('https://demo.example.com/smart-env/api/v1')).toBe(
      'https://demo.example.com/smart-env/ws/v1',
    )
    expect(wsUrlFor('http://localhost:8080')).toBe('http://localhost:8080/ws/v1')
  })

  it('rejects empty input, credentials and query/fragment data', () => {
    expect(() => normalizeServerUrl('   ')).toThrow()
    expect(() => normalizeServerUrl('ftp://demo.example.com')).toThrow()
    expect(() => normalizeServerUrl('http://user:secret@demo.example.com')).toThrow()
    expect(() => normalizeServerUrl('http://demo.example.com/?token=abc')).toThrow()
    expect(() => normalizeServerUrl('http://demo.example.com/#top')).toThrow()
  })
})
