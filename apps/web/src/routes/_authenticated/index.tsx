import { createFileRoute } from '@tanstack/react-router'
import { GalleriesPage } from '@/features/galleries'

export const Route = createFileRoute('/_authenticated/')({ component: GalleriesPage })
