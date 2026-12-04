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
      <rect x="16" y="16" width="480" height="480" rx="112" fill="#141622" stroke="#3C4161" strokeWidth="14" />
      <rect x="76" y="76" width="360" height="360" rx="68" fill="#0D0E14" stroke="#2F334D" strokeWidth="10" />
      <rect x="116" y="116" width="124" height="124" rx="30" fill="#1F2233" stroke="#454B70" strokeWidth="10" />
      <rect x="272" y="116" width="124" height="124" rx="30" fill="#5E6AD2" stroke="#BDC2FF" strokeWidth="10" />
      <rect x="314" y="158" width="40" height="40" rx="10" fill="#FDFAFF" />
      <rect x="116" y="272" width="124" height="124" rx="30" fill="#1F2233" stroke="#454B70" strokeWidth="10" />
      <rect x="272" y="272" width="124" height="124" rx="30" fill="#1F2233" stroke="#454B70" strokeWidth="10" />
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
      className={`relative flex items-center justify-center border border-outline-variant bg-surface-lowest text-primary overflow-hidden ${className}`}
      style={{ width: size, height: size, borderRadius: Math.round(size * 0.22) }}
    >
      {app.iconData ? (
        <img src={app.iconData} alt="" className="w-[60%] h-[60%] object-contain" draggable={false} />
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
