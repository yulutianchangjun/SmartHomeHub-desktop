/// Minimal STOMP 1.2 codec. The server only accepts CONNECT and SUBSCRIBE,
/// so this module stays side-effect-free and fully testable.

export interface StompFrame {
  command: string
  headers: Record<string, string>
  body: string
}

export function escapeHeader(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/\r/g, '\\r')
    .replace(/\n/g, '\\n')
    .replace(/:/g, '\\c')
}

export function unescapeHeader(value: string): string {
  let out = ''
  for (let i = 0; i < value.length; i++) {
    const ch = value[i]
    if (ch !== '\\' || i + 1 >= value.length) {
      out += ch
      continue
    }
    const next = value[++i]
    if (next === 'n') out += '\n'
    else if (next === 'r') out += '\r'
    else if (next === 'c') out += ':'
    else if (next === '\\') out += '\\'
    else out += '\\' + next
  }
  return out
}

export function encodeFrame(
  command: string,
  headers: Record<string, string | null | undefined> = {},
  body = '',
): string {
  let out = `${command}\n`
  for (const [key, value] of Object.entries(headers)) {
    if (value === null || value === undefined) continue
    out += `${escapeHeader(key)}:${escapeHeader(value)}\n`
  }
  return `${out}\n${body}\u0000`
}

export function decodeFrame(raw: string): StompFrame {
  const normalised = raw.replace(/\r\n/g, '\n')
  const firstBreak = normalised.indexOf('\n')
  if (firstBreak <= 0) throw new Error('STOMP frame has no command line')
  const command = normalised.slice(0, firstBreak).trim()
  let cursor = firstBreak + 1
  const headers: Record<string, string> = {}
  for (;;) {
    const next = normalised.indexOf('\n', cursor)
    if (next < 0) throw new Error('STOMP frame has no header terminator')
    const line = normalised.slice(cursor, next)
    cursor = next + 1
    if (line === '') break
    const separator = line.indexOf(':')
    if (separator <= 0) throw new Error('STOMP header line has no colon')
    const key = unescapeHeader(line.slice(0, separator))
    const value = unescapeHeader(line.slice(separator + 1))
    if (!(key in headers)) headers[key] = value
  }
  return { command, headers, body: normalised.slice(cursor) }
}

export class StompFrameParser {
  private buffer = ''

  addChunk(chunk: string): StompFrame[] {
    this.buffer += chunk
    const frames: StompFrame[] = []
    for (;;) {
      // Bare LF/CRLF between frames is a heart-beat, not a frame.
      for (;;) {
        if (this.buffer.startsWith('\r\n')) this.buffer = this.buffer.slice(2)
        else if (this.buffer.startsWith('\n')) this.buffer = this.buffer.slice(1)
        else break
      }
      const terminator = this.buffer.indexOf('\u0000')
      if (terminator < 0) break
      const raw = this.buffer.slice(0, terminator)
      this.buffer = this.buffer.slice(terminator + 1)
      if (!raw.trim()) continue
      frames.push(decodeFrame(raw))
    }
    return frames
  }

  get pending(): string {
    return this.buffer
  }
}

export function header(frame: StompFrame, name: string): string | undefined {
  const lower = name.toLowerCase()
  for (const [key, value] of Object.entries(frame.headers)) {
    if (key.toLowerCase() === lower) return value
  }
  return undefined
}
