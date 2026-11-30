import { motion } from 'motion/react'
import { EASE_OUT, cn } from '@/lib/utils'

type Line = { text: string; italic?: boolean; className?: string }

/**
 * Headline lines rise out of an overflow mask, word by word, when they scroll into view.
 * `immediate` runs it on load instead (for the hero, so the first screen settles fast).
 */
export function RevealText({
  lines,
  as: Tag = 'h2',
  className,
  immediate = false,
  delay = 0,
}: {
  lines: Line[]
  as?: 'h1' | 'h2' | 'h3' | 'p'
  className?: string
  immediate?: boolean
  delay?: number
}) {
  let wordIndex = 0
  const trigger = immediate
    ? { initial: 'hidden', animate: 'shown' }
    : { initial: 'hidden', whileInView: 'shown', viewport: { once: true, margin: '0px 0px -12% 0px' } }

  return (
    <Tag className={cn('display', className)} aria-label={lines.map((l) => l.text).join(' ')}>
      <motion.span className="block" {...trigger} aria-hidden="true">
        {lines.map((line, li) => (
          <span key={li} className={cn('block', line.className)}>
            {line.text.split(' ').map((word, wi) => {
              const i = wordIndex++
              return (
                <span key={wi} className="inline-block overflow-hidden pb-[0.12em] align-bottom">
                  <motion.span
                    className={cn('inline-block', line.italic && 'it')}
                    variants={{
                      hidden: { y: '110%', rotate: 4 },
                      shown: { y: '0%', rotate: 0, transition: { duration: 0.9, ease: EASE_OUT, delay: delay + i * 0.055 } },
                    }}
                  >
                    {word}
                    {wi < line.text.split(' ').length - 1 ? ' ' : ''}
                  </motion.span>
                </span>
              )
            })}
          </span>
        ))}
      </motion.span>
    </Tag>
  )
}

/** Fades and lifts any block into view (16px rise, 0.7s). */
export function Rise({
  children,
  className,
  delay = 0,
  immediate = false,
}: {
  children: React.ReactNode
  className?: string
  delay?: number
  immediate?: boolean
}) {
  const props = immediate
    ? { initial: { opacity: 0, y: 16 }, animate: { opacity: 1, y: 0 } }
    : { initial: { opacity: 0, y: 16 }, whileInView: { opacity: 1, y: 0 }, viewport: { once: true, margin: '0px 0px -10% 0px' } }
  return (
    <motion.div className={className} {...props} transition={{ duration: 0.7, ease: EASE_OUT, delay }}>
      {children}
    </motion.div>
  )
}
