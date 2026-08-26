import type { WorkspaceFile } from '../types/workspace'

export const starterFiles: WorkspaceFile[] = [
  {
    id: 'app',
    name: 'App.tsx',
    path: 'src/App.tsx',
    type: 'tsx',
    content: `import { useState } from 'react'\nimport './styles.css'\n\nexport default function App() {\n  const [ready, setReady] = useState(true)\n\n  return (\n    <main className="hero">\n      <span>WEB IDE / 01</span>\n      <h1>Build without breaking your flow.</h1>\n      <p>Everything you need, in one thoughtful workspace.</p>\n      <button onClick={() => setReady(!ready)}>\n        {ready ? 'Ship it' : 'Keep building'}\n      </button>\n    </main>\n  )\n}`,
  },
  {
    id: 'main',
    name: 'main.tsx',
    path: 'src/main.tsx',
    type: 'tsx',
    content: `import { StrictMode } from 'react'\nimport { createRoot } from 'react-dom/client'\nimport App from './App'\n\ncreateRoot(document.getElementById('root')!).render(\n  <StrictMode>\n    <App />\n  </StrictMode>,\n)`,
  },
  {
    id: 'style',
    name: 'styles.css',
    path: 'src/styles.css',
    type: 'css',
    content: `:root { color: #f5f6ff; background: #0b1020; }\n\n.hero {\n  min-height: 100vh;\n  display: grid;\n  place-content: center;\n  padding: 3rem;\n}\n\nh1 {\n  font-size: clamp(3rem, 8vw, 6rem);\n  letter-spacing: -0.07em;\n  max-width: 11ch;\n}`,
  },
  {
    id: 'html',
    name: 'index.html',
    path: 'index.html',
    type: 'html',
    content: `<!doctype html>\n<html lang="en">\n  <head>\n    <meta charset="UTF-8" />\n    <meta name="viewport" content="width=device-width, initial-scale=1.0" />\n    <title>Web IDE Studio</title>\n  </head>\n  <body>\n    <div id="root"></div>\n    <script type="module" src="/src/main.tsx"></script>\n  </body>\n</html>`,
  },
  {
    id: 'json',
    name: 'package.json',
    path: 'package.json',
    type: 'json',
    content: `{\n  "name": "web-ide-studio",\n  "private": true,\n  "scripts": { "dev": "vite", "build": "vite build" },\n  "dependencies": { "react": "^19.0.0", "react-dom": "^19.0.0" }\n}`,
  },
]
