import { useEffect, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ImageOff } from 'lucide-react'
import { apiBlob } from '@/lib/api'
import { cn } from '@/lib/utils'

/** True sejak elemen pertama kali mendekati layar. Gambar di luar layar tidak diminta dulu. */
function useSeen<T extends Element>(rootMargin = '300px') {
  const ref = useRef<T>(null)
  const [seen, setSeen] = useState(typeof IntersectionObserver === 'undefined')
  useEffect(() => {
    const el = ref.current
    if (!el || seen) return
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setSeen(true)
          io.disconnect()
        }
      },
      { rootMargin }
    )
    io.observe(el)
    return () => io.disconnect()
  }, [seen, rootMargin])
  return [ref, seen] as const
}

interface Props {
  galleryId: string
  /** Nomor foto (posisi) di galeri. */
  n: number
  size: 'thumb' | 'full'
  alt: string
  fit?: 'cover' | 'contain'
  /** Muat sekarang juga, tanpa menunggu tampil di layar (untuk lightbox). */
  eager?: boolean
  className?: string
}

/**
 * Gambar pratinjau untuk fotografer. Diambil lewat fetch dengan token login karena rute gambar dikunci per studio,
 * lalu ditampilkan lewat object URL. Hasilnya disimpan di memori selama sesi, tidak di cache disk browser.
 */
export function AuthImage({ galleryId, n, size, alt, fit = 'cover', eager = false, className }: Props) {
  const [ref, seen] = useSeen<HTMLDivElement>()
  const { data, isError } = useQuery({
    queryKey: ['gallery-img', galleryId, n, size],
    queryFn: ({ signal }) => apiBlob(`/api/galleries/${encodeURIComponent(galleryId)}/img/${n}/${size}`, signal),
    enabled: seen || eager,
    staleTime: Infinity,
    gcTime: 5 * 60_000,
    retry: 1,
  })
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    if (!data) {
      setUrl(null)
      return
    }
    const u = URL.createObjectURL(data)
    setUrl(u)
    return () => URL.revokeObjectURL(u)
  }, [data])

  return (
    <div ref={ref} className={cn('relative overflow-hidden bg-muted', className)}>
      {url ? (
        <img src={url} alt={alt} draggable={false} className={cn('size-full', fit === 'cover' ? 'object-cover' : 'object-contain')} />
      ) : isError ? (
        <div className='flex size-full flex-col items-center justify-center gap-1 text-xs text-muted-foreground'>
          <ImageOff className='size-5' aria-hidden />
          <span>Gagal dimuat</span>
        </div>
      ) : (
        <div className='size-full animate-pulse bg-muted motion-reduce:animate-none' aria-hidden />
      )}
    </div>
  )
}
