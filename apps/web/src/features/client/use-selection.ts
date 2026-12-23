import { useCallback, useEffect, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import type { ClientGalleryView, SelectionResult } from '@memora/shared'
import { ApiError } from '@/lib/api'
import { saveSelection, submitSelection } from './client-api'
import { useText } from './i18n'
import { sameSelection, toggleSelection } from './selection-logic'

export type SaveState = 'idle' | 'saving' | 'saved' | 'error'
const DEBOUNCE_MS = 500

export const viewKey = (token: string) => ['client-view', token] as const

/**
 * Pilihan klien: perubahan langsung terlihat (optimistis), disimpan otomatis setelah jeda singkat.
 * Server adalah sumber kebenaran: jawaban terakhir dari server menggantikan state lokal.
 */
export function useSelection(token: string, view: ClientGalleryView, onNotice: (msg: string) => void) {
  const qc = useQueryClient()
  const t = useText()
  const [selected, setSelected] = useState<number[]>(view.selected)
  const [saveState, setSaveState] = useState<SaveState>('idle')
  const [submitting, setSubmitting] = useState(false)

  const latest = useRef(selected)
  const dirty = useRef(false)
  const seq = useRef(0)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const inflight = useRef<Promise<void> | null>(null)

  const applyResult = useCallback(
    (res: SelectionResult) => {
      qc.setQueryData<ClientGalleryView>(viewKey(token), (v) =>
        v ? { ...v, selected: res.selected, submittedAt: res.submittedAt, changedSinceSubmit: res.changedSinceSubmit } : v
      )
    },
    [qc, token]
  )

  const save = useCallback((): Promise<void> => {
    const mine = ++seq.current
    const wanted = latest.current
    setSaveState('saving')
    const run = (async () => {
      try {
        const res = await saveSelection(token, wanted)
        if (mine !== seq.current) return // ada perubahan lebih baru; biarkan simpanan itu yang menentukan
        dirty.current = false
        applyResult(res)
        setSaveState('saved')
      } catch (e) {
        if (mine !== seq.current) return
        if (e instanceof ApiError && e.status === 403) {
          dirty.current = false
          await qc.invalidateQueries({ queryKey: viewKey(token) })
          setSaveState('idle')
        } else if (e instanceof ApiError && (e.status === 422 || e.status === 400 || e.status === 409)) {
          // Server menolak (batas, foto tidak valid, galeri belum siap): kembali ke keadaan server.
          dirty.current = false
          // Pesan server berbahasa Indonesia; klien melihat teks sesuai bahasanya.
          onNotice(t.rejected)
          await qc.invalidateQueries({ queryKey: viewKey(token) })
          setSaveState('idle')
        } else {
          setSaveState('error')
        }
      }
    })()
    inflight.current = run
    return run
  }, [token, applyResult, onNotice, qc, t])

  const schedule = useCallback(() => {
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => {
      timer.current = null
      void save()
    }, DEBOUNCE_MS)
  }, [save])

  /** Menyimpan seketika bila ada yang tertunda, lalu menunggu simpanan yang berjalan. */
  const flush = useCallback(async () => {
    if (timer.current) {
      clearTimeout(timer.current)
      timer.current = null
      await save()
    } else if (inflight.current) {
      await inflight.current
    }
  }, [save])

  const toggle = useCallback(
    (n: number): 'ok' | 'limit' => {
      const { next, reason } = toggleSelection(latest.current, n, view.maxSelect)
      if (reason === 'limit') return 'limit'
      latest.current = next
      dirty.current = true
      setSelected(next)
      schedule()
      return 'ok'
    },
    [schedule, view.maxSelect]
  )

  // Ikuti server bila tidak ada perubahan lokal yang belum tersimpan (mis. galeri masih diproses lalu di-refresh).
  useEffect(() => {
    if (!dirty.current && !sameSelection(latest.current, view.selected)) {
      latest.current = view.selected
      setSelected(view.selected)
    }
  }, [view.selected])

  // Jangan kehilangan pilihan saat tab ditutup atau disembunyikan.
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === 'hidden' && timer.current) void flush()
    }
    const onUnload = (e: BeforeUnloadEvent) => {
      if (dirty.current) e.preventDefault()
    }
    document.addEventListener('visibilitychange', onHide)
    window.addEventListener('beforeunload', onUnload)
    return () => {
      document.removeEventListener('visibilitychange', onHide)
      window.removeEventListener('beforeunload', onUnload)
      if (timer.current) clearTimeout(timer.current)
    }
  }, [flush])

  const retry = useCallback(() => void save(), [save])

  const submit = useCallback(async (): Promise<boolean> => {
    setSubmitting(true)
    try {
      await flush()
      if (dirty.current) {
        // Simpanan gagal: jangan kirim pilihan yang belum tersimpan.
        onNotice(t.notSaved)
        return false
      }
      applyResult(await submitSelection(token))
      return true
    } catch (e) {
      if (e instanceof ApiError && e.status === 403) await qc.invalidateQueries({ queryKey: viewKey(token) })
      else onNotice(t.sendFailed)
      return false
    } finally {
      setSubmitting(false)
    }
  }, [flush, applyResult, token, onNotice, qc, t])

  return { selected, saveState, submitting, toggle, retry, submit }
}
