import { beforeEach, describe, expect, it } from 'vitest'
import { loadAppMode, saveAppMode } from './appMode'

describe('application mode preference', () => {
  beforeEach(() => localStorage.clear())

  it('defaults safely to IDE mode and persists SOLO mode', () => {
    expect(loadAppMode()).toBe('ide')
    saveAppMode('solo')
    expect(loadAppMode()).toBe('solo')
  })
})
