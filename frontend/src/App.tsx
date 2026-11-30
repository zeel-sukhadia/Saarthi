import { Navigate, Route, Routes } from 'react-router'
import { MotionConfig } from 'motion/react'
import Landing from '@/pages/Landing'
import Demo from '@/pages/Demo'
import Console from '@/pages/Console'
import Live from '@/pages/Live'
import ComingSoon from '@/pages/ComingSoon'

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/demo" element={<Demo />} />
        <Route path="/live" element={<Live />} />
        <Route path="/console" element={<Navigate to="/demo" replace />} />
        <Route path="/console/:callId" element={<Console />} />
        <Route path="*" element={<ComingSoon title="Page not found" note="This page doesn't exist yet." />} />
      </Routes>
    </MotionConfig>
  )
}
