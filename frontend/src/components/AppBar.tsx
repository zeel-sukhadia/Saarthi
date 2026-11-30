import type { ReactNode } from 'react'
import { Link, NavLink } from 'react-router'
import { Logo } from '@/components/brand/Logo'
import { cn } from '@/lib/utils'

/* The bar across the top of every app screen (not the landing page). */
export function AppBar({ children }: { children?: ReactNode }) {
  return (
    <header className="sticky top-0 z-40 border-b border-ink/12 bg-paper/95 backdrop-blur">
      <div className="mx-auto flex h-[64px] max-w-[1500px] items-center gap-6 px-5">
        <Link to="/" aria-label="Saarthi home" className="rounded-lg">
          <Logo />
        </Link>
        <nav aria-label="App" className="flex items-center gap-1">
          {[
            { to: '/live', label: 'Live console' },
            { to: '/demo', label: 'Demo calls' },
          ].map((l) => (
            <NavLink
              key={l.to}
              to={l.to}
              className={({ isActive }) =>
                cn('rounded-lg px-3 py-1.5 text-[14.5px] font-medium transition-colors', isActive ? 'bg-ink/[0.07] text-ink' : 'text-ink-2 hover:text-ink')
              }
            >
              {l.label}
            </NavLink>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-3">{children}</div>
      </div>
    </header>
  )
}
