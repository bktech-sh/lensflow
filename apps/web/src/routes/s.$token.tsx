import { createFileRoute } from '@tanstack/react-router'
import { ClientGalleryPage } from '@/features/client/client-gallery'

// Halaman klien: publik, tanpa login. Satu-satunya kunci adalah token di URL.
export const Route = createFileRoute('/s/$token')({
  component: function ClientRoute() {
    const { token } = Route.useParams()
    return <ClientGalleryPage token={token} />
  },
})
