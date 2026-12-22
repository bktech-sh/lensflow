import { useNavigate } from '@tanstack/react-router'
import { logout } from '@/features/auth/session'
import { ConfirmDialog } from '@/components/confirm-dialog'

interface SignOutDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function SignOutDialog({ open, onOpenChange }: SignOutDialogProps) {
  const navigate = useNavigate()
  const handleSignOut = async () => {
    await logout()
    await navigate({ to: '/sign-in', replace: true })
  }
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      title='Keluar'
      desc='Yakin ingin keluar? Kamu perlu masuk lagi untuk membuka dashboard.'
      confirmText='Keluar'
      cancelBtnText='Batal'
      destructive
      handleConfirm={handleSignOut}
      className='sm:max-w-sm'
    />
  )
}
