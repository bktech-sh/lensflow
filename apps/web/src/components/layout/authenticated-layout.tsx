import { useQuery } from '@tanstack/react-query'
import { Outlet } from '@tanstack/react-router'
import { studioLogo } from '@memora/shared'
import { api } from '@/lib/api'
import { getCookie } from '@/lib/cookies'
import { cn } from '@/lib/utils'
import { LayoutProvider } from '@/context/layout-provider'
import { SidebarInset, SidebarProvider } from '@/components/ui/sidebar'
import { BrandTheme } from '@/components/brand-theme'
import { AppSidebar } from '@/components/layout/app-sidebar'
import { SkipToMain } from '@/components/skip-to-main'

export function AuthenticatedLayout({ children }: { children?: React.ReactNode }) {
  const defaultOpen = getCookie('sidebar_state') !== 'false'
  const studio = useQuery({ queryKey: ['studio-logo'], queryFn: () => api('/api/studio', { schema: studioLogo }) })
  return (
    <LayoutProvider>
      <BrandTheme color={studio.data?.color} />
      <SidebarProvider defaultOpen={defaultOpen}>
        <SkipToMain />
        <AppSidebar />
        <SidebarInset
          className={cn(
            '@container/content',
            'has-data-[layout=fixed]:h-svh',
            'peer-data-[variant=inset]:has-data-[layout=fixed]:h-[calc(100svh-(var(--spacing)*4))]'
          )}
        >
          {children ?? <Outlet />}
        </SidebarInset>
      </SidebarProvider>
    </LayoutProvider>
  )
}
