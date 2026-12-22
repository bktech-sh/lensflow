import { createFileRoute } from '@tanstack/react-router'
import { PrivacyPage } from '@/features/legal/privacy'

// Halaman publik tanpa login. Dirujuk dari layar izin Google dan footer.
export const Route = createFileRoute('/privacy')({
  component: PrivacyPage,
})
