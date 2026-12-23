import { useEffect, useState } from 'react'

/**
 * Area layar yang benar-benar terlihat. Di iOS, keyboard menutupi halaman tanpa mengecilkannya
 * (100dvh tidak berubah), jadi panel layar penuh harus mengikuti ukuran ini.
 */
export function useVisualViewport(active: boolean) {
  const [box, setBox] = useState<{ height: number; top: number } | null>(null)
  useEffect(() => {
    const vv = window.visualViewport
    if (!active || !vv) return
    const update = () => setBox({ height: vv.height, top: vv.offsetTop })
    update()
    vv.addEventListener('resize', update)
    vv.addEventListener('scroll', update)
    return () => {
      vv.removeEventListener('resize', update)
      vv.removeEventListener('scroll', update)
      setBox(null)
    }
  }, [active])
  return box
}
