import { createWorker } from '@valtown/codemirror-ts/worker'
import * as Comlink from 'comlink'
import * as ts from 'typescript'
import { createDefaultMapFromCDN, createSystem, createVirtualTypeScriptEnvironment } from '@typescript/vfs'

const compilerOptions: ts.CompilerOptions = {
  target: ts.ScriptTarget.ES2022,
  module: ts.ModuleKind.ESNext,
  moduleResolution: ts.ModuleResolutionKind.Bundler,
  jsx: ts.JsxEmit.React,
  allowJs: true,
  checkJs: false,
  strict: false,
  skipLibCheck: true,
  esModuleInterop: true,
}

// Lib files stream from a CDN on first use and are cached by @typescript/vfs,
// so the service still works offline after the first online session.
const createEnvironment = async () => {
  try {
    const fsMap = await createDefaultMapFromCDN(compilerOptions, ts.version, true, ts)
    return createVirtualTypeScriptEnvironment(createSystem(fsMap), [], ts, compilerOptions)
  } catch {
    // No network (or CDN unreachable): fall back to an empty filesystem.
    return createVirtualTypeScriptEnvironment(createSystem(new Map()), [], ts, compilerOptions)
  }
}

Comlink.expose(createWorker(() => createEnvironment()))
