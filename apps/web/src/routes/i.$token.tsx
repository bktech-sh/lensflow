import { createFileRoute } from '@tanstack/react-router'
import { InvoicePage } from '@/features/invoices/invoice-page'

// Invoice untuk klien: publik, tanpa login. Satu-satunya kunci adalah token di URL.
export const Route = createFileRoute('/i/$token')({
  component: function InvoiceRoute() {
    const { token } = Route.useParams()
    return <InvoicePage token={token} />
  },
})
