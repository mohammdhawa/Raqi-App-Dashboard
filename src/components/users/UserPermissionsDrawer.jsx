import { useEffect, useMemo, useState } from 'react'
import { Check, Minus, Search } from 'lucide-react'
import api from '../../services/api'
import Button from '../ui/Button'
import { Drawer, ErrorBar } from '../ui/SideDrawer'
import { formError } from '../ui/sideDrawerForm'
import { extractErrorMessage } from '../documents/shared'
import {
  DOMAIN_LABELS, SCOPE_LABELS, permissionLabel, sourceLabel,
} from '../../utils/permissionLabels'

// A user's effective permissions, where each comes from (a role, a unit they
// belong to, or an override), and the per-user overrides: «منح» adds a
// permission the user would not otherwise have, «حجب» removes one they
// inherit. Saving replaces the user's overrides with the ones chosen here.

const EFFECTS = [
  { value: '', label: 'موروثة' },
  { value: 'grant', label: 'منح' },
  { value: 'deny', label: 'حجب' },
]

function EffectSwitch({ value, onChange, label }) {
  return (
    <div role="radiogroup" aria-label={label} className="sn-effects">
      {EFFECTS.map(e => (
        <button
          key={e.value} role="radio" aria-checked={value === e.value} type="button"
          className={e.value ? `is-${e.value}` : undefined}
          onClick={() => onChange(e.value)}
        >
          {e.label}
        </button>
      ))}
    </div>
  )
}

export default function UserPermissionsDrawer({ user, onClose, onSaved }) {
  const [catalog, setCatalog] = useState(null)
  const [data, setData] = useState(null)
  const [overrides, setOverrides] = useState({}) // { [key]: 'grant' | 'deny' }
  const [search, setSearch] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const apply = payload => {
    setData(payload)
    setOverrides(Object.fromEntries((payload.overrides ?? []).map(o => [o.permission, o.effect])))
  }

  useEffect(() => {
    Promise.all([
      api.get('/admin/permissions'),
      api.get(`/admin/users/${user.id}/permissions`),
    ])
      .then(([cat, perms]) => {
        setCatalog(cat.data.permissions ?? [])
        apply(perms.data)
      })
      .catch(e => setError(extractErrorMessage(e, 'تعذّر تحميل الصلاحيات.')))
  }, [user.id])

  const effective = useMemo(
    () => Object.fromEntries((data?.permissions ?? []).map(p => [p.key, p])),
    [data],
  )

  const groups = useMemo(() => {
    if (!catalog) return []
    const term = search.trim()
    const byDomain = {}
    for (const p of catalog) {
      const label = permissionLabel(p.key, p.description)
      if (term && !label.includes(term) && !p.key.includes(term)) continue
      ;(byDomain[p.domain] ??= []).push({ ...p, label })
    }
    return Object.entries(byDomain)
  }, [catalog, search])

  const save = async () => {
    setSaving(true)
    setError('')
    try {
      const body = {
        overrides: Object.entries(overrides)
          .filter(([, effect]) => effect)
          .map(([permission, effect]) => ({ permission, effect })),
      }
      const res = await api.put(`/admin/users/${user.id}/permission-overrides`, body)
      apply(res.data)
      await onSaved?.()
    } catch (e) {
      setError(formError(e))
    } finally {
      setSaving(false)
    }
  }

  const units = data?.user?.units ?? []
  const changed = data && JSON.stringify(Object.fromEntries((data.overrides ?? []).map(o => [o.permission, o.effect])))
    !== JSON.stringify(Object.fromEntries(Object.entries(overrides).filter(([, v]) => v)))

  return (
    <Drawer
      busy={saving}
      eyebrow="صلاحيات المستخدم"
      title={user.name}
      subtitle="الصلاحيات الفعلية ومصدر كل منها. يرث المستخدم صلاحيات أدواره ووحداته التنظيمية، ويمكن منحه صلاحية إضافية أو حجب صلاحية موروثة."
      onClose={onClose}
      footer={<>
        <ErrorBar error={error} />
        <div className="sn-drawer-actions">
          <Button onClick={save} disabled={!data || saving || !changed}>
            {saving ? '...' : 'حفظ التخصيص'}
          </Button>
          <Button variant="ghost" onClick={onClose} disabled={saving}>إغلاق</Button>
        </div>
      </>}
    >
      {units.length > 0 && (
        <div className="sn-pillrow" style={{ marginBottom: 14 }}>
          {units.map(u => (
            <span key={`${u.type}:${u.id}`} className="sn-pill sn-pill-icon sn-tone-muted">
              {u.label}: {u.name}
            </span>
          ))}
        </div>
      )}

      <label className="sn-search" style={{ width: '100%', marginBottom: 16 }}>
        <Search size={15} strokeWidth={1.8} aria-hidden="true" />
        <input type="search" value={search} onChange={e => setSearch(e.target.value)} placeholder="ابحث عن صلاحية" aria-label="ابحث عن صلاحية" />
      </label>

      {!catalog || !data ? (
        <p className="sn-muted">{error ? '' : 'جارٍ التحميل...'}</p>
      ) : groups.map(([domain, perms]) => (
        <div key={domain} style={{ marginBottom: 18 }}>
          <div className="sn-formsection" style={{ marginTop: 0, marginBottom: 4 }}>
            {DOMAIN_LABELS[domain] ?? domain}
          </div>
          {perms.map(p => {
            const eff = effective[p.key]
            const allowed = Boolean(eff?.allowed)
            const inherited = (eff?.sources ?? []).filter(s => s.source !== 'override' && s.effect !== 'deny')
            return (
              <div key={p.key} className="sn-permrow">
                <span className={`sn-permdot ${allowed ? 'is-on' : ''}`} title={allowed ? 'مسموحة' : 'غير مسموحة'}>
                  {allowed ? <Check size={12} /> : <Minus size={12} />}
                </span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <b>{p.label}</b>
                  <small>
                    {allowed && eff.scope && <>النطاق: {SCOPE_LABELS[eff.scope] ?? eff.scope} · </>}
                    {inherited.length
                      ? inherited.map(sourceLabel).join(' · ')
                      : 'غير موروثة'}
                  </small>
                </div>
                <EffectSwitch
                  label={p.label}
                  value={overrides[p.key] ?? ''}
                  onChange={v => setOverrides(o => ({ ...o, [p.key]: v }))}
                />
              </div>
            )
          })}
        </div>
      ))}
    </Drawer>
  )
}
