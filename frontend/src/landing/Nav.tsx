import { useState } from 'react'
import { motion, useMotionValueEvent, useScroll } from 'motion/react'
import { Logo } from '@/components/brand/Logo'
import { CtaButton } from '@/components/ui/CtaButton'
import { scrollToId } from '@/lib/smooth-scroll'
import { cn } from '@/lib/utils'

const LINKS = [
  { id: '#minutes', label: 'How it works' },
  { id: '#flags', label: 'Flags' },
  { id: '#languages', label: 'Languages' },
  { id: '#promise', label: 'Safety' },
]

/**
 * Floating pill navbar. It is see-through over the hero and turns solid paper once you scroll.
 * It slides away while you scroll down and comes back as soon as you scroll up.
 * On hover a highlight springs between the links (Motion layoutId).
 */
export function Nav() {
  const { scrollY } = useScroll()
  const [solid, setSolid] = useState(false)
  const [hidden, setHidden] = useState(false)
  const [hover, setHover] = useState<string | null>(null)

  useMotionValueEvent(scrollY, 'change', (y) => {
    const prev = scrollY.getPrevious() ?? 0
    setSolid(y > 24)
    // Smooth scrolling ends with tiny steps, so only a clear move in one direction changes the state.
    if (y < 640 || y < prev - 2) setHidden(false)
    else if (y > prev + 2) setHidden(true)
  })

  return (
    <motion.header
      className="fixed inset-x-0 top-0 z-50 px-4 pt-4"
      animate={{ y: hidden ? -110 : 0 }}
      transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
    >
      <nav
        aria-label="Main"
        className={cn(
          'mx-auto flex h-[68px] max-w-[1320px] items-center justify-between gap-4 rounded-[20px] border pl-5 pr-2.5 transition-[background-color,border-color,box-shadow] duration-500',
          solid
            ? 'border-ink/12 bg-paper/92 shadow-[0_10px_30px_-18px_rgba(22,19,15,0.45)] backdrop-blur-xl backdrop-saturate-150'
            : 'border-transparent bg-transparent',
        )}
      >
        <a href="/" aria-label="Saarthi home" className="rounded-lg">
          <Logo />
        </a>
        <ul className="hidden items-center gap-1 md:flex" onMouseLeave={() => setHover(null)}>
          {LINKS.map((l) => (
            <li key={l.id}>
              <a
                href={l.id}
                onClick={(e) => {
                  e.preventDefault()
                  scrollToId(l.id)
                }}
                onMouseEnter={() => setHover(l.id)}
                onFocus={() => setHover(l.id)}
                className="relative block rounded-xl px-4 py-2 text-[15px] font-medium text-ink-2 transition-colors hover:text-ink"
              >
                {hover === l.id && (
                  <motion.span
                    layoutId="nav-hover"
                    className="absolute inset-0 rounded-xl bg-ink/[0.06]"
                    transition={{ type: 'spring', stiffness: 420, damping: 36 }}
                  />
                )}
                <span className="relative">{l.label}</span>
              </a>
            </li>
          ))}
        </ul>
        <CtaButton to="/demo" hoverLabel="Pick a call">
          <span className="sm:hidden">Try it</span>
          <span className="hidden sm:inline">Try a live call</span>
        </CtaButton>
      </nav>
    </motion.header>
  )
}
