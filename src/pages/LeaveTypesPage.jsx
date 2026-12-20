// Admin-only CRUD over the leave/excuse vocabulary (/admin/leave-types).
//
// The screen exists for one field: `deducts_balance`. Everything else is
// labelling and picker plumbing; that flag decides whether taking this kind of
// leave costs the employee an annual-balance day, which is why the write
// endpoints are admin-only and why editing it asks for confirmation.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Tags, Plus, Pencil, Trash2, X, AlertTriangle, Inbox,
  Check, ShieldCheck, UserCheck, Loader2,
} from 'lucide-react'
import Button from '../components/ui/Button'
import ConfirmDialog from '../components/ui/ConfirmDialog'
import { Drawer, ErrorBar } from '../components/ui/SideDrawer'
import {
  Page, PageHeader, Toolbar, FilterSelect, Tabs, TableCard, EmptyState, SkeletonRows,
} from '../components/ui/page'
import DeductsBalanceBadge from '../components/ui/DeductsBalanceBadge'
import { useToast } from '../components/ui/Toast'
import { LEAVE_COPY, leaveApiMessage } from '../utils/leave'
import {
  fetchLeaveTypes, createLeaveType, updateLeaveType, deleteLeaveType,
  onLeaveTypesChanged,
} from '../utils/leaveTypes'

const CODE_PATTERN = /^[a-z0-9_]+$/

// Picker order is creation order, so a new type lands at the end on its own —
// there is no order to choose here.
const EMPTY_FORM = {
  code: '', name_ar: '', name_en: '',
  deducts_balance: true, for_requests: true, for_excuses: true,
  requires_reason: false, is_active: true,
}

// ── Atoms ────────────────────────────────────────────────────────────────────

function StatePill({ active }) {
  return (
    <span className={`sn-pill ${active ? 'sn-tone-sage' : 'sn-tone-muted'}`}>
      {active ? LEAVE_COPY.active : LEAVE_COPY.retired}
    </span>
  )
}

function FormPill({ icon: Icon, label, on }) {
  if (!on) return null
  return (
    <span className="sn-pill sn-pill-icon sn-tone-muted">
      <Icon size={11} aria-hidden="true" />
      {label}
    </span>
  )
}

function Toggle({ checked, onChange, label, hint, disabled }) {
  return (
    <div className="sn-togglecard" style={disabled ? { opacity: 0.6 } : undefined}>
      <div style={{ minWidth: 0 }}>
        <b>{label}</b>
        {hint && <small>{hint}</small>}
      </div>
      <button
        type="button" role="switch" aria-checked={checked} aria-label={label}
        className="sn-switch" disabled={disabled} onClick={() => onChange(!checked)}
      >
        <span />
      </button>
    </div>
  )
}

function FieldWrap({ label, required, error, hint, children }) {
  return (
    <div className="sn-field">
      <label>
        {label}
        {required && <span className="sn-req">*</span>}
      </label>
      {children}
      {error && <div className="sn-field-error">{error}</div>}
      {!error && hint && <div className="sn-field-hint">{hint}</div>}
    </div>
  )
}

// ── Row ──────────────────────────────────────────────────────────────────────

function TypeRow({ type, onEdit, onDelete }) {
  return (
    <tr className={type.is_active ? undefined : 'is-off'}>
      <td>
        <div className="sn-person">
          <span className={`sn-tile ${type.deducts_balance ? 'sn-tone-sky' : 'sn-tone-sage'}`} aria-hidden="true">
            <Tags size={16} />
          </span>
          <div className="sn-titlecell">
            <b>{type.name_ar}</b>
            {type.name_en && <small style={{ direction: 'ltr', textAlign: 'right' }}>{type.name_en}</small>}
          </div>
        </div>
      </td>
      <td><span className="sn-code">{type.code}</span></td>
      <td><DeductsBalanceBadge deducts={type.deducts_balance} compact /></td>
      <td>
        <div className="sn-pillrow">
          <FormPill icon={UserCheck} label={LEAVE_COPY.forRequests} on={type.for_requests} />
          <FormPill icon={ShieldCheck} label={LEAVE_COPY.forExcuses} on={type.for_excuses} />
          {!type.for_requests && !type.for_excuses && <small className="sn-muted">لا يظهر في أي نموذج</small>}
        </div>
      </td>
      <td>
        <span className={`sn-pill ${type.requires_reason ? 'sn-tone-sand' : 'sn-tone-muted'}`}>
          {type.requires_reason ? 'إلزامي' : 'اختياري'}
        </span>
      </td>
      <td><StatePill active={type.is_active} /></td>
      <td>
        <div className="sn-rowactions">
          <Button size="sm" variant="ghost" onClick={onEdit} title="تعديل النوع"><Pencil size={13} /> تعديل</Button>
          <button type="button" className="sn-iconbtn is-danger" onClick={onDelete} title="حذف أو تقاعد النوع" aria-label="حذف أو تقاعد النوع">
            <Trash2 size={15} />
          </button>
        </div>
      </td>
    </tr>
  )
}

// ── Create / edit drawer ─────────────────────────────────────────────────────

function TypeDrawer({ mode, type, onClose, onSaved }) {
  const isEdit = mode === 'edit'
  const [form, setForm] = useState(() => (isEdit
    ? {
        code: type.code ?? '', name_ar: type.name_ar ?? '', name_en: type.name_en ?? '',
        deducts_balance: Boolean(type.deducts_balance),
        for_requests: Boolean(type.for_requests),
        for_excuses: Boolean(type.for_excuses),
        requires_reason: Boolean(type.requires_reason),
        is_active: Boolean(type.is_active),
      }
    : EMPTY_FORM))
  const [errors, setErrors] = useState({})
  const [formError, setFormError] = useState('')
  const [saving, setSaving] = useState(false)
  // Editing the balance policy is a payroll decision — confirmed, not typed.
  const [confirmDeducts, setConfirmDeducts] = useState(false)

  const set = (key, value) => {
    setForm(f => ({ ...f, [key]: value }))
    setErrors(e => ({ ...e, [key]: undefined }))
  }

  // Escape is handled by the Drawer (and by ConfirmDialog while it is open).

  const deductsChanged = isEdit && Boolean(type.deducts_balance) !== form.deducts_balance

  const validate = () => {
    const next = {}
    // `code` is only submitted on create; on edit it is locked and not sent, so
    // a legacy type with an odd code stays editable.
    if (!isEdit) {
      const code = form.code.trim()
      if (!code) next.code = 'الرمز مطلوب.'
      else if (!CODE_PATTERN.test(code)) next.code = 'الرمز يجب أن يتكون من أحرف إنجليزية صغيرة وأرقام وشرطة سفلية فقط.'
      else if (code.length > 50) next.code = 'الرمز يجب ألا يتجاوز 50 حرفاً.'
    }
    if (!form.name_ar.trim()) next.name_ar = 'الاسم بالعربية مطلوب.'
    else if (form.name_ar.trim().length > 100) next.name_ar = 'الاسم بالعربية يجب ألا يتجاوز 100 حرف.'
    if (form.name_en.trim().length > 100) next.name_en = 'الاسم بالإنجليزية يجب ألا يتجاوز 100 حرف.'
    setErrors(next)
    return Object.keys(next).length === 0
  }

  const save = async () => {
    setFormError('')
    if (!validate()) return
    // The confirmation gate only guards the policy flip, so it runs after the
    // rest of the form is known to be valid.
    if (deductsChanged && !confirmDeducts) { setConfirmDeducts(true); return }
    setSaving(true)
    try {
      const data = isEdit ? await updateLeaveType(type.id, form) : await createLeaveType(form)
      onSaved(data?.leave_type ?? null, isEdit)
    } catch (err) {
      const bag = err?.response?.data?.errors
      if (bag && typeof bag === 'object') {
        setErrors(Object.fromEntries(Object.entries(bag).map(([key, value]) => [
          key, Array.isArray(value) ? value.join('، ') : String(value),
        ])))
        setFormError('')
      } else if (err?.response?.status === 403) {
        setFormError('هذه الشاشة متاحة لمدير النظام فقط.')
      } else {
        setFormError(leaveApiMessage(err, 'تعذّر حفظ نوع الإجازة، حاول مرة أخرى.'))
      }
      setConfirmDeducts(false)
      setSaving(false)
    }
  }

  return (
    <>
      <Drawer
        busy={saving}
        eyebrow={isEdit ? 'تعديل نوع' : 'نوع جديد'}
        title={isEdit ? 'تعديل نوع الإجازة' : 'إضافة نوع إجازة'}
        subtitle="حدّد اسم النوع وما إذا كان يُخصم من الرصيد السنوي، والنماذج التي يظهر فيها."
        onClose={() => { if (confirmDeducts) setConfirmDeducts(false); else onClose() }}
        footer={(
          <>
            <ErrorBar error={formError} />
            <div className="sn-drawer-actions">
              <Button variant="primary" onClick={save} disabled={saving}>
                {saving ? <Loader2 size={15} className="animate-spin" /> : isEdit ? 'حفظ التعديلات' : 'إنشاء النوع'}
              </Button>
              <Button variant="ghost" onClick={onClose} disabled={saving}>إلغاء</Button>
            </div>
          </>
        )}
      >
          <FieldWrap
            label="الاسم بالعربية" required error={errors.name_ar}
            hint="الاسم الذي يظهر في كل القوائم والتقارير."
          >
            <input
              value={form.name_ar} maxLength={100}
              onChange={e => set('name_ar', e.target.value)}
              placeholder="مثال: إجازة مرضية"
              className={`sn-input ${errors.name_ar ? 'is-error' : ''}`}
            />
          </FieldWrap>

          {/* Read-only after creation: legacy rows stored the raw code as free
              text and are matched by it, so renaming it would drop them out of
              their own type's filter. */}
          <FieldWrap
            label={isEdit ? `الرمز — ${LEAVE_COPY.codeLocked}` : 'الرمز'}
            required={!isEdit} error={errors.code}
            hint={isEdit
              ? LEAVE_COPY.codeLockedHint
              : 'المعرّف الثابت المستخدم في الفلاتر والتقارير — أحرف إنجليزية صغيرة وأرقام وشرطة سفلية فقط.'}
          >
            <input
              value={form.code} maxLength={50} readOnly={isEdit}
              onChange={e => set('code', e.target.value)}
              placeholder="sick"
              title={isEdit ? LEAVE_COPY.codeLockedHint : undefined}
              className={`sn-input ${errors.code ? 'is-error' : ''}`}
              style={{
                direction: 'ltr', textAlign: 'left', fontFamily: 'var(--font-mono)',
                ...(isEdit ? { color: 'var(--c-text-3)', cursor: 'not-allowed', background: 'var(--c-surface)' } : {}),
              }}
            />
          </FieldWrap>

          <FieldWrap label="الاسم بالإنجليزية" error={errors.name_en} hint="اختياري.">
            <input
              value={form.name_en} maxLength={100}
              onChange={e => set('name_en', e.target.value)}
              placeholder="Sick leave"
              className={`sn-input ${errors.name_en ? 'is-error' : ''}`}
              style={{ direction: 'ltr', textAlign: 'left' }}
            />
          </FieldWrap>

          <div className="sn-formsection"><Tags size={15} aria-hidden="true" /> السياسة</div>

          <Toggle
            checked={form.deducts_balance} onChange={v => set('deducts_balance', v)}
            label={LEAVE_COPY.deducts}
            hint="عند التفعيل، كل يوم معتمد تحت هذا النوع يُخصم من رصيد الإجازات السنوي للموظف. عند الإيقاف يُبرَّر الغياب دون أي خصم."
          />
          {errors.deducts_balance && (
            <div className="sn-field-error" style={{ margin: '-4px 0 10px' }}>{errors.deducts_balance}</div>
          )}
          {deductsChanged && (
            <div className="sn-note is-warn" style={{ marginBottom: 14 }}>
              <AlertTriangle size={14} /><span>{LEAVE_COPY.deductsChangeWarning}</span>
            </div>
          )}

          <Toggle
            checked={form.requires_reason} onChange={v => set('requires_reason', v)}
            label={LEAVE_COPY.requiresReason}
            hint="يصبح حقل السبب إلزامياً عند اختيار هذا النوع."
          />

          <div className="sn-formsection"><UserCheck size={15} aria-hidden="true" /> الظهور</div>

          <Toggle
            checked={form.for_requests} onChange={v => set('for_requests', v)}
            label={`يظهر في ${LEAVE_COPY.forRequests}`}
            hint="يمكن للموظف اختيار هذا النوع عند تقديم طلب إجازة."
          />
          <Toggle
            checked={form.for_excuses} onChange={v => set('for_excuses', v)}
            label={`يظهر في ${LEAVE_COPY.forExcuses}`}
            hint="يمكن للموارد البشرية تسجيل عذر تحت هذا النوع — المأموريات الرسمية مثلاً تُسجَّل ولا تُطلب."
          />
          <Toggle
            checked={form.is_active} onChange={v => set('is_active', v)}
            label="نوع مُفعّل"
            hint="الأنواع المتقاعدة تختفي من كل القوائم، وتبقى الطلبات السابقة مرتبطة بها."
          />
      </Drawer>

      {confirmDeducts && (
        <ConfirmDialog
          tone="primary" title="تغيير سياسة الخصم؟" confirmLabel="تأكيد التغيير"
          onConfirm={save} onClose={() => setConfirmDeducts(false)}
        >
          سيصبح «{form.name_ar || type.name_ar}» {form.deducts_balance ? LEAVE_COPY.deducts : LEAVE_COPY.notDeducts}.
          <br />{LEAVE_COPY.deductsChangeWarning}
        </ConfirmDialog>
      )}
    </>
  )
}

// ── Delete / retire modal ────────────────────────────────────────────────────

function DeleteTypeModal({ type, onClose, onDone }) {
  // ConfirmDialog keeps itself open and shows the thrown message on failure.
  const run = async () => {
    let result
    try {
      result = await deleteLeaveType(type.id)
    } catch (err) {
      throw new Error(leaveApiMessage(err, 'تعذّر حذف نوع الإجازة، حاول مرة أخرى.'), { cause: err })
    }
    onDone(result)
  }

  return (
    <ConfirmDialog icon={Trash2} title="حذف نوع الإجازة؟" confirmLabel="متابعة" onConfirm={run} onClose={onClose}>
      {LEAVE_COPY.retireInsteadOfDelete}
      <div style={{ marginTop: 12 }}>
        <span className="sn-pill sn-pill-icon sn-tone-muted"><Tags size={12} aria-hidden="true" />{type.name_ar}</span>
      </div>
    </ConfirmDialog>
  )
}

// ── Page ─────────────────────────────────────────────────────────────────────

const COLS = ['النوع', 'الرمز', 'أثر الرصيد', 'يظهر في', 'السبب', 'الحالة', '']

export default function LeaveTypesPage() {
  const toast = useToast()
  const [tab, setTab] = useState('active')        // active | retired
  const [forFilter, setForFilter] = useState('')  // '' | requests | excuses
  const [deductsFilter, setDeductsFilter] = useState('') // '' | '1' | '0'
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [drawer, setDrawer] = useState(null)
  const [deleting, setDeleting] = useState(null)
  // A type retired instead of deleted vanishes from the active tab, which reads
  // as "it was deleted after all". Keep it on screen, badged متقاعد, until the
  // view changes.
  const [justRetired, setJustRetired] = useState([])
  // Saving a type's activation state fires two loads: the mutation announces
  // itself (reloading the tab being left) and onSaved then follows the type to
  // the other tab. Without a request id the first response can land last and
  // fill the newly selected tab with the other tab's rows.
  const reqRef = useRef(0)

  const load = useCallback(async () => {
    const reqId = ++reqRef.current
    setLoading(true)
    setError('')
    try {
      // `active` is always sent explicitly: omitting it means active-only
      // server-side, which would put retired types out of the admin's reach.
      const list = await fetchLeaveTypes({
        active: tab === 'active',
        forForm: forFilter || undefined,
        deductsBalance: deductsFilter === '' ? undefined : deductsFilter === '1',
      })
      if (reqId !== reqRef.current) return
      setRows(list)
    } catch (err) {
      if (reqId !== reqRef.current) return
      setRows([])
      setError(leaveApiMessage(err, 'تعذّر تحميل أنواع الإجازات.'))
    } finally {
      if (reqId === reqRef.current) setLoading(false)
    }
  }, [tab, forFilter, deductsFilter])

  useEffect(() => {
    // Data fetching intentionally starts when the active tab/filters change.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load()
  }, [load])
  // Any mutation clears the shared cache and announces itself, so the list
  // re-resolves instead of answering from what the mutation invalidated.
  useEffect(() => onLeaveTypesChanged(load), [load])

  useEffect(() => {
    const handler = () => load()
    window.addEventListener('topbar:refresh', handler)
    return () => window.removeEventListener('topbar:refresh', handler)
  }, [load])

  const changeView = (next) => { setJustRetired([]); next() }

  const onSaved = (saved, wasEdit) => {
    toast.success(wasEdit ? 'تم حفظ نوع الإجازة' : 'تم إنشاء نوع الإجازة')
    setDrawer(null)
    setJustRetired([])
    // A type saved as retired (or reactivated) belongs to the other tab; follow
    // it rather than leaving the admin looking at a list it just left.
    if (saved && Boolean(saved.is_active) !== (tab === 'active')) {
      setTab(saved.is_active ? 'active' : 'retired')
    }
  }

  const onDeleted = ({ retired, leaveType }) => {
    // The row's position is remembered so the pinned copy can go back exactly
    // where it was rather than jumping to the end of the list.
    const index = deleting?.index ?? rows.length
    setDeleting(null)
    if (retired) {
      toast.info(LEAVE_COPY.retiredInsteadOfDeleted)
      // Pin it so the row stays visible with its badge flipped instead of
      // disappearing from the active tab.
      if (leaveType) {
        setJustRetired(list => [
          ...list.filter(pin => pin.type.id !== leaveType.id),
          { type: leaveType, index },
        ])
      }
    } else {
      toast.success('تم حذف نوع الإجازة')
      setJustRetired(list => list.filter(pin => pin.type.id !== leaveType?.id))
    }
  }

  // Rows are rendered in the order the API returned them (creation order) and
  // are never re-sorted here. A pinned retired row is spliced back at the index
  // it occupied, so the table doesn't reshuffle around the row just acted on.
  const visible = useMemo(() => {
    if (tab !== 'active' || justRetired.length === 0) return rows
    const out = [...rows]
    for (const { type, index } of justRetired) {
      if (out.some(row => row.id === type.id)) continue
      out.splice(Math.min(index, out.length), 0, type)
    }
    return out
  }, [rows, justRetired, tab])
  const hasFilters = Boolean(forFilter || deductsFilter)

  const tabs = [
    { value: 'active', label: 'الأنواع المُفعّلة', icon: Check },
    { value: 'retired', label: 'المتقاعدة', icon: Trash2 },
  ]

  return (
    <Page>
      <PageHeader
        title={LEAVE_COPY.typesTitle}
        subtitle={LEAVE_COPY.typesSubtitle}
        actions={<Button onClick={() => setDrawer({ mode: 'create' })}><Plus size={15} /> نوع إجازة جديد</Button>}
      />

      <Toolbar>
        <FilterSelect label="يظهر في" value={forFilter} onChange={v => changeView(() => setForFilter(v))}>
          <option value="">كل النماذج</option>
          <option value="requests">{LEAVE_COPY.forRequests}</option>
          <option value="excuses">{LEAVE_COPY.forExcuses}</option>
        </FilterSelect>
        <FilterSelect label="أثر الرصيد" value={deductsFilter} onChange={v => changeView(() => setDeductsFilter(v))} minWidth={170}>
          <option value="">كل السياسات</option>
          <option value="1">{LEAVE_COPY.deducts}</option>
          <option value="0">{LEAVE_COPY.notDeducts}</option>
        </FilterSelect>
        {hasFilters && (
          <Button variant="ghost" onClick={() => changeView(() => { setForFilter(''); setDeductsFilter('') })}>
            <X size={14} /> مسح الفلاتر
          </Button>
        )}
      </Toolbar>

      <TableCard
        title="أنواع الإجازات"
        subtitle={loading ? ' ' : `${visible.length.toLocaleString('ar-EG')} نوعاً${tab === 'active' && !hasFilters ? ' · تظهر في القوائم بترتيب إضافتها، ويُضاف كل نوع جديد في نهايتها' : ''}`}
        action={<Tabs label="حالة الأنواع" value={tab} onChange={v => changeView(() => setTab(v))} items={tabs} />}
        banner={error && <div className="sn-banner is-error" role="alert"><AlertTriangle size={15} /><span>{error}</span></div>}
      >
        {!loading && visible.length === 0 ? (
          <EmptyState
            icon={Inbox}
            title={hasFilters
              ? 'لا توجد أنواع مطابقة لهذه الفلاتر'
              : tab === 'retired' ? 'لا توجد أنواع متقاعدة' : 'لم يتم تعريف أي نوع إجازة بعد'}
          />
        ) : (
          <table className="sn-table">
            <thead>
              <tr>{COLS.map((col, i) => <th key={col || i}>{col}</th>)}</tr>
            </thead>
            <tbody>
              {loading
                ? <SkeletonRows cols={COLS.length} rows={4} />
                : visible.map((type, idx) => (
                    <TypeRow
                      key={type.id} type={type}
                      onEdit={() => setDrawer({ mode: 'edit', type })}
                      onDelete={() => setDeleting({ type, index: idx })}
                    />
                  ))}
            </tbody>
          </table>
        )}
      </TableCard>

      {drawer && (
        <TypeDrawer
          mode={drawer.mode} type={drawer.type}
          onClose={() => setDrawer(null)} onSaved={onSaved}
        />
      )}
      {deleting && (
        <DeleteTypeModal type={deleting.type} onClose={() => setDeleting(null)} onDone={onDeleted} />
      )}
    </Page>
  )
}
