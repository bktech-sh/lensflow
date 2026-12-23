// hl=id: opsi `locale` pada tombol saja tidak selalu diikuti; bahasa pustakanya ikut dikunci.
const SRC = 'https://accounts.google.com/gsi/client?hl=id'
const GAPI = 'https://apis.google.com/js/api.js'
let loading: Promise<void> | null = null
let loadingPicker: Promise<void> | null = null

export interface PickerConfig {
  clientId: string
  apiKey: string
  appId: string
}

/** Konfigurasi Picker dari env. Null bila belum lengkap (tombol pilih Drive dinonaktifkan). */
export function pickerConfig(): PickerConfig | null {
  const { VITE_GOOGLE_CLIENT_ID: clientId, VITE_GOOGLE_API_KEY: apiKey, VITE_GOOGLE_APP_ID: appId } = import.meta.env
  return clientId && apiKey && appId ? { clientId, apiKey, appId } : null
}

function loadScript(src: string): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const s = document.createElement('script')
    s.src = src
    s.async = true
    s.defer = true
    s.onload = () => resolve()
    s.onerror = () => reject(new Error('Gagal memuat skrip Google'))
    document.head.appendChild(s)
  })
}

/** Muat Identity Services dan Picker. Panggil saat halaman dibuka, supaya klik tombol tidak diblokir popup. */
export async function loadPicker(): Promise<void> {
  await loadGoogle()
  loadingPicker ??= (async () => {
    await loadScript(GAPI)
    await new Promise<void>((resolve) => window.gapi!.load('picker', resolve))
  })().catch((e) => {
    loadingPicker = null
    throw e
  })
  return loadingPicker
}

/** Minta izin baca Drive. Harus dipanggil langsung dari klik pengguna. */
export function requestDriveToken(clientId: string, scope: string): Promise<string> {
  return new Promise((resolve, reject) => {
    window
      .google!.accounts.oauth2.initTokenClient({
        client_id: clientId,
        scope,
        callback: (r) => (r.access_token ? resolve(r.access_token) : reject(new Error(r.error ?? 'ditolak'))),
        error_callback: (e) => reject(new Error(e.type)),
      })
      .requestAccessToken()
  })
}

/** Buka Picker. Mengembalikan dokumen terpilih, atau null bila dibatalkan. */
export function openDrivePicker(cfg: PickerConfig, token: string): Promise<GooglePickerDoc[] | null> {
  return new Promise((resolve) => {
    const p = window.google!.picker!
    const view = new p.DocsView(p.ViewId.DOCS)
    view.setIncludeFolders(true).setSelectFolderEnabled(true).setMimeTypes('image/jpeg,image/png,image/webp,image/heic,image/heif')
    new p.PickerBuilder()
      .addView(view)
      .enableFeature(p.Feature.MULTISELECT_ENABLED)
      .setOAuthToken(token)
      .setDeveloperKey(cfg.apiKey)
      .setAppId(cfg.appId)
      .setLocale('id')
      .setCallback((r) => {
        if (r.action === p.Action.PICKED) resolve(r.docs ?? [])
        else if (r.action === p.Action.CANCEL) resolve(null)
      })
      .build()
      .setVisible(true)
  })
}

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
