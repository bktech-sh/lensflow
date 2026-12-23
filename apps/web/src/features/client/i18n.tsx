import { useEffect, useSyncExternalStore } from 'react'
import { cn } from '@/lib/utils'

/** Teks halaman klien (galeri dan invoice) dalam dua bahasa. Dashboard fotografer tetap Indonesia. */
const id = {
  locale: 'id-ID',
  language: 'Bahasa',
  photos: (n: number) => `${n} foto`,
  loadingGallery: 'Memuat galeri',
  notFound: 'Galeri tidak ditemukan',
  notFoundText: 'Link ini tidak valid atau sudah tidak aktif. Minta link terbaru ke fotografermu.',
  waitingPayment: 'Menunggu pembayaran',
  waitingPaymentText: 'Galeri fotomu sudah siap. Akan terbuka setelah pembayaran dicatat fotografer.',
  viewInvoice: 'Lihat invoice',
  closed: 'Galeri sedang ditutup',
  closedText: 'Akses ke galeri ini ditutup sementara oleh fotografer. Pilihan yang sudah tersimpan tidak hilang. Hubungi fotografermu untuk membukanya lagi.',
  tooMany: 'Terlalu banyak permintaan',
  tooManyText: 'Tunggu beberapa menit lalu muat ulang halaman ini.',
  loadFailed: 'Galeri belum bisa dimuat',
  checkConnection: 'Periksa koneksi internetmu.',
  tryAgain: 'Coba lagi',
  preparing: (ready: number, total: number) => `Foto sedang disiapkan (${ready} dari ${total}). Foto baru muncul otomatis.`,
  someFailed: (n: number) => `${n} foto belum bisa ditampilkan. Kabari fotografermu bila ada foto yang kurang.`,
  allFailed: 'Foto belum bisa ditampilkan. Hubungi fotografermu.',
  empty: 'Belum ada foto yang bisa ditampilkan.',
  enlarge: (n: number) => `Perbesar foto ${n}`,
  photo: (n: number) => `Foto ${n}`,
  pick: (n: number) => `Pilih foto ${n}`,
  unpick: (n: number) => `Batal pilih foto ${n}`,
  madeWith: 'Galeri dibuat dengan',
  privacy: 'Kebijakan privasi',
  swipeMode: 'Geser Pilih',
  showAll: 'Tampilkan semua',
  yourPicks: 'Pilihanmu',
  picked: (n: number, max: number | null) => `${n}${max !== null ? ` / ${max}` : ''} foto dipilih`,
  pickedShort: (n: number, max: number | null) => `${n}${max !== null ? ` / ${max}` : ''} dipilih`,
  limit: (max: number | null) => `Batas pilihan ${max} foto sudah tercapai. Lepas satu foto untuk memilih yang lain.`,
  send: 'Kirim pilihan',
  resend: 'Kirim ulang',
  sent: 'Terkirim',
  sentToast: 'Pilihanmu sudah dikirim ke fotografer.',
  saving: 'Menyimpan…',
  saveFailed: 'Belum tersimpan. Ketuk untuk coba lagi',
  justSent: 'Terkirim ke fotografer',
  unsentChanges: 'Ada perubahan yang belum dikirim',
  alreadySent: 'Pilihanmu sudah terkirim. Kamu masih bisa mengubahnya.',
  saved: 'Tersimpan otomatis',
  autoSaves: 'Pilihan tersimpan otomatis',
  rejected: 'Pilihan ditolak. Halaman dimuat ulang.',
  notSaved: 'Pilihan belum tersimpan. Periksa koneksi lalu coba kirim lagi.',
  sendFailed: 'Gagal mengirim. Coba lagi.',
  close: 'Tutup',
  previous: 'Foto sebelumnya',
  next: 'Foto berikutnya',
  selected: 'Dipilih',
  pickThis: 'Pilih foto ini',
  skipThis: 'Lewati foto ini',
  undo: 'Batalkan keputusan terakhir',
  seePicks: 'Lihat pilihanmu',
  full: 'Batas sudah penuh.',
  allSeen: 'Semua foto sudah dilihat.',
  tapToRemove: 'Ketuk foto untuk melepas.',
  remove: (n: number) => `Lepas foto ${n}`,
  keepPicking: 'Lanjut pilih',
  seeSkipped: 'Lihat lagi yang dilewati',
  // invoice
  loadingInvoice: 'Memuat invoice',
  invoiceNotFound: 'Invoice tidak ditemukan',
  invoiceFailed: 'Invoice belum bisa dimuat',
  askLink: 'Minta link terbaru ke fotografermu.',
  status: { unpaid: 'Belum bayar', dp: 'DP', paid: 'Lunas' },
  forClient: 'Untuk',
  gallery: 'Galeri',
  date: 'Tanggal',
  due: 'Jatuh tempo',
  total: 'Total',
  paid: 'Sudah dibayar',
  outstanding: 'Sisa tagihan',
  paidThanks: 'Lunas, terima kasih',
  howToPay: 'Cara bayar',
  holder: (name: string) => `a.n. ${name}`,
  copy: 'Salin',
  copyNumber: (bank: string) => `Salin nomor ${bank}`,
  copied: 'Nomor disalin.',
  copyFailed: 'Tidak bisa menyalin. Tahan nomornya untuk menyalin.',
  sendProof: (studio: string) => `Setelah bayar, kirim buktinya ke ${studio}.`,
  openGallery: 'Buka galeri foto',
  print: 'Cetak atau simpan PDF',
  unlocksAfter: 'Galeri foto terbuka setelah pembayaranmu dicatat studio.',
}

export type ClientText = typeof id

const en: ClientText = {
  locale: 'en-GB',
  language: 'Language',
  photos: (n) => `${n} ${n === 1 ? 'photo' : 'photos'}`,
  loadingGallery: 'Loading gallery',
  notFound: 'Gallery not found',
  notFoundText: 'This link is invalid or no longer active. Ask your photographer for a new one.',
  waitingPayment: 'Waiting for payment',
  waitingPaymentText: 'Your photos are ready. The gallery opens once your photographer records the payment.',
  viewInvoice: 'View invoice',
  closed: 'Gallery closed',
  closedText: 'Your photographer has closed this gallery for now. Your saved picks are safe. Contact your photographer to reopen it.',
  tooMany: 'Too many requests',
  tooManyText: 'Wait a few minutes, then reload this page.',
  loadFailed: 'Could not load the gallery',
  checkConnection: 'Check your internet connection.',
  tryAgain: 'Try again',
  preparing: (ready, total) => `Preparing photos (${ready} of ${total}). New photos appear automatically.`,
  someFailed: (n) => `${n} ${n === 1 ? 'photo' : 'photos'} could not be shown. Tell your photographer if something is missing.`,
  allFailed: 'Photos cannot be shown yet. Contact your photographer.',
  empty: 'No photos to show yet.',
  enlarge: (n) => `Enlarge photo ${n}`,
  photo: (n) => `Photo ${n}`,
  pick: (n) => `Pick photo ${n}`,
  unpick: (n) => `Remove photo ${n} from your picks`,
  madeWith: 'Gallery made with',
  privacy: 'Privacy policy',
  swipeMode: 'Quick pick',
  showAll: 'Show all',
  yourPicks: 'Your picks',
  picked: (n, max) => `${n}${max !== null ? ` / ${max}` : ''} selected`,
  pickedShort: (n, max) => `${n}${max !== null ? ` / ${max}` : ''} selected`,
  limit: (max) => `You reached the limit of ${max} photos. Remove one to pick another.`,
  send: 'Send picks',
  resend: 'Send again',
  sent: 'Sent',
  sentToast: 'Your picks were sent to your photographer.',
  saving: 'Saving…',
  saveFailed: 'Not saved. Tap to try again',
  justSent: 'Sent to your photographer',
  unsentChanges: 'You have changes not sent yet',
  alreadySent: 'Your picks were sent. You can still change them.',
  saved: 'Saved automatically',
  autoSaves: 'Picks save automatically',
  rejected: 'That pick was rejected. The page was refreshed.',
  notSaved: 'Your picks are not saved yet. Check your connection, then send again.',
  sendFailed: 'Could not send. Try again.',
  close: 'Close',
  previous: 'Previous photo',
  next: 'Next photo',
  selected: 'Picked',
  pickThis: 'Pick this photo',
  skipThis: 'Skip this photo',
  undo: 'Undo last choice',
  seePicks: 'See your picks',
  full: 'You reached the limit.',
  allSeen: 'You have seen every photo.',
  tapToRemove: 'Tap a photo to remove it.',
  remove: (n) => `Remove photo ${n}`,
  keepPicking: 'Keep picking',
  seeSkipped: 'Review skipped photos',
  loadingInvoice: 'Loading invoice',
  invoiceNotFound: 'Invoice not found',
  invoiceFailed: 'Could not load the invoice',
  askLink: 'Ask your photographer for a new link.',
  status: { unpaid: 'Unpaid', dp: 'Partly paid', paid: 'Paid' },
  forClient: 'Billed to',
  gallery: 'Gallery',
  date: 'Date',
  due: 'Due date',
  total: 'Total',
  paid: 'Paid so far',
  outstanding: 'Balance due',
  paidThanks: 'Paid in full, thank you',
  howToPay: 'How to pay',
  holder: (name) => `Account name: ${name}`,
  copy: 'Copy',
  copyNumber: (bank) => `Copy ${bank} number`,
  copied: 'Number copied.',
  copyFailed: 'Could not copy. Press and hold the number instead.',
  sendProof: (studio) => `After paying, send the receipt to ${studio}.`,
  openGallery: 'Open photo gallery',
  print: 'Print or save as PDF',
  unlocksAfter: 'The photo gallery opens once the studio records your payment.',
}

export type Lang = 'id' | 'en'
const TEXT: Record<Lang, ClientText> = { id, en }
const KEY = 'memora-client-lang'
const listeners = new Set<() => void>()
let chosen: Lang | null = null

/** Pilihan tersimpan menang; tanpa pilihan, Indonesia. Penyimpanan bisa diblokir browser, jadi dibungkus. */
function current(): Lang {
  if (chosen) return chosen
  try {
    return localStorage.getItem(KEY) === 'en' ? 'en' : 'id'
  } catch {
    return 'id'
  }
}

export function setLang(lang: Lang) {
  chosen = lang
  try {
    localStorage.setItem(KEY, lang)
  } catch {
    /* tetap berlaku selama halaman terbuka */
  }
  listeners.forEach((f) => f())
}

export function useLang(): Lang {
  return useSyncExternalStore(
    (f) => {
      listeners.add(f)
      return () => listeners.delete(f)
    },
    current,
    () => 'id'
  )
}

export function useText(): ClientText {
  return TEXT[useLang()]
}

export function LangSwitch() {
  const lang = useLang()
  const label = TEXT[lang].language
  // Pembaca layar mengikuti bahasa halaman.
  useEffect(() => {
    const before = document.documentElement.lang
    document.documentElement.lang = lang
    return () => void (document.documentElement.lang = before)
  }, [lang])
  return (
    <div role='group' aria-label={label} className='flex shrink-0 rounded-full border p-0.5 text-xs font-medium print:hidden'>
      {(['id', 'en'] as const).map((l) => (
        <button
          key={l}
          type='button'
          aria-pressed={lang === l}
          onClick={() => setLang(l)}
          className={cn('min-h-8 min-w-9 rounded-full uppercase outline-none focus-visible:ring-2 focus-visible:ring-ring', lang === l ? 'bg-primary text-primary-foreground' : 'text-muted-foreground')}
        >
          {l}
        </button>
      ))}
    </div>
  )
}
