import { useRef, type MouseEvent, type ReactNode } from 'react'
import { motion, useMotionValue, useSpring } from 'motion/react'
import { ArrowUpRight } from 'lucide-react'
import { Link } from 'react-router'
import { cn } from '@/lib/utils'

type Props = {
  children: ReactNode
  /** The label that rolls in on hover. Defaults to the same text. */
  hoverLabel?: ReactNode
  to?: string
  href?: string
  onClick?: () => void
  variant?: 'primary' | 'ghost' | 'light'
  className?: string
}

/**
 * The site's call-to-action button.
 * - Magnetic: drifts a few pixels toward the pointer.
 * - On hover a marigold (or ink) tile grows from the left edge to fill it,
 *   the label rolls up to the hover label and the arrow turns 45°.
 */
export function CtaButton({ children, hoverLabel, to, href, onClick, variant = 'primary', className }: Props) {
  const ref = useRef<HTMLSpanElement>(null)
  const x = useSpring(useMotionValue(0), { stiffness: 260, damping: 18 })
  const y = useSpring(useMotionValue(0), { stiffness: 260, damping: 18 })

  const onMove = (e: MouseEvent) => {
    const r = ref.current?.getBoundingClientRect()
    if (!r) return
    x.set(((e.clientX - r.left) / r.width - 0.5) * 10)
    y.set(((e.clientY - r.top) / r.height - 0.5) * 8)
  }
  const reset = () => {
    x.set(0)
    y.set(0)
  }

  const styles = {
    primary: 'bg-marigold text-ink border-ink',
    ghost: 'bg-transparent text-ink border-ink/25 hover:border-ink',
    light: 'bg-paper text-ink border-paper',
  }[variant]
  const tile = variant === 'primary' ? 'bg-ink' : variant === 'light' ? 'bg-marigold' : 'bg-ink'
  const hoverText = variant === 'primary' ? 'group-hover:text-paper' : variant === 'ghost' ? 'group-hover:text-paper' : ''

  const inner = (
    <motion.span
      ref={ref}
      style={{ x, y }}
      onMouseMove={onMove}
      onMouseLeave={reset}
      className={cn(
        'group relative inline-flex h-[52px] items-center gap-3 overflow-hidden rounded-[14px] border-[1.6px] pl-5 pr-3 text-[16px] font-semibold transition-colors duration-300 active:scale-[0.97]',
        styles,
        className,
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          'absolute inset-0 origin-left scale-x-0 transition-transform duration-[550ms] ease-[cubic-bezier(.22,1,.36,1)] group-hover:scale-x-100',
          tile,
        )}
      />
      <span className={cn('relative block h-[1.3em] overflow-hidden leading-[1.3em] transition-colors duration-300', hoverText)}>
        <span className="block whitespace-nowrap transition-transform duration-[450ms] ease-[cubic-bezier(.22,1,.36,1)] group-hover:-translate-y-full">
          {children}
        </span>
        <span
          aria-hidden="true"
          className="absolute left-0 top-full block whitespace-nowrap transition-transform duration-[450ms] ease-[cubic-bezier(.22,1,.36,1)] group-hover:-translate-y-full"
        >
          {hoverLabel ?? children}
        </span>
      </span>
      <span
        className={cn(
          'relative grid size-8 place-items-center rounded-[10px] transition-all duration-500 group-hover:rotate-45',
          variant === 'primary' ? 'bg-ink text-marigold group-hover:bg-marigold group-hover:text-ink' : 'bg-ink/5 group-hover:bg-paper/15',
        )}
      >
        <ArrowUpRight className="size-4" strokeWidth={2.4} aria-hidden="true" />
      </span>
    </motion.span>
  )

  if (to) return <Link to={to} className="inline-block rounded-[14px]">{inner}</Link>
  if (href) return <a href={href} onClick={(e) => { if (onClick) { e.preventDefault(); onClick() } }} className="inline-block rounded-[14px]">{inner}</a>
  return <button type="button" onClick={onClick} className="inline-block rounded-[14px]">{inner}</button>
}
