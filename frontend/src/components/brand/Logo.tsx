import { cn } from '@/lib/utils'

/**
 * The Saarthi mark: an "S" drawn as a route. It starts at the caller (the siren-red dot)
 * and ends where help is (the marigold dot). Saarthi means "the one who guides".
 */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={cn('size-8', className)} aria-hidden="true">
      <rect width="32" height="32" rx="9" fill="var(--color-ink)" />
      <path
        d="M21 10.2 C21 6.9 11 6.6 11 11.6 C11 16.6 21 15.4 21 20.4 C21 25.4 11 25.1 11 21.8"
        fill="none"
        stroke="var(--color-paper)"
        strokeWidth="3.2"
        strokeLinecap="round"
      />
      <circle cx="21" cy="10.2" r="2.7" fill="var(--color-siren)" stroke="var(--color-ink)" strokeWidth="1.2" />
      <circle cx="11" cy="21.8" r="2.7" fill="var(--color-marigold)" stroke="var(--color-ink)" strokeWidth="1.2" />
    </svg>
  )
}

export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-2.5 text-ink', className)}>
      <LogoMark />
      <span className="display text-[25px] leading-none tracking-[-0.03em]">Saarthi</span>
      <span className="indic text-[15px] leading-none text-ink-3" lang="hi">
        सारथी
      </span>
    </span>
  )
}
