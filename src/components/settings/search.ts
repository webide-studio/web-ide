export function matchesSettingQuery(query: string, ...parts: Array<string | undefined>) {
  const needle = query.trim().toLowerCase()
  if (!needle) return true
  return parts.join(' ').toLowerCase().includes(needle)
}
