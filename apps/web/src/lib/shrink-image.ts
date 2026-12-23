/** Mengecilkan gambar di browser sebelum diunggah, supaya server tidak perlu mengolah gambar. */
export async function shrinkImage(file: File, maxSide: number, type: 'image/png' | 'image/jpeg' = 'image/png'): Promise<Blob> {
  const img = await createImageBitmap(file).catch(() => {
    throw new Error('Berkas itu bukan gambar yang bisa dibaca.')
  })
  const scale = Math.min(1, maxSide / Math.max(img.width, img.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(img.width * scale))
  canvas.height = Math.max(1, Math.round(img.height * scale))
  const ctx = canvas.getContext('2d')!
  if (type === 'image/jpeg') {
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
  }
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
  img.close()
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Gambar tidak bisa diproses.'))), type, 0.92))
}
