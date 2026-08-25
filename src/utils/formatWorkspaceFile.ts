type FormatResult = { ok: true; content: string } | { ok: false; reason: 'unsupported' | 'failed' }

function parserForPath(path: string) {
  if (/\.(tsx|ts)$/i.test(path)) return 'typescript'
  if (/\.(jsx?|mjs|cjs)$/i.test(path)) return 'babel'
  if (/\.(json|jsonc)$/i.test(path)) return 'json'
  if (/\.(css|scss)$/i.test(path)) return 'css'
  if (/\.(html?|xhtml|svg)$/i.test(path)) return 'html'
  if (/\.(md|mdx|markdown)$/i.test(path)) return 'markdown'
  if (/\.(ya?ml)$/i.test(path)) return 'yaml'
  return null
}

export async function formatWorkspaceFile(path: string, content: string): Promise<FormatResult> {
  const parser = parserForPath(path)
  if (!parser) return { ok: false, reason: 'unsupported' }
  try {
    const prettier = await import('prettier/standalone')
    const plugin =
      parser === 'typescript'
        ? await import('prettier/plugins/typescript')
        : parser === 'babel' || parser === 'json'
          ? await import('prettier/plugins/babel')
          : parser === 'css'
            ? await import('prettier/plugins/postcss')
            : parser === 'html'
              ? await import('prettier/plugins/html')
              : parser === 'markdown'
                ? await import('prettier/plugins/markdown')
                : await import('prettier/plugins/yaml')
    const estree =
      parser === 'typescript' || parser === 'babel' || parser === 'json'
        ? await import('prettier/plugins/estree')
        : undefined
    return {
      ok: true,
      content: await prettier.format(content, {
        parser,
        plugins: estree ? [plugin, estree] : [plugin],
        singleQuote: true,
        tabWidth: 2,
        trailingComma: 'all',
      }),
    }
  } catch {
    return { ok: false, reason: 'failed' }
  }
}
