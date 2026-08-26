import type { WorkspaceFile } from '../types/workspace'
import type { RuntimeBuildResult } from '../services/projectRuntimeClient'
import { parentPath } from './workspacePath'
import { assetDataUrl, isBinaryAsset } from './workspaceAsset'

export type PreviewDiagnostic = {
  level: 'warning' | 'error'
  code: 'noHtml' | 'missingStylesheet' | 'missingScript' | 'missingAsset' | 'buildRequired' | 'runtimeError'
  value?: string
}
export type WorkspacePreview = { document: string; diagnostics: PreviewDiagnostic[] }
export type PreviewOptions = { allowNetwork?: boolean; runtime?: RuntimeBuildResult; htmlEntryPath?: string }

function resolvePath(input: string, from: string) {
  const base = input.startsWith('/') ? [] : parentPath(from).split('/').filter(Boolean)
  for (const part of input.replace(/^\/+/, '').split('/')) {
    if (!part || part === '.') continue
    if (part === '..') base.pop()
    else base.push(part)
  }
  return base.join('/')
}

function previewBridge() {
  return `<script data-orbit-preview-bridge>
const orbitPreviewSend = (type, payload) => parent.postMessage({ source: 'orbit-preview', type, payload }, '*');
const orbitPreviewFormat = (value) => { try { return typeof value === 'string' ? value : JSON.stringify(value); } catch { return String(value); } };
['log', 'info', 'warn', 'error'].forEach((level) => { const original = console[level]; console[level] = (...args) => { orbitPreviewSend('console', { level, message: args.map(orbitPreviewFormat).join(' ') }); original.apply(console, args); }; });
addEventListener('error', (event) => orbitPreviewSend('runtime-error', { message: event.message, line: event.lineno, column: event.colno }));
addEventListener('unhandledrejection', (event) => orbitPreviewSend('runtime-error', { message: String(event.reason) }));
let orbitInspecting = false;
let orbitInspected = null;
const orbitSelector = (element) => element.id ? '#' + element.id : element.tagName.toLowerCase() + (element.classList.length ? '.' + [...element.classList].slice(0, 2).join('.') : '');
const orbitInspectStyle = document.createElement('style');
orbitInspectStyle.textContent = '[data-orbit-inspected] { outline: 2px solid #8a6cff !important; outline-offset: 2px; cursor: crosshair !important; }';
document.head.append(orbitInspectStyle);
addEventListener('message', (event) => { if (event.source === parent && event.data?.source === 'orbit-preview-control' && event.data.type === 'inspect') { orbitInspecting = Boolean(event.data.enabled); if (!orbitInspecting && orbitInspected) { orbitInspected.removeAttribute('data-orbit-inspected'); orbitInspected = null; } } });
document.addEventListener('pointerover', (event) => { if (!orbitInspecting || !(event.target instanceof Element)) return; if (orbitInspected) orbitInspected.removeAttribute('data-orbit-inspected'); orbitInspected = event.target; orbitInspected.setAttribute('data-orbit-inspected', ''); }, true);
document.addEventListener('click', (event) => { if (!orbitInspecting || !(event.target instanceof Element)) return; event.preventDefault(); event.stopImmediatePropagation(); const target = event.target; const box = target.getBoundingClientRect(); orbitPreviewSend('inspect', { selector: orbitSelector(target), tag: target.tagName.toLowerCase(), id: target.id, classes: [...target.classList].join(' '), text: (target.textContent || '').trim().slice(0, 140), width: Math.round(box.width), height: Math.round(box.height) }); }, true);
document.addEventListener('contextmenu', (event) => { if (!event.defaultPrevented) event.preventDefault(); });
</script>`
}

function isExternalUrl(value: string) {
  return /^(?:https?:)?\/\//i.test(value)
}

function inlineAssetUrls(content: string, from: string, files: WorkspaceFile[]) {
  return content.replace(/url\(\s*(['"]?)([^'"\s)]+)\1\s*\)/gi, (match, quote: string, source: string) => {
    if (source.startsWith('data:') || source.startsWith('#') || isExternalUrl(source)) return match
    const file = files.find((item) => item.path === resolvePath(source, from))
    return file && isBinaryAsset(file) ? `url(${quote}${assetDataUrl(file)}${quote})` : match
  })
}

export function buildWorkspacePreview(
  files: WorkspaceFile[],
  { allowNetwork = false, runtime, htmlEntryPath }: PreviewOptions = {},
): WorkspacePreview {
  const diagnostics: PreviewDiagnostic[] =
    runtime?.diagnostics.map((value) => ({ level: 'error', code: 'runtimeError', value })) ?? []
  const htmlFile =
    (htmlEntryPath ? files.find((file) => file.path === htmlEntryPath && file.type === 'html') : undefined) ??
    files.find((file) => file.path.toLowerCase() === 'index.html') ??
    files.find((file) => file.type === 'html')
  const styles = files.filter((file) => file.path.toLowerCase().endsWith('.css'))
  if (!htmlFile) {
    if (runtime?.javascript) {
      const css = runtime.css ? `<style>${runtime.css}</style>` : ''
      return {
        document: `<!doctype html><html><head>${css}</head><body><div id="root"></div><script>${runtime.javascript}</script>${previewBridge()}</body></html>`,
        diagnostics,
      }
    }
    diagnostics.push({ level: 'warning', code: 'noHtml' })
    return {
      document: `<!doctype html><html><body><main data-orbit-empty-preview></main>${previewBridge()}</body></html>`,
      diagnostics,
    }
  }

  const document = new DOMParser().parseFromString(htmlFile.content, 'text/html')
  const injected = new Set<string>()
  document.querySelectorAll('link[rel~="stylesheet"][href]').forEach((link) => {
    const path = resolvePath(link.getAttribute('href') ?? '', htmlFile.path)
    const style = styles.find((file) => file.path === path)
    if (!style) {
      if (!allowNetwork)
        diagnostics.push({ level: 'warning', code: 'missingStylesheet', value: link.getAttribute('href') ?? '' })
      return
    }
    const element = document.createElement('style')
    element.textContent = inlineAssetUrls(style.content, style.path, files)
    injected.add(style.path)
    link.replaceWith(element)
  })
  styles
    .filter((style) => !injected.has(style.path))
    .forEach((style) => {
      const element = document.createElement('style')
      element.textContent = inlineAssetUrls(style.content, style.path, files)
      document.head.append(element)
    })

  document.querySelectorAll('script[src]').forEach((script) => {
    const source = script.getAttribute('src') ?? ''
    const path = resolvePath(source, htmlFile.path)
    const file = files.find((item) => item.path === path)
    if (!file) {
      if (!allowNetwork) {
        diagnostics.push({ level: 'warning', code: 'missingScript', value: source })
        script.remove()
      }
      return
    }
    if (runtime?.javascript && runtime.entryPath === path) {
      script.removeAttribute('src')
      script.setAttribute('data-orbit-runtime', 'true')
      script.textContent = runtime.javascript
      return
    }
    if (/\.(tsx|ts|jsx)$/i.test(file.path)) {
      diagnostics.push({ level: 'warning', code: 'buildRequired', value: source })
      script.remove()
      return
    }
    script.removeAttribute('src')
    script.textContent = file.content
  })
  document
    .querySelectorAll('img[src], audio[src], video[src], source[src], track[src], link[rel~="icon"][href]')
    .forEach((element) => {
      const attribute = element.hasAttribute('href') ? 'href' : 'src'
      const source = element.getAttribute(attribute) ?? ''
      if (!source || source.startsWith('data:') || source.startsWith('#') || (isExternalUrl(source) && allowNetwork))
        return
      const file = files.find((item) => item.path === resolvePath(source, htmlFile.path))
      if (file && isBinaryAsset(file)) {
        element.setAttribute(attribute, assetDataUrl(file)!)
        return
      }
      if (!allowNetwork) {
        diagnostics.push({ level: 'warning', code: 'missingAsset', value: source })
        element.removeAttribute(attribute)
      }
    })
  if (runtime?.javascript && !document.querySelector('script[data-orbit-runtime]')) {
    const script = document.createElement('script')
    script.dataset.orbitRuntime = 'true'
    script.textContent = runtime.javascript
    document.body.append(script)
  }
  if (runtime?.css) {
    const style = document.createElement('style')
    style.dataset.orbitRuntime = 'true'
    style.textContent = runtime.css
    document.head.append(style)
  }
  const csp = document.createElement('meta')
  csp.httpEquiv = 'Content-Security-Policy'
  csp.content = allowNetwork
    ? "default-src 'none'; connect-src https:; script-src 'unsafe-inline' https:; style-src 'unsafe-inline' https:; img-src data: blob: https:; font-src data: https:; media-src https:"
    : "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:"
  document.head.prepend(csp)
  document.head.insertAdjacentHTML('beforeend', previewBridge())
  return { document: `<!doctype html>\n${document.documentElement.outerHTML}`, diagnostics }
}
