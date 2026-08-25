export function formatRelativeTime(iso: string, now: number = Date.now(), locale = 'en'): string {
  const timestamp = Date.parse(iso)
  if (Number.isNaN(timestamp)) return ''
  const formatter = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' })
  const seconds = Math.round((timestamp - now) / 1000)
  const divisions: Array<[Intl.RelativeTimeFormatUnit, number]> = [
    ['second', 60],
    ['minute', 60],
    ['hour', 24],
    ['day', 7],
    ['week', 4.34812],
    ['month', 12],
    ['year', Number.POSITIVE_INFINITY],
  ]
  let duration = seconds
  for (const [unit, span] of divisions) {
    if (Math.abs(duration) < span) return formatter.format(Math.round(duration), unit)
    duration /= span
  }
  return formatter.format(Math.round(duration), 'year')
}
