import { useEffect } from 'react'
import { startSmoothScroll } from '@/lib/smooth-scroll'
import { Nav } from '@/landing/Nav'
import { Hero } from '@/landing/Hero'
import { Reality } from '@/landing/Reality'
import { FirstThreeMinutes } from '@/landing/FirstThreeMinutes'
import { Flags } from '@/landing/Flags'
import { Languages } from '@/landing/Languages'
import { Promise as SafetyPromise } from '@/landing/Promise'
import { Closing } from '@/landing/Closing'
import { Footer } from '@/landing/Footer'

export default function Landing() {
  useEffect(() => startSmoothScroll(), [])

  return (
    <>
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[70] focus:rounded-lg focus:bg-ink focus:px-4 focus:py-2 focus:text-paper">
        Skip to content
      </a>
      <Nav />
      <main id="main">
        <Hero />
        <Reality />
        <FirstThreeMinutes />
        <Flags />
        <Languages />
        <SafetyPromise />
        <Closing />
      </main>
      <Footer />
      <div className="paper-grain" aria-hidden="true" />
    </>
  )
}
