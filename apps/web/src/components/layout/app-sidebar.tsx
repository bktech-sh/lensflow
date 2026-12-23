import { Link } from '@tanstack/react-router'
import { Images, Settings, Users } from 'lucide-react'
import { useLayout } from '@/context/layout-provider'
import { Logo } from '@/assets/logo'
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  useSidebar,
} from '@/components/ui/sidebar'
import { NavUser } from './nav-user'

/** Menu dashboard. Tambah item di sini saat halaman baru ada. */
const nav = [
  { title: 'Galeri', to: '/', icon: Images },
  { title: 'Klien', to: '/clients', icon: Users },
  { title: 'Pengaturan', to: '/settings', icon: Settings },
] as const

export function AppSidebar() {
  const { collapsible, variant } = useLayout()
  const { setOpenMobile } = useSidebar()
  return (
    <Sidebar collapsible={collapsible} variant={variant}>
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size='lg' asChild className='hover:bg-transparent active:bg-transparent'>
              <Link to='/' onClick={() => setOpenMobile(false)}>
                <Logo className='size-7! shrink-0' />
                <span className='truncate font-serif text-xl font-semibold tracking-tight'>Memora</span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>Menu</SidebarGroupLabel>
          <SidebarMenu>
            {nav.map((item) => (
              <SidebarMenuItem key={item.title}>
                <SidebarMenuButton asChild tooltip={item.title} className='h-10 rounded-lg [&.active]:bg-sidebar-accent [&.active]:font-semibold'>
                  <Link to={item.to} activeOptions={{ exact: true }} onClick={() => setOpenMobile(false)}>
                    <item.icon />
                    <span>{item.title}</span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
            ))}
          </SidebarMenu>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter>
        <NavUser />
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  )
}
