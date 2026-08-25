import { describe, expect, it } from 'vitest'
import type { WorkspaceFile } from '../types/workspace'
import { buildWorkspacePreview } from './workspacePreview'

const file = (path: string, content: string): WorkspaceFile => ({
  id: path,
  name: path.split('/').at(-1) ?? path,
  path,
  type: path.endsWith('.html') ? 'html' : path.endsWith('.css') ? 'css' : 'tsx',
  content,
})

describe('workspace preview builder', () => {
  it('builds an isolated HTML document with linked and unlinked workspace styles and scripts', () => {
    const preview = buildWorkspacePreview([
      file(
        'index.html',
        '<!doctype html><html><head><link rel="stylesheet" href="styles/site.css"></head><body><main>Ready</main><script src="scripts/app.js"></script></body></html>',
      ),
      file('styles/site.css', '.ready { color: green; }'),
      file('styles/extra.css', 'body { margin: 0; }'),
      file('scripts/app.js', 'console.log("ready")'),
    ])
    expect(preview.diagnostics).toEqual([])
    expect(preview.document).toContain('.ready { color: green; }')
    expect(preview.document).toContain('body { margin: 0; }')
    expect(preview.document).toContain('console.log("ready")')
    expect(preview.document).toContain('orbit-preview')
    expect(preview.document).not.toContain('src="scripts/app.js"')
  })

  it('reports missing entry and unresolved or build-required resources', () => {
    expect(buildWorkspacePreview([file('src/App.tsx', 'export default null')]).diagnostics).toEqual([
      { level: 'warning', code: 'noHtml' },
    ])
    const preview = buildWorkspacePreview([
      file(
        'index.html',
        '<link rel="stylesheet" href="missing.css"><script src="src/main.tsx"></script><script src="missing.js"></script>',
      ),
      file('src/main.tsx', 'export default null'),
    ])
    expect(preview.diagnostics).toEqual([
      { level: 'warning', code: 'missingStylesheet', value: 'missing.css' },
      { level: 'warning', code: 'buildRequired', value: 'src/main.tsx' },
      { level: 'warning', code: 'missingScript', value: 'missing.js' },
    ])
    expect(preview.document).not.toContain('src="src/main.tsx"')
    expect(preview.document).not.toContain('src="missing.js"')
  })

  it('keeps HTTPS CDN resources only when the user enables network access', () => {
    const files = [
      file(
        'index.html',
        '<link rel="stylesheet" href="https://cdn.example.com/theme.css"><script src="https://cdn.example.com/library.js"></script>',
      ),
    ]
    const offline = buildWorkspacePreview(files)
    expect(offline.diagnostics.map((diagnostic) => diagnostic.code)).toEqual(['missingStylesheet', 'missingScript'])
    expect(offline.document).not.toContain('library.js')
    const online = buildWorkspacePreview(files, { allowNetwork: true })
    expect(online.diagnostics).toEqual([])
    expect(online.document).toContain('https://cdn.example.com/theme.css')
    expect(online.document).toContain('https://cdn.example.com/library.js')
    expect(online.document).toContain('connect-src https:')
  })

  it('injects the worker-built runtime bundle and returns compiler diagnostics', () => {
    const files = [
      file('index.html', '<main id="root"></main><script src="src/main.tsx"></script>'),
      file('src/main.tsx', 'export default null'),
    ]
    const preview = buildWorkspacePreview(files, {
      runtime: {
        entryPath: 'src/main.tsx',
        javascript: 'window.__runtime = true',
        css: '#root { color: purple; }',
        diagnostics: [],
      },
    })
    expect(preview.diagnostics).toEqual([])
    expect(preview.document).toContain('window.__runtime = true')
    expect(preview.document).toContain('#root { color: purple; }')
    expect(preview.document).not.toContain('Build step required')

    const failed = buildWorkspacePreview(files, {
      runtime: { entryPath: 'src/main.tsx', diagnostics: ['src/main.tsx:3:1 Expected expression'] },
    })
    expect(failed.diagnostics).toContainEqual({
      level: 'error',
      code: 'runtimeError',
      value: 'src/main.tsx:3:1 Expected expression',
    })
  })

  it('creates a runtime-only preview when no HTML entry exists', () => {
    const preview = buildWorkspacePreview([file('src/main.tsx', '')], {
      runtime: { entryPath: 'src/main.tsx', javascript: 'document.querySelector("#root")', diagnostics: [] },
    })
    expect(preview.diagnostics).toEqual([])
    expect(preview.document).toContain('id="root"')
  })

  it('inlines binary assets referenced by markup and stylesheets', () => {
    const asset: WorkspaceFile = {
      id: 'logo',
      name: 'logo.png',
      path: 'assets/logo.png',
      type: 'asset',
      encoding: 'base64',
      mimeType: 'image/png',
      content: 'AAEC/w==',
    }
    const preview = buildWorkspacePreview([
      file('index.html', '<img src="assets/logo.png"><link rel="stylesheet" href="styles.css">'),
      file('styles.css', '.logo { background: url("assets/logo.png"); }'),
      asset,
    ])
    expect(preview.diagnostics).toEqual([])
    expect(preview.document).toContain('data:image/png;base64,AAEC/w==')
  })

  it('uses a selected HTML entry and includes the inspect bridge', () => {
    const preview = buildWorkspacePreview(
      [file('index.html', '<main>Default</main>'), file('pages/demo.html', '<main>Demo entry</main>')],
      { htmlEntryPath: 'pages/demo.html' },
    )
    expect(preview.document).toContain('Demo entry')
    expect(preview.document).not.toContain('<main>Default</main>')
    expect(preview.document).toContain('orbit-preview-control')
    expect(preview.document).toContain('data-orbit-inspected')
  })
})
