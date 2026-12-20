import { useEffect, useMemo, useState } from 'react'
import { Check, Minus, Search } from 'lucide-react'
import api from '../../services/api'
import Button from '../ui/Button'
import { Drawer, ErrorBar } from '../ui/SideDrawer'
import { formError, inputStyle } from '../ui/sideDrawerForm'
import { extractErrorMessage } from '../documents/shared'
import {
  DOMAIN_LABELS, SCOPE_LABELS, permissionLabel, sourceLabel,
} from '../../utils/permissionLabels'
import { buildOverrides, overridesSignature, splitOverrides } from '../../utils/permissionOverrides'
import UnitGrantsEditor from './UnitGrantsEditor'

// A user's effective permissions, where each comes from (a role, a unit they
// belong to, or an override), and the per-user overrides: «منح» adds a
// permission the user would not otherwise have, «حجب» removes one they
// inherit. Saving replaces the user's overrides with the ones chosen here.
// A permission the catalog marks `unit_scopable` may instead be granted over
// particular departments, sections or offices (UnitGrantsEditor).

const EFFECTS = [
  { value: '', label: 'موروثة' },
  { value: 'grant', label: 'منح' },
  { value: 'deny', label: 'حجب' },
]

function EffectSwitch({ value, onChange }) {
  return (
    <div role="radiogroup" style={{ display: 'inline-flex', border: '1px solid var(--c-border)', borderRadius: 4, overflow: 'hidden', flexShrink: 0 }}>
      {EFFECTS.map(e => {
        const on = value === e.value
        const color = e.value === 'deny' ? 'var(--c-rejected)' : e.value === 'grant' ? 'var(--c-approved)' : 'var(--c-text-2)'
        return (
          <button
            key={e.value} role="radio" aria-checked={on} type="button"
            onClick={() => onChange(e.value)}
            style={{
              padding: '4px 10px', fontSize: 11.5, fontWeight: 700, border: 0, cursor: 'pointer',
              fontFamily: 'var(--font-sans)',
              background: on ? (e.value === 'deny' ? 'var(--c-rejected-bg)' : e.value === 'grant' ? 'var(--c-approved-bg)' : 'var(--c-surface)') : 'var(--c-card)',
              color: on ? color : 'var(--c-text-3)',
            }}
          >
            {e.label}
          </button>
        )
      })}
    </div>
  )
}

export default function UserPermissionsDrawer({ user, onClose, onSaved }) {
  const [catalog, setCatalog] = useState(null)
  const [data, setData] = useState(null)
  const [overrides, setOverrides] = useState({}) // { [key]: 'grant' | 'deny' }
  const [unitGrants, setUnitGrants] = useState({}) // { [key]: [{ scope, unit_id, unit }] }
  const [search, setSearch] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const apply = payload => {
    setData(payload)
    const { effects, unitGrants: grants } = splitOverrides(payload.overrides ?? [])
    setOverrides(effects)
    setUnitGrants(grants)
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
      const body = { overrides: buildOverrides(overrides, unitGrants) }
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
  const changed = data && overridesSignature(data.overrides ?? []) !== overridesSignature(buildOverrides(overrides, unitGrants))

  return (
    <Drawer
      eyebrow="صلاحيات المستخدم"
      title={user.name}
      subtitle="الصلاحيات الفعلية ومصدر كل منها. يرث المستخدم صلاحيات أدواره ووحداته التنظيمية، ويمكن منحه صلاحية إضافية أو حجب صلاحية موروثة."
      onClose={onClose}
      footer={<>
        <ErrorBar error={error} />
        <div style={{ padding: '16px 24px', display: 'flex', gap: 10 }}>
          <Button style={{ flex: 1, height: 44 }} onClick={save} disabled={!data || saving || !changed}>
            {saving ? '...' : 'حفظ التخصيص'}
          </Button>
          <Button variant="ghost" style={{ flex: 1, height: 44 }} onClick={onClose}>إغلاق</Button>
        </div>
      </>}
    >
      {units.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 16 }}>
          {units.map(u => (
            <span key={`${u.type}:${u.id}`} style={{
              fontSize: 11.5, fontWeight: 700, padding: '3px 9px', borderRadius: 999,
              background: 'var(--c-surface)', border: '1px solid var(--c-border)', color: 'var(--c-text-2)',
            }}>
              {u.label}: {u.name}
            </span>
          ))}
        </div>
      )}

      <div style={{ position: 'relative', marginBottom: 16 }}>
        <Search size={14} style={{ position: 'absolute', insetInlineStart: 12, top: 14, color: 'var(--c-text-3)' }} />
        <input
          value={search} onChange={e => setSearch(e.target.value)} placeholder="ابحث عن صلاحية"
          style={{ ...inputStyle, paddingInlineStart: 34 }}
        />
      </div>

      {!catalog || !data ? (
        <p style={{ fontSize: 12.5, color: 'var(--c-text-2)' }}>{error ? '' : 'جارٍ التحميل...'}</p>
      ) : groups.map(([domain, perms]) => (
        <div key={domain} style={{ marginBottom: 18 }}>
          <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--c-accent)', marginBottom: 8 }}>
            {DOMAIN_LABELS[domain] ?? domain}
          </div>
          {perms.map(p => {
            const eff = effective[p.key]
            const allowed = Boolean(eff?.allowed)
            const inherited = (eff?.sources ?? []).filter(s => s.source !== 'override' && s.effect !== 'deny')
            return (
              <div key={p.key} style={{
                display: 'flex', gap: 10, alignItems: 'flex-start', padding: '10px 0',
                borderBottom: '1px solid var(--c-border)',
              }}>
                <span style={{
                  width: 20, height: 20, borderRadius: 999, flexShrink: 0, marginTop: 1,
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  background: allowed ? 'var(--c-approved-bg)' : 'var(--c-surface)',
                  color: allowed ? 'var(--c-approved)' : 'var(--c-text-3)',
                }} title={allowed ? 'مسموحة' : 'غير مسموحة'}>
                  {allowed ? <Check size={12} /> : <Minus size={12} />}
                </span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--c-text)' }}>{p.label}</div>
                  <div style={{ fontSize: 11.5, color: 'var(--c-text-3)', marginTop: 3, lineHeight: 1.6 }}>
                    {allowed && eff.scope && <>النطاق: {SCOPE_LABELS[eff.scope] ?? eff.scope} · </>}
                    {inherited.length
                      ? inherited.map(sourceLabel).join(' · ')
                      : 'غير موروثة'}
                  </div>
                  {/* Unit grants stand in for an organization-wide one: shown
                      while the permission is inherited, not while it is
                      granted to everyone or denied outright. */}
                  {p.unit_scopable && !overrides[p.key] && (
                    <UnitGrantsEditor
                      label={p.label}
                      value={unitGrants[p.key] ?? []}
                      onChange={grants => setUnitGrants(g => ({ ...g, [p.key]: grants }))}
                    />
                  )}
                </div>
                <EffectSwitch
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
