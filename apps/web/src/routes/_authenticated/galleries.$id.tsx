import { createFileRoute } from '@tanstack/react-router'
import { GalleryDetailPage } from '@/features/galleries/gallery-detail'

export const Route = createFileRoute('/_authenticated/galleries/$id')({
  component: function GalleryRoute() {
    const { id } = Route.useParams()
    return <GalleryDetailPage id={id} />
  },
})
