// Arabic names for the backend permission catalog (GET /admin/permissions).
// A key missing here falls back to the catalog's own English description.

export const DOMAIN_LABELS = {
  users: 'المستخدمون',
  departments: 'الإدارات',
  sections: 'الأقسام',
  offices: 'المكاتب',
  attendance: 'الحضور',
  leave: 'الإجازات',
  documents: 'المستندات',
  admin: 'إدارة النظام',
}

export const PERMISSION_LABELS = {
  'users.view': 'عرض الموظفين',
  'users.create': 'إضافة مستخدمين',
  'users.update': 'تعديل المستخدمين',
  'users.delete': 'حذف المستخدمين',
  'departments.view': 'عرض الإدارات',
  'departments.manage': 'إدارة الإدارات',
  'sections.view': 'عرض الأقسام',
  'sections.manage': 'إدارة الأقسام',
  'offices.view': 'عرض المكاتب',
  'offices.manage': 'إدارة المكاتب',
  'attendance.record_self': 'تسجيل الحضور الشخصي',
  'attendance.view': 'عرض سجلات الحضور',
  'attendance.report.view': 'عرض تقارير الحضور',
  'attendance.export': 'تصدير تقارير الحضور',
  'attendance.correct_checkout': 'تصحيح الانصراف',
  'attendance.reject_record': 'رفض سجل حضور أو استعادته',
  'leave.request_own': 'طلب إجازة شخصية',
  'leave.view': 'عرض طلبات الإجازة',
  'leave.approve_step': 'اعتماد خطوة إجازة',
  'leave.reassign_approver': 'إعادة تعيين معتمد الإجازة',
  'leave.excuse': 'تسجيل الأعذار وقطع الإجازة',
  'leave.register.view': 'عرض سجل الإجازات للشركة',
  'leave.balance.view': 'عرض أرصدة الإجازات',
  'leave.balance.manage': 'إدارة أرصدة الإجازات',
  'leave_types.view': 'عرض أنواع الإجازات',
  'leave_types.manage': 'إدارة أنواع الإجازات',
  'documents.view': 'عرض المستندات المتاحة',
  'documents.create': 'رفع المستندات',
  'documents.generate': 'إنشاء مستندات من القوالب',
  'documents.delete_own': 'حذف مستنداته المعلّقة',
  'documents.view_all': 'عرض كل المستندات',
  'documents.delete_any': 'حذف أي مستند',
  'documents.approve_step': 'اعتماد خطوة مستند',
  'documents.final_approve': 'الاعتماد النهائي للمستندات',
  'document_templates.view': 'عرض قوالب المستندات',
  'document_templates.manage': 'إدارة قوالب المستندات',
  'document_counters.view_next': 'عرض رقم المستند التالي',
  'dashboard.view': 'دخول لوحة التحكم',
  'notifications.broadcast': 'إرسال إشعار عام',
  'roles.view': 'عرض الأدوار',
  'roles.manage': 'إدارة الأدوار',
  'roles.assign': 'تعيين الأدوار',
  'permissions.view': 'عرض الصلاحيات',
  'audit.view': 'عرض سجل التدقيق',
}

export const SCOPE_LABELS = {
  organization: 'الشركة كاملة',
  department: 'إدارته',
  section: 'قسمه',
  office: 'مكتبه',
  self: 'نفسه فقط',
}

export function permissionLabel(key, description) {
  return PERMISSION_LABELS[key] ?? description ?? key
}

/** Where an effective permission comes from, in words. */
export function sourceLabel(source) {
  if (source.source === 'override') {
    if (source.effect === 'deny') return 'حجب خاص بالمستخدم'
    return source.unit ? `منح خاص بالمستخدم على ${source.unit}` : 'منح خاص بالمستخدم'
  }
  if (String(source.source).startsWith('unit:')) return `من ${source.unit ?? 'وحدته'}${source.role ? ` (${source.role})` : ''}`
  return `دور مباشر${source.role ? `: ${source.role}` : ''}`
}
