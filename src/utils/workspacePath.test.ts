import { describe, expect, it } from 'vitest'
import { fileTypeFromPath, normalizeWorkspacePath, parentPath } from './workspacePath'

describe('workspace paths', () => {
  it('normalizes safe relative paths and Windows separators', () => {
    expect(normalizeWorkspacePath('  src\\components\\Button.tsx  ')).toBe('src/components/Button.tsx')
    expect(normalizeWorkspacePath('/src/App.tsx/')).toBe('src/App.tsx')
  })

  it.each(['', '  ', '.', '..', 'src/../App.tsx', 'src//App.tsx'])('rejects unsafe path %j', (path) => {
    expect(normalizeWorkspacePath(path)).toBeNull()
  })

  it.each([
    ['src/App.tsx', 'tsx'],
    ['theme.CSS', 'css'],
    ['index.htm', 'html'],
    ['package.json', 'json'],
    ['README', 'json'],
  ] as const)('infers %s as %s', (path, type) => {
    expect(fileTypeFromPath(path)).toBe(type)
  })

  it('finds parent paths without changing root files', () => {
    expect(parentPath('src/components/Button.tsx')).toBe('src/components')
    expect(parentPath('package.json')).toBe('')
  })
})
