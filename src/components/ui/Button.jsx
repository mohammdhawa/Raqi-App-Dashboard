const variants = {
  primary: {
    background: 'var(--c-primary)',
    color: 'var(--c-on-primary)',
    border: 'none',
  },
  ghost: {
    background: 'transparent',
    color: 'var(--c-text-2)',
    border: '1px solid var(--c-border)',
  },
  solidDanger: {
    background: 'var(--c-rejected)',
    color: 'var(--c-on-primary)',
    border: 'none',
  },
  danger: {
    background: 'var(--c-rejected-bg)',
    color: 'var(--c-rejected)',
    border: '1px solid transparent',
  },
}

const hoverClasses = {
  primary: 'hover:!bg-[var(--c-primary-hover)]',
  ghost: 'hover:border-[var(--c-border-strong)] hover:text-[var(--c-text)]',
  danger: 'hover:border-[var(--c-rejected-border)]',
  solidDanger: 'hover:opacity-90',
}

export default function Button({
  children,
  variant = 'primary',
  size = 'md',
  type = 'button',
  className = '',
  style = {},
  ...props
}) {
  return (
    <button
      style={{
        borderRadius: 'var(--r-md)',
        fontWeight: 700,
        fontFamily: 'var(--font-sans)',
        fontSize: size === 'sm' ? 12.5 : 13,
        padding: size === 'sm' ? '0 12px' : '0 16px',
        height: size === 'sm' ? 32 : 38,
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 7,
        cursor: 'pointer',
        transition: 'all 0.15s',
        whiteSpace: 'nowrap',
        ...variants[variant],
        ...style,
      }}
      className={`${hoverClasses[variant]} ${className}`}
      type={type}
      {...props}
    >
      {children}
    </button>
  )
}
