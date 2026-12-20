import { useState, useEffect, useCallback, useId } from 'react'
import api from '../services/api'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../components/ui/Toast'
import {
  Users, Shield, Pencil, Trash2,
  X, User, Mail, Lock, Eye, EyeOff, Star, AlertCircle, Crown,
  UserPlus, KeyRound, Copy, Check, Clock, Building2, WandSparkles, LoaderCircle,
  RotateCcw, UserX, ShieldCheck, MapPin, Plus,
} from 'lucide-react'
import UserPermissionsDrawer from '../components/users/UserPermissionsDrawer'
import Button from '../components/ui/Button'
import ConfirmDialog from '../components/ui/ConfirmDialog'
import { MetricCard } from '../components/ui/sunaa'
import { useDebounced } from '../components/ui/usePagedList'
import { ToggleChip } from '../components/attendance/controls'
import {
  Page, PageHeader, Toolbar, SearchField, FilterSelect, Tabs, TableCard, TableFoot, EmptyState,
  PersonCell, SkeletonRows, IconButton,
} from '../components/ui/page'
import { onSectionsChanged } from '../utils/dataEvents'
import { liteWorkLocations } from '../components/workLocations/api'
import {
  buildUserCreatePayload, buildUserUpdatePayload, userUpdateBody,
  validateUserForm, generatePassword, PASSWORD_MIN,
} from '../utils/adminForms'

// Editing any of these on your own account changes what you are allowed to
// reach, so the session has to be re-read from GET /me afterwards.
// The role tabs, as the `role` filter GET /admin/users understands.
const TAB_ROLES = { all: '', manager: 'admin,manager,chief', employee: 'employee' }

const PERMISSION_KEYS = ['role', 'attendance_check', 'can_view_attendance', 'team_attendance_access', 'department_id', 'section_id', 'office_id']

// ── Primitive components ──────────────────────────────────────────────────────

const ROLE_META = {
  admin:    { label: 'مدير النظام',   tone: 'sage' },
  chief:    { label: 'الرئيس الأعلى', tone: 'sand' },
  manager:  { label: 'مدير',          tone: 'sky' },
  employee: { label: 'موظف',          tone: 'muted' },
}

function RoleBadge({ role }) {
  const m = ROLE_META[role] ?? ROLE_META.employee
  return <span className={`sn-pill sn-tone-${m.tone}`}>{m.label}</span>
}

function Toggle({ on, onChange, labelledBy }) {
  return (
    <button
      type="button" role="switch" aria-checked={on} aria-labelledby={labelledBy} className="sn-switch"
      // The row around it toggles too; stop the click so it doesn't flip twice.
      onClick={e => { e.stopPropagation(); onChange(!on) }}
    >
      <span />
    </button>
  )
}

// ── Drawer primitives ─────────────────────────────────────────────────────────

function DrawerSection({ icon: Icon, label, first }) {
  return (
    <div className="sn-formsection" style={first ? { marginTop: 0 } : undefined}>
      {Icon && <Icon size={15} aria-hidden="true" />} {label}
    </div>
  )
}

function FieldWrap({ label, htmlFor, required, error, hint, children }) {
  return (
    <div className="sn-field" style={{ minWidth: 0 }}>
      <label htmlFor={htmlFor}>{label}{required && <span className="sn-req">*</span>}</label>
      {children}
      {error ? (
        <div role="alert" className="sn-field-error"><AlertCircle size={13} aria-hidden="true" /> {error}</div>
      ) : hint}
    </div>
  )
}

// A small status line under a field: grey until it is met, then green (or red
// when `state` says the value is wrong).
function FieldHint({ state = 'neutral', children }) {
  const Icon = state === 'ok' ? Check : state === 'bad' ? X : null
  return (
    <div className={`sn-fieldstate is-${state}`}>
      {Icon ? <Icon size={13} aria-hidden="true" /> : <span className="sn-fieldstate-dot" aria-hidden="true" />}
      {children}
    </div>
  )
}

function TextInput({ id, icon: Icon, type = 'text', placeholder, value, onChange, suffix, error, autoComplete, autoFocus, ltr }) {
  return (
    <div className={`sn-input sn-inputwrap ${error ? 'is-error' : ''}`}>
      {Icon && <Icon size={15} aria-hidden="true" />}
      <input
        id={id} type={type} placeholder={placeholder} value={value} onChange={onChange}
        autoComplete={autoComplete} autoFocus={autoFocus} aria-invalid={Boolean(error)}
        spellCheck={false} dir={ltr ? 'ltr' : 'rtl'}
      />
      {suffix}
    </div>
  )
}

function FieldIconBtn({ label, onClick, children }) {
  return (
    <button type="button" onClick={onClick} title={label} aria-label={label} className="sn-fieldbtn">
      {children}
    </button>
  )
}

function SelectInput({ id, placeholder, value, onChange, options, error, disabled }) {
  return (
    <select
      id={id} value={value} onChange={onChange} disabled={disabled} aria-invalid={Boolean(error)}
      className={`sn-input ${error ? 'is-error' : ''}`}
    >
      <option value="">{placeholder}</option>
      {options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  )
}

function ToggleRow({ title, desc, on, onChange }) {
  const labelId = useId()
  return (
    <div className={`sn-togglecard is-click ${on ? 'is-on' : ''}`} onClick={() => onChange(!on)} style={{ marginBottom: 0 }}>
      <div style={{ minWidth: 0 }}>
        <b id={labelId}>{title}</b>
        <small>{desc}</small>
      </div>
      <Toggle on={on} onChange={onChange} labelledBy={labelId} />
    </div>
  )
}

// ── Role picker card ──────────────────────────────────────────────────────────

const ROLES = [
  { key: 'admin',    label: 'مدير النظام',   desc: 'وصول كامل لجميع الإعدادات والصلاحيات', Icon: Crown },
  { key: 'manager',  label: 'مدير',          desc: 'يعتمد المستندات ويتابع الفريق',        Icon: Users },
  { key: 'chief',    label: 'الرئيس الأعلى', desc: 'الاعتماد النهائي — منصب واحد فقط',    Icon: Star },
  { key: 'employee', label: 'موظف',          desc: 'يرفع المستندات فقط',                   Icon: User },
]

function RoleCard({ role, selected, onSelect }) {
  const { key, label, desc, Icon } = role
  const active = selected === key
  return (
    <button type="button" role="radio" aria-checked={active} className="sn-rolepick" onClick={() => onSelect(key)}>
      <span className={`sn-tile sn-tone-${ROLE_META[key].tone}`} style={{ width: 32, height: 32, borderRadius: 9 }} aria-hidden="true">
        <Icon size={15} />
      </span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <b>{label}</b>
        <small>{desc}</small>
      </span>
      <span className="sn-rolepick-check" aria-hidden="true">{active && <Check size={11} strokeWidth={3} />}</span>
    </button>
  )
}

// ── User Drawer (create + edit) ───────────────────────────────────────────────

function buildInitialForm(mode, user) {
  if (mode === 'edit' && user) {
    return {
      name: user.name ?? '',
      email: user.email ?? '',
      password: '',
      password_confirmation: '',
      role: user.role ?? 'employee',
      department_id: user.department?.id ?? user.department_id ?? '',
      section_id: user.section?.id ?? user.section_id ?? '',
      office_id: user.office?.id ?? user.office_id ?? '',
      work_location_id: user.work_location?.id ?? user.work_location_id ?? '',
      attendance_check: Boolean(user.attendance_check),
      can_view_attendance: Boolean(user.can_view_attendance),
      // On unless the server says otherwise — the column defaults to true.
      team_attendance_access: user.team_attendance_access !== false,
    }
  }
  return {
    name: '', email: '', password: '', password_confirmation: '',
    role: 'employee', department_id: '', section_id: '', office_id: '', work_location_id: '',
    attendance_check: false, can_view_attendance: false, team_attendance_access: true,
  }
}

// The fields that render their own error line; anything else the server
// rejects is shown in the footer.
const INLINE_ERROR_KEYS = ['name', 'email', 'password', 'password_confirmation', 'department_id', 'section_id', 'office_id', 'work_location_id']

function UserDrawer({ mode, user, users, departments, onClose, onSave }) {
  const isEdit = mode === 'edit'
  const titleId = useId()
  const ids = {
    name: useId(), email: useId(), password: useId(), password_confirmation: useId(),
    department_id: useId(), section_id: useId(), office_id: useId(), work_location_id: useId(),
  }

  // Frozen snapshot of what the server currently holds — the PATCH diff is
  // taken against this, so an untouched field is never resent.
  const [initial] = useState(() => buildInitialForm(mode, user))
  const [form, setForm] = useState(initial)

  const [sections, setSections]   = useState([])
  const [offices, setOffices]     = useState([])
  const [workLocations, setWorkLocations] = useState([])
  // Editing leaves the password alone unless the admin opens it on purpose.
  const [changingPw, setChangingPw] = useState(!isEdit)
  const [showPw, setShowPw]       = useState(false)
  const [copied, setCopied]       = useState(false)
  const [saving, setSaving]       = useState(false)
  const [error, setError]         = useState('')
  const [fieldErrors, setFieldErrors] = useState({})

  // The default location pre-filled on a new account is not a change of the
  // admin's, so it alone must not make the form "dirty".
  const [autoLocation, setAutoLocation] = useState('')
  const dirty = JSON.stringify(
    !isEdit && form.work_location_id === autoLocation ? { ...form, work_location_id: '' } : form,
  ) !== JSON.stringify(initial)

  const set = (key, val) => {
    setForm(f => ({ ...f, [key]: val }))
    setFieldErrors(fe => (fe[key] ? { ...fe, [key]: undefined } : fe))
  }

  // Fetch sections whenever department changes
  useEffect(() => {
    if (!form.department_id) { setSections([]); return }
    api.get('/admin/sections', {
      params: { department_id: form.department_id },
    })
      .then(res => setSections(res.data.sections?.data ?? res.data.sections ?? []))
      .catch(() => setSections([]))
  }, [form.department_id])

  // …and offices whenever the section changes: the section's offices, or,
  // with no section, the offices directly under the department.
  useEffect(() => {
    if (!form.section_id && !form.department_id) { setOffices([]); return }
    const params = form.section_id
      ? { section_id: form.section_id }
      : { department_id: form.department_id, direct: 1 }
    api.get('/admin/offices', { params })
      .then(res => setOffices(res.data.offices?.data ?? res.data.offices ?? []))
      .catch(() => setOffices([]))
  }, [form.section_id, form.department_id])

  // Work locations for the «مكان العمل» select. A new account starts on the
  // default one (what the server would pick anyway), shown so it is a choice.
  useEffect(() => {
    liteWorkLocations()
      .then(list => {
        setWorkLocations(list)
        if (!isEdit) {
          const fallback = list.find(l => l.is_default && l.is_active)
          if (fallback) {
            setAutoLocation(String(fallback.id))
            setForm(f => (f.work_location_id === '' ? { ...f, work_location_id: String(fallback.id) } : f))
          }
        }
      })
      .catch(() => setWorkLocations([]))
  }, [isEdit])

  // Escape closes, as with any dialog.
  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape' && !saving) onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, saving])

  const chiefTaken = form.role === 'chief' &&
    users.some(u => u.role === 'chief' && (!isEdit || u.id !== user?.id))

  const pwLongEnough = form.password.length >= PASSWORD_MIN
  const pwMatches    = form.password_confirmation === form.password

  const generate = () => {
    const pw = generatePassword()
    setForm(f => ({ ...f, password: pw, password_confirmation: pw }))
    setFieldErrors(fe => ({ ...fe, password: undefined, password_confirmation: undefined }))
    setShowPw(true)
  }

  const copyPassword = async () => {
    try {
      await navigator.clipboard.writeText(form.password)
      setCopied(true)
      setTimeout(() => setCopied(false), 1600)
    } catch { /* clipboard blocked — the field is still visible to copy by hand */ }
  }

  const cancelPasswordChange = () => {
    setForm(f => ({ ...f, password: '', password_confirmation: '' }))
    setFieldErrors(fe => ({ ...fe, password: undefined, password_confirmation: undefined }))
    setShowPw(false)
    setChangingPw(false)
  }

  const focusFirstError = errs => {
    const key = INLINE_ERROR_KEYS.find(k => errs[k])
    if (key) document.getElementById(ids[key])?.focus()
  }

  const handleSubmit = async () => {
    if (saving) return
    setError('')

    const clientErrors = validateUserForm(form, { checkPassword: changingPw })
    if (Object.keys(clientErrors).length) {
      setFieldErrors(clientErrors)
      focusFirstError(clientErrors)
      return
    }
    setFieldErrors({})

    // `changes` is what the user actually touched — it answers the "nothing to
    // save" check and feeds changedKeys. The request body adds `role`, which
    // the endpoint requires on every update.
    const changes = isEdit ? buildUserUpdatePayload(initial, form) : null
    if (isEdit && Object.keys(changes).length === 0) {
      setError('لم تقم بتغيير أي بيانات.')
      return
    }

    setSaving(true)
    try {
      if (isEdit) {
        await api.patch(`/admin/users/${user.id}`, userUpdateBody(changes, form))
      } else {
        await api.post('/admin/users', buildUserCreatePayload(form))
      }
      onSave({ userId: user?.id, changedKeys: Object.keys(changes ?? {}) })
    } catch (e) {
      const data = e.response?.data
      const errs = e.response?.status === 422 && data?.errors && typeof data.errors === 'object'
        ? data.errors
        : null

      if (errs) {
        // Each message goes under the control it belongs to — including both
        // halves of the department/section invariant — so the admin sees
        // which field to fix instead of a joined sentence in the footer.
        const first = key => (Array.isArray(errs[key]) ? errs[key][0] : errs[key])
        const inline = Object.fromEntries(INLINE_ERROR_KEYS.filter(k => errs[k]).map(k => [k, first(k)]))
        setFieldErrors(inline)
        focusFirstError(inline)

        const rest = Object.entries(errs)
          .filter(([k]) => !INLINE_ERROR_KEYS.includes(k))
          .flatMap(([, v]) => v)
        setError(rest.length ? rest.join(' — ') : 'يرجى تصحيح الحقول المحددة.')
      } else {
        // The last-administrator refusal is a 422 carrying only `message`. The
        // backend owns that rule — it reads the roster under a lock, so it is
        // the only place that can answer it correctly against a concurrent change.
        setError(data?.message ?? 'حدث خطأ. يرجى المحاولة مرة أخرى.')
      }
    } finally {
      setSaving(false)
    }
  }

  const deptOptions    = departments.map(d => ({ value: d.id, label: d.name }))
  const sectionOptions = sections.map(s => ({ value: s.id, label: s.name }))
  const officeOptions  = offices.map(o => ({ value: o.id, label: o.name }))
  // Active locations, plus the account's current one if it has been stopped.
  const locationOptions = workLocations
    .filter(l => l.is_active || String(l.id) === String(initial.work_location_id))
    .map(l => ({ value: l.id, label: `${l.name}${l.is_default ? ' (الافتراضي)' : ''}${l.is_active ? '' : ' (موقوف)'}` }))

  const eyeBtn = (
    <FieldIconBtn label={showPw ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'} onClick={() => setShowPw(p => !p)}>
      {showPw ? <EyeOff size={16} /> : <Eye size={16} />}
    </FieldIconBtn>
  )

  return (
    <>
      {/* Scrim — closes only a pristine form, so a stray click can't throw away typed data */}
      <div className="sn-drawer-backdrop" onClick={() => { if (!dirty && !saving) onClose() }} />

      {/* Drawer — pinned to inline-start (right in RTL) */}
      <aside className="sn-drawer" role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <header className="sn-drawer-head">
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12, minWidth: 0 }}>
            <span className="sn-tile sn-tone-sage" aria-hidden="true">
              {isEdit ? <Pencil size={17} /> : <UserPlus size={18} />}
            </span>
            <div style={{ minWidth: 0 }}>
              <h2 id={titleId}>{isEdit ? 'تعديل بيانات المستخدم' : 'إضافة مستخدم جديد'}</h2>
              <p>
                {isEdit
                  ? 'عدّل بيانات الموظف أو صلاحياته وارتباطه بالإدارة.'
                  : 'أكمل بيانات الموظف وحدّد دوره وارتباطه بالإدارة.'}
              </p>
            </div>
          </div>
          <button type="button" className="sn-iconbtn" onClick={onClose} disabled={saving} aria-label="إغلاق" title="إغلاق (Esc)">
            <X size={16} />
          </button>
        </header>

        <form
          noValidate autoComplete="off"
          onSubmit={e => { e.preventDefault(); handleSubmit() }}
          style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}
        >
          <div className="sn-drawer-body" style={{ overflowX: 'hidden', paddingBottom: 28 }}>

            {/* Edit: identity card */}
            {isEdit && user && (
              <div className="sn-dialogperson" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 20 }}>
                <PersonCell name={user.name} sub={user.email} />
                <RoleBadge role={user.role} />
              </div>
            )}

            {/* ── Basic info ── */}
            <DrawerSection icon={User} label="البيانات الأساسية" first />

            <FieldWrap label="الاسم الكامل" htmlFor={ids.name} required error={fieldErrors.name}>
              <TextInput
                id={ids.name} icon={User} placeholder="مثال: أحمد الزهراني" autoComplete="off"
                autoFocus={!isEdit} error={fieldErrors.name}
                value={form.name} onChange={e => set('name', e.target.value)}
              />
            </FieldWrap>

            <FieldWrap label="البريد الإلكتروني" htmlFor={ids.email} required error={fieldErrors.email}
              hint={!isEdit && <FieldHint>يستخدمه الموظف لتسجيل الدخول.</FieldHint>}>
              <TextInput
                id={ids.email} icon={Mail} type="email" placeholder="name@alraqi.com" ltr
                autoComplete="off" error={fieldErrors.email}
                value={form.email} onChange={e => set('email', e.target.value)}
              />
            </FieldWrap>

            {/* ── Password ── */}
            <DrawerSection icon={KeyRound} label="كلمة المرور" />

            {!changingPw ? (
              <div className="sn-pwkeep">
                <Lock size={15} aria-hidden="true" />
                <span>كلمة المرور الحالية ستبقى كما هي.</span>
                <Button type="button" size="sm" variant="ghost" onClick={() => setChangingPw(true)}>
                  تغيير كلمة المرور
                </Button>
              </div>
            ) : (
              <>
                <FieldWrap
                  label={isEdit ? 'كلمة المرور الجديدة' : 'كلمة المرور'} htmlFor={ids.password} required
                  error={fieldErrors.password}
                  hint={<FieldHint state={pwLongEnough ? 'ok' : 'neutral'}>{PASSWORD_MIN} أحرف على الأقل</FieldHint>}
                >
                  <TextInput
                    id={ids.password} icon={Lock} type={showPw ? 'text' : 'password'} ltr
                    // new-password stops the browser filling in the admin's own saved password.
                    autoComplete="new-password" autoFocus={isEdit} error={fieldErrors.password}
                    value={form.password} onChange={e => set('password', e.target.value)}
                    suffix={<>
                      {form.password && (
                        <FieldIconBtn label={copied ? 'تم النسخ' : 'نسخ كلمة المرور'} onClick={copyPassword}>
                          {copied ? <Check size={15} style={{ color: 'var(--c-approved)' }} /> : <Copy size={15} />}
                        </FieldIconBtn>
                      )}
                      {eyeBtn}
                    </>}
                  />
                </FieldWrap>

                <FieldWrap
                  label="تأكيد كلمة المرور" htmlFor={ids.password_confirmation} required
                  error={fieldErrors.password_confirmation}
                  hint={form.password_confirmation && (
                    <FieldHint state={pwMatches ? 'ok' : 'bad'}>
                      {pwMatches ? 'كلمتا المرور متطابقتان' : 'كلمتا المرور غير متطابقتين'}
                    </FieldHint>
                  )}
                >
                  <TextInput
                    id={ids.password_confirmation} icon={Lock} type={showPw ? 'text' : 'password'} ltr
                    autoComplete="new-password" error={fieldErrors.password_confirmation}
                    value={form.password_confirmation}
                    onChange={e => set('password_confirmation', e.target.value)}
                    suffix={eyeBtn}
                  />
                </FieldWrap>

                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginTop: -4 }}>
                  <Button type="button" size="sm" variant="ghost" onClick={generate}>
                    <WandSparkles size={14} />
                    توليد كلمة مرور قوية
                  </Button>
                  {isEdit && (
                    <button type="button" className="sn-linkbtn" style={{ marginTop: 0 }} onClick={cancelPasswordChange}>
                      إبقاء كلمة المرور الحالية
                    </button>
                  )}
                </div>
              </>
            )}

            {/* ── Role ── */}
            <DrawerSection icon={Shield} label="الدور والصلاحية" />

            <div role="radiogroup" aria-label="الدور" className="sn-rolegrid">
              {ROLES.map(r => (
                <RoleCard key={r.key} role={r} selected={form.role} onSelect={v => set('role', v)} />
              ))}
            </div>

            {chiefTaken && (
              <div className="sn-note is-warn" style={{ marginTop: 10 }}>
                <AlertCircle size={14} />
                <span>تم تعيين رئيس أعلى بالفعل. لا يمكن أن يكون هناك أكثر من رئيس أعلى واحد في النظام.</span>
              </div>
            )}

            {/* ── Department / Section ── */}
            <DrawerSection icon={Building2} label="الإدارة والقسم والمكتب" />

            <div className="sn-rolegrid" style={{ gap: '0 12px' }}>
              <FieldWrap label="الإدارة" htmlFor={ids.department_id} error={fieldErrors.department_id}>
                <SelectInput
                  id={ids.department_id}
                  placeholder="بدون إدارة" value={form.department_id}
                  error={fieldErrors.department_id}
                  onChange={e => {
                    // Clearing or moving the department always clears the section
                    // too: a section belongs to exactly one department, so the old
                    // one cannot survive the move. The cleared value is then sent
                    // as an explicit null rather than being dropped.
                    set('department_id', e.target.value)
                    set('section_id', '')
                    set('office_id', '')
                    setFieldErrors(fe => ({ ...fe, department_id: undefined, section_id: undefined, office_id: undefined }))
                  }}
                  options={deptOptions}
                />
              </FieldWrap>
              <FieldWrap label="القسم" htmlFor={ids.section_id} error={fieldErrors.section_id}
                hint={!form.department_id && <FieldHint>اختر الإدارة أولاً</FieldHint>}>
                <SelectInput
                  id={ids.section_id}
                  disabled={!form.department_id}
                  placeholder={form.department_id ? 'بدون قسم' : '—'}
                  value={form.section_id}
                  error={fieldErrors.section_id}
                  onChange={e => {
                    set('section_id', e.target.value)
                    set('office_id', '')
                  }}
                  options={sectionOptions}
                />
              </FieldWrap>
              <FieldWrap label="المكتب" htmlFor={ids.office_id} error={fieldErrors.office_id}
                hint={!form.department_id
                  ? <FieldHint>اختر الإدارة أولاً</FieldHint>
                  : !form.section_id && <FieldHint>بدون قسم: المكاتب التابعة للإدارة مباشرة</FieldHint>}>
                <SelectInput
                  id={ids.office_id}
                  disabled={!form.department_id || offices.length === 0}
                  placeholder={!form.department_id ? '—' : offices.length ? 'بدون مكتب'
                    : form.section_id ? 'لا مكاتب في هذا القسم' : 'لا مكاتب تابعة للإدارة مباشرة'}
                  value={form.office_id}
                  error={fieldErrors.office_id}
                  onChange={e => set('office_id', e.target.value)}
                  options={officeOptions}
                />
              </FieldWrap>
            </div>

            {isEdit && (
              <div className="sn-note is-info" style={{ display: 'block', fontWeight: 400 }}>
                <b>المدير المباشر: </b>
                <DirectManager manager={user?.direct_manager} inline />
                <div style={{ marginTop: 4, fontSize: 11.5, color: 'var(--c-text-3)' }}>
                  يُحدَّد تلقائياً: مدير المكتب، وإلا مدير القسم، وإلا مدير الإدارة. مدير المكتب يتبع مدير القسم، أو مدير الإدارة إن كان المكتب تابعاً للإدارة مباشرة.
                </div>
              </div>
            )}

            {/* ── Work location ── */}
            <DrawerSection icon={MapPin} label="مكان العمل" />
            <FieldWrap label="مكان العمل" htmlFor={ids.work_location_id} error={fieldErrors.work_location_id}
              hint={<FieldHint>مستقل عن الإدارة والقسم. يُستخدم للتحقق من موقع الحضور، ويُسجَّل كل تغيير في سجل الموظف.</FieldHint>}>
              <SelectInput
                id={ids.work_location_id}
                placeholder={workLocations.length ? 'اختر مكان العمل' : '—'}
                value={form.work_location_id}
                error={fieldErrors.work_location_id}
                onChange={e => set('work_location_id', e.target.value)}
                options={locationOptions}
              />
            </FieldWrap>

            {/* ── Attendance ── */}
            <DrawerSection icon={Clock} label="الحضور" />
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <ToggleRow
                title="تسجيل الحضور"
                desc="تفعيل متابعة وقت الدخول والخروج لهذا الموظف"
                on={form.attendance_check} onChange={v => set('attendance_check', v)}
              />
              <ToggleRow
                title="صلاحية عرض سجلات الحضور"
                desc="السماح لهذا المستخدم بعرض سجلات حضور وانصراف الموظفين"
                on={form.can_view_attendance} onChange={v => set('can_view_attendance', v)}
              />
              {/* Only managers and chiefs reach their team's attendance by role,
                  so only they have something to switch off. */}
              {(form.role === 'manager' || form.role === 'chief') && (
                <ToggleRow
                  title="متابعة حضور الفريق"
                  desc="السماح لهذا المدير بعرض حضور وغياب موظفي إدارته"
                  on={form.team_attendance_access} onChange={v => set('team_attendance_access', v)}
                />
              )}
            </div>
          </div>

          <footer className="sn-drawer-foot">
            {error && (
              <div className="sn-drawer-error" role="alert">
                <AlertCircle size={14} style={{ flexShrink: 0, marginTop: 2 }} />
                {error}
              </div>
            )}
            <div className="sn-drawer-actions">
              <Button type="submit" disabled={saving} style={{ flex: 2, cursor: saving ? 'wait' : 'pointer' }}>
                {saving
                  ? <><LoaderCircle size={16} style={{ animation: 'spin 0.9s linear infinite' }} /> جارٍ الحفظ…</>
                  : isEdit
                    ? <><Check size={16} /> حفظ التعديلات</>
                    : <><UserPlus size={16} /> إنشاء المستخدم</>}
              </Button>
              <Button type="button" variant="ghost" onClick={onClose} disabled={saving}>
                إلغاء
              </Button>
            </div>
          </footer>
        </form>
      </aside>
    </>
  )
}

// ── Delete Confirmation Modal ──────────────────────────────────────────────────

function DeleteModal({ user, onClose, onConfirm }) {
  const handleDelete = async () => {
    try {
      await api.delete(`/admin/users/${user.id}`)
    } catch (e) {
      // 422 here is a rule the backend owns — deleting your own account, or a
      // deletion that would empty the administrator roster. Both arrive as a
      // plain `message`, and both are decided server-side under a lock, so the
      // sentence is shown as sent rather than second-guessed from the page's
      // (paginated, possibly stale) user list.
      throw new Error(e.response?.data?.message ?? 'تعذّر حذف المستخدم.', { cause: e })
    }
    onConfirm()
  }

  return (
    <ConfirmDialog icon={Trash2} title="حذف المستخدم" confirmLabel="حذف" onConfirm={handleDelete} onClose={onClose}>
      هل أنت متأكد من حذف <strong>{user.name}</strong>؟ يمكنك استعادته لاحقاً من قائمة «المحذوفون».
    </ConfirmDialog>
  )
}

// ── Main page ─────────────────────────────────────────────────────────────────

const TABLE_COLS = ['الموظف', 'الدور', 'الإدارة', 'مكان العمل', 'المدير المباشر', 'تسجيل الحضور', '']

export default function UsersPage() {
  const toast = useToast()
  const { user: authUser, refreshUser } = useAuth()
  const [users, setUsers]           = useState([])
  const [departments, setDepts]     = useState([])
  const [loading, setLoading]       = useState(true)
  const [page, setPage]             = useState(1)
  const [lastPage, setLastPage]     = useState(1)
  const [total, setTotal]           = useState(0)
  const [tab, setTab]               = useState('all')
  const [searchInput, setSearchInput] = useState('')
  const search                      = useDebounced(searchInput)
  const [deptTotal, setDeptTotal]   = useState(null)
  const [roleFilter, setRoleFilter] = useState('')
  const [deptFilter, setDeptFilter] = useState('')
  const [locationFilter, setLocationFilter] = useState('')
  const [locations, setLocations]   = useState([])
  const [roleCounts, setRoleCounts] = useState({})
  const [drawer, setDrawer]         = useState(null) // { mode: 'create'|'edit', user? }
  const [permsFor, setPermsFor]     = useState(null)
  const [deleteTarget, setDelete]   = useState(null)
  // Deleting is a soft delete; this switches the table to the deleted
  // accounts (GET /admin/users?trashed=only) so they can be restored.
  const [showDeleted, setShowDeleted] = useState(false)
  const [restoringId, setRestoringId] = useState(null)

  // ── API ──────────────────────────────────────────────────────────────────────
  const fetchUsers = useCallback(async (targetPage = page) => {
    setLoading(true)
    try {
      const params = { page: targetPage }
      if (search)     params.search        = search
      // The role dropdown names one role; a tab names a group of them. Both
      // are sent to the server, so they filter every page, not just this one.
      const role = roleFilter || TAB_ROLES[tab]
      if (role)       params.role          = role
      if (deptFilter) params.department_id = deptFilter
      if (locationFilter) params.work_location_id = locationFilter
      if (showDeleted) params.trashed      = 'only'
      const res = await api.get('/admin/users', { params })
      const pagination = res.data.users
      setUsers(pagination.data ?? [])
      setPage(pagination.current_page ?? targetPage)
      setLastPage(pagination.last_page ?? 1)
      setTotal(pagination.total ?? 0)
      setRoleCounts(res.data.role_counts ?? {})
    } catch {
      setUsers([])
    } finally {
      setLoading(false)
    }
  }, [search, roleFilter, deptFilter, locationFilter, tab, page, showDeleted])

  const fetchDepts = useCallback(async () => {
    try {
      const res = await api.get('/admin/departments')
      const raw = res.data.departments
      const list = raw?.data ?? (Array.isArray(raw) ? raw : [])
      setDepts(list)
      setDeptTotal(raw?.total ?? list.length)
    } catch { /* leave empty */ }
  }, [])

  // Reset to page 1 when filters change, then fetch
  useEffect(() => {
    setPage(1)
    fetchUsers(1)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search, roleFilter, deptFilter, locationFilter, tab, showDeleted])

  // Fetch when page changes (without resetting)
  useEffect(() => { fetchUsers(page) }, [page]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { fetchDepts() }, [fetchDepts])
  useEffect(() => { liteWorkLocations().then(setLocations).catch(() => {}) }, [])

  // Topbar refresh button
  useEffect(() => {
    const handler = () => { fetchUsers(page); fetchDepts() }
    window.addEventListener('topbar:refresh', handler)
    return () => window.removeEventListener('topbar:refresh', handler)
  }, [fetchUsers, fetchDepts, page])

  // A section that moved department took its members with it, so the
  // department column on screen is stale for everyone in that section.
  useEffect(
    () => onSectionsChanged(() => { fetchUsers(page); fetchDepts() }),
    [fetchUsers, fetchDepts, page],
  )

  // ── Derived — counts come from the server and cover every page ────────────
  const countOf = role => roleCounts[role] ?? 0
  const leadership = countOf('admin') + countOf('manager') + countOf('chief')

  const counts = {
    all:      leadership + countOf('employee'),
    manager:  leadership,
    employee: countOf('employee'),
  }

  const handleSave = async (result) => {
    const wasEdit = drawer?.mode === 'edit'
    toast.success(wasEdit ? 'تم تعديل المستخدم بنجاح' : 'تم إنشاء المستخدم بنجاح')
    setDrawer(null)
    fetchUsers(page)

    // Editing your own role or flags changes what this session may reach. The
    // permissions all derive from the context user, so re-reading it from
    // GET /me is what recomputes the sidebar and the route guards — and the
    // guard on this page will redirect on its own if admin was just given up.
    const editedSelf = wasEdit && result?.userId != null && result.userId === authUser?.id
    if (editedSelf && result.changedKeys?.some(k => PERMISSION_KEYS.includes(k))) {
      const fresh = await refreshUser()
      if (fresh) toast.info('تم تحديث صلاحياتك. قد تتغيّر الصفحات المتاحة لك.')
    }
  }

  const handleDeleted = () => { toast.success('تم حذف المستخدم بنجاح'); setDelete(null); fetchUsers(page) }

  // Restoring is undone by deleting again, so it needs no confirmation step.
  const handleRestore = async (u) => {
    if (restoringId) return
    setRestoringId(u.id)
    try {
      await api.post(`/admin/users/${u.id}/restore`)
      toast.success(`تمت استعادة ${u.name}. سيحتاج إلى تسجيل الدخول من جديد.`)
      fetchUsers(page)
    } catch (e) {
      toast.error(e.response?.data?.message ?? 'تعذّرت استعادة المستخدم.')
    } finally {
      setRestoringId(null)
    }
  }

  // ── Render ───────────────────────────────────────────────────────────────────
  const n = v => String(v).padStart(2, '0')
  const ar = v => v.toLocaleString('ar-EG')

  return (
    <Page>
      <PageHeader
        title="الأشخاص والصلاحيات"
        subtitle="إدارة حسابات الموظفين وأدوارهم وارتباطاتهم بالإدارات والأقسام."
        actions={<Button onClick={() => setDrawer({ mode: 'create' })}><Plus size={15} /> إضافة مستخدم</Button>}
      />

      <div className="sn-metricgrid">
        <MetricCard icon={Users} tone="sage" label="حسابات المستخدمين" loading={loading} value={n(counts.all)} />
        <MetricCard
          icon={Shield} tone="sand" label="القيادات" loading={loading} value={n(counts.manager)}
          sub={`مدير نظام ${ar(countOf('admin'))} · رئيس أعلى ${ar(countOf('chief'))}`}
        />
        <MetricCard icon={User} tone="sky" label="الموظفون" loading={loading} value={n(counts.employee)} />
        <MetricCard icon={Building2} tone="lav" label="الإدارات" loading={deptTotal == null} value={n(deptTotal ?? 0)} to="/admin/departments" />
      </div>

      <Toolbar>
        <SearchField value={searchInput} onChange={setSearchInput} placeholder="ابحث بالاسم أو البريد" />
        <FilterSelect label="الدور" value={roleFilter} onChange={v => { setTab('all'); setRoleFilter(v) }}>
          <option value="">كل الأدوار</option>
          <option value="admin">مدير النظام</option>
          <option value="chief">الرئيس الأعلى</option>
          <option value="manager">مدير</option>
          <option value="employee">موظف</option>
        </FilterSelect>
        <FilterSelect label="الإدارة" value={deptFilter} onChange={setDeptFilter}>
          <option value="">كل الإدارات</option>
          {departments.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
        </FilterSelect>
        <FilterSelect label="مكان العمل" value={locationFilter} onChange={setLocationFilter}>
          <option value="">كل أماكن العمل</option>
          {locations.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
        </FilterSelect>
        <ToggleChip
          icon={UserX} label="المحذوفون" active={showDeleted} onChange={setShowDeleted}
          title={showDeleted ? 'العودة إلى المستخدمين الحاليين' : 'عرض المستخدمين المحذوفين لاستعادتهم'}
        />
      </Toolbar>

      <TableCard
        title={showDeleted ? 'المستخدمون المحذوفون' : 'دليل المستخدمين'}
        subtitle={loading ? ' ' : `${ar(total)} حساب`}
        action={(
          <Tabs
            label="تصفية حسب الدور" value={roleFilter ? '' : tab}
            onChange={v => { setRoleFilter(''); setTab(v) }}
            items={[
              { value: 'all', label: 'الكل', count: counts.all },
              { value: 'manager', label: 'مديرون', count: counts.manager },
              { value: 'employee', label: 'موظفون', count: counts.employee },
            ]}
          />
        )}
        footer={users.length > 0 && (
          <TableFoot shown={users.length} total={total} page={page} lastPage={lastPage} onPage={setPage} />
        )}
      >
        {!loading && users.length === 0 ? (
          <EmptyState icon={showDeleted ? UserX : Users} title={showDeleted ? 'لا يوجد مستخدمون محذوفون' : 'لا توجد نتائج'} />
        ) : (
          <table className="sn-table">
            <thead>
              <tr>{TABLE_COLS.map((c, i) => <th key={i}>{c}</th>)}</tr>
            </thead>
            <tbody>
              {loading
                ? <SkeletonRows cols={TABLE_COLS.length} />
                : users.map(u => (
                    <UserRow
                      key={u.id} user={u}
                      isSelf={u.id === authUser?.id}
                      onEdit={() => setDrawer({ mode: 'edit', user: u })}
                      onDelete={() => setDelete(u)}
                      onPermissions={() => setPermsFor(u)}
                      deleted={showDeleted}
                      restoring={restoringId === u.id}
                      onRestore={() => handleRestore(u)}
                    />
                  ))}
            </tbody>
          </table>
        )}
      </TableCard>

      {drawer && (
        <UserDrawer
          mode={drawer.mode}
          user={drawer.user}
          users={users}
          departments={departments}
          onClose={() => setDrawer(null)}
          onSave={handleSave}
        />
      )}

      {permsFor && (
        <UserPermissionsDrawer
          user={permsFor}
          onClose={() => setPermsFor(null)}
          onSaved={async () => {
            toast.success('تم حفظ صلاحيات المستخدم')
            if (permsFor.id === authUser?.id) await refreshUser()
          }}
        />
      )}

      {deleteTarget && (
        <DeleteModal user={deleteTarget} onClose={() => setDelete(null)} onConfirm={handleDeleted} />
      )}
    </Page>
  )
}

// ── Direct manager ────────────────────────────────────────────────────────────

// Who the user reports to, worked out by the API from their office, section
// or department (`direct_manager`), with the unit it comes through.
const MANAGER_OF = {
  office: 'مدير المكتب',
  section: 'مدير القسم',
  department: 'مدير الإدارة',
  general_management: 'المدير العام',
}

function DirectManager({ manager, inline }) {
  if (!manager) return <span className="sn-muted">—</span>
  const via = MANAGER_OF[manager.unit?.type] ?? 'المدير'
  if (inline) return <span>{manager.name} <span style={{ color: 'var(--c-text-3)' }}>({via} «{manager.unit?.name}»)</span></span>
  return (
    <div className="sn-titlecell is-nowrap">
      <b style={{ fontWeight: 600 }}>{manager.name}</b>
      <small>{via}</small>
    </div>
  )
}

// ── UserRow ───────────────────────────────────────────────────────────────────
function UserRow({ user: u, isSelf, onEdit, onDelete, onPermissions, deleted, restoring, onRestore }) {
  return (
    <tr className={deleted ? 'is-off' : undefined}>
      <td><PersonCell name={u.name} sub={u.email} /></td>
      <td><RoleBadge role={u.role} /></td>
      <td>
        {u.department
          ? (
            <div className="sn-titlecell is-nowrap">
              <b style={{ fontWeight: 600 }}>{u.department.name}</b>
              {(u.section?.name || u.office?.name) && (
                <small>{[u.section?.name, u.office?.name].filter(Boolean).join(' · ')}</small>
              )}
            </div>
          )
          : <span className="sn-muted">—</span>}
      </td>
      <td>{u.work_location?.name ?? <span className="sn-muted">—</span>}</td>
      <td><DirectManager manager={u.direct_manager} /></td>
      <td>
        <span className={`sn-pill ${u.attendance_check ? 'sn-tone-sage' : 'sn-tone-muted'}`}>
          {u.attendance_check ? 'مفعّل' : 'معطّل'}
        </span>
      </td>
      <td>
        <div className="sn-rowactions">
          {deleted ? (
            <Button size="sm" variant="ghost" disabled={restoring} onClick={restoring ? undefined : onRestore}>
              {restoring
                ? <LoaderCircle size={14} style={{ animation: 'spin 0.9s linear infinite' }} />
                : <RotateCcw size={14} />}
              استعادة
            </Button>
          ) : (
            <>
              <IconButton label="تعديل المستخدم" onClick={onEdit}><Pencil size={15} /></IconButton>
              <IconButton label="صلاحيات المستخدم" onClick={onPermissions}><ShieldCheck size={15} /></IconButton>
              {/* The API refuses self-deletion with a 422; don't offer the action. */}
              <IconButton
                label={isSelf ? 'لا يمكنك حذف حسابك الخاص' : 'حذف المستخدم'} tone="danger"
                disabled={isSelf} onClick={isSelf ? undefined : onDelete}
              >
                <Trash2 size={15} />
              </IconButton>
            </>
          )}
        </div>
      </td>
    </tr>
  )
}
