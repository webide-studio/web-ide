import { describe, expect, it } from 'vitest'
import { formatWorkspaceFile } from './formatWorkspaceFile'

describe('workspace formatting', () => {
  it('formats supported documents with Prettier loaded on demand', async () => {
    await expect(
      formatWorkspaceFile('package.json', '{"name":"web-ide","scripts":{"test":"vitest"}}'),
    ).resolves.toEqual({
      ok: true,
      content: '{ "name": "web-ide", "scripts": { "test": "vitest" } }\n',
    })
  })

  it('reports unsupported paths and invalid source safely', async () => {
    await expect(formatWorkspaceFile('notes.txt', 'plain text')).resolves.toEqual({ ok: false, reason: 'unsupported' })
    await expect(formatWorkspaceFile('package.json', '{')).resolves.toEqual({ ok: false, reason: 'failed' })
  })

  it.each([
    ['src/App.tsx', 'const App=()=> <main>Ready</main>'],
    ['scripts/app.js', 'const ready={value:true}'],
    ['styles/site.css', 'body{color:red}'],
    ['index.html', '<main><h1>Ready</h1></main>'],
    ['README.md', '# Ready\n\nText'],
    ['config.yml', 'ready: true'],
  ])('loads the required formatter for %s', async (path, content) => {
    await expect(formatWorkspaceFile(path, content)).resolves.toMatchObject({ ok: true })
  })
})
