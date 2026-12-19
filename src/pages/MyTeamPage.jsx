// «فريقي» — GET /me/team: everyone the signed-in manager supervises — their
// whole unit and every unit below it. Direct reports come first; the rest
// show whom they report to. Empty for anyone who manages no unit. (Each
// person still has exactly one direct manager; this is the wider scope.)

import { useState, useEffect, useCallback, useMemo } from 'react'
import { Users, Search, UserRound, RefreshCw } from 'lucide-react'
import api from '../services/api'
import { extractErrorMessage } from '../components/documents/shared'

const MANAGER_OF = { office: 'مدير المكتب', section: 'مدير القسم', department: 'مدير الإدارة' }
const UNIT_LABEL = { office: 'المكتب', section: 'القسم', department: 'الإدارة', general_management: 'الإدارة العامة' }

function placementOf(m) {
  if (m.managed_unit) return `${MANAGER_OF[m.managed_unit.type] ?? 'مدير'} · ${m.managed_unit.name}`
  return [m.office?.name, m.section?.name, m.department?.name].filter(Boolean).slice(0, 2).join(' · ')
}

function Initial({ name, accent }) {
  return (
    <div style={{
      width: 38, height: 38, borderRadius: '50%', flexShrink: 0,
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      background: accent ? 'var(--c-accent-soft)' : 'var(--c-surface-2)',
      color: 'var(--c-primary)', fontWeight: 800, fontSize: 15,
    }}>
      {(name ?? '?').trim().charAt(0) || '?'}
    </div>
  )
}

function MemberRow({ member, last }) {
  return (
    <div style={{
      display: 'flex', alignItems: 'center', gap: 12, padding: '12px 16px',
      borderBottom: last ? 'none' : '1px solid var(--c-border)',
    }}>
      <Initial name={member.name} accent={Boolean(member.managed_unit)} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--c-text)' }}>{member.name}</div>
        <div style={{ fontSize: 12, color: 'var(--c-text-3)', marginTop: 2 }}>{placementOf(member) || '—'}</div>
      </div>
      {!member.direct_report && member.direct_manager && (
        <div style={{ fontSize: 12, color: 'var(--c-text-2)', whiteSpace: 'nowrap' }}>
          يتبع: <strong style={{ fontWeight: 700 }}>{member.direct_manager.name}</strong>
        </div>
      )}
      <div style={{ fontSize: 12, color: 'var(--c-text-2)', direction: 'ltr' }}>{member.email}</div>
    </div>
  )
}

function Group({ title, members }) {
  if (members.length === 0) return null
  return (
    <div style={{ marginBottom: 18 }}>
      <div style={{ fontSize: 13, fontWeight: 800, color: 'var(--c-text)', margin: '0 2px 8px' }}>
        {title} <span style={{ color: 'var(--c-text-3)', fontWeight: 600 }}>({members.length})</span>
      </div>
      <div style={{ background: 'var(--c-card)', border: '1px solid var(--c-border)', borderRadius: 8, overflow: 'hidden', boxShadow: 'var(--sh-card)' }}>
        {members.map((m, i) => <MemberRow key={m.id} member={m} last={i === members.length - 1} />)}
      </div>
    </div>
  )
}

export default function MyTeamPage() {
  const [team, setTeam] = useState(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [query, setQuery] = useState('')
  const [directOnly, setDirectOnly] = useState(false)

  // Bumped to fetch again; the effect only sets state once the request
  // settles, and the reset happens in the event that asked for it.
  const [reloadKey, setReloadKey] = useState(0)
  const reload = useCallback(() => {
    setLoading(true)
    setError('')
    setReloadKey(k => k + 1)
  }, [])

  useEffect(() => {
    let active = true
    api.get('/me/team')
      .then(res => { if (active) setTeam(res.data) })
      .catch(e => { if (active) setError(extractErrorMessage(e, 'تعذّر تحميل الفريق.')) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [reloadKey])

  useEffect(() => {
    window.addEventListener('topbar:refresh', reload)
    return () => window.removeEventListener('topbar:refresh', reload)
  }, [reload])

  const members = useMemo(() => {
    const all = team?.members ?? []
    const q = query.trim().toLowerCase()
    if (!q) return all
    return all.filter(m => [
      m.name, m.email, m.department?.name, m.section?.name, m.office?.name, m.managed_unit?.name,
    ].filter(Boolean).join(' ').toLowerCase().includes(q))
  }, [team, query])

  const direct = members.filter(m => m.direct_report)
  const indirect = directOnly ? [] : members.filter(m => !m.direct_report)
  const total = team?.members?.length ?? 0
  const directTotal = (team?.members ?? []).filter(m => m.direct_report).length
  const unit = team?.unit

  return (
    <div style={{ padding: '28px clamp(16px, 4vw, 28px) 48px', maxWidth: 980, margin: '0 auto' }}>
      <div style={{ marginBottom: 20 }}>
        <h1 style={{ margin: '0 0 5px', fontSize: 26, fontWeight: 800, color: 'var(--c-text)' }}>فريقي</h1>
        <p style={{ margin: 0, fontSize: 13.5, color: 'var(--c-text-2)', lineHeight: 1.7 }}>
          {unit
            ? <>كل من في {UNIT_LABEL[unit.type] ?? 'الوحدة'} «{unit.name}» والوحدات التابعة لها، بصفتك مديرها المعتمد. من يتبعك مباشرة أولاً، ثم بقية نطاق إشرافك مع مديره المباشر.</>
            : 'كل من في الوحدة التي تديرها والوحدات التابعة لها.'}
        </p>
      </div>

      {loading && !team && <div style={{ fontSize: 13, color: 'var(--c-text-2)' }}>جارٍ التحميل...</div>}

      {error && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px 14px', borderRadius: 6, background: 'var(--c-rejected-bg)', color: 'var(--c-rejected)', fontSize: 13 }}>
          {error}
          <button onClick={reload} style={{ marginInlineStart: 'auto', border: 0, background: 'transparent', color: 'inherit', cursor: 'pointer', display: 'inline-flex', gap: 5, alignItems: 'center', fontFamily: 'var(--font-sans)' }}>
            <RefreshCw size={13} /> إعادة المحاولة
          </button>
        </div>
      )}

      {team && (team.members ?? []).length === 0 && (
        <div style={{ textAlign: 'center', padding: '48px 16px', color: 'var(--c-text-2)', fontSize: 13.5 }}>
          <Users size={36} style={{ color: 'var(--c-text-3)', marginBottom: 10 }} />
          <div>{unit ? 'لا يوجد أحد ضمن نطاق إشرافك حالياً.' : 'لست المدير المعتمد لأي وحدة تنظيمية، فلا يتبعك أحد.'}</div>
        </div>
      )}

      {team && (team.members ?? []).length > 0 && (
        <>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 16, flexWrap: 'wrap' }}>
            {[
              { label: 'ضمن نطاق إشرافك', value: total, Icon: Users },
              { label: 'يتبعونك مباشرة', value: directTotal, Icon: UserRound },
            ].map(({ label, value, Icon }) => (
              <div key={label} style={{ display: 'inline-flex', alignItems: 'center', gap: 8, background: 'var(--c-card)', border: '1px solid var(--c-border)', borderRadius: 8, padding: '9px 14px' }}>
                <Icon size={15} style={{ color: 'var(--c-primary)' }} />
                <span style={{ fontSize: 17, fontWeight: 800 }}>{value}</span>
                <span style={{ fontSize: 12, color: 'var(--c-text-2)', fontWeight: 600 }}>{label}</span>
              </div>
            ))}
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, color: 'var(--c-text-2)', cursor: 'pointer' }}>
              <input type="checkbox" checked={directOnly} onChange={e => setDirectOnly(e.target.checked)} />
              المباشرون فقط
            </label>
            <div style={{ position: 'relative', flex: '1 1 240px', maxWidth: 360 }}>
              <Search size={14} style={{ position: 'absolute', insetInlineStart: 12, top: 14, color: 'var(--c-text-3)' }} />
              <input
                value={query} onChange={e => setQuery(e.target.value)}
                placeholder="ابحث بالاسم أو البريد أو الوحدة…"
                style={{
                  width: '100%', boxSizing: 'border-box', height: 42, paddingInlineStart: 34, paddingInlineEnd: 12,
                  background: 'var(--c-card)', border: '1.5px solid var(--c-border)', borderRadius: 6, outline: 'none',
                  fontFamily: 'var(--font-sans)', fontSize: 13, color: 'var(--c-text)',
                }}
              />
            </div>
          </div>

          {direct.length + indirect.length === 0
            ? <div style={{ fontSize: 13, color: 'var(--c-text-2)' }}>لا نتائج مطابقة.</div>
            : <>
                <Group title="يتبعونك مباشرة" members={direct} />
                <Group title="ضمن نطاق إشرافك" members={indirect} />
              </>}
        </>
      )}
    </div>
  )
}
