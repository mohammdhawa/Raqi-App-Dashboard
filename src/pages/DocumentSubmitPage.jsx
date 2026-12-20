import { useState, useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import api from '../services/api'
import { useToast } from '../components/ui/Toast'
import Button from '../components/ui/Button'
import { FileText, X, LayoutTemplate, AlertCircle, FileUp, Plus, Check } from 'lucide-react'
import { Page, PageHeader, Tabs, SearchField, EmptyState } from '../components/ui/page'
import ApproverPicker from '../components/documents/ApproverPicker'
import TemplateFieldForm, { getInitialFieldValues, validateFieldValues } from '../components/documents/TemplateFieldForm'
import { extractErrorMessage } from '../components/documents/shared'

const UPLOAD_EXTS = ['pdf', 'doc', 'docx', 'jpg', 'jpeg', 'png', 'webp']
const ATTACHMENT_EXTS = ['pdf', 'doc', 'docx', 'jpg', 'jpeg', 'png', 'webp', 'xlsx', 'xls']

// The two limits are different, and were the same here until now: the primary
// document is capped at 20 MB (`file` → max:20480) while each attachment gets
// 50 MB (`attachments.*` → max:51200). A 30 MB PDF used to reach the server
// and come back as a validation error.
const MAX_DOCUMENT_MB = 20
const MAX_ATTACHMENT_MB = 50
const MAX_DOCUMENT_SIZE = MAX_DOCUMENT_MB * 1024 * 1024
const MAX_ATTACHMENT_SIZE = MAX_ATTACHMENT_MB * 1024 * 1024
const MAX_ATTACHMENTS = 10

// Stable machine-readable codes the backend promises not to change. Branching
// on these rather than on the Arabic message or the status.
const ERR_GENERATION_DISABLED = 'document_generation_disabled'
const ERR_DUPLICATE_EXPORT    = 'duplicate_export_number'
const ERR_COUNTER_UNINIT      = 'counter_not_initialized'

const WORKFLOW_MODES = [
  { key: 'sequential', label: 'تسلسلي', desc: 'يعتمد المعتمدون المستند بالترتيب المحدد، كل واحد بعد الآخر.' },
  { key: 'parallel', label: 'متوازي', desc: 'يمكن لجميع المعتمدين الاطلاع على المستند واعتماده في أي وقت.' },
]

// ── Helpers ───────────────────────────────────────────────────────────────────

function formatFileSize(bytes) {
  if (bytes < 1024) return `${bytes} بايت`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} ك.ب`
  return `${(bytes / 1024 / 1024).toFixed(2)} م.ب`
}

function validateFile(file, allowedExts, maxBytes, maxMb) {
  const ext = file.name.split('.').pop()?.toLowerCase()
  if (!ext || !allowedExts.includes(ext)) {
    return `صيغة الملف غير مدعومة (الصيغ المسموحة: ${allowedExts.join('، ')})`
  }
  if (file.size > maxBytes) {
    return `حجم الملف يتجاوز الحد الأقصى المسموح به (${maxMb} ميجابايت)`
  }
  return null
}

/** Recursively appends a (possibly nested) value to FormData using bracket notation. */
function appendFormData(fd, key, value) {
  if (value === undefined || value === null) return
  if (Array.isArray(value)) {
    value.forEach((v, i) => appendFormData(fd, `${key}[${i}]`, v))
  } else if (value instanceof File) {
    fd.append(key, value)
  } else if (typeof value === 'object') {
    Object.entries(value).forEach(([k, v]) => appendFormData(fd, key ? `${key}[${k}]` : k, v))
  } else {
    fd.append(key, value)
  }
}

// ── Field primitives ──────────────────────────────────────────────────────────

function FieldWrap({ label, required, error, hint, children, last }) {
  return (
    <div className="sn-field" style={last ? { marginBottom: 0 } : undefined}>
      <label>
        {label}
        {required && <span className="sn-req" aria-hidden="true">*</span>}
      </label>
      {children}
      {hint && !error && <div className="sn-field-hint">{hint}</div>}
      {error && <div className="sn-field-error" role="alert">{error}</div>}
    </div>
  )
}

function TextInput({ value, onChange, placeholder, type = 'text', error, maxLength }) {
  return (
    <input
      className={`sn-input ${error ? 'is-error' : ''}`}
      type={type} value={value ?? ''} onChange={e => onChange(e.target.value)}
      placeholder={placeholder} maxLength={maxLength} aria-invalid={Boolean(error)}
      style={type === 'number' ? { direction: 'ltr', textAlign: 'right', fontFamily: 'var(--font-mono)' } : undefined}
    />
  )
}

function TextareaInput({ value, onChange, placeholder, rows = 4, maxLength, error }) {
  return (
    <textarea
      className={`sn-input ${error ? 'is-error' : ''}`}
      value={value ?? ''} onChange={e => onChange(e.target.value)} rows={rows} maxLength={maxLength}
      placeholder={placeholder} aria-invalid={Boolean(error)}
    />
  )
}

function SubHead({ children, action }) {
  return (
    <div className="sn-subhead">
      <h3>{children}</h3>
      {action}
    </div>
  )
}

// ── File dropzone (single file — upload tab) ─────────────────────────────────

function FileDropzone({ file, onSelect, onRemove, accept, hint, error }) {
  const inputRef = useRef(null)
  const [dragOver, setDragOver] = useState(false)

  function handleDrop(e) {
    e.preventDefault()
    setDragOver(false)
    if (e.dataTransfer.files?.[0]) onSelect(e.dataTransfer.files[0])
  }

  return (
    <div>
      <input
        ref={inputRef} type="file" accept={accept} hidden
        onChange={e => { if (e.target.files?.[0]) onSelect(e.target.files[0]); e.target.value = '' }}
      />
      {!file ? (
        <button
          type="button"
          className={`sn-upload ${dragOver ? 'is-over' : ''} ${error ? 'is-error' : ''}`}
          onClick={() => inputRef.current?.click()}
          onDragOver={e => { e.preventDefault(); setDragOver(true) }}
          onDragLeave={() => setDragOver(false)}
          onDrop={handleDrop}
        >
          <span className="sn-upload-main"><FileUp size={17} aria-hidden="true" /> اختر الملف أو أسقطه هنا</span>
          {hint && <small>{hint}</small>}
        </button>
      ) : (
        <FileRow file={file} onRemove={onRemove} big />
      )}
      {error && <div className="sn-field-error" role="alert">{error}</div>}
    </div>
  )
}

function FileRow({ file, onRemove, big }) {
  return (
    <div className={`sn-filerow ${big ? 'is-big' : ''}`}>
      <span className="sn-tile sn-tone-sage" style={{ width: big ? 40 : 32, height: big ? 40 : 32 }}>
        <FileText size={big ? 18 : 15} />
      </span>
      <div style={{ flex: 1, minWidth: 0 }}>
        <b>{file.name}</b>
        <small>{formatFileSize(file.size)}</small>
      </div>
      <button type="button" className="sn-iconbtn is-danger" onClick={onRemove} aria-label={`إزالة ${file.name}`} title="إزالة">
        <X size={15} />
      </button>
    </div>
  )
}

// ── Template card (generate tab) ─────────────────────────────────────────────

function TemplateCard({ tpl, active, onSelect }) {
  const Tag = active ? 'div' : 'button'
  return (
    <Tag
      {...(active ? {} : { type: 'button', onClick: onSelect })}
      className={`sn-choice ${active ? 'is-on' : ''}`}
    >
      <span className="sn-tile sn-tone-sage" style={{ width: 38, height: 38 }}><LayoutTemplate size={17} /></span>
      <span style={{ minWidth: 0, flex: 1 }}>
        <b>{tpl.name}</b>
        {tpl.type && <small>{tpl.type}</small>}
        {tpl.description && <small className="sn-clamp2">{tpl.description}</small>}
      </span>
    </Tag>
  )
}

// ── Main page ──────────────────────────────────────────────────────────────────

export default function DocumentSubmitPage() {
  const navigate = useNavigate()
  const toast = useToast()
  const attachInputRef = useRef(null)

  const [tab, setTab] = useState('upload')

  // Common fields
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [workflowMode, setWorkflowMode] = useState('sequential')
  const [approverIds, setApproverIds] = useState([])

  const [errors, setErrors] = useState({})
  const [submitError, setSubmitError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  // Template-based generation is behind a server killswitch
  // (config/document.php → generation_enabled, default off) that this client
  // cannot read: there is no capability endpoint, and with the switch off
  // GET /document-templates simply serves an empty list — identical to a
  // deployment that has no active templates. So generation is never assumed to
  // work; it is only ever discovered to be off, by the 403 the POST returns.
  const [generationDisabled, setGenerationDisabled] = useState(false)

  // A rejected approver has to be re-picked and re-confirmed rather than
  // silently resubmitted, so a stale selection can't be sent twice.
  const [approverRefreshKey, setApproverRefreshKey] = useState(0)
  const [staleApproverIds, setStaleApproverIds] = useState([])

  // Upload tab
  const [file, setFile] = useState(null)

  // Generate tab
  const [templates, setTemplates] = useState([])
  const [templatesLoading, setTemplatesLoading] = useState(true)
  const [templateSearch, setTemplateSearch] = useState('')
  const [selectedTemplateId, setSelectedTemplateId] = useState(null)
  const [template, setTemplate] = useState(null)
  const [templateLoading, setTemplateLoading] = useState(false)
  const [fieldValues, setFieldValues] = useState({})
  const [counters, setCounters] = useState(null)
  const [exportNumber, setExportNumber] = useState('')
  const [importNumber, setImportNumber] = useState('')
  const [attachments, setAttachments] = useState([])

  // Fetch active templates (debounced search)
  useEffect(() => {
    let active = true
    setTemplatesLoading(true)
    const t = setTimeout(() => {
      api.get('/document-templates', { params: templateSearch ? { search: templateSearch } : {} })
        .then(res => {
          if (!active) return
          const pag = res.data.templates ?? res.data
          const list = pag?.data ?? (Array.isArray(pag) ? pag : [])
          setTemplates(list.filter(t => t.is_active !== false))
        })
        .catch(() => { if (active) setTemplates([]) })
        .finally(() => { if (active) setTemplatesLoading(false) })
    }, 300)
    return () => { active = false; clearTimeout(t) }
  }, [templateSearch])

  // Fetch full template (fields_schema) when one is selected
  useEffect(() => {
    if (!selectedTemplateId) {
      setTemplate(null)
      setFieldValues({})
      setErrors(prev => ({ ...prev, field_values: {} }))
      return
    }
    let active = true
    setTemplateLoading(true)
    api.get(`/document-templates/${selectedTemplateId}`)
      .then(res => {
        if (!active) return
        const tpl = res.data.template ?? res.data
        setTemplate(tpl)
        setFieldValues(getInitialFieldValues(tpl.fields_schema))
        setErrors(prev => ({ ...prev, field_values: {}, template: undefined }))
      })
      .catch(() => { if (active) setTemplate(null) })
      .finally(() => { if (active) setTemplateLoading(false) })
    return () => { active = false }
  }, [selectedTemplateId])

  // Fetch export/import counters once for prefilling the generate form
  useEffect(() => {
    api.get('/document-counters/next')
      .then(res => {
        setCounters(res.data)
        if (res.data?.export?.next_number != null) setExportNumber(String(res.data.export.next_number))
        if (res.data?.import?.next_number != null) setImportNumber(String(res.data.import.next_number))
      })
      .catch(() => setCounters(null))
  }, [])

  const showCounters = counters?.department_id != null
  const exportRequired = showCounters && counters?.export?.is_initialized === false

  function handleTabChange(next) {
    if (next === 'generate' && generationDisabled) return
    setTab(next)
    setErrors({})
    setSubmitError('')
  }

  function handleSelectFile(f) {
    const err = validateFile(f, UPLOAD_EXTS, MAX_DOCUMENT_SIZE, MAX_DOCUMENT_MB)
    setFile(f)
    setErrors(prev => ({ ...prev, file: err || undefined }))
  }

  function handleAddAttachments(fileList) {
    const incoming = Array.from(fileList)
    let attachError = ''
    const valid = []
    for (const f of incoming) {
      const err = validateFile(f, ATTACHMENT_EXTS, MAX_ATTACHMENT_SIZE, MAX_ATTACHMENT_MB)
      if (err) { attachError = `${f.name}: ${err}`; continue }
      valid.push(f)
    }
    setAttachments(prev => {
      const combined = [...prev, ...valid]
      if (combined.length > MAX_ATTACHMENTS) {
        attachError = `الحد الأقصى ${MAX_ATTACHMENTS} مرفقات`
        return combined.slice(0, MAX_ATTACHMENTS)
      }
      return combined
    })
    setErrors(prev => ({ ...prev, attachments: attachError || undefined }))
  }

  function removeAttachment(idx) {
    setAttachments(prev => prev.filter((_, i) => i !== idx))
  }

  function validateCommon() {
    const errs = {}
    if (!title.trim()) errs.title = 'العنوان مطلوب'
    if (approverIds.length === 0) errs.approver_ids = 'يرجى اختيار معتمد واحد على الأقل'
    return errs
  }

  /** Drops the template selection and returns the form to the upload flow. */
  function resetTemplateState() {
    setSelectedTemplateId(null)
    setTemplate(null)
    setFieldValues({})
    setTemplates([])
    setErrors(prev => ({ ...prev, field_values: {}, template: undefined }))
  }

  function applySubmitError(e) {
    const data = e.response?.data
    const code = data?.error

    // The killswitch. 403 and permanent for as long as the switch is off, with
    // no Retry-After — so the request is not retried and the flow is moved off
    // generation entirely rather than left on a form that cannot submit.
    if (e.response?.status === 403 && code === ERR_GENERATION_DISABLED) {
      const message = data?.message ?? 'إنشاء المستندات من القوالب متوقف حالياً.'
      setGenerationDisabled(true)
      resetTemplateState()
      setTab('upload')
      setSubmitError(message)
      return
    }

    // Counter rules arrive as a bare { message, error } with no `errors` map,
    // so without this they would only ever reach the banner.
    if (code === ERR_DUPLICATE_EXPORT || code === ERR_COUNTER_UNINIT) {
      const message = data?.message ?? 'تعذّر تحديد رقم الصادر.'
      setErrors(prev => ({ ...prev, export_number: message }))
      setSubmitError(message)
      return
    }

    if (e.response?.status === 422 && data?.errors && typeof data.errors === 'object') {
      const flat = {}
      const fieldErrs = {}
      const staleApproverIdx = []
      for (const [key, msgs] of Object.entries(data.errors)) {
        const msg = Array.isArray(msgs) ? msgs[0] : msgs
        if (key.startsWith('field_values.')) {
          const fieldKey = key.slice('field_values.'.length).split('.')[0]
          fieldErrs[fieldKey] = msg
        } else if (key === 'template_id') {
          flat.template = msg
        } else {
          if (key.startsWith('approver_ids.')) {
            const idx = Number(key.split('.')[1])
            if (Number.isInteger(idx)) staleApproverIdx.push(idx)
          }
          flat[key.split('.')[0]] = msg
        }
      }

      // An approver the API refuses — deleted, or no longer a manager/chief —
      // is dropped from the selection and the manager list is re-read, because
      // resending the same id would fail identically.
      if (staleApproverIdx.length) {
        const stale = staleApproverIdx.map(i => approverIds[i]).filter(id => id != null)
        if (stale.length) {
          setStaleApproverIds(stale)
          setApproverIds(prev => prev.filter(id => !stale.includes(id)))
          setApproverRefreshKey(k => k + 1)
        }
      }

      setErrors(prev => ({ ...prev, ...flat, field_values: { ...prev.field_values, ...fieldErrs } }))
      setSubmitError(Object.values(data.errors).flat()[0] ?? 'يرجى مراجعة الحقول المظللة')
      return
    }

    setSubmitError(extractErrorMessage(e, 'حدث خطأ أثناء إرسال المستند.'))
  }

  async function handleSubmitUpload() {
    const errs = validateCommon()
    if (!file) errs.file = 'يرجى اختيار ملف'
    setErrors(errs)
    setSubmitError('')
    if (Object.keys(errs).length) return

    setSubmitting(true)
    try {
      const fd = new FormData()
      fd.append('title', title.trim())
      if (description.trim()) fd.append('description', description.trim())
      fd.append('file', file)
      fd.append('workflow_mode', workflowMode)
      approverIds.forEach(id => fd.append('approver_ids[]', id))
      attachments.forEach(f => fd.append('attachments[]', f))
      const res = await api.post('/documents', fd)
      const doc = res.data.document ?? res.data
      toast.success('تم إرسال المستند بنجاح')
      navigate(`/documents/${doc.id}`)
    } catch (e) {
      applySubmitError(e)
    } finally {
      setSubmitting(false)
    }
  }

  async function handleSubmitGenerate() {
    // Discovered to be off — never retried.
    if (generationDisabled) return

    const errs = validateCommon()
    if (!template) errs.template = 'يرجى اختيار قالب'
    if (exportRequired && !exportNumber.trim()) errs.export_number = 'رقم الصادر مطلوب لهذه الإدارة'

    const fieldErrs = template ? validateFieldValues(template.fields_schema, fieldValues) : {}

    setErrors({ ...errs, field_values: fieldErrs })
    setSubmitError('')
    if (Object.keys(errs).length || Object.keys(fieldErrs).length) return

    setSubmitting(true)
    try {
      const payload = {
        template_id: template.id,
        title: title.trim(),
        field_values: fieldValues,
        workflow_mode: workflowMode,
        approver_ids: approverIds,
      }
      if (description.trim()) payload.description = description.trim()
      if (showCounters) {
        if (exportNumber.trim()) payload.export_number = Number(exportNumber)
        if (importNumber.trim()) payload.import_number = Number(importNumber)
      }

      let res
      if (attachments.length > 0) {
        const fd = new FormData()
        appendFormData(fd, '', payload)
        attachments.forEach(f => fd.append('attachments[]', f))
        res = await api.post('/documents/generated', fd)
      } else {
        res = await api.post('/documents/generated', payload)
      }
      const doc = res.data.document ?? res.data
      toast.success('تم إرسال المستند بنجاح')
      navigate(`/documents/${doc.id}`)
    } catch (e) {
      applySubmitError(e)
    } finally {
      setSubmitting(false)
    }
  }

  function handleSubmit() {
    if (submitDisabled) return
    if (tab === 'upload') handleSubmitUpload()
    else handleSubmitGenerate()
  }

  // Generation can only be submitted with a template actually in hand: with the
  // killswitch on, or with no active templates, there is nothing to generate
  // from and the request would be refused server-side.
  const generateBlocked = tab === 'generate' && (generationDisabled || !template)
  const submitDisabled = submitting || generateBlocked || staleApproverIds.length > 0
  const submitDisabledReason = generationDisabled
    ? 'إنشاء المستندات من القوالب متوقف حالياً من الخادم'
    : generateBlocked
      ? 'اختر قالباً أولاً'
      : staleApproverIds.length > 0
        ? 'يرجى إعادة اختيار المعتمدين بعد إزالة معتمد غير مؤهل'
        : undefined

  const mode = WORKFLOW_MODES.find(m => m.key === workflowMode)

  return (
    <Page>
      <PageHeader title="مستند جديد" subtitle="إعداد المستند وتحديد مسار الاعتماد." />

      <div className="sn-formsplit">
        {/* ── Document ─────────────────────────────────────────────────────── */}
        <section className="sn-card is-pad">
          <div className="sn-cardhead">
            <h2>بيانات المستند</h2>
            <Tabs
              label="طريقة إنشاء المستند" value={tab} onChange={handleTabChange}
              items={[
                { value: 'upload', label: 'رفع ملف' },
                {
                  value: 'generate', label: 'إنشاء من قالب', disabled: generationDisabled,
                  title: generationDisabled ? 'إنشاء المستندات من القوالب متوقف حالياً من الخادم' : undefined,
                },
              ]}
            />
          </div>

          <FieldWrap label="عنوان المستند" required error={errors.title}>
            <TextInput value={title} onChange={setTitle} placeholder="عنوان المستند" maxLength={255} error={errors.title} />
          </FieldWrap>
          <FieldWrap label="الوصف (اختياري)">
            <TextareaInput value={description} onChange={setDescription} placeholder="وصف مختصر للمستند..." rows={3} maxLength={2000} />
          </FieldWrap>

          {tab === 'upload' ? (
            <>
              <SubHead>الملف الرئيسي</SubHead>
              <FileDropzone
                file={file}
                onSelect={handleSelectFile}
                onRemove={() => { setFile(null); setErrors(prev => ({ ...prev, file: undefined })) }}
                accept=".pdf,.doc,.docx,.jpg,.jpeg,.png,.webp"
                hint={`PDF أو Word أو صورة — حتى ${MAX_DOCUMENT_MB} ميجابايت`}
                error={errors.file}
              />
            </>
          ) : (
            <>
              {/* Export / import counters */}
              {showCounters && (
                <div className="sn-fieldpair">
                  <FieldWrap
                    label="رقم الصادر" required={exportRequired} error={errors.export_number}
                    hint={exportRequired ? 'لم تُحدَّد بعد بداية ترقيم الصادر لهذه الإدارة؛ أدخل الرقم الذي يبدأ منه الترقيم.' : undefined}
                  >
                    <TextInput type="number" value={exportNumber} onChange={setExportNumber} placeholder="رقم الصادر" error={errors.export_number} />
                  </FieldWrap>
                  <FieldWrap label="رقم الوارد (اختياري)">
                    <TextInput type="number" value={importNumber} onChange={setImportNumber} placeholder="إدخال الرقم" />
                  </FieldWrap>
                </div>
              )}

              {/* Template picker */}
              <SubHead
                action={template && (
                  <Button variant="ghost" size="sm" onClick={() => setSelectedTemplateId(null)}>تغيير القالب</Button>
                )}
              >
                القالب
              </SubHead>
              {!template ? (
                <>
                  <div style={{ marginBottom: 12 }}>
                    <SearchField value={templateSearch} onChange={setTemplateSearch} placeholder="ابحث عن قالب بالاسم" width="100%" />
                  </div>
                  {errors.template && <div className="sn-field-error" role="alert" style={{ marginBottom: 10 }}>{errors.template}</div>}
                  {templatesLoading || templateLoading ? (
                    <div className="sn-empty" style={{ padding: '20px 0' }}><small>...جارِ التحميل</small></div>
                  ) : templates.length === 0 ? (
                    /* An empty list is ambiguous by contract: the generation
                       killswitch empties this endpoint, and so does having no
                       active templates. The API exposes nothing that tells the
                       two apart, so the copy covers both and submission stays
                       blocked either way. */
                    <EmptyState
                      icon={LayoutTemplate} title="لا توجد قوالب متاحة"
                      hint="قد تكون ميزة الإنشاء من قالب موقوفة من الخادم، أو لا توجد قوالب مفعّلة حالياً."
                    />
                  ) : (
                    <div className="sn-choicegrid">
                      {templates.map(tpl => (
                        <TemplateCard key={tpl.id} tpl={tpl} active={false} onSelect={() => setSelectedTemplateId(tpl.id)} />
                      ))}
                    </div>
                  )}
                </>
              ) : templateLoading ? (
                <div className="sn-empty" style={{ padding: '20px 0' }}><small>...جارِ التحميل</small></div>
              ) : (
                <>
                  <TemplateCard tpl={template} active />
                  <SubHead>بيانات القالب</SubHead>
                  {(template.fields_schema ?? []).length === 0 ? (
                    <p style={{ margin: 0, color: 'var(--c-text-3)', fontSize: 12.5 }}>لا توجد حقول إضافية لهذا القالب</p>
                  ) : (
                    <TemplateFieldForm
                      schema={template.fields_schema}
                      value={fieldValues}
                      onChange={setFieldValues}
                      errors={errors.field_values ?? {}}
                    />
                  )}
                </>
              )}
            </>
          )}

          {/* Attachments */}
          <SubHead>مرفقات إضافية</SubHead>
          <input
            ref={attachInputRef} type="file" multiple hidden
            accept=".pdf,.doc,.docx,.jpg,.jpeg,.png,.webp,.xlsx,.xls"
            onChange={e => { if (e.target.files?.length) handleAddAttachments(e.target.files); e.target.value = '' }}
          />
          {attachments.length > 0 && (
            <div style={{ display: 'grid', gap: 8, marginBottom: 8 }}>
              {attachments.map((f, i) => <FileRow key={i} file={f} onRemove={() => removeAttachment(i)} />)}
            </div>
          )}
          <button
            type="button" className="sn-addrow" onClick={() => attachInputRef.current?.click()}
            disabled={attachments.length >= MAX_ATTACHMENTS}
          >
            <Plus size={15} aria-hidden="true" /> إضافة مرفق
            <small>حتى {MAX_ATTACHMENTS} ملفات من المستندات والجداول والصور، {MAX_ATTACHMENT_MB} ميجابايت لكل ملف</small>
          </button>
          {errors.attachments && <div className="sn-field-error" role="alert">{errors.attachments}</div>}
        </section>

        {/* ── Approval path ────────────────────────────────────────────────── */}
        <aside className="sn-card is-pad sn-sticky">
          <div className="sn-cardhead" style={{ flexWrap: 'wrap' }}>
            <h2>مسار الاعتماد</h2>
            <Tabs
              label="نمط الاعتماد" value={workflowMode} onChange={setWorkflowMode}
              items={WORKFLOW_MODES.map(m => ({ value: m.key, label: m.label }))}
            />
          </div>
          <p style={{ margin: '-4px 0 14px', fontSize: 12.5, color: 'var(--c-text-3)', lineHeight: 1.7 }}>{mode?.desc}</p>

          <div className="sn-divider" />

          <FieldWrap label="المعتمدون" required error={errors.approver_ids} last>
            {staleApproverIds.length > 0 && (
              <div className="sn-note is-warn">
                <AlertCircle size={15} aria-hidden="true" />
                <div style={{ flex: 1, minWidth: 0 }}>
                  تمت إزالة معتمد لم يعد مؤهلاً (لم يعد مديراً أو رئيساً، أو حُذف حسابه).
                  تم تحديث قائمة المعتمدين — راجع القائمة وأكّدها قبل الإرسال.
                  <div style={{ marginTop: 8 }}>
                    <Button variant="ghost" size="sm" onClick={() => setStaleApproverIds([])}>
                      تأكيد قائمة المعتمدين الحالية
                    </Button>
                  </div>
                </div>
              </div>
            )}
            <ApproverPicker
              value={approverIds}
              onChange={next => { setApproverIds(next); setStaleApproverIds([]) }}
              workflowMode={workflowMode}
              refreshKey={approverRefreshKey}
            />
          </FieldWrap>

          <div className="sn-divider" />

          {submitError && (
            <div className="sn-note is-error" role="alert">
              <AlertCircle size={15} aria-hidden="true" />
              <div style={{ flex: 1, minWidth: 0 }}>{submitError}</div>
            </div>
          )}

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <Button
              onClick={handleSubmit} disabled={submitDisabled} title={submitDisabledReason}
              style={submitDisabled ? { opacity: 0.55, cursor: 'not-allowed' } : undefined}
            >
              <Check size={16} aria-hidden="true" />
              {submitting ? '...جارِ الإرسال' : 'إرسال للاعتماد'}
            </Button>
            <Button variant="ghost" onClick={() => navigate('/documents/sent')} disabled={submitting}>
              إلغاء
            </Button>
          </div>
        </aside>
      </div>
    </Page>
  )
}
