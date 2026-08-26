import * as esbuild from 'esbuild-wasm'
import wasmUrl from 'esbuild-wasm/esbuild.wasm?url'
import type { WorkspaceFile } from '../types/workspace'
import type { RuntimeBuildResult, RuntimeRpc } from '../types/runtimeRpc'
import { serveRpc } from './rpc'
import { assetDataUrl, isBinaryAsset } from '../utils/workspaceAsset'

let initialized: Promise<void> | null = null

const reactInternalRuntime = `
let root = null;
export const Fragment = Symbol.for('ide.fragment');
// Starter projects are wrapped in <StrictMode>.  It has no visual effect in the
// lightweight in-browser renderer, but it must behave like React's transparent
// wrapper so that the runtime bundle can resolve the named import.
export const StrictMode = ({ children }) => children ?? null;
export const jsx = (type, props, key) => ({ type, props: { ...(props || {}), ...(key === undefined ? {} : { key }) } });
export const jsxs = jsx;
export const jsxDEV = jsx;
const renderNode = (value) => {
  if (value == null || value === false || value === true) return document.createTextNode('');
  if (Array.isArray(value)) { const fragment = document.createDocumentFragment(); value.forEach((item) => fragment.append(renderNode(item))); return fragment; }
  if (typeof value === 'string' || typeof value === 'number') return document.createTextNode(String(value));
  if (value.type === Fragment) return renderNode(value.props.children);
  if (typeof value.type === 'function') return renderNode(value.type(value.props));
  const element = document.createElement(value.type);
  Object.entries(value.props || {}).forEach(([name, prop]) => {
    if (name === 'children' || name === 'key' || prop == null || prop === false) return;
    if (name === 'className') { element.setAttribute('class', String(prop)); return; }
    if (name === 'style' && typeof prop === 'object') { Object.assign(element.style, prop); return; }
    if (name.startsWith('on') && typeof prop === 'function') { element.addEventListener(name.slice(2).toLowerCase(), prop); return; }
    if (name === 'dangerouslySetInnerHTML' && typeof prop === 'object' && '__html' in prop) { element.innerHTML = prop.__html; return; }
    if (prop === true) element.setAttribute(name, ''); else element.setAttribute(name, String(prop));
  });
  element.append(renderNode(value.props && value.props.children));
  return element;
};
const sameDependencies = (left, right) => Array.isArray(left) && Array.isArray(right) && left.length === right.length && left.every((value, index) => Object.is(value, right[index]));
const rerender = () => { if (!root) return; root.cursor = 0; root.container.replaceChildren(renderNode(root.element)); root.effects.splice(0).forEach((effect) => queueMicrotask(effect)); };
export const useState = (initial) => { if (!root) throw new Error('Hooks can only run in a component'); const index = root.cursor++; if (!(index in root.hooks)) root.hooks[index] = typeof initial === 'function' ? initial() : initial; return [root.hooks[index], (next) => { root.hooks[index] = typeof next === 'function' ? next(root.hooks[index]) : next; rerender(); }]; };
export const useEffect = (effect, dependencies) => { if (!root) throw new Error('Hooks can only run in a component'); const index = root.cursor++; const previous = root.hooks[index]; if (!previous || !Array.isArray(dependencies) || !sameDependencies(previous.dependencies, dependencies)) root.effects.push(() => { if (typeof previous?.cleanup === 'function') previous.cleanup(); const cleanup = effect(); root.hooks[index] = { dependencies, cleanup }; }); };
export const useMemo = (factory, dependencies) => { if (!root) return factory(); const index = root.cursor++; const previous = root.hooks[index]; if (previous && Array.isArray(dependencies) && sameDependencies(previous.dependencies, dependencies)) return previous.value; const value = factory(); root.hooks[index] = { dependencies, value }; return value; };
export const useCallback = (callback, dependencies) => useMemo(() => callback, dependencies);
export const createElement = (type, props, ...children) => jsx(type, { ...(props || {}), ...(children.length ? { children: children.length === 1 ? children[0] : children } : {}) });
const React = { Fragment, StrictMode, createElement, useState, useEffect, useMemo, useCallback };
export default React;
export const __ideRender = (container, element) => { if (!root || root.container !== container) root = { container, element, hooks: [], effects: [], cursor: 0 }; else root.element = element; rerender(); };
`

const reactRuntime = `
export { Fragment, StrictMode, jsx, jsxs, jsxDEV, createElement, useState, useEffect, useMemo, useCallback } from 'ide:react-internal';
export { default } from 'ide:react-internal';
`

const reactDomRuntime = `
import { __ideRender } from 'ide:react-internal';
export const createRoot = (container) => ({ render: (element) => __ideRender(container, element) });
`

function normalizePath(path: string) {
  const parts: string[] = []
  for (const part of path.replaceAll('\\', '/').split('/')) {
    if (!part || part === '.') continue
    if (part === '..') parts.pop()
    else parts.push(part)
  }
  return parts.join('/')
}

function parent(path: string) {
  return path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : ''
}
function candidates(path: string) {
  return [
    path,
    ...['.ts', '.tsx', '.js', '.jsx', '.json', '.css'].map((extension) => `${path}${extension}`),
    ...['index.ts', 'index.tsx', 'index.js', 'index.jsx'].map((name) => `${path}/${name}`),
  ]
}
function findEntry(files: WorkspaceFile[], htmlEntryPath?: string) {
  const html =
    (htmlEntryPath ? files.find((file) => file.path === htmlEntryPath) : undefined) ??
    files.find((file) => file.path === 'index.html')
  const source = html?.content.match(/<script[^>]+src=["']([^"']+)["'][^>]*>/i)?.[1]
  const normalized = source ? normalizePath(source) : ''
  if (normalized && files.some((file) => file.path === normalized)) return normalized
  return (
    files.find((file) => /(^|\/)(main|index)\.(tsx|ts|jsx|js)$/i.test(file.path))?.path ??
    files.find((file) => /\.(tsx|ts|jsx|js)$/i.test(file.path))?.path
  )
}

async function ensureEsbuild() {
  initialized ??= esbuild.initialize({ wasmURL: wasmUrl, worker: false })
  await initialized
}

async function build(files: WorkspaceFile[], htmlEntryPath?: string): Promise<RuntimeBuildResult> {
  const entryPath = findEntry(files, htmlEntryPath)
  if (!entryPath) return { diagnostics: [] }
  const filesByPath = new Map(files.map((file) => [file.path, file]))
  await ensureEsbuild()
  try {
    const result = await esbuild.build({
      stdin: { contents: `import ${JSON.stringify(`/${entryPath}`)}`, sourcefile: 'ide-entry.ts', resolveDir: '/' },
      bundle: true,
      write: false,
      outfile: 'ide-runtime.js',
      format: 'iife',
      platform: 'browser',
      target: ['es2020'],
      jsx: 'automatic',
      jsxImportSource: 'react',
      plugins: [
        {
          name: 'workspace-files',
          setup(plugin) {
            plugin.onResolve({ filter: /.*/ }, (args) => {
              if (args.path === 'ide:react-internal') return { path: 'react-internal', namespace: 'ide-runtime' }
              if (args.path === 'react') return { path: 'react', namespace: 'ide-runtime' }
              if (args.path === 'react-dom/client') return { path: 'react-dom-client', namespace: 'ide-runtime' }
              if (args.path === 'react/jsx-runtime' || args.path === 'react/jsx-dev-runtime')
                return { path: 'react', namespace: 'ide-runtime' }
              if (!args.path.startsWith('.') && !args.path.startsWith('/'))
                return { errors: [{ text: `Unsupported package import: ${args.path}` }] }
              const request = args.path.startsWith('/')
                ? normalizePath(args.path)
                : normalizePath(`${parent(args.importer)}/${args.path}`)
              const resolved = candidates(request).find((path) => filesByPath.has(path))
              const file = resolved ? filesByPath.get(resolved) : undefined
              return resolved
                ? { path: resolved, namespace: isBinaryAsset(file!) ? 'asset' : 'workspace' }
                : { errors: [{ text: `Workspace module not found: ${args.path}` }] }
            })
            plugin.onLoad({ filter: /.*/, namespace: 'ide-runtime' }, (args) => ({
              contents:
                args.path === 'react-dom-client'
                  ? reactDomRuntime
                  : args.path === 'react-internal'
                    ? reactInternalRuntime
                    : reactRuntime,
              loader: 'js',
            }))
            plugin.onLoad({ filter: /.*/, namespace: 'workspace' }, (args) => {
              const file = filesByPath.get(args.path)
              if (!file) return { errors: [{ text: `Workspace module not found: ${args.path}` }] }
              const extension = args.path.split('.').at(-1)?.toLowerCase()
              const loader =
                extension === 'tsx' || extension === 'jsx'
                  ? 'tsx'
                  : extension === 'ts'
                    ? 'ts'
                    : extension === 'json'
                      ? 'json'
                      : extension === 'css'
                        ? 'css'
                        : 'js'
              return { contents: file.content, loader }
            })
            plugin.onLoad({ filter: /.*/, namespace: 'asset' }, (args) => {
              const file = filesByPath.get(args.path)
              return file
                ? { contents: `export default ${JSON.stringify(assetDataUrl(file))};`, loader: 'js' }
                : { errors: [{ text: `Workspace asset not found: ${args.path}` }] }
            })
          },
        },
      ],
    })
    const javascript = result.outputFiles.find((file) => file.path.endsWith('.js'))?.text
    const css = result.outputFiles.find((file) => file.path.endsWith('.css'))?.text
    return { entryPath, javascript, css, diagnostics: [] }
  } catch (error) {
    const errors =
      error instanceof Error && 'errors' in error
        ? (error as { errors?: Array<{ text?: string; location?: { file?: string; line?: number; column?: number } }> })
            .errors
        : undefined
    return {
      entryPath,
      diagnostics: errors?.map(
        (item) =>
          `${item.location?.file ?? entryPath}:${item.location?.line ?? 0}:${item.location?.column ?? 0} ${item.text ?? ''}`,
      ) ?? [error instanceof Error ? error.message : 'Runtime build failed'],
    }
  }
}

serveRpc({
  build: ({ files, htmlEntryPath }) => build(files, htmlEntryPath),
} satisfies Pick<RuntimeRpc, 'build'>)
