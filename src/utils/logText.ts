const ESC = String.fromCharCode(27)
const CSI_PATTERN = new RegExp(`${ESC}\\[[0-9;?]*[ -/]*[@-~]`, 'g')

export function stripAnsiEscapes(text: string): string {
  return text.replaceAll(CSI_PATTERN, '').replaceAll('\r', '')
}

/** 只保留末尾 maxChars 个字符，防止超大日志撑爆 DOM；返回是否发生了截断。 */
export function capLogTail(text: string, maxChars: number): { text: string; truncated: boolean } {
  if (text.length <= maxChars) return { text, truncated: false }
  return { text: text.slice(-maxChars), truncated: true }
}

/**
 * 定位包含 marker 的第一行（含行首与行尾偏移），供失败行高亮与滚动定位。
 * 未找到时返回 null。
 */
export function findMarkerLine(text: string, marker: string): { start: number; end: number } | null {
  const at = text.indexOf(marker)
  if (at === -1) return null
  const start = text.lastIndexOf('\n', at) + 1
  let end = text.indexOf('\n', at)
  if (end === -1) end = text.length
  return { start, end }
}
