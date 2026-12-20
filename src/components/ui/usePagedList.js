import { useEffect, useState } from 'react'
import api from '../../services/api'

/**
 * GETs one page of a Laravel paginator (`{ [listKey]: { data, total, last_page } }`).
 *
 * `loading` is derived — true while the last answer belongs to another request —
 * so nothing sets state synchronously inside the effect. `reload()` asks again
 * with the same arguments; `enabled: false` skips the request (and reports an
 * empty, settled list) when the caller knows the filters are invalid.
 */
export function usePagedList(path, params, page, { listKey = 'documents', enabled = true } = {}) {
  const [reloads, setReloads] = useState(0)
  const key = JSON.stringify([path, params, page, reloads])
  const [res, setRes] = useState({ key: null, list: [], total: 0, lastPage: 1, error: null })

  useEffect(() => {
    if (!enabled) return undefined
    const [p, prm, pg] = JSON.parse(key)
    let live = true
    api.get(p, { params: { ...prm, page: pg } })
      .then(r => {
        if (!live) return
        const pag = r.data?.[listKey]
        const list = pag?.data ?? (Array.isArray(pag) ? pag : [])
        setRes({ key, list, total: pag?.total ?? list.length, lastPage: pag?.last_page ?? 1, error: null })
      })
      .catch(error => {
        if (live) setRes({ key, list: [], total: 0, lastPage: 1, error })
      })
    return () => { live = false }
  }, [key, listKey, enabled])

  if (!enabled) {
    return { list: [], total: 0, lastPage: 1, error: null, loading: false, reload: () => {} }
  }
  return {
    list: res.list, total: res.total, lastPage: res.lastPage, error: res.error,
    loading: res.key !== key,
    reload: () => setReloads(n => n + 1),
  }
}

/** `value`, but only once it has stopped changing for `ms`. */
export function useDebounced(value, ms = 350) {
  const [settled, setSettled] = useState(value)
  useEffect(() => {
    const t = setTimeout(() => setSettled(value), ms)
    return () => clearTimeout(t)
  }, [value, ms])
  return settled
}

/** Runs `fn` whenever the topbar's refresh button is pressed. */
export function useTopbarRefresh(fn) {
  useEffect(() => {
    window.addEventListener('topbar:refresh', fn)
    return () => window.removeEventListener('topbar:refresh', fn)
  }, [fn])
}
