import { Link } from 'react-router'
import { Logo } from '@/components/brand/Logo'

/* A holding page for routes that later iterations will build, in the landing page's style. */
export default function ComingSoon({ title, note }: { title: string; note: string }) {
  return (
    <div className="flex min-h-svh flex-col items-center justify-center gap-6 px-6 text-center">
      <Link to="/" aria-label="Back to the Saarthi home page" className="rounded-lg">
        <Logo />
      </Link>
      <h1 className="display text-[clamp(44px,7vw,92px)]">
        {title} <span className="it">coming soon.</span>
      </h1>
      <p className="max-w-[440px] text-[18px] text-ink-2">{note}</p>
      <Link to="/" className="rounded-[14px] border-[1.6px] border-ink bg-marigold px-5 py-3 font-semibold">
        Back to the landing page
      </Link>
    </div>
  )
}
