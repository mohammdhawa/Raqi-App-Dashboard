import { useState, useEffect, useCallback } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import api from '../services/api'
import { useToast } from '../components/ui/Toast'
import {
  DndContext, closestCenter,
  KeyboardSensor, PointerSensor, useSensor, useSensors,
} from '@dnd-kit/core'
import {
  SortableContext, sortableKeyboardCoordinates,
  verticalListSortingStrategy, useSortable, arrayMove,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import {
  LayoutTemplate, GripVertical, Pencil, Trash2, Plus, X, Check,
  AlertCircle, Type, Hash, CalendarDays, AlignLeft, ChevronDown, LayoutGrid, Info,
} from 'lucide-react'
import Button from '../components/ui/Button'
import { Page, PageHeader, EmptyState } from '../components/ui/page'
import { normalizeSchema } from '../components/documents/templateSchema'

// ── Field type registry ───────────────────────────────────────────────────────

const FIELD_TYPES = [
  { key: 'text',     label: 'نص',              icon: Type,         hint: 'سطر نصي قصير' },
  { key: 'number',   label: 'رقم',             icon: Hash,         hint: 'قيمة رقمية' },
  { key: 'date',     label: 'تاريخ',           icon: CalendarDays, hint: 'منتقي التاريخ' },
  { key: 'textarea', label: 'نص متعدد الأسطر', icon: AlignLeft,    hint: 'فقرة نصية' },
  { key: 'select',   label: 'اختيار',          icon: ChevronDown,  hint: 'قائمة خيارات' },
  { key: 'table',    label: 'جدول',            icon: LayoutGrid,   hint: 'جدول متعدد الصفوف' },
]

const FIELD_MAP = Object.fromEntries(FIELD_TYPES.map(t => [t.key, t]))

// ── Slug helper ───────────────────────────────────────────────────────────────

function slugify(s) {
  return s.trim().toLowerCase()
    .replace(/[\s-]+/g, '_')
    .replace(/[^\p{L}\p{N}_]/gu, '')
    .replace(/_+/g, '_')
}

// ── Primitive components ──────────────────────────────────────────────────────

function FieldWrap({ label, required, children, last }) {
  return (
    <div className="sn-field" style={last ? { marginBottom: 0 } : undefined}>
      <label>
        {label}
        {required && <span className="sn-req" aria-hidden="true">*</span>}
      </label>
      {children}
    </div>
  )
}

function TextInput({ placeholder, value, onChange, mono, disabled }) {
  return (
    <input
      className="sn-input" placeholder={placeholder} value={value} onChange={onChange} disabled={disabled}
      style={mono ? { fontFamily: 'var(--font-mono)', direction: 'ltr', textAlign: 'right' } : undefined}
    />
  )
}

function TextareaInput({ placeholder, value, onChange, rows = 3 }) {
  return <textarea className="sn-input" placeholder={placeholder} value={value} onChange={onChange} rows={rows} />
}

function Toggle({ checked, onChange, label }) {
  return (
    <button
      type="button" role="switch" aria-checked={checked} aria-label={label}
      className="sn-switch" onClick={() => onChange(!checked)}
    >
      <span />
    </button>
  )
}

function RowBtn({ children, danger, onClick, title }) {
  return (
    <button type="button" onClick={onClick} title={title} aria-label={title} className={`sn-iconbtn ${danger ? 'is-danger' : ''}`}>
      {children}
    </button>
  )
}

// ── Sortable field row ────────────────────────────────────────────────────────

function SortableField({ field, onEdit, onDelete }) {
  const {
    attributes, listeners, setNodeRef,
    transform, transition, isDragging,
  } = useSortable({ id: field.key })

  const ft = FIELD_MAP[field.type]
  const FieldIcon = ft?.icon ?? Type

  return (
    <div
      ref={setNodeRef}
      className={`sn-fieldrow ${isDragging ? 'is-dragging' : ''}`}
      style={{ transform: CSS.Transform.toString(transform), transition }}
    >
      <button type="button" {...attributes} {...listeners} className="sn-grip" aria-label={`إعادة ترتيب ${field.label}`}>
        <GripVertical size={15} />
      </button>
      <div className="sn-titlecell" style={{ minWidth: 0 }}>
        <b>{field.label}</b>
        <small className="num" style={{ textAlign: 'right' }}>{field.key}</small>
      </div>
      <span className="sn-fieldtype"><FieldIcon size={14} aria-hidden="true" /> {ft?.label ?? field.type}</span>
      <span className={`sn-pill ${field.required ? 'sn-tone-sand' : 'sn-tone-muted'}`}>{field.required ? 'مطلوب' : 'اختياري'}</span>
      <div className="sn-rowactions">
        <RowBtn onClick={() => onEdit(field)} title="تعديل الحقل"><Pencil size={14} /></RowBtn>
        <RowBtn danger onClick={() => onDelete(field.key)} title="حذف الحقل"><Trash2 size={14} /></RowBtn>
      </div>
    </div>
  )
}

// ── Field panel (add / edit) ──────────────────────────────────────────────────

function OptionRows({ items, render, onAdd, onRemove, addLabel }) {
  return (
    <>
      {items.map((item, i) => (
        <div key={i} style={{ display: 'flex', gap: 6, marginBottom: 6 }}>
          {render(item, i)}
          {items.length > 1 && (
            <RowBtn onClick={() => onRemove(i)} title="إزالة"><X size={14} /></RowBtn>
          )}
        </div>
      ))}
      <button type="button" className="sn-addrow" style={{ minHeight: 36, justifyContent: 'center' }} onClick={onAdd}>
        <Plus size={14} aria-hidden="true" /> {addLabel}
      </button>
    </>
  )
}

function FieldPanel({ initial, onSave, onCancel }) {
  const isEdit = !!initial
  const [step, setStep]         = useState(isEdit ? 'form' : 'pick')
  const [selectedType, setType] = useState(isEdit ? FIELD_MAP[initial.type] : null)
  const [label, setLabel]       = useState(initial?.label ?? '')
  const [key, setKey]           = useState(initial?.key ?? '')
  const [required, setRequired] = useState(initial?.required ?? false)
  const [options, setOptions]   = useState(initial?.options?.length ? initial.options : ['', ''])
  const [columns, setColumns]   = useState(initial?.columns?.length ? initial.columns : [{ key: '', label: '' }, { key: '', label: '' }])

  const handleLabelChange = e => {
    const v = e.target.value
    setLabel(v)
    if (!isEdit && (!key || key === slugify(label))) setKey(slugify(v))
  }

  const handleSave = () => {
    if (!label.trim() || !key.trim() || !selectedType) return
    const field = { key: key.trim(), label: label.trim(), type: selectedType.key, required }
    if (selectedType.key === 'select') {
      field.options = options.map(o => o.trim()).filter(Boolean)
    }
    if (selectedType.key === 'table') {
      field.columns = columns
        .filter(c => c.label.trim())
        .map(c => ({ key: c.key || slugify(c.label), label: c.label.trim() }))
    }
    onSave(field)
  }

  if (step === 'pick') {
    return (
      <div className="sn-fieldpanel">
        <div className="sn-fieldpanel-title">اختر نوع الحقل</div>
        <div className="sn-typegrid">
          {FIELD_TYPES.map(ft => {
            const Icon = ft.icon
            return (
              <button key={ft.key} type="button" className="sn-choice" onClick={() => { setType(ft); setStep('form') }}>
                <span className="sn-tile sn-tone-sage" style={{ width: 32, height: 32 }}><Icon size={15} /></span>
                <span style={{ minWidth: 0 }}>
                  <b>{ft.label}</b>
                  <small>{ft.hint}</small>
                </span>
              </button>
            )
          })}
        </div>
        <Button variant="ghost" size="sm" onClick={onCancel} style={{ marginTop: 10 }}>إلغاء</Button>
      </div>
    )
  }

  const Icon = selectedType?.icon ?? Type
  return (
    <div className="sn-fieldpanel">
      <div className="sn-fieldpanel-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <span className="sn-tile sn-tone-sage" style={{ width: 28, height: 28 }}><Icon size={14} /></span>
        {isEdit ? 'تعديل الحقل' : `حقل ${selectedType?.label}`}
        {!isEdit && (
          <span style={{ marginInlineStart: 'auto' }}>
            <RowBtn onClick={() => setStep('pick')} title="تغيير النوع"><X size={14} /></RowBtn>
          </span>
        )}
      </div>

      <div className="sn-fieldpair">
        <FieldWrap label="اسم الحقل" required>
          <TextInput placeholder="مثال: عنوان العقد" value={label} onChange={handleLabelChange} />
        </FieldWrap>
        <FieldWrap label="المفتاح (key)" required>
          <TextInput placeholder="contract_title" value={key} onChange={e => setKey(e.target.value)} mono disabled={isEdit} />
        </FieldWrap>
      </div>

      {selectedType?.key === 'select' && (
        <FieldWrap label="خيارات القائمة" required>
          <OptionRows
            items={options} addLabel="إضافة خيار"
            onAdd={() => setOptions([...options, ''])}
            onRemove={i => setOptions(options.filter((_, j) => j !== i))}
            render={(opt, i) => (
              <input
                className="sn-input" placeholder={`خيار ${i + 1}`} value={opt} style={{ minHeight: 36 }}
                onChange={e => { const next = [...options]; next[i] = e.target.value; setOptions(next) }}
              />
            )}
          />
        </FieldWrap>
      )}

      {selectedType?.key === 'table' && (
        <FieldWrap label="أعمدة الجدول" required>
          <OptionRows
            items={columns} addLabel="إضافة عمود"
            onAdd={() => setColumns([...columns, { key: '', label: '' }])}
            onRemove={i => setColumns(columns.filter((_, j) => j !== i))}
            render={(col, i) => (
              <input
                className="sn-input" placeholder={`اسم العمود ${i + 1}`} value={col.label} style={{ minHeight: 36 }}
                onChange={e => {
                  const next = [...columns]
                  next[i] = { key: slugify(e.target.value), label: e.target.value }
                  setColumns(next)
                }}
              />
            )}
          />
        </FieldWrap>
      )}

      <div className="sn-switchrow" style={{ marginBottom: 14 }}>
        <b>حقل مطلوب</b>
        <Toggle checked={required} onChange={setRequired} label="حقل مطلوب" />
      </div>

      <div style={{ display: 'flex', gap: 8 }}>
        <Button onClick={handleSave}>
          {isEdit ? <Check size={15} /> : <Plus size={15} />}
          {isEdit ? 'حفظ التعديل' : 'إضافة الحقل'}
        </Button>
        <Button variant="ghost" onClick={onCancel}>إلغاء</Button>
      </div>
    </div>
  )
}

// ── Edit field modal ──────────────────────────────────────────────────────────

function EditFieldModal({ field, onSave, onClose }) {
  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div className="sn-overlay" onMouseDown={e => { if (e.target === e.currentTarget) onClose() }}>
      <div className="sn-dialog" role="dialog" aria-modal="true" aria-label="تعديل الحقل" style={{ width: 'min(520px, 100%)' }}>
        <div className="sn-cardtop" style={{ borderBottom: '1px solid var(--c-border)' }}>
          <div className="sn-cardhead">
            <h2>تعديل الحقل</h2>
            <RowBtn onClick={onClose} title="إغلاق"><X size={16} /></RowBtn>
          </div>
        </div>
        <div style={{ padding: 18 }}>
          <FieldPanel initial={field} onSave={updated => { onSave(updated); onClose() }} onCancel={onClose} />
        </div>
      </div>
    </div>
  )
}

// ── Live preview ──────────────────────────────────────────────────────────────

function LivePreview({ name, fields }) {
  return (
    <section className="sn-card is-pad">
      <div className="sn-cardhead"><h2>معاينة النموذج</h2></div>
      <div className="sn-paper sn-formpaper">
        <img src="/assets/sunaa-mark.png" alt="" width="40" height="40" style={{ objectFit: 'contain' }} />
        <h3>{name || 'اسم القالب'}</h3>
        <p className="sn-formpaper-org">صُنع للإنشاءات</p>
        <hr />
        {fields.length === 0 && <p className="sn-formpaper-empty">أضف حقولاً لرؤية المعاينة</p>}
        {fields.map(field => (
          <div key={field.key} className="sn-formpaper-field">
            <span>
              {field.label}
              {field.required && <em aria-hidden="true">*</em>}
            </span>
            {field.type === 'table' ? (
              field.columns?.length > 0 ? (
                <div className="sn-formpaper-table" style={{ gridTemplateColumns: `repeat(${field.columns.length}, 1fr)` }}>
                  {field.columns.map(col => <b key={col.key}>{col.label}</b>)}
                  {field.columns.map(col => <i key={col.key} />)}
                </div>
              ) : <small>لم تُحدَّد أعمدة بعد</small>
            ) : field.type === 'select' ? (
              <small>{field.options?.length ? field.options.join(' / ') : 'قائمة خيارات'}</small>
            ) : (
              <i className={field.type === 'textarea' ? 'is-tall' : undefined} />
            )}
          </div>
        ))}
      </div>
    </section>
  )
}

// ── Skeleton loader ───────────────────────────────────────────────────────────

function BuilderSkeleton() {
  return (
    <div className="sn-formsplit">
      <div className="sn-stack">
        {[4, 3].map((rows, c) => (
          <div key={c} className="sn-card is-pad">
            <span className="sn-skel" style={{ width: 140, height: 18 }} />
            {Array.from({ length: rows }, (_, i) => (
              <span key={i} className="sn-skel" style={{ height: 41, marginTop: 14, animationDelay: `${i * 0.08}s` }} />
            ))}
          </div>
        ))}
      </div>
      <div className="sn-card is-pad">
        <span className="sn-skel" style={{ width: 120, height: 18 }} />
        <span className="sn-skel" style={{ height: 320, marginTop: 14 }} />
      </div>
    </div>
  )
}


// ── Main page ─────────────────────────────────────────────────────────────────

export default function TemplateBuilderPage() {
  const { id }   = useParams()
  const isNew    = !id
  const navigate = useNavigate()
  const toast    = useToast()

  const [template, setTemplate]   = useState(null)
  const [loading, setLoading]     = useState(true)
  const [saving, setSaving]       = useState(false)
  const [saveError, setSaveError] = useState('')
  const [showAddPanel, setShowAdd] = useState(false)
  const [editingField, setEditing] = useState(null)

  const [settings, setSettings] = useState({
    name: '', slug: '', type: '', layout_key: '', description: '', is_active: true,
  })
  const setSetting = (k, v) => setSettings(s => ({ ...s, [k]: v }))

  const [fields, setFields] = useState([])

  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )

  // ── Load ───────────────────────────────────────────────────────────────────

  const load = useCallback(async () => {
    if (isNew) {
      setLoading(false)
      window.dispatchEvent(new CustomEvent('topbar:builder-name', { detail: { name: '' } }))
      return
    }
    setLoading(true)
    try {
      const res = await api.get(`/document-templates/${id}`)
      const tpl = res.data.template ?? res.data
      setTemplate(tpl)
      setSettings({
        name:        tpl.name        ?? '',
        slug:        tpl.slug        ?? '',
        type:        tpl.type        ?? '',
        layout_key:  tpl.layout_key  ?? '',
        description: tpl.description ?? '',
        is_active:   tpl.is_active   ?? true,
      })
      setFields(normalizeSchema(tpl.fields_schema))
      window.dispatchEvent(new CustomEvent('topbar:builder-name', { detail: { name: tpl.name } }))
    } catch {
      navigate('/admin/templates')
    } finally {
      setLoading(false)
    }
  }, [id, navigate, isNew])

  useEffect(() => { load() }, [load])

  // Keep topbar breadcrumb in sync with name
  useEffect(() => {
    if (settings.name) {
      window.dispatchEvent(new CustomEvent('topbar:builder-name', { detail: { name: settings.name } }))
    }
  }, [settings.name])

  // ── Save ───────────────────────────────────────────────────────────────────

  const handleSave = async () => {
    setSaveError('')
    if (!settings.name.trim() || !settings.slug.trim() || !settings.type.trim()) {
      setSaveError('يرجى تعبئة اسم القالب والمعرّف والنوع.')
      return
    }
    if (fields.length === 0) {
      setSaveError('أضف حقلاً واحداً على الأقل قبل الحفظ.')
      return
    }
    setSaving(true)
    try {
      const payload = {
        ...settings,
        layout_key: settings.layout_key.trim() || 'contract_standard',
        fields_schema: fields,
      }
      if (isNew) {
        const res = await api.post('/admin/document-templates', payload)
        const created = res.data.template ?? res.data
        toast.success('تم إنشاء القالب بنجاح')
        navigate(`/admin/templates/${created.id}/edit`, { replace: true })
        return
      }
      const res = await api.patch(`/admin/document-templates/${id}`, payload)
      const updated = res.data.template ?? res.data
      setTemplate(updated)
      toast.success('تم حفظ القالب بنجاح')
    } catch (e) {
      const errs = e.response?.data?.errors
      setSaveError(errs
        ? Object.values(errs).flat().join(' — ')
        : e.response?.data?.message ?? 'حدث خطأ أثناء الحفظ.')
    } finally {
      setSaving(false)
    }
  }

  // ── DnD ────────────────────────────────────────────────────────────────────

  const handleDragEnd = ({ active, over }) => {
    if (!over || active.id === over.id) return
    setFields(fs => {
      const oi = fs.findIndex(f => f.key === active.id)
      const ni = fs.findIndex(f => f.key === over.id)
      return arrayMove(fs, oi, ni)
    })
  }

  // ── Field actions ──────────────────────────────────────────────────────────

  const handleAddField = f => { setFields(fs => [...fs, f]); setShowAdd(false) }
  const handleUpdateField = f => { setFields(fs => fs.map(x => x.key === f.key ? f : x)); setEditing(null) }
  const handleDeleteField = key => setFields(fs => fs.filter(f => f.key !== key))

  const nextVersion = (template?.version ?? 1) + 1

  // ── Render ─────────────────────────────────────────────────────────────────

  return (
    <Page>
      <PageHeader
        title={isNew ? 'قالب جديد' : 'تحرير قالب'}
        subtitle={isNew
          ? 'حدّد خصائص القالب والحقول التي يعبّئها الموظف عند إنشاء مستند من هذا النوع.'
          : 'تحديد خصائص النموذج والحقول التي يعبّئها الموظف.'}
        aside={!loading && (
          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            {!isNew && template?.version && <span className="sn-pill sn-tone-sky num">v{template.version}</span>}
            <span className={`sn-pill ${settings.is_active ? 'sn-tone-sage' : 'sn-tone-muted'}`}>
              {settings.is_active ? 'مفعّل' : 'معطّل'}
            </span>
          </div>
        )}
        actions={(
          <>
            <Button variant="ghost" onClick={() => navigate('/admin/templates')}>العودة للقوالب</Button>
            <Button onClick={handleSave} disabled={saving || loading}>
              <Check size={16} /> {saving ? 'جارٍ الحفظ...' : (isNew ? 'إنشاء القالب' : 'حفظ القالب')}
            </Button>
          </>
        )}
      />

      {saveError && (
        <div className="sn-note is-error" role="alert">
          <AlertCircle size={15} aria-hidden="true" />
          <div style={{ flex: 1 }}>{saveError}</div>
          <RowBtn onClick={() => setSaveError('')} title="إخفاء"><X size={14} /></RowBtn>
        </div>
      )}

      {loading ? <BuilderSkeleton /> : (
        <div className="sn-formsplit">
          <div className="sn-stack">
            {/* Settings */}
            <section className="sn-card is-pad">
              <div className="sn-cardhead"><h2>بيانات القالب</h2></div>
              <div className="sn-fieldpair">
                <FieldWrap label="اسم القالب" required>
                  <TextInput placeholder="عقد توريد" value={settings.name} onChange={e => setSetting('name', e.target.value)} />
                </FieldWrap>
                <FieldWrap label="المعرّف (slug)" required>
                  <TextInput placeholder="supply-contract" value={settings.slug} onChange={e => setSetting('slug', e.target.value)} mono />
                </FieldWrap>
                <FieldWrap label="النوع" required>
                  <TextInput placeholder="عقد" value={settings.type} onChange={e => setSetting('type', e.target.value)} />
                </FieldWrap>
                <FieldWrap label="مفتاح التخطيط (layout_key)" required>
                  <TextInput placeholder="contract_standard" value={settings.layout_key} onChange={e => setSetting('layout_key', e.target.value)} mono />
                </FieldWrap>
              </div>
              <FieldWrap label="الوصف">
                <TextareaInput placeholder="وصف اختياري للقالب..." value={settings.description} onChange={e => setSetting('description', e.target.value)} rows={2} />
              </FieldWrap>

              <div className="sn-switchrow" style={{ borderTop: '1px solid var(--c-border)', paddingTop: 14 }}>
                <div>
                  <b>القالب مفعّل</b>
                  <small>يظهر القالب للمنشئين عند إنشاء مستند جديد</small>
                </div>
                <Toggle checked={settings.is_active} onChange={v => setSetting('is_active', v)} label="القالب مفعّل" />
              </div>

              {!isNew && (
                <div className="sn-note is-info" style={{ marginTop: 14, marginBottom: 0 }}>
                  <Info size={15} aria-hidden="true" />
                  <div>أي تعديل على الحقول يرفع رقم النسخة تلقائياً إلى <span className="num">v{nextVersion}</span> مع الحفاظ على المستندات المرتبطة بالنسخ السابقة.</div>
                </div>
              )}
            </section>

            {/* Fields */}
            <section className="sn-card">
              <div className="sn-cardtop">
                <div className="sn-cardhead">
                  <div>
                    <h2>حقول النموذج</h2>
                    <p>{fields.length.toLocaleString('ar-EG')} حقل · اسحب المقبض لتغيير الترتيب</p>
                  </div>
                  {!showAddPanel && (
                    <Button variant="ghost" size="sm" onClick={() => setShowAdd(true)}><Plus size={15} /> إضافة حقل</Button>
                  )}
                </div>
              </div>

              <div style={{ overflowX: 'auto' }}>
                <div style={{ minWidth: 560 }}>
                  {fields.length > 0 && (
                    <div className="sn-fieldrow is-head" aria-hidden="true">
                      <span />
                      <span>اسم الحقل</span>
                      <span>النوع</span>
                      <span>الإلزام</span>
                      <span />
                    </div>
                  )}
                  <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
                    <SortableContext items={fields.map(f => f.key)} strategy={verticalListSortingStrategy}>
                      {fields.map(field => (
                        <SortableField key={field.key} field={field} onEdit={setEditing} onDelete={handleDeleteField} />
                      ))}
                    </SortableContext>
                  </DndContext>
                </div>
              </div>

              {fields.length === 0 && !showAddPanel && (
                <EmptyState icon={LayoutTemplate} title="لا توجد حقول بعد" hint="أضف حقلاً ليظهر في نموذج المستند." />
              )}

              {showAddPanel && (
                <div style={{ padding: 16, borderTop: '1px solid var(--c-border)' }}>
                  <FieldPanel onSave={handleAddField} onCancel={() => setShowAdd(false)} />
                </div>
              )}
            </section>
          </div>

          <div className="sn-sticky">
            <LivePreview name={settings.name} fields={fields} />
          </div>
        </div>
      )}

      {editingField && (
        <EditFieldModal field={editingField} onSave={handleUpdateField} onClose={() => setEditing(null)} />
      )}
    </Page>
  )
}
