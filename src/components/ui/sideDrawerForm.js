import { extractErrorMessage } from '../documents/shared'

// Shared by the admin drawers (components/ui/SideDrawer).

export const inputStyle = {
  width: '100%', height: 42, border: '1.5px solid var(--c-border)', borderRadius: 4,
  padding: '0 12px', background: 'var(--c-surface)', fontFamily: 'var(--font-sans)',
  fontSize: 13, color: 'var(--c-text)', outline: 'none', direction: 'rtl', boxSizing: 'border-box',
}

export function formError(e) {
  const errs = e?.response?.data?.errors
  return errs ? Object.values(errs).flat().join(' — ') : extractErrorMessage(e)
}
