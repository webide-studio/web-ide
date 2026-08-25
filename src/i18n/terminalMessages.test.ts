import { describe, expect, it } from 'vitest'
import { terminalText } from './terminalMessages'

describe('terminal messages', () => {
  it('interpolates English terminal messages', () => {
    expect(terminalText('en', 'opened', { path: 'src/App.tsx' })).toBe('Opened src/App.tsx')
    expect(terminalText('en', 'redirected', { operator: '>>', path: 'log.txt' })).toBe('>> wrote log.txt')
  })

  it('switches to Chinese for Chinese locales and keeps command values intact', () => {
    expect(terminalText('zh-CN', 'noFile', { program: 'cat', path: 'src/App.tsx' })).toContain('没有该文件')
    expect(terminalText('zh-TW', 'usage', { program: 'mkdir', usage: 'mkdir <directory>' })).toContain(
      'mkdir <directory>',
    )
  })

  it('falls back to English for unsupported locales', () => {
    expect(terminalText('fr', 'emptyPipeline')).toBe('pipeline: empty command stage')
  })
})
