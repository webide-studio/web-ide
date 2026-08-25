import { describe, expect, it } from 'vitest'
import { capLogTail, findMarkerLine, stripAnsiEscapes } from './logText'

describe('stripAnsiEscapes', () => {
  it('removes color and cursor control sequences', () => {
    expect(stripAnsiEscapes('\u001b[31merror\u001b[0m plain')).toBe('error plain')
    expect(stripAnsiEscapes('a\u001b[1;34mb\u001b[Kc')).toBe('abc')
  })

  it('drops carriage returns used by progress spinners', () => {
    expect(stripAnsiEscapes('10%\r50%\r100%\ndone')).toBe('10%50%100%\ndone')
  })

  it('keeps ordinary text untouched', () => {
    expect(stripAnsiEscapes('##[error]Process completed with exit code 1.')).toBe(
      '##[error]Process completed with exit code 1.',
    )
  })
})

describe('capLogTail', () => {
  it('returns the input unchanged when short enough', () => {
    expect(capLogTail('abc', 5)).toEqual({ text: 'abc', truncated: false })
  })

  it('keeps only the tail and reports truncation', () => {
    expect(capLogTail('abcdef', 3)).toEqual({ text: 'def', truncated: true })
  })
})

describe('findMarkerLine', () => {
  const log = 'step one ok\n##[error]build failed at src/app.ts:12\nafter\n'

  it('locates the full line containing the first marker', () => {
    expect(findMarkerLine(log, '##[error]')).toEqual({ start: 12, end: 50 })
    expect(log.slice(12, 50)).toBe('##[error]build failed at src/app.ts:12')
  })

  it('handles a marker on the last line without trailing newline', () => {
    expect(findMarkerLine('ok\n##[error]boom', '##[error]')).toEqual({ start: 3, end: 16 })
  })

  it('returns null when the marker is absent', () => {
    expect(findMarkerLine(log, '##[warning]')).toBeNull()
  })
})
