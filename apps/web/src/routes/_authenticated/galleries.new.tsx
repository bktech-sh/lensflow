import { createFileRoute } from '@tanstack/react-router'
import { NewGalleryPage } from '@/features/galleries/new-gallery'

export const Route = createFileRoute('/_authenticated/galleries/new')({ component: NewGalleryPage })
