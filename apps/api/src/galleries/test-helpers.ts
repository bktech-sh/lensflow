// Perangkat bersama untuk tes galeri: Drive palsu yang mencatat setiap permintaan.
export const PNG_1X1 = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64')

export const API_KEY = 'kunci-api-rahasia-milik-server'
const FOLDER = 'application/vnd.google-apps.folder'

/** Folder publik palsu untuk daftar file ini. ID-nya pendek, supaya ratusan foto tidak membuat link kepanjangan. */
const virtualFolders = new Map<string, string[]>()
export function folderLinkFor(ids: string[]) {
  const folderId = `uji-folder-publik-${String(virtualFolders.size).padStart(6, '0')}`
  virtualFolders.set(folderId, ids)
  return `https://drive.google.com/drive/folders/${folderId}`
}
export type FileSpec = { parent?: string; name?: string; mime?: string; thumb?: 'ok' | 'none' | 'evil' | 'fail'; meta?: number }

/** Drive palsu. Mencatat setiap permintaan supaya tes bisa memeriksa ke mana token dikirim. */
export function fakeDrive(files: Record<string, FileSpec>) {
  const calls: Array<{ url: string; auth: string | null; apiKey: string | null; resourceKeys: string | null }> = []
  const fetchFn = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input)
    const auth = new Headers(init?.headers).get('authorization')
    const apiKey = new Headers(init?.headers).get('x-goog-api-key')
    calls.push({ url, auth, apiKey, resourceKeys: new Headers(init?.headers).get('x-goog-drive-resource-keys') })
    const u = new URL(url)
    if (u.hostname === 'www.googleapis.com') {
      if (apiKey !== API_KEY) return new Response('{}', { status: 401 })
      if (u.pathname === '/drive/v3/files') {
        const parent = /^'([^']+)' in parents/.exec(u.searchParams.get('q') ?? '')?.[1]
        const virtual = parent ? virtualFolders.get(parent) : undefined
        if (virtual) {
          const listed = virtual.map((id) => ({ id, name: files[id]?.name ?? `${id}.jpg`, mimeType: 'image/jpeg' }))
          return Response.json({ files: listed })
        }
        if (!parent || files[parent]?.mime !== FOLDER) return new Response('{}', { status: 404 })
        const children = Object.entries(files).filter(([, f]) => f.parent === parent)
        return Response.json({ files: children.map(([id, f]) => ({ id, name: f.name ?? `${id}.jpg`, mimeType: f.mime ?? 'image/jpeg' })) })
      }
      const id = decodeURIComponent(u.pathname.split('/').at(-1)!)
      if (virtualFolders.has(id)) return Response.json({ id, name: 'Folder Uji', mimeType: FOLDER })
      const f = files[id]
      if (!f) return new Response('{}', { status: 404 })
      if (f.meta) return new Response('{}', { status: f.meta })
      const thumbnailLink =
        f.thumb === 'none' ? undefined : f.thumb === 'evil' ? `https://evil.example/${id}=s220` : `https://lh3.googleusercontent.com/${id}=s220`
      return Response.json({ id, name: f.name ?? `${id}.jpg`, mimeType: f.mime ?? 'image/jpeg', thumbnailLink })
    }
    if (u.hostname.endsWith('googleusercontent.com')) {
      const id = u.pathname.slice(1).replace(/=s\d+$/, '')
      if (files[id]?.thumb === 'fail') return new Response('x', { status: 404 })
      return new Response(PNG_1X1, { headers: { 'content-type': 'image/png' } })
    }
    return new Response('tak terduga', { status: 500 })
  }) as typeof fetch
  return { fetchFn, calls, files }
}

