import { useEffect, useState, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { setLive, useLive } from '../lib/store'
import type { NestApp } from '../lib/types'

export function Icon({ name, size = 18, className = '', fill = false }: { name: string; size?: number; className?: string; fill?: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={`material-symbols-outlined ${className}`}
      style={{ fontSize: size, fontVariationSettings: fill ? "'FILL' 1" : undefined }}
    >
      {name}
    </span>
  )
}

type Variant = 'primary' | 'secondary' | 'warn' | 'danger' | 'ghost'
const VARIANT: Record<Variant, string> = {
  primary: 'bg-primary text-on-primary hover:opacity-90 border border-transparent',
  secondary: 'border border-outline-variant bg-surface-mid text-on-surface hover:bg-surface-high',
  warn: 'bg-warning-container text-warning border border-transparent hover:opacity-90',
  danger: 'border border-outline-variant bg-surface-mid text-error hover:bg-surface-high',
  ghost: 'text-on-surface-variant hover:text-on-surface hover:bg-surface-high border border-transparent',
}

/** size: sm = toolbar (32px), md = desktop (36px), lg = mobile (44px). */
export function Button({
  variant = 'secondary', icon, children, className = '', size = 'md', full, ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; icon?: string; size?: 'sm' | 'md' | 'lg'; full?: boolean }) {
  const sz = {
    sm: 'px-g-md min-h-[36px] text-label-md',
    md: 'px-g-lg min-h-[40px] text-label-lg',
    lg: 'px-g-lg min-h-[44px] text-[16px] font-medium',
  }[size]
  return (
    <button
      type="button"
      {...rest}
      className={`inline-flex items-center justify-center gap-g-sm rounded font-body transition-colors duration-100 disabled:opacity-40 disabled:pointer-events-none whitespace-nowrap ${sz} ${
        full ? 'w-full' : ''
      } ${VARIANT[variant]} ${className}`}
    >
      {icon && <Icon name={icon} size={size === 'lg' ? 20 : 18} />}
      {children}
    </button>
  )
}

export function IconButton({
  icon, label, active, className = '', ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { icon: string; label: string; active?: boolean }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      {...rest}
      className={`inline-flex items-center justify-center w-9 h-9 shrink-0 rounded border transition-colors duration-100 disabled:opacity-40 disabled:pointer-events-none ${
        active
          ? 'bg-primary text-on-primary border-transparent'
          : 'border-outline-variant bg-surface-low text-on-surface-variant hover:text-on-surface hover:bg-surface-high'
      } ${className}`}
    >
      <Icon name={icon} />
    </button>
  )
}

export function Logo({ className = 'w-8 h-8' }: { className?: string }) {
  return (
    <svg className={`${className} shrink-0`} viewBox="0 0 512 512" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="nest-logo-bg" x1="64" y1="32" x2="448" y2="480" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#1A1D2B" />
          <stop offset="100%" stopColor="#0D0E14" />
        </linearGradient>
        <linearGradient id="nest-logo-active" x1="274" y1="88" x2="424" y2="238" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#7B86E8" />
          <stop offset="100%" stopColor="#5E6AD2" />
        </linearGradient>
      </defs>
      <rect x="20" y="20" width="472" height="472" rx="108" fill="url(#nest-logo-bg)" stroke="#3C4161" strokeWidth="8" />
      <rect x="88" y="88" width="150" height="150" rx="36" fill="#232638" />
      <rect x="274" y="88" width="150" height="150" rx="36" fill="url(#nest-logo-active)" />
      <rect x="325" y="139" width="48" height="48" rx="12" fill="#FDFAFF" fillOpacity="0.95" />
      <rect x="88" y="274" width="150" height="150" rx="36" fill="#232638" />
      <rect x="274" y="274" width="150" height="150" rx="36" fill="#232638" />
    </svg>
  )
}

/** Settings card: title + optional status pill, then content. */
export function Card({ title, aside, sub, children, mobile }: { title: ReactNode; aside?: ReactNode; sub?: ReactNode; children?: ReactNode; mobile?: boolean }) {
  return (
    <section className={`rounded-lg border border-outline-variant bg-surface-low flex flex-col ${mobile ? 'p-g-md gap-g-md' : 'p-g-lg gap-g-md'}`}>
      <div className="flex items-start justify-between gap-g-md">
        <div className="min-w-0">
          <h2 className={`font-headline text-on-surface ${mobile ? 'text-[20px] leading-[26px] font-semibold' : 'text-[18px] leading-[24px] font-semibold'}`}>{title}</h2>
          {sub && <p className={`text-on-surface-variant mt-g-xs ${mobile ? 'text-body-md' : 'text-body-sm'}`}>{sub}</p>}
        </div>
        {aside && <div className="shrink-0">{aside}</div>}
      </div>
      {children}
    </section>
  )
}

/** Switch between a few sections of a page: [value, icon, label]. */
export function Segmented<T extends string>({ value, options, onChange, mobile }: { value: T; options: [T, string, string][]; onChange: (v: T) => void; mobile?: boolean }) {
  return (
    <div
      role="tablist"
      style={mobile ? { gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` } : undefined}
      className={`p-g-xs rounded-md border border-outline-variant bg-surface-low gap-g-xs ${mobile ? 'grid' : 'inline-flex self-start'}`}
    >
      {options.map(([id, icon, label]) => (
        <button
          key={id}
          role="tab"
          type="button"
          aria-selected={value === id}
          onClick={() => onChange(id)}
          className={`flex items-center justify-center gap-g-xs rounded transition-colors ${mobile ? 'min-h-[40px] px-g-xs text-label-lg' : 'px-g-md h-9 text-label-md'} ${
            value === id ? 'bg-primary text-on-primary' : 'text-on-surface-variant hover:text-on-surface'
          }`}
        >
          <Icon name={icon} size={16} />
          <span className="truncate">{label}</span>
        </button>
      ))}
    </div>
  )
}

/** Desktop page title block. */
export function PageTitle({ title, sub }: { title: string; sub: string }) {
  return (
    <div>
      <h1 className="font-headline text-headline-lg text-on-surface">{title}</h1>
      <p className="text-body-md text-on-surface-variant mt-g-xs">{sub}</p>
    </div>
  )
}

export function Label({ children }: { children: ReactNode }) {
  return <span className="text-label-md text-on-surface-variant">{children}</span>
}

export const inputCls =
  'w-full min-h-[40px] rounded border border-outline-variant bg-surface-lowest px-g-md py-g-sm font-mono text-mono-sm text-on-surface placeholder:text-on-surface-variant/60 outline-none focus:border-primary transition-colors'

type Tone = 'neutral' | 'ok' | 'warn' | 'error'
/** Status pill, filled like the design (green "Ready", amber "2 pending"). */
export function Pill({ children, tone = 'neutral', dot, mono }: { children: ReactNode; tone?: Tone; dot?: boolean; mono?: boolean }) {
  const t = {
    neutral: 'border border-outline-variant text-on-surface-variant',
    ok: 'bg-success-container text-on-success-container',
    warn: 'bg-warning-container text-warning',
    error: 'bg-error-container text-error',
  }[tone]
  const d = { neutral: 'bg-outline', ok: 'bg-success', warn: 'bg-warning', error: 'bg-error' }[tone]
  return (
    <span className={`inline-flex items-center gap-g-xs px-g-sm py-[3px] rounded-sm whitespace-nowrap ${t} ${mono ? 'font-mono text-mono-xs' : 'text-label-md'}`}>
      {dot && <span className={`w-2 h-2 rounded-full ${d}`} />}
      {children}
    </span>
  )
}

/** Small bordered mono tag ("Release: v1.5.0"). */
export function Tag({ children }: { children: ReactNode }) {
  return <span className="inline-flex items-center px-g-sm py-[2px] rounded-sm border border-outline-variant font-mono text-mono-xs text-on-surface-variant whitespace-nowrap">{children}</span>
}

export function Dot({ tone }: { tone: 'ok' | 'warn' | 'error' | 'muted' }) {
  const c = { ok: 'bg-success', warn: 'bg-warning', error: 'bg-error', muted: 'bg-outline' }[tone]
  return <span className={`inline-block w-2 h-2 rounded-full shrink-0 ${c}`} />
}

/** App icon square: the app's own icon, or a Material symbol. */
export function AppGlyph({ app, size = 72, className = '' }: { app: NestApp; size?: number; className?: string }) {
  return (
    <div
      className={`relative flex items-center justify-center text-primary overflow-hidden ${app.iconData ? '' : 'border border-outline-variant bg-surface-lowest'} ${className}`}
      style={{ width: size, height: size, borderRadius: Math.round(size * 0.22) }}
    >
      {app.iconData ? (
        <img src={app.iconData} alt="" className="w-full h-full object-cover" draggable={false} />
      ) : (
        <Icon name={app.symbol} size={Math.round(size * 0.45)} />
      )}
    </div>
  )
}

export function Spinner({ size = 16 }: { size?: number }) {
  return <Icon name="progress_activity" size={size} className="animate-spin" />
}

export function Toggle({ on, onChange, label }: { on: boolean; onChange: (on: boolean) => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)} className={`relative w-11 h-6 rounded-full transition-colors ${on ? 'bg-primary' : 'bg-surface-highest'}`}>
      <span className={`absolute top-1 w-4 h-4 rounded-full transition-all ${on ? 'left-6 bg-on-primary' : 'left-1 bg-on-surface-variant'}`} />
    </button>
  )
}

export function Toast() {
  const { toast } = useLive()
  const [shown, setShown] = useState(false)
  useEffect(() => {
    if (!toast) return
    setShown(true)
    const t = setTimeout(() => setShown(false), toast.tone === 'error' ? 6000 : 3200)
    return () => clearTimeout(t)
  }, [toast])
  if (!toast || !shown) return null
  const icon = { ok: 'check_circle', error: 'error', info: 'info' }[toast.tone]
  const color = { ok: 'text-success', error: 'text-error', info: 'text-primary' }[toast.tone]
  return (
    <div className="fixed left-1/2 -translate-x-1/2 bottom-[calc(96px+env(safe-area-inset-bottom))] md:bottom-g-xl z-50 max-w-[92vw] w-max">
      <div
        role="status"
        onClick={() => setLive((l) => ({ ...l, toast: undefined }))}
        className="flex items-start gap-g-sm px-g-lg py-g-md rounded-md border border-outline-variant bg-surface-high shadow-2xl text-body-md text-on-surface cursor-pointer"
      >
        <Icon name={icon} className={color} />
        <span>{toast.text}</span>
      </div>
    </div>
  )
}

export function timeAgo(t?: number) {
  if (!t) return 'never'
  const s = Math.round((Date.now() - t) / 1000)
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.round(s / 60)}m ago`
  if (s < 86400) return `${Math.round(s / 3600)}h ago`
  return `${Math.round(s / 86400)}d ago`
}

/** "Web • v1.4", "Local", "Web Page" — short kind/version label. */
export function appMeta(app: NestApp) {
  if (app.kind === 'web') return app.version ? `Web Page • ${app.version}` : 'Web Page'
  const v = app.version?.split('@')[0]
  return app.kind === 'local' ? 'Local' : `Web${v ? ` • ${v}` : ''}`
}
