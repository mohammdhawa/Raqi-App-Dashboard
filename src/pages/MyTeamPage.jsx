// «فريقي» — GET /me/team: everyone the signed-in manager supervises — their
// whole unit and every unit below it. Direct reports come first; the rest
// show whom they report to. Empty for anyone who manages no unit. (Each
// person still has exactly one direct manager; this is the wider scope.)

import { useState, useEffect, useCallback, useMemo } from 'react'
import { Users, Search, RefreshCw } from 'lucide-react'
import api from '../services/api'
import { extractErrorMessage } from '../components/documents/shared'
import Button from '../components/ui/Button'
import { Card, Avatar } from '../components/ui/sunaa'
import { toneFor } from '../components/ui/sunaaMeta'
import { Page, PageHeader, Toolbar, SearchField, FilterSelect, EmptyState } from '../components/ui/page'

const MANAGER_OF = { office: 'مدير المكتب', section: 'مدير القسم', department: 'مدير الإدارة' }
const UNIT_LABEL = { office: 'المكتب', section: 'القسم', department: 'الإدارة', general_management: 'الإدارة العامة' }

function placementOf(m) {
  if (m.managed_unit) return `${MANAGER_OF[m.managed_unit.type] ?? 'مدير'} · ${m.managed_unit.name}`
  return [m.office?.name, m.section?.name, m.department?.name].filter(Boolean).slice(0, 2).join(' · ')
}

function MemberCard({ member }) {
  return (
    <article className="sn-member">
      <div className="sn-person">
        <Avatar name={member.name} tone={toneFor(member.name)} size={38} />
        <div className="sn-titlecell" style={{ minWidth: 0 }}>
          <b>{member.name}</b>
          <small>{placementOf(member) || '—'}</small>
        </div>
      </div>
      <dl className="sn-kvrows">
        <div>
          <dt>علاقة الإشراف</dt>
          <dd>{member.direct_report ? 'مباشرة' : 'ضمن النطاق'}</dd>
        </div>
        {!member.direct_report && member.direct_manager && (
          <div><dt>المدير المباشر</dt><dd>{member.direct_manager.name}</dd></div>
        )}
        <div><dt>الإدارة</dt><dd>{member.department?.name ?? '—'}</dd></div>
        {member.email && <div><dt>البريد</dt><dd className="num">{member.email}</dd></div>}
      </dl>
    </article>
  )
}

function Group({ title, members }) {
  if (members.length === 0) return null
  return (
    <Card title={title} subtitle={`${members.length.toLocaleString('ar-EG')} ${members.length === 1 ? 'موظف' : members.length === 2 ? 'موظفان' : 'موظفين'}`}>
      <div className="sn-membergrid">
        {members.map(m => <MemberCard key={m.id} member={m} />)}
      </div>
    </Card>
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
    <Page>
      <PageHeader
        title="فريقي"
        subtitle={unit
          ? `${UNIT_LABEL[unit.type] ?? 'الوحدة'} «${unit.name}» والوحدات التابعة لها · نطاق الإشراف`
          : 'كل من في الوحدة التي تديرها والوحدات التابعة لها.'}
      />

      {error && (
        <div className="sn-note is-error" style={{ marginBottom: 13, alignItems: 'center' }}>
          <span style={{ flex: 1 }}>{error}</span>
          <Button variant="ghost" size="sm" onClick={reload}><RefreshCw size={13} /> إعادة المحاولة</Button>
        </div>
      )}

      {loading && !team && (
        <Card><div className="sn-membergrid">{[0, 1].map(i => <span key={i} className="sn-skel" style={{ height: 150 }} />)}</div></Card>
      )}

      {team && (team.members ?? []).length === 0 && (
        <section className="sn-card">
          <EmptyState
            icon={Users}
            title={unit ? 'لا يوجد أحد ضمن نطاق إشرافك حالياً.' : 'لست المدير المعتمد لأي وحدة تنظيمية، فلا يتبعك أحد.'}
          />
        </section>
      )}

      {team && (team.members ?? []).length > 0 && (
        <>
          <Toolbar>
            <SearchField value={query} onChange={setQuery} placeholder="ابحث بالاسم أو البريد أو الوحدة" />
            <FilterSelect value={directOnly ? 'direct' : ''} onChange={v => setDirectOnly(v === 'direct')} label="نطاق العرض">
              <option value="">الجميع ({total.toLocaleString('ar-EG')})</option>
              <option value="direct">المباشرون فقط ({directTotal.toLocaleString('ar-EG')})</option>
            </FilterSelect>
          </Toolbar>

          {direct.length + indirect.length === 0
            ? <section className="sn-card"><EmptyState icon={Search} title="لا نتائج مطابقة." /></section>
            : (
              <div className="sn-stack">
                <Group title="يتبعونك مباشرةً" members={direct} />
                <Group title="ضمن نطاق إشرافك" members={indirect} />
              </div>
            )}
        </>
      )}
    </Page>
  )
}
