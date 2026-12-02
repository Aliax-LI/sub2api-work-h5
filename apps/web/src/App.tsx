import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { MobileShell } from './components/MobileShell'
import { CreatePage } from './pages/CreatePage'
import { InspirationPage } from './pages/InspirationPage'
import { TemplateDetailPage } from './pages/TemplateDetailPage'
import { ComparePage } from './pages/ComparePage'
import { ProfilePage } from './pages/ProfilePage'
import { CreditsPage } from './pages/CreditsPage'
import { ProfileEditPage } from './pages/ProfileEditPage'
import { SettingsPage } from './pages/SettingsPage'
import { AuthPage } from './pages/AuthPage'

export function App() {
  return (
    <BrowserRouter>
      <MobileShell>
        <Routes>
          <Route path="/" element={<CreatePage />} />
          <Route path="/inspiration" element={<InspirationPage />} />
          <Route path="/inspiration/:id" element={<TemplateDetailPage />} />
          <Route path="/compare/:workId" element={<ComparePage />} />
          <Route path="/profile" element={<ProfilePage />} />
          <Route path="/profile/edit" element={<ProfileEditPage />} />
          <Route path="/credits" element={<CreditsPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/auth" element={<AuthPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </MobileShell>
    </BrowserRouter>
  )
}
