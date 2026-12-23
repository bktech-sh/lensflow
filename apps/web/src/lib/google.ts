// hl=id: opsi `locale` pada tombol saja tidak selalu diikuti; bahasa pustakanya ikut dikunci.
const SRC = 'https://accounts.google.com/gsi/client?hl=id'
let loading: Promise<void> | null = null

/** Muat skrip Google Identity Services sekali saja. */
export function loadGoogle(): Promise<void> {
  if (window.google?.accounts?.id) return Promise.resolve()
  loading ??= new Promise<void>((resolve, reject) => {
    const s = document.createElement('script')
    s.src = SRC
    s.async = true
    s.defer = true
    s.onload = () => resolve()
    s.onerror = () => {
      loading = null
      reject(new Error('Gagal memuat Google Sign-In'))
    }
    document.head.appendChild(s)
  })
  return loading
}

/** Nonce acak 128 bit, URL-safe. Ikut tertanam di ID token dan diperiksa API. */
export function newNonce(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
