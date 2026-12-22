import { createFileRoute } from '@tanstack/react-router'
import { TermsPage } from '@/features/legal/terms'

// Halaman publik tanpa login. Dirujuk dari formulir daftar.
export const Route = createFileRoute('/terms')({
  component: TermsPage,
})
