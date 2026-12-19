import { useCallback, useSyncExternalStore } from 'react'

/**
 * Light / dark theme.
 *
 * The choice lives on <html data-theme> (index.html sets it before the first
 * paint) and in localStorage once the person picks one. Until then the
 * system preference decides.
 */
const KEY = 'sunaa-theme'
const listeners = new Set()

function current() {
  return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'
}

export function setTheme(theme) {
  document.documentElement.dataset.theme = theme
  try { localStorage.setItem(KEY, theme) } catch { /* private mode: session only */ }
  listeners.forEach(fn => fn())
}

function subscribe(fn) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

export function useTheme() {
  const theme = useSyncExternalStore(subscribe, current, () => 'light')
  const toggle = useCallback(() => setTheme(current() === 'dark' ? 'light' : 'dark'), [])
  return { theme, toggle }
}
