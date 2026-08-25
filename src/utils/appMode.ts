export type AppMode = 'ide' | 'solo'

const storageKey = 'orbit-web-ide-app-mode'

export function loadAppMode(): AppMode {
  try {
    return localStorage.getItem(storageKey) === 'solo' ? 'solo' : 'ide'
  } catch {
    return 'ide'
  }
}

export function saveAppMode(mode: AppMode) {
  try {
    localStorage.setItem(storageKey, mode)
  } catch {
    /* preference persistence is optional */
  }
}
