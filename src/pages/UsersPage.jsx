import { useState, useEffect, useCallback, useId } from 'react'
import api from '../services/api'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../components/ui/Toast'
import {
  Users, Settings, Shield, Search, Pencil, Trash2,
  X, User, Mail, Lock, Eye, EyeOff, Star, AlertCircle, Crown,
  UserPlus, KeyRound, Copy, Check, Clock, Building2, WandSparkles, LoaderCircle,
  RotateCcw, UserX, ShieldCheck, MapPin,
} from 'lucide-react'
import UserPermissionsDrawer from '../components/users/UserPermissionsDrawer'
import Button from '../components/ui/Button'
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

const AVATAR_PALETTE = [
  { bg: 'var(--c-primary)', fg: 'var(--c-on-primary)' },
  { bg: 'var(--c-accent)', fg: 'var(--c-on-primary)' },
  { bg: '#9B59B6', fg: '#fff' },
  { bg: '#0077B6', fg: '#fff' },
  { bg: '#E67E22', fg: '#fff' },
  { bg: 'var(--c-rejected)', fg: 'var(--c-on-primary)' },
]

function Avatar({ name, size = 40 }) {
  const initials = (name ?? '؟').trim().split(/\s+/).slice(0, 2).map(w => w[0]).join('')
  const { bg, fg } = AVATAR_PALETTE[(name?.charCodeAt(0) ?? 0) % AVATAR_PALETTE.length]
  return (
    <div style={{
      width: size, height: size, borderRadius: '50%', flexShrink: 0,
      background: bg, color: fg, fontWeight: 800, letterSpacing: -0.5,
      fontSize: size * 0.36, display: 'flex', alignItems: 'center', justifyContent: 'center',
    }}>
      {initials}
    </div>
  )
}

const ROLE_META = {
  admin:    { label: 'مدير النظام',   bg: 'var(--c-primary)',     color: 'var(--c-on-primary)',             border: 'none' },
  chief:    { label: 'الرئيس الأعلى', bg: 'var(--c-accent-tint)', color: 'var(--c-accent-text)',          border: '1px solid var(--c-accent-soft)' },
  manager:  { label: 'مدير',          bg: 'rgba(29,84,70,0.09)', color: 'var(--c-primary)', border: '1px solid rgba(29,84,70,0.18)' },
  employee: { label: 'موظف',          bg: 'var(--c-surface-2)',   color: 'var(--c-text-2)',  border: 'none' },
}

function RoleBadge({ role }) {
  const m = ROLE_META[role] ?? ROLE_META.employee
  return (
    <span style={{
      display: 'inline-flex', alignItems: 'center', gap: 5,
      padding: '3px 10px', borderRadius: 2,
      fontSize: 12, fontWeight: 700, lineHeight: 1.5, whiteSpace: 'nowrap',
      background: m.bg, color: m.color, border: m.border,
    }}>
      <span style={{ width: 5, height: 5, borderRadius: '50%', background: 'currentColor', flexShrink: 0 }} />
      {m.label}
    </span>
  )
}

function LiveDot({ on }) {
  return (
    <span style={{
      display: 'inline-flex', alignItems: 'center', gap: 7,
      fontSize: 12, fontWeight: 700,
      color: on ? 'var(--c-approved)' : 'var(--c-text-3)',
    }}>
      <span style={{
        width: 8, height: 8, borderRadius: '50%', flexShrink: 0,
        background: on ? 'var(--c-approved)' : 'var(--c-text-3)',
        boxShadow: on ? '0 0 0 3px var(--c-approved-bg)' : '0 0 0 3px var(--c-surface-2)',
      }} />
      {on ? 'مفعّل' : 'معطّل'}
    </span>
  )
}

function RowBtn({ children, danger, onClick, title, disabled }) {
  const [hov, setHov] = useState(false)
  const active = danger && hov && !disabled
  return (
    <button
      onClick={onClick} title={title} disabled={disabled}
      onMouseEnter={() => setHov(true)} onMouseLeave={() => setHov(false)}
      style={{
        width: 32, height: 32, borderRadius: 4,
        border: `1px solid ${active ? 'var(--c-rejected-border)' : 'var(--c-border)'}`,
        background: active ? 'var(--c-rejected-bg)' : 'var(--c-card)',
        color: active ? 'var(--c-rejected)' : 'var(--c-text-2)',
        display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
        cursor: disabled ? 'not-allowed' : 'pointer', transition: 'all .14s',
        opacity: disabled ? 0.45 : 1,
      }}
    >
      {children}
    </button>
  )
}

function Toggle({ on, onChange, labelledBy }) {
  return (
    <button
      type="button" role="switch" aria-checked={on} aria-labelledby={labelledBy}
      // The row around it toggles too; stop the click so it doesn't flip twice.
      onClick={e => { e.stopPropagation(); onChange(!on) }}
      style={{
        width: 42, height: 24, borderRadius: 999, border: 0,
        position: 'relative', flexShrink: 0, cursor: 'pointer',
        background: on ? 'var(--c-approved)' : 'var(--c-border-strong)',
        transition: 'background .16s ease',
      }}
    >
      {/* knob: inset-inline-end 3=off, 21=on — works for RTL where inline-end=left */}
      <span style={{
        position: 'absolute', top: 3,
        insetInlineEnd: on ? 21 : 3,
        width: 18, height: 18, borderRadius: '50%', background: 'var(--c-card)',
        boxShadow: '0 1px 3px rgba(14,22,19,0.25)',
        transition: 'inset-inline-end .16s ease',
        display: 'block',
      }} />
    </button>
  )
}

// ── Drawer primitives ─────────────────────────────────────────────────────────

function DrawerSection({ icon: Icon, label, first }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14, marginTop: first ? 0 : 26 }}>
      {Icon && <Icon size={15} style={{ color: 'var(--c-primary)', flexShrink: 0 }} />}
      <span style={{ fontSize: 13, fontWeight: 800, color: 'var(--c-text)' }}>{label}</span>
      <span style={{ flex: 1, height: 1, background: 'var(--c-border)' }} />
    </div>
  )
}

function FieldWrap({ label, htmlFor, required, error, hint, children }) {
  return (
    <div style={{ marginBottom: 16, minWidth: 0 }}>
      <label htmlFor={htmlFor} style={{ display: 'block', fontSize: 12, fontWeight: 700, color: 'var(--c-text)', marginBottom: 7 }}>
        {label}{required && <span style={{ color: 'var(--c-rejected)', marginRight: 3 }}>*</span>}
      </label>
      {children}
      {error ? (
        <div role="alert" style={{ display: 'flex', alignItems: 'flex-start', gap: 5, fontSize: 12, color: 'var(--c-rejected)', marginTop: 6, lineHeight: 1.6 }}>
          <AlertCircle size={13} style={{ flexShrink: 0, marginTop: 3 }} />
          {error}
        </div>
      ) : hint}
    </div>
  )
}

// A small status line under a field: grey until it is met, then green (or red
// when `state` says the value is wrong).
function FieldHint({ state = 'neutral', children }) {
  const color = state === 'ok' ? 'var(--c-approved)' : state === 'bad' ? 'var(--c-rejected)' : 'var(--c-text-3)'
  const Icon  = state === 'ok' ? Check : state === 'bad' ? X : null
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 12, color, marginTop: 6, lineHeight: 1.6 }}>
      {Icon ? <Icon size={13} style={{ flexShrink: 0 }} /> : <span style={{ width: 5, height: 5, borderRadius: '50%', background: 'currentColor', margin: '0 4px' }} />}
      {children}
    </div>
  )
}

function TextInput({ id, icon: Icon, type = 'text', placeholder, value, onChange, suffix, error, autoComplete, autoFocus, ltr }) {
  return (
    <div style={{
      display: 'flex', alignItems: 'center', gap: 9, height: 42, minWidth: 0,
      background: 'var(--c-surface)', border: `1.5px solid ${error ? 'var(--c-rejected)' : 'var(--c-border)'}`,
      borderRadius: 4, padding: '0 12px',
    }}>
      {Icon && <Icon size={15} style={{ color: 'var(--c-text-3)', flexShrink: 0 }} />}
      <input
        id={id} type={type} placeholder={placeholder} value={value} onChange={onChange}
        autoComplete={autoComplete} autoFocus={autoFocus} aria-invalid={Boolean(error)}
        spellCheck={false}
        style={{
          // minWidth 0: an <input> otherwise keeps its intrinsic ~20ch width and
          // shoves the suffix buttons out of the box in a half-width column.
          flex: 1, minWidth: 0, width: '100%', border: 0, outline: 0, background: 'transparent',
          fontFamily: 'var(--font-sans)', fontSize: 13, color: 'var(--c-text)',
          textAlign: 'right', direction: ltr ? 'ltr' : 'rtl',
        }}
      />
      {suffix}
    </div>
  )
}

function FieldIconBtn({ label, onClick, children }) {
  return (
    <button
      type="button" onClick={onClick} title={label} aria-label={label}
      className="hover:!text-[var(--c-text)] hover:!bg-[var(--c-surface-2)]"
      style={{
        width: 28, height: 28, margin: '0 -6px', flexShrink: 0, borderRadius: 4,
        border: 0, background: 'transparent', cursor: 'pointer', color: 'var(--c-text-2)',
        display: 'flex', alignItems: 'center', justifyContent: 'center', transition: 'all .12s',
      }}
    >
      {children}
    </button>
  )
}

function SelectInput({ id, placeholder, value, onChange, options, error, disabled }) {
  return (
    <select
      id={id} value={value} onChange={onChange} disabled={disabled} aria-invalid={Boolean(error)}
      style={{
        width: '100%', height: 42, border: `1.5px solid ${error ? 'var(--c-rejected)' : 'var(--c-border)'}`,
        borderRadius: 4, padding: '0 12px', background: 'var(--c-surface)',
        fontFamily: 'var(--font-sans)', fontSize: 13,
        color: value ? 'var(--c-text)' : 'var(--c-text-3)',
        outline: 'none', cursor: disabled ? 'not-allowed' : 'pointer', direction: 'rtl',
        opacity: disabled ? 0.6 : 1,
      }}
    >
      <option value="">{placeholder}</option>
      {options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  )
}

function ToggleRow({ title, desc, on, onChange }) {
  const labelId = useId()
  return (
    <div
      onClick={() => onChange(!on)}
      style={{
        display: 'flex', alignItems: 'center', gap: 14, padding: '13px 15px',
        borderRadius: 8, cursor: 'pointer', transition: 'all .14s',
        background: on ? 'rgba(29,84,70,0.035)' : 'var(--c-surface)',
        border: `1px solid ${on ? 'rgba(29,84,70,0.22)' : 'var(--c-border)'}`,
      }}
    >
      <div style={{ flex: 1, minWidth: 0 }}>
        <div id={labelId} style={{ fontSize: 13, fontWeight: 700, color: 'var(--c-text)' }}>{title}</div>
        <div style={{ fontSize: 12, color: 'var(--c-text-2)', marginTop: 2, lineHeight: 1.5 }}>{desc}</div>
      </div>
      <Toggle on={on} onChange={onChange} labelledBy={labelId} />
    </div>
  )
}

// ── Role picker card ──────────────────────────────────────────────────────────

const ROLES = [
  { key: 'admin',    label: 'مدير النظام',   desc: 'وصول كامل لجميع الإعدادات والصلاحيات', Icon: Crown, isChief: false },
  { key: 'manager',  label: 'مدير',          desc: 'يعتمد المستندات ويتابع الفريق',        Icon: Users, isChief: false },
  { key: 'chief',    label: 'الرئيس الأعلى', desc: 'الاعتماد النهائي — منصب واحد فقط',    Icon: Star,  isChief: true  },
  { key: 'employee', label: 'موظف',          desc: 'يرفع المستندات فقط',                   Icon: User,  isChief: false },
]

function RoleCard({ role, selected, onSelect }) {
  const { key, label, desc, Icon, isChief } = role
  const active = selected === key
  const accentChief = active && isChief

  return (
    <button
      type="button" role="radio" aria-checked={active}
      onClick={() => onSelect(key)}
      style={{
        display: 'flex', alignItems: 'flex-start', gap: 10, padding: 12, width: '100%',
        borderRadius: 8, cursor: 'pointer', textAlign: 'right', fontFamily: 'inherit',
        background: accentChief ? 'rgba(133,114,69,0.03)' : active ? 'rgba(29,84,70,0.03)' : 'var(--c-card)',
        border: `1.5px solid ${accentChief ? 'var(--c-accent)' : active ? 'var(--c-primary)' : 'var(--c-border)'}`,
        boxShadow: accentChief ? '0 0 0 3px var(--c-accent-tint)' : active ? '0 0 0 3px rgba(29,84,70,0.07)' : 'none',
        transition: 'all .14s',
      }}
    >
      <div style={{
        width: 32, height: 32, borderRadius: 4, flexShrink: 0,
        background: accentChief ? 'var(--c-accent)' : 'var(--c-surface)',
        color: accentChief ? 'var(--c-on-primary)' : 'var(--c-primary)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
      }}>
        <Icon size={15} />
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 13, fontWeight: 800, color: 'var(--c-text)' }}>{label}</div>
        <div style={{ fontSize: 12, color: 'var(--c-text-2)', marginTop: 2, lineHeight: 1.45 }}>{desc}</div>
      </div>
      <div style={{
        width: 18, height: 18, borderRadius: '50%', flexShrink: 0, marginTop: 1,
        border: `1.5px solid ${accentChief ? 'var(--c-accent)' : active ? 'var(--c-primary)' : 'var(--c-border-strong)'}`,
        background: accentChief ? 'var(--c-accent)' : active ? 'var(--c-primary)' : 'transparent',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        color: 'var(--c-on-primary)',
      }}>
        {active && (
          <svg width="10" height="8" viewBox="0 0 10 8" fill="none">
            <path d="M1 4L4 7L9 1" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        )}
      </div>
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
      <div
        onClick={() => { if (!dirty && !saving) onClose() }}
        style={{
          position: 'fixed', inset: 0, zIndex: 39,
          background: 'rgba(14,22,19,0.42)',
          backdropFilter: 'blur(2px)', WebkitBackdropFilter: 'blur(2px)',
        }}
      />

      {/* Drawer — pinned to inline-start (right in RTL) */}
      <div
        role="dialog" aria-modal="true" aria-labelledby={titleId}
        style={{
          position: 'fixed', top: 0, bottom: 0, insetInlineStart: 0,
          width: 'min(520px, 100vw)', background: 'var(--c-card)', zIndex: 40,
          boxShadow: '-14px 0 40px rgba(14,22,19,0.22)',
          display: 'flex', flexDirection: 'column',
          borderInlineEnd: '1px solid var(--c-border)',
        }}
      >
        {/* Head */}
        <div style={{
          padding: '20px 24px 18px', borderBottom: '1px solid var(--c-border)', flexShrink: 0,
          display: 'flex', alignItems: 'flex-start', gap: 14,
        }}>
          <div style={{
            width: 42, height: 42, borderRadius: 8, flexShrink: 0,
            background: 'var(--c-surface)', color: 'var(--c-primary)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}>
            {isEdit ? <Pencil size={18} /> : <UserPlus size={19} />}
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <h2 id={titleId} style={{ margin: '1px 0 4px', fontSize: 19, fontWeight: 800, color: 'var(--c-text)', letterSpacing: -0.3 }}>
              {isEdit ? 'تعديل بيانات المستخدم' : 'إضافة مستخدم جديد'}
            </h2>
            <p style={{ margin: 0, fontSize: 12.5, color: 'var(--c-text-2)', lineHeight: 1.6 }}>
              {isEdit
                ? 'عدّل بيانات الموظف أو صلاحياته وارتباطه بالإدارة.'
                : 'أكمل بيانات الموظف وحدّد دوره وارتباطه بالإدارة.'}
            </p>
          </div>
          {/* Close — at inline-end (left in RTL), clear of the title */}
          <button
            type="button" onClick={onClose} aria-label="إغلاق" title="إغلاق (Esc)"
            className="hover:!text-[var(--c-text)] hover:!border-[var(--c-border-strong)]"
            style={{
              width: 34, height: 34, borderRadius: 4, flexShrink: 0,
              background: 'var(--c-surface)', border: '1px solid var(--c-border)',
              color: 'var(--c-text-2)', cursor: 'pointer', transition: 'all .12s',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}
          >
            <X size={16} />
          </button>
        </div>

        <form
          noValidate autoComplete="off"
          onSubmit={e => { e.preventDefault(); handleSubmit() }}
          style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}
        >
          {/* Body */}
          <div style={{ flex: 1, overflowY: 'auto', overflowX: 'hidden', padding: '20px 24px 28px' }}>

            {/* Edit: identity card */}
            {isEdit && user && (
              <div style={{
                display: 'flex', alignItems: 'center', gap: 14, padding: 14,
                borderRadius: 8, marginBottom: 22,
                background: 'linear-gradient(120deg, var(--c-surface) 0%, var(--c-card) 80%)',
                border: '1px solid var(--c-border)',
              }}>
                <Avatar name={user.name} size={44} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 15, fontWeight: 800, color: 'var(--c-text)' }}>{user.name}</div>
                  <div style={{ fontSize: 12, color: 'var(--c-text-2)', marginTop: 2, overflow: 'hidden', textOverflow: 'ellipsis' }}>{user.email}</div>
                </div>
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
              <div style={{
                display: 'flex', alignItems: 'center', gap: 12, padding: '12px 14px',
                borderRadius: 8, background: 'var(--c-surface)', border: '1px dashed var(--c-border-strong)',
              }}>
                <Lock size={15} style={{ color: 'var(--c-text-3)', flexShrink: 0 }} />
                <span style={{ flex: 1, fontSize: 12.5, color: 'var(--c-text-2)', lineHeight: 1.6 }}>
                  كلمة المرور الحالية ستبقى كما هي.
                </span>
                <Button type="button" variant="ghost" style={{ height: 34, background: 'var(--c-card)' }} onClick={() => setChangingPw(true)}>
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
                  <Button type="button" variant="ghost" style={{ height: 34, fontSize: 12.5 }} onClick={generate}>
                    <WandSparkles size={14} />
                    توليد كلمة مرور قوية
                  </Button>
                  {isEdit && (
                    <Button type="button" variant="ghost" style={{ height: 34, fontSize: 12.5, border: 0 }} onClick={cancelPasswordChange}>
                      إبقاء كلمة المرور الحالية
                    </Button>
                  )}
                </div>
              </>
            )}

            {/* ── Role ── */}
            <DrawerSection icon={Shield} label="الدور والصلاحية" />

            <div role="radiogroup" aria-label="الدور" className="grid grid-cols-1 sm:grid-cols-2" style={{ gap: 10 }}>
              {ROLES.map(r => (
                <RoleCard key={r.key} role={r} selected={form.role} onSelect={v => set('role', v)} />
              ))}
            </div>

            {chiefTaken && (
              <div style={{
                display: 'flex', gap: 10, alignItems: 'flex-start',
                padding: '12px 14px', borderRadius: 8, marginTop: 10,
                background: 'var(--c-accent-tint)', fontSize: 12, lineHeight: 1.6, color: 'var(--c-accent-text)',
              }}>
                <AlertCircle size={15} style={{ color: 'var(--c-accent)', flexShrink: 0, marginTop: 1 }} />
                <span>تم تعيين رئيس أعلى بالفعل. لا يمكن أن يكون هناك أكثر من رئيس أعلى واحد في النظام.</span>
              </div>
            )}

            {/* ── Department / Section ── */}
            <DrawerSection icon={Building2} label="الإدارة والقسم والمكتب" />

            <div className="grid grid-cols-1 sm:grid-cols-2" style={{ gap: 12 }}>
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
              <div style={{ marginTop: 12, fontSize: 12.5, color: 'var(--c-text-2)', lineHeight: 1.7 }}>
                <span style={{ fontWeight: 700, color: 'var(--c-text)' }}>المدير المباشر: </span>
                <DirectManager manager={user?.direct_manager} inline />
                <div style={{ fontSize: 11.5, color: 'var(--c-text-3)' }}>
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

          {/* Footer */}
          <div style={{
            flexShrink: 0, borderTop: '1px solid var(--c-border)', background: 'var(--c-card)',
          }}>
            {error && (
              <div role="alert" style={{
                display: 'flex', gap: 9, alignItems: 'flex-start',
                padding: '10px 24px', background: 'var(--c-rejected-bg)',
                borderBottom: '1px solid var(--c-rejected-border)',
                fontSize: 12.5, color: 'var(--c-rejected)', lineHeight: 1.6,
              }}>
                <AlertCircle size={14} style={{ flexShrink: 0, marginTop: 2 }} />
                {error}
              </div>
            )}
            <div style={{ padding: '16px 24px', display: 'flex', gap: 10 }}>
              <Button
                type="submit" variant="primary" disabled={saving}
                style={{ flex: 2, height: 46, opacity: saving ? 0.75 : 1, cursor: saving ? 'wait' : 'pointer' }}
              >
                {saving
                  ? <><LoaderCircle size={16} style={{ animation: 'spin 0.9s linear infinite' }} /> جارٍ الحفظ…</>
                  : isEdit
                    ? <><Check size={16} /> حفظ التعديلات</>
                    : <><UserPlus size={16} /> إنشاء المستخدم</>}
              </Button>
              <Button type="button" variant="ghost" style={{ flex: 1, height: 46 }} onClick={onClose} disabled={saving}>
                إلغاء
              </Button>
            </div>
          </div>
        </form>
      </div>
    </>
  )
}

// ── Delete Confirmation Modal ──────────────────────────────────────────────────

function DeleteModal({ user, onClose, onConfirm }) {
  const [deleting, setDeleting] = useState(false)
  const [error, setError]       = useState('')

  const handleDelete = async () => {
    if (deleting) return
    setError('')
    setDeleting(true)
    try {
      await api.delete(`/admin/users/${user.id}`)
      onConfirm()
    } catch (e) {
      // 422 here is a rule the backend owns — deleting your own account, or a
      // deletion that would empty the administrator roster. Both arrive as a
      // plain `message`, and both are decided server-side under a lock, so the
      // sentence is shown as sent rather than second-guessed from the page's
      // (paginated, possibly stale) user list.
      setError(e.response?.data?.message ?? 'تعذّر حذف المستخدم.')
      setDeleting(false)
    }
  }

  return (
    <div style={{
      position: 'fixed', inset: 0, zIndex: 50,
      background: 'rgba(14,22,19,0.48)',
      backdropFilter: 'blur(2px)', WebkitBackdropFilter: 'blur(2px)',
      display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16,
    }}>
      <div style={{
        width: 'min(440px, calc(100vw - 32px))', background: 'var(--c-card)', borderRadius: 8,
        boxShadow: 'var(--sh-card-lg)', overflow: 'hidden',
      }}>
        <div style={{ padding: '26px 26px 22px', textAlign: 'center' }}>
          <div style={{
            width: 60, height: 60, borderRadius: 8, margin: '0 auto 16px',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            background: 'var(--c-rejected-bg)', color: 'var(--c-rejected)',
          }}>
            <Trash2 size={26} />
          </div>
          <h3 style={{ margin: '0 0 8px', fontSize: 19, fontWeight: 800, color: 'var(--c-text)' }}>
            حذف المستخدم
          </h3>
          <p style={{ margin: '0 auto', maxWidth: 340, fontSize: 13, color: 'var(--c-text-2)', lineHeight: 1.7 }}>
            هل أنت متأكد من حذف <strong>{user.name}</strong>؟ يمكنك استعادته لاحقاً من قائمة «المحذوفون».
          </p>
          {error && (
            <div style={{
              marginTop: 12, padding: '9px 14px', borderRadius: 4,
              background: 'var(--c-rejected-bg)', color: 'var(--c-rejected)',
              fontSize: 12.5, display: 'inline-block',
            }}>
              {error}
            </div>
          )}
        </div>
        <div style={{
          display: 'flex', gap: 10, padding: '16px 22px',
          borderTop: '1px solid var(--c-border)', background: 'var(--c-surface)',
        }}>
          <Button variant="danger" style={{ flex: 1, height: 46 }} onClick={handleDelete}>
            {deleting ? '...' : 'حذف'}
          </Button>
          <Button variant="ghost" style={{ flex: 1, height: 46 }} onClick={onClose}>
            إلغاء
          </Button>
        </div>
      </div>
    </div>
  )
}

// ── Skeleton row ──────────────────────────────────────────────────────────────

function SkeletonRow() {
  const widths = ['160px', '80px', '100px', '120px', '100px', '110px', '70px', '60px']
  return (
    <tr>
      <td style={{ padding: '14px 16px', width: 40 }}>
        <div style={{ width: 16, height: 16, borderRadius: 2, background: 'var(--c-surface-2)', animation: 'pulse 1.5s ease-in-out infinite' }} />
      </td>
      {widths.map((w, i) => (
        <td key={i} style={{ padding: '14px 16px' }}>
          <div style={{ height: 14, borderRadius: 3, background: 'var(--c-surface-2)', width: w, animation: 'pulse 1.5s ease-in-out infinite', animationDelay: `${i * 0.1}s` }} />
        </td>
      ))}
    </tr>
  )
}

// ── Main page ─────────────────────────────────────────────────────────────────

const TABLE_COLS = ['المستخدم', 'الدور', 'الإدارة', 'القسم', 'مكان العمل', 'المدير المباشر', 'تسجيل الحضور', 'إجراءات']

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
  const [search, setSearch]         = useState('')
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
      setDepts(res.data.departments?.data ?? res.data.departments ?? [])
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

  // Topbar action button → open create drawer
  useEffect(() => {
    const handler = () => setDrawer({ mode: 'create' })
    window.addEventListener('topbar:action', handler)
    return () => window.removeEventListener('topbar:action', handler)
  }, [])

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

  const metrics = [
    { Icon: Settings, label: 'مدير نظام', value: countOf('admin') },
    { Icon: Shield,   label: 'رئيس أعلى', value: countOf('chief') },
    { Icon: Users,    label: 'إجمالي',     value: counts.all },
  ]

  const tabs = [
    { key: 'all',      label: 'الكل',     count: counts.all },
    { key: 'manager',  label: 'مديرون',   count: counts.manager },
    { key: 'employee', label: 'موظفون',   count: counts.employee },
  ]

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
  return (
    <div style={{ padding: '28px clamp(16px, 4vw, 28px) 48px', maxWidth: 1180, margin: '0 auto' }}>

      {/* ── Page header ─────────────────────────────────────────────────────── */}
      <div style={{ marginBottom: 26 }}>
        <h1 style={{ margin: '0 0 5px', fontSize: 26, fontWeight: 800, color: 'var(--c-text)', letterSpacing: -0.5 }}>
          الأشخاص والصلاحيات
        </h1>
        <p style={{ margin: '0 0 20px', fontSize: 13.5, color: 'var(--c-text-2)', lineHeight: 1.6 }}>
          إدارة حسابات الموظفين وأدوارهم وارتباطاتهم بالإدارات والأقسام.
        </p>

        {/* Metric strip */}
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          {metrics.map(({ Icon, label, value }) => (
            <div key={label} style={{
              display: 'inline-flex', alignItems: 'center', gap: 9,
              background: 'var(--c-card)', border: '1px solid var(--c-border)',
              borderRadius: 8, padding: '9px 14px',
            }}>
              <div style={{
                width: 30, height: 30, borderRadius: 4, flexShrink: 0,
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                background: 'var(--c-surface)', color: 'var(--c-primary)',
              }}>
                <Icon size={15} />
              </div>
              <div>
                <div style={{ fontSize: 17, fontWeight: 800, color: 'var(--c-text)', letterSpacing: -0.3, lineHeight: 1, fontVariantNumeric: 'tabular-nums' }}>
                  {value}
                </div>
                <div style={{ fontSize: 12, color: 'var(--c-text-2)', fontWeight: 600, marginTop: 2 }}>{label}</div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* ── Main card ───────────────────────────────────────────────────────── */}
      <div style={{
        background: 'var(--c-card)', border: '1px solid var(--c-border)',
        borderRadius: 8, overflow: 'hidden', boxShadow: 'var(--sh-card)',
      }}>

        {/* Toolbar */}
        <div style={{
          padding: '14px 20px', borderBottom: '1px solid var(--c-border)',
          display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap',
        }}>
          {/* Title + count */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
            <Users size={17} style={{ color: 'var(--c-primary)' }} />
            <span style={{ fontSize: 15, fontWeight: 800, color: 'var(--c-text)' }}>
              {showDeleted ? 'المستخدمون المحذوفون' : 'قائمة المستخدمين'}
            </span>
            <span style={{
              fontSize: 12, fontWeight: 700, color: 'var(--c-text-2)',
              background: 'var(--c-surface-2)', borderRadius: 2, padding: '2px 9px',
            }}>
              {total} حسابات
            </span>
          </div>

          {/* Tabs */}
          <div style={{
            display: 'flex', gap: 4, alignItems: 'center',
            background: 'var(--c-surface)', borderRadius: 4, padding: 4,
          }}>
            {tabs.map(t => (
              <button
                key={t.key} onClick={() => { setRoleFilter(''); setTab(t.key) }}
                style={{
                  display: 'inline-flex', alignItems: 'center', gap: 6,
                  height: 30, padding: '0 12px', borderRadius: 4, border: 0,
                  background: tab === t.key ? 'var(--c-primary)' : 'transparent',
                  color: tab === t.key ? 'var(--c-on-primary)' : 'var(--c-text-2)',
                  fontFamily: 'var(--font-sans)', fontSize: 12.5, fontWeight: 700,
                  cursor: 'pointer', transition: 'all .14s',
                }}
              >
                {t.label}
                <span style={{
                  fontSize: 12, fontWeight: 800, borderRadius: 2, padding: '1px 7px',
                  background: tab === t.key ? 'rgba(255,255,255,0.2)' : 'var(--c-surface-2)',
                  color: tab === t.key ? 'var(--c-on-primary)' : 'var(--c-text-2)',
                }}>
                  {t.count}
                </span>
              </button>
            ))}
          </div>

          {/* Deleted accounts */}
          <button
            onClick={() => setShowDeleted(v => !v)}
            aria-pressed={showDeleted}
            title={showDeleted ? 'العودة إلى المستخدمين الحاليين' : 'عرض المستخدمين المحذوفين لاستعادتهم'}
            style={{
              display: 'inline-flex', alignItems: 'center', gap: 6,
              height: 38, padding: '0 12px', borderRadius: 4,
              border: showDeleted ? '1px solid var(--c-rejected)' : '1px solid var(--c-border)',
              background: showDeleted ? 'var(--c-rejected-bg)' : 'var(--c-card)',
              color: showDeleted ? 'var(--c-rejected)' : 'var(--c-text-2)',
              fontFamily: 'var(--font-sans)', fontSize: 12.5, fontWeight: 700,
              cursor: 'pointer', transition: 'all .14s',
            }}
          >
            <UserX size={14} />
            المحذوفون
          </button>

          <div style={{ flex: 1 }} />

          {/* Search */}
          <div style={{
            display: 'flex', alignItems: 'center', gap: 9,
            background: 'var(--c-surface)', border: '1px solid var(--c-border)',
            borderRadius: 4, padding: '0 12px', height: 38, minWidth: 220,
          }}>
            <Search size={14} style={{ color: 'var(--c-text-3)', flexShrink: 0 }} />
            <input
              value={search} onChange={e => setSearch(e.target.value)}
              placeholder="ابحث بالاسم أو البريد الإلكتروني..."
              style={{
                flex: 1, border: 0, outline: 0, background: 'transparent',
                fontFamily: 'var(--font-sans)', fontSize: 12.5, color: 'var(--c-text)', textAlign: 'right',
              }}
            />
          </div>

          {/* Role filter */}
          <select
            value={roleFilter} onChange={e => { setTab('all'); setRoleFilter(e.target.value) }}
            style={{
              height: 38, padding: '0 10px', borderRadius: 4,
              background: 'var(--c-card)', border: '1px solid var(--c-border)',
              fontFamily: 'var(--font-sans)', fontSize: 12.5, fontWeight: 600,
              color: roleFilter ? 'var(--c-text)' : 'var(--c-text-2)',
              cursor: 'pointer', direction: 'rtl', minWidth: 110, outline: 'none',
            }}
          >
            <option value="">الدور: الكل</option>
            <option value="admin">مدير النظام</option>
            <option value="chief">الرئيس الأعلى</option>
            <option value="manager">مدير</option>
            <option value="employee">موظف</option>
          </select>

          {/* Dept filter */}
          <select
            value={deptFilter} onChange={e => setDeptFilter(e.target.value)}
            style={{
              height: 38, padding: '0 10px', borderRadius: 4,
              background: 'var(--c-card)', border: '1px solid var(--c-border)',
              fontFamily: 'var(--font-sans)', fontSize: 12.5, fontWeight: 600,
              color: deptFilter ? 'var(--c-text)' : 'var(--c-text-2)',
              cursor: 'pointer', direction: 'rtl', minWidth: 130, outline: 'none',
            }}
          >
            <option value="">الإدارة: الكل</option>
            {departments.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>

          {/* Work location filter */}
          <select
            value={locationFilter} onChange={e => setLocationFilter(e.target.value)}
            style={{
              height: 38, padding: '0 10px', borderRadius: 4,
              background: 'var(--c-card)', border: '1px solid var(--c-border)',
              fontFamily: 'var(--font-sans)', fontSize: 12.5, fontWeight: 600,
              color: locationFilter ? 'var(--c-text)' : 'var(--c-text-2)',
              cursor: 'pointer', direction: 'rtl', minWidth: 130, outline: 'none',
            }}
          >
            <option value="">مكان العمل: الكل</option>
            {locations.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
          </select>
        </div>

        {/* Table */}
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ background: 'var(--c-surface)' }}>
                <th style={{ width: 44, padding: '11px 16px', textAlign: 'center', borderBottom: '1px solid var(--c-border)' }}>
                  <input type="checkbox" style={{ accentColor: 'var(--c-primary)', cursor: 'pointer' }} />
                </th>
                {TABLE_COLS.map(col => (
                  <th key={col} style={{
                    padding: '11px 16px', textAlign: 'right',
                    fontSize: 12, fontWeight: 700, color: 'var(--c-text-2)',
                    borderBottom: '1px solid var(--c-border)', whiteSpace: 'nowrap',
                  }}>
                    {col}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {loading
                ? [0, 1, 2].map(i => <SkeletonRow key={i} />)
                : users.map((u, idx) => (
                  <UserRow
                    key={u.id} user={u}
                    last={idx === users.length - 1}
                    isSelf={u.id === authUser?.id}
                    onEdit={() => setDrawer({ mode: 'edit', user: u })}
                    onDelete={() => setDelete(u)}
                    onPermissions={() => setPermsFor(u)}
                    deleted={showDeleted}
                    restoring={restoringId === u.id}
                    onRestore={() => handleRestore(u)}
                  />
                ))
              }
            </tbody>
          </table>
        </div>

        {/* Empty state */}
        {!loading && users.length === 0 && (
          <div className="site-grid-light" style={{ padding: '48px 20px', textAlign: 'center' }}>
            <Users size={32} style={{ color: 'var(--c-text-3)', marginBottom: 12 }} />
            <p style={{ margin: 0, color: 'var(--c-text-2)', fontSize: 14, fontWeight: 600 }}>
              {showDeleted ? 'لا يوجد مستخدمون محذوفون' : 'لا توجد نتائج'}
            </p>
          </div>
        )}

        {/* Pagination */}
        {lastPage > 1 && (
          <div style={{
            padding: '12px 20px', borderTop: '1px solid var(--c-border)',
            display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
          }}>
            <PagBtn disabled={page <= 1}      onClick={() => setPage(p => p - 1)}>‹</PagBtn>
            {Array.from({ length: lastPage }, (_, i) => i + 1).map(p => (
              <PagBtn key={p} active={p === page} onClick={() => setPage(p)}>{p}</PagBtn>
            ))}
            <PagBtn disabled={page >= lastPage} onClick={() => setPage(p => p + 1)}>›</PagBtn>
          </div>
        )}
      </div>

      {/* Drawer */}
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

      {/* Delete modal */}
      {deleteTarget && (
        <DeleteModal
          user={deleteTarget}
          onClose={() => setDelete(null)}
          onConfirm={handleDeleted}
        />
      )}
    </div>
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
  if (!manager) return <span style={{ color: 'var(--c-text-3)' }}>—</span>
  const via = MANAGER_OF[manager.unit?.type] ?? 'المدير'
  if (inline) return <span>{manager.name} <span style={{ color: 'var(--c-text-3)' }}>({via} «{manager.unit?.name}»)</span></span>
  return (
    <div>
      <div style={{ fontWeight: 600, color: 'var(--c-text)' }}>{manager.name}</div>
      <div style={{ fontSize: 11.5, color: 'var(--c-text-3)', marginTop: 2 }}>{via}</div>
    </div>
  )
}

// ── UserRow (separated to avoid hook-in-loop) ─────────────────────────────────
function UserRow({ user: u, last, isSelf, onEdit, onDelete, onPermissions, deleted, restoring, onRestore }) {
  const [hov, setHov] = useState(false)
  return (
    <tr
      onMouseEnter={() => setHov(true)} onMouseLeave={() => setHov(false)}
      style={{
        borderBottom: last ? 'none' : '1px solid var(--c-border)',
        background: hov ? 'rgba(29,84,70,0.015)' : 'transparent',
        transition: 'background .1s',
      }}
    >
      <td style={{ padding: '12px 16px', textAlign: 'center' }}>
        <input type="checkbox" style={{ accentColor: 'var(--c-primary)', cursor: 'pointer' }} />
      </td>
      <td style={{ padding: '12px 16px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <Avatar name={u.name} size={38} />
          <div>
            <div style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--c-text)' }}>{u.name}</div>
            <div style={{ fontSize: 12, color: 'var(--c-text-3)', marginTop: 2 }}>{u.email}</div>
          </div>
        </div>
      </td>
      <td style={{ padding: '12px 16px' }}>
        <RoleBadge role={u.role} />
      </td>
      <td style={{ padding: '12px 16px', fontSize: 13, color: 'var(--c-text-2)' }}>
        {u.department?.name ?? '—'}
      </td>
      <td style={{ padding: '12px 16px', fontSize: 13, color: 'var(--c-text-2)' }}>
        {u.section?.name ?? '—'}
        {u.office?.name && (
          <div style={{ fontSize: 11.5, color: 'var(--c-text-3)', marginTop: 2 }}>{u.office.name}</div>
        )}
      </td>
      <td style={{ padding: '12px 16px', fontSize: 13, color: 'var(--c-text-2)' }}>
        {u.work_location?.name ?? '—'}
      </td>
      <td style={{ padding: '12px 16px', fontSize: 13, color: 'var(--c-text-2)' }}>
        <DirectManager manager={u.direct_manager} />
      </td>
      <td style={{ padding: '12px 16px' }}>
        <LiveDot on={u.attendance_check} />
      </td>
      <td style={{ padding: '12px 16px' }}>
        {deleted ? (
          <RowBtn
            disabled={restoring}
            onClick={restoring ? undefined : onRestore}
            title="استعادة المستخدم"
          >
            {restoring
              ? <LoaderCircle size={14} style={{ animation: 'spin 0.9s linear infinite' }} />
              : <RotateCcw size={14} />}
          </RowBtn>
        ) : (
        <div style={{ display: 'inline-flex', gap: 6 }}>
          <RowBtn onClick={onEdit} title="تعديل المستخدم"><Pencil size={14} /></RowBtn>
          <RowBtn onClick={onPermissions} title="صلاحيات المستخدم"><ShieldCheck size={14} /></RowBtn>
          {/* The API refuses self-deletion with a 422; don't offer the action. */}
          <RowBtn
            danger disabled={isSelf}
            onClick={isSelf ? undefined : onDelete}
            title={isSelf ? 'لا يمكنك حذف حسابك الخاص' : 'حذف المستخدم'}
          >
            <Trash2 size={14} />
          </RowBtn>
        </div>
        )}
      </td>
    </tr>
  )
}

// ── Pagination button ─────────────────────────────────────────────────────────
function PagBtn({ children, active, disabled, onClick }) {
  return (
    <button
      onClick={onClick} disabled={disabled}
      style={{
        width: 32, height: 32, borderRadius: 4,
        cursor: disabled ? 'default' : 'pointer',
        border: active ? 'none' : '1px solid var(--c-border)',
        background: active ? 'var(--c-primary)' : 'var(--c-card)',
        color: active ? 'var(--c-on-primary)' : disabled ? 'var(--c-text-3)' : 'var(--c-text-2)',
        fontFamily: 'var(--font-sans)', fontWeight: active ? 700 : 400,
        fontSize: active ? 12.5 : 14,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        opacity: disabled ? 0.5 : 1,
      }}
    >
      {children}
    </button>
  )
}
