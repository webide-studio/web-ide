import { describe, expect, it } from 'vitest'
import { formatRelativeTime } from './formatRelativeTime'

const now = Date.parse('2026-08-25T12:00:00Z')

describe('formatRelativeTime', () => {
  it('formats minutes ago in English', () => {
    expect(formatRelativeTime('2026-08-25T11:55:00Z', now, 'en')).toBe('5 minutes ago')
  })

  it('formats hours, days and future instants', () => {
    expect(formatRelativeTime('2026-08-25T10:00:00Z', now, 'en')).toBe('2 hours ago')
    expect(formatRelativeTime('2026-08-20T12:00:00Z', now, 'en')).toBe('5 days ago')
    expect(formatRelativeTime('2026-08-25T12:01:00Z', now, 'en')).toBe('in 1 minute')
  })

  it('localizes for Chinese', () => {
    expect(formatRelativeTime('2026-08-25T11:55:00Z', now, 'zh-CN')).toBe('5分钟前')
  })

  it('returns an empty string for invalid input', () => {
    expect(formatRelativeTime('not-a-date', now, 'en')).toBe('')
  })
})
