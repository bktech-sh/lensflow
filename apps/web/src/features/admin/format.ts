const nf = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 1 })

export function formatBytes(bytes: number | null) {
  if (bytes === null) return '—'
  if (bytes < 1024 ** 2) return `${nf.format(bytes / 1024)} KB`
  if (bytes < 1024 ** 3) return `${nf.format(bytes / 1024 ** 2)} MB`
  return `${nf.format(bytes / 1024 ** 3)} GB`
}

export const formatDate = (iso: string) => new Date(iso).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })

export const percent = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : 0)
