// Seeded templates store table columns as bare strings, but the API only
// accepts { key, label } on save. Normalized the same way the document form
// reads them (TemplateFieldForm), so the keys match values already stored in
// generated documents.
export function normalizeColumns(columns) {
  return (columns ?? []).map((col, i) => (
    typeof col === 'string'
      ? { key: `col_${i}`, label: col }
      : { key: col.key ?? `col_${i}`, label: col.label ?? col.key ?? `عمود ${i + 1}` }
  ))
}

/** A template's `fields_schema` with every table field's columns as { key, label }. */
export function normalizeSchema(schema) {
  return (schema ?? []).map(f => (f.type === 'table' ? { ...f, columns: normalizeColumns(f.columns) } : f))
}
