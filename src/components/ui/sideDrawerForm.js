import { extractErrorMessage } from '../documents/shared'

// Shared by the admin drawers (components/ui/SideDrawer).

export const inputStyle = {
  width: '100%', height: 41, border: '1px solid var(--c-border)', borderRadius: 'var(--r-md)',
  padding: '0 12px', background: 'var(--c-card)', fontFamily: 'var(--font-sans)',
  fontSize: 13, color: 'var(--c-text)', outline: 'none', direction: 'rtl', boxSizing: 'border-box',
}

export function formError(e) {
  const errs = e?.response?.data?.errors
  return errs ? Object.values(errs).flat().join(' — ') : extractErrorMessage(e)
}
