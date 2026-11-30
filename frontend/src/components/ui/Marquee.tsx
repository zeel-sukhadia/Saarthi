import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

/** An endless horizontal strip. The content is rendered twice so the loop has no seam. Pauses on hover. */
export function Marquee({
  children,
  reverse = false,
  duration = 40,
  className,
}: {
  children: ReactNode
  reverse?: boolean
  duration?: number
  className?: string
}) {
  return (
    <div className={cn('marquee overflow-hidden', className)}>
      <div
        className={cn('marquee-track flex w-max', reverse && 'reverse')}
        style={{ ['--marquee-duration' as string]: `${duration}s` }}
      >
        <div className="flex shrink-0 items-center">{children}</div>
        <div className="flex shrink-0 items-center" aria-hidden="true">
          {children}
        </div>
      </div>
    </div>
  )
}
