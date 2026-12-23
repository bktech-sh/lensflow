import { Link } from '@tanstack/react-router'
import { List, Section } from './parts'

// Ketentuan ini mencerminkan cara kerja aplikasi saat ini (kuota paket, tautan galeri klien, pembayaran manual).
// Ubah teks ini bersamaan dengan perubahan perilaku layanan, dan perbarui UPDATED.
const UPDATED = '23 Desember 2026'
const APP = 'Memora'
const OPERATOR = 'BK Tech'
const CONTACT_EMAIL = (import.meta.env.VITE_CONTACT_EMAIL as string | undefined)?.trim() || ''

export function TermsPage() {
  return (
    <div className='bg-background min-h-svh'>
      <main className='mx-auto max-w-2xl space-y-8 px-5 py-12 sm:py-16'>
        <header className='space-y-2'>
          <Link to='/' className='text-muted-foreground text-sm hover:underline'>
            {APP}
          </Link>
          <h1 className='font-serif text-4xl font-semibold tracking-tight'>Ketentuan Layanan</h1>
          <p className='text-muted-foreground text-sm'>Berlaku sejak {UPDATED}</p>
        </header>

        <Section title='Tentang ketentuan ini'>
          <p>
            {APP} adalah layanan yang dioperasikan oleh {OPERATOR} untuk fotografer: memilih foto dari Google
            Drive, membagikan galeri pratinjau ke klien lewat tautan, dan menerima pilihan foto dari klien.
            Dengan membuat akun atau memakai layanan ini, Anda menyetujui ketentuan di halaman ini. Bila tidak
            setuju, mohon tidak memakai layanan ini. Cara kami memperlakukan data pribadi dijelaskan di{' '}
            <Link to='/privacy' className='text-foreground underline underline-offset-4'>
              Kebijakan Privasi
            </Link>
            .
          </p>
        </Section>

        <Section title='Akun'>
          <List
            items={[
              'Anda mendaftar dengan akun Google. Gunakan akun Anda sendiri dan data yang benar.',
              'Anda cakap hukum, atau mewakili studio atau usaha yang berwenang memakai layanan ini.',
              'Anda bertanggung jawab atas semua aktivitas di akun Anda dan menjaga akun Google Anda tetap aman.',
              'Satu orang atau usaha tidak boleh membuat banyak akun untuk menghindari batas paket.',
            ]}
          />
        </Section>

        <Section title='Layanan dan paket'>
          <p>
            Setiap studio memiliki paket yang menentukan jumlah galeri dan foto yang dapat dibuat. Paket Gratis
            memiliki batas yang ditampilkan di dashboard Anda, dan batas itu dapat berubah. Paket di atasnya
            diatur langsung dengan kami di luar aplikasi; {APP} belum memproses pembayaran. Bila Anda
            menurunkan paket, galeri yang sudah ada tidak dihapus, tetapi pembuatan galeri baru mengikuti batas
            paket yang baru.
          </p>
        </Section>

        <Section title='Foto dan tanggung jawab Anda'>
          <List
            items={[
              'Foto asli tetap berada di Google Drive Anda. Kami hanya menyimpan salinan pratinjau berukuran kecil untuk ditampilkan di galeri.',
              'Hak atas foto tetap pada Anda atau pemegang haknya. Anda memberi kami izin terbatas untuk menyimpan dan menampilkan pratinjau itu kepada orang yang menerima tautan galeri Anda, semata untuk menjalankan layanan.',
              'Anda menjamin berhak membagikan foto yang Anda pilih. Bila foto memuat orang, Anda bertanggung jawab memperoleh persetujuan yang diperlukan untuk membagikannya kepada klien Anda.',
              'Kami tidak memeriksa isi setiap foto, tetapi dapat menghapusnya bila kami menerima laporan atau menemukan pelanggaran.',
            ]}
          />
        </Section>

        <Section title='Tautan galeri untuk klien'>
          <p>
            Galeri dibuka lewat tautan rahasia tanpa akun: siapa pun yang memegang tautan dapat melihat galeri
            dan mengirim pilihan. Bagikan tautan hanya kepada orang yang dimaksud. Anda dapat menutup akses klien
            atau menghapus galeri kapan saja dari dashboard.
          </p>
        </Section>

        <Section title='Akses Google Drive'>
          <p>
            Layanan ini hanya membaca folder yang link publiknya Anda tempel, atau file yang Anda pilih sendiri
            lewat Google Picker dengan izin yang Anda berikan. Anda dapat mencabut izin itu kapan saja di
            pengaturan akun Google Anda, dan menutup link folder kapan saja di Google Drive. Membagikan folder
            ke publik adalah keputusan dan tanggung jawab Anda. Penggunaan data dari
            Google mengikuti Kebijakan Privasi, termasuk pernyataan Limited Use.
          </p>
        </Section>

        <Section title='Penggunaan yang dilarang'>
          <List
            items={[
              'Mengunggah atau membagikan konten yang melanggar hukum, termasuk konten eksploitasi anak, atau yang melanggar hak pihak ketiga.',
              'Memakai layanan untuk menyebarkan konten kepada publik secara luas, bukan untuk membagikan galeri kepada klien.',
              'Mengganggu, memindai, atau mengakses sistem kami secara tidak sah, atau membebani layanan secara berlebihan.',
              'Menyalahgunakan batas paket, misalnya dengan banyak akun.',
            ]}
          />
          <p>
            Kami dapat membatasi, menangguhkan, atau menghapus akun dan konten yang melanggar ketentuan ini,
            dengan atau tanpa pemberitahuan bila pelanggarannya serius.
          </p>
        </Section>

        <Section title='Ketersediaan layanan'>
          <p>
            Layanan diberikan sebagaimana adanya, dan masih dalam tahap pengembangan. Kami berusaha menjaganya
            tetap berjalan tetapi tidak menjamin layanan selalu tersedia atau bebas gangguan. {APP} bukan tempat
            penyimpanan cadangan: simpan foto asli Anda di Drive dan di tempat lain yang Anda andalkan.
          </p>
        </Section>

        <Section title='Berhenti dan penghapusan'>
          <p>
            Anda dapat berhenti memakai layanan kapan saja dan menghapus galeri Anda sendiri. Untuk menghapus
            akun beserta datanya, hubungi kami (lihat di bawah). Penyimpanan dan penghapusan data mengikuti
            Kebijakan Privasi.
          </p>
        </Section>

        <Section title='Batas tanggung jawab'>
          <p>
            Sejauh diizinkan hukum, {OPERATOR} tidak bertanggung jawab atas kerugian tidak langsung, kehilangan
            data, atau hilangnya pendapatan akibat memakai atau tidak dapat memakai layanan. Tanggung jawab kami
            secara keseluruhan dibatasi pada jumlah yang Anda bayarkan kepada kami untuk layanan ini dalam dua
            belas bulan terakhir, yaitu nol untuk paket Gratis. Ketentuan ini tidak membatasi hak yang tidak
            dapat dikesampingkan menurut hukum.
          </p>
        </Section>

        <Section title='Perubahan ketentuan'>
          <p>
            Bila ketentuan ini berubah, versi terbaru tampil di halaman ini dengan tanggal berlaku yang
            diperbarui. Dengan terus memakai layanan setelah itu, Anda menyetujui perubahannya.
          </p>
        </Section>

        <Section title='Hukum yang berlaku'>
          <p>Ketentuan ini tunduk pada hukum Republik Indonesia.</p>
        </Section>

        <Section title='Kontak'>
          <p>
            Pertanyaan tentang ketentuan ini:{' '}
            {CONTACT_EMAIL ? (
              <a className='text-foreground underline underline-offset-4' href={`mailto:${CONTACT_EMAIL}`}>
                {CONTACT_EMAIL}
              </a>
            ) : (
              <span>hubungi {OPERATOR} melalui email dukungan yang tercantum pada layar izin Google.</span>
            )}
          </p>
        </Section>
      </main>
    </div>
  )
}
