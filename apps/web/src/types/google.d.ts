// Deklarasi minimal untuk Google Identity Services dan Google Picker (hanya yang kita pakai).
interface GoogleCredentialResponse {
  credential: string
}
interface GoogleIdConfig {
  client_id: string
  callback: (response: GoogleCredentialResponse) => void
  nonce?: string
  auto_select?: boolean
  ux_mode?: 'popup' | 'redirect'
  cancel_on_tap_outside?: boolean
}
interface GoogleButtonConfig {
  type?: 'standard' | 'icon'
  theme?: 'outline' | 'filled_blue' | 'filled_black'
  size?: 'large' | 'medium' | 'small'
  text?: 'signin_with' | 'signup_with' | 'continue_with' | 'signin'
  shape?: 'rectangular' | 'pill'
  logo_alignment?: 'left' | 'center'
  width?: number
  locale?: string
}
interface GoogleTokenResponse {
  access_token?: string
  error?: string
}
interface GoogleTokenClient {
  requestAccessToken: (overrides?: { prompt?: string }) => void
}
interface GooglePickerDoc {
  id: string
  name?: string
  mimeType: string
}
interface GooglePickerResponse {
  action: string
  docs?: GooglePickerDoc[]
}
interface GooglePickerView {
  setIncludeFolders: (v: boolean) => GooglePickerView
  setSelectFolderEnabled: (v: boolean) => GooglePickerView
  setMimeTypes: (v: string) => GooglePickerView
}
interface GooglePickerBuilder {
  addView: (v: GooglePickerView) => GooglePickerBuilder
  enableFeature: (f: unknown) => GooglePickerBuilder
  setOAuthToken: (t: string) => GooglePickerBuilder
  setDeveloperKey: (k: string) => GooglePickerBuilder
  setAppId: (id: string) => GooglePickerBuilder
  setLocale: (l: string) => GooglePickerBuilder
  setCallback: (cb: (r: GooglePickerResponse) => void) => GooglePickerBuilder
  build: () => { setVisible: (v: boolean) => void }
}
interface Window {
  gapi?: { load: (name: string, cb: () => void) => void }
  google?: {
    accounts: {
      id: {
        initialize: (config: GoogleIdConfig) => void
        renderButton: (parent: HTMLElement, options: GoogleButtonConfig) => void
        cancel: () => void
      }
      oauth2: {
        initTokenClient: (config: {
          client_id: string
          scope: string
          callback: (r: GoogleTokenResponse) => void
          error_callback?: (e: { type: string }) => void
        }) => GoogleTokenClient
      }
    }
    picker?: {
      DocsView: new (viewId?: unknown) => GooglePickerView
      PickerBuilder: new () => GooglePickerBuilder
      ViewId: { DOCS: unknown }
      Feature: { MULTISELECT_ENABLED: unknown }
      Action: { PICKED: string; CANCEL: string }
    }
  }
}
interface ImportMetaEnv {
  readonly VITE_API_URL?: string
  readonly VITE_GOOGLE_CLIENT_ID?: string
  readonly VITE_GOOGLE_API_KEY?: string
  readonly VITE_GOOGLE_APP_ID?: string
}
