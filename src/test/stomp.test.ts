import { describe, expect, it } from 'vitest'
import {
  StompFrameParser,
  decodeFrame,
  encodeFrame,
  escapeHeader,
  header,
  unescapeHeader,
} from '@/services/stomp'

describe('STOMP header escaping', () => {
  it('round-trips the reserved characters', () => {
    const raw = 'a:b\\c\nd\re'
    expect(escapeHeader(raw)).toBe('a\\cb\\\\c\\nd\\re')
    expect(unescapeHeader(escapeHeader(raw))).toBe(raw)
  })
})

describe('STOMP frame codec', () => {
  it('encodes and decodes a CONNECT frame', () => {
    const encoded = encodeFrame('CONNECT', {
      'accept-version': '1.2',
      'heart-beat': '0,0',
      'x-empty': undefined,
    })
    expect(encoded.endsWith('\u0000')).toBe(true)

    const decoded = decodeFrame(encoded.slice(0, -1))
    expect(decoded.command).toBe('CONNECT')
    expect(decoded.headers['accept-version']).toBe('1.2')
    expect(decoded.headers['heart-beat']).toBe('0,0')
    expect(decoded.headers['x-empty']).toBeUndefined()
    expect(decoded.body).toBe('')
  })

  it('accepts CRLF and looks up headers case-insensitively', () => {
    const decoded = decodeFrame('MESSAGE\r\nDestination:/topic/events\r\n\r\n{"a":1}')
    expect(decoded.command).toBe('MESSAGE')
    expect(header(decoded, 'destination')).toBe('/topic/events')
    expect(decoded.body).toBe('{"a":1}')
  })

  it('rejects malformed frames', () => {
    expect(() => decodeFrame('')).toThrow()
    expect(() => decodeFrame('MESSAGE\nno-colon\n\n')).toThrow()
    expect(() => decodeFrame('MESSAGE\nnot-terminated')).toThrow()
  })
})

describe('STOMP streaming parser', () => {
  it('handles a frame split across chunks and coalesced frames', () => {
    const parser = new StompFrameParser()
    expect(parser.addChunk('MESSAGE\nsub:11\n\nhel')).toEqual([])
    expect(parser.pending).toBe('MESSAGE\nsub:11\n\nhel')

    const frames = parser.addChunk('lo\u0000\n\u0000MESSAGE\nsub:12\n\nsecond\u0000')
    expect(frames).toHaveLength(2)
    expect(frames[0].headers.sub).toBe('11')
    expect(frames[0].body).toBe('hello')
    expect(frames[1].body).toBe('second')
    expect(parser.pending).toBe('')
  })

  it('ignores heartbeats and leaves an incomplete frame buffered', () => {
    const parser = new StompFrameParser()
    expect(parser.addChunk('\n\r\n')).toEqual([])
    parser.addChunk('CONNECTED\nversion:1.2\n\n')
    expect(parser.pending).toContain('CONNECTED')
    expect(parser.addChunk('\u0000')).toHaveLength(1)
  })
})
