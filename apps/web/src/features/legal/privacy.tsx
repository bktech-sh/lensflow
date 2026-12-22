import type { ReactNode } from 'react'
import { Link } from '@tanstack/react-router'

// Isi kebijakan ini mencerminkan data yang benar-benar disimpan aplikasi (lihat skema database).
// Ubah teks ini bersamaan dengan perubahan perilaku data, dan perbarui UPDATED.
const UPDATED = '22 Desember 2026'
const APP = 'Memora'
const OPERATOR = 'BK Tech'
const CONTACT_EMAIL = (import.meta.env.VITE_CONTACT_EMAIL as string | undefined)?.trim() || ''

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className='space-y-3'>
      <h2 className='text-lg font-semibold tracking-tight'>{title}</h2>
      <div className='text-muted-foreground space-y-3 text-sm leading-relaxed'>{children}</div>
    </section>
  )
}

function List({ items }: { items: ReactNode[] }) {
  return (
    <ul className='list-disc space-y-1.5 pl-5'>
      {items.map((item, i) => (
        <li key={i}>{item}</li>
      ))}
    </ul>
  )
}

export function PrivacyPage() {
  return (
    <div className='bg-background min-h-svh'>
      <main className='mx-auto max-w-2xl space-y-8 px-5 py-12 sm:py-16'>
        <header className='space-y-2'>
          <Link to='/' className='text-muted-foreground text-sm hover:underline'>
            {APP}
          </Link>
          <h1 className='font-serif text-4xl font-semibold tracking-tight'>Kebijakan Privasi</h1>
          <p className='text-muted-foreground text-sm'>Berlaku sejak {UPDATED}</p>
        </header>

        <Section title='Tentang layanan ini'>
          <p>
            {APP} adalah layanan untuk fotografer: fotografer memilih foto dari Google Drive miliknya,
            membagikan galeri pratinjau lewat tautan ke kliennya, lalu klien memilih foto yang ingin
            diedit. Layanan ini dioperasikan oleh {OPERATOR}.
          </p>
          <p>
            Ada dua kelompok pengguna: <strong>fotografer</strong> (punya akun) dan <strong>klien</strong>{' '}
            fotografer (membuka galeri lewat tautan, tanpa akun).
          </p>
        </Section>

        <Section title='Data yang kami simpan'>
          <p>
            <strong>Akun fotografer:</strong>
          </p>
          <List
            items={[
              'email, nama, dan nama studio;',
              'kata sandi dalam bentuk hash Argon2id (kami tidak menyimpan kata sandi asli), atau pengenal akun Google bila masuk dengan Google;',
              'token sesi yang disimpan dalam bentuk hash, dan cookie sesi bernama lf_refresh (httpOnly, hanya untuk menjaga Anda tetap masuk).',
            ]}
          />
          <p>
            <strong>Galeri:</strong>
          </p>
          <List
            items={[
              'judul galeri dan batas jumlah pilihan;',
              'untuk setiap foto: nama file asli, ID file di Google Drive, ukuran gambar, dan status pemrosesan;',
              'dua salinan pratinjau tiap foto (sisi terpanjang sekitar 1600 px dan 400 px) yang kami simpan di penyimpanan kami agar bisa dilihat klien.',
            ]}
          />
          <p>
            <strong>Pilihan klien:</strong> foto mana yang ditandai, kapan terakhir diubah, dan kapan
            dikirim. Klien tidak membuat akun dan tidak memberi nama atau email. Satu-satunya kunci
            akses klien adalah tautan rahasia yang dikirim fotografer.
          </p>
          <p>
            <strong>Notifikasi:</strong> bila fotografer menyalakannya, kami menyimpan alamat email
            tujuan dan antrean pesan pemberitahuan.
          </p>
          <p>
            Log teknis server (misalnya alamat IP, waktu, dan jalur yang diakses) dapat tercatat untuk
            keamanan dan pembatasan percobaan masuk.
          </p>
        </Section>

        <Section title='Akses ke Google Drive'>
          <p>
            Fotografer memilih foto atau folder sendiri lewat Google Picker. Kami hanya mengakses file
            yang dipilih itu, dan hanya untuk mengambil gambar pratinjau dan nama filenya.
          </p>
          <List
            items={[
              'Kami tidak menyalin foto asli. Hanya pratinjau berukuran kecil yang disimpan.',
              'Token akses Google dipakai sementara selama proses impor dan tidak disimpan di database kami.',
              'Kami tidak mengubah, menghapus, atau membagikan file di Google Drive Anda.',
              'Kami tidak memakai data Google untuk iklan, tidak menjualnya, dan tidak membagikannya kepada pihak lain di luar penyedia layanan yang tercantum di bawah.',
            ]}
          />
          <p>
            Penggunaan dan pemindahan informasi yang diterima dari Google API oleh {APP} mengikuti{' '}
            <a
              className='text-foreground underline underline-offset-4'
              href='https://developers.google.com/terms/api-services-user-data-policy'
              target='_blank'
              rel='noreferrer'
            >
              Google API Services User Data Policy
            </a>
            , termasuk persyaratan Limited Use.
          </p>
          <p>
            Anda dapat mencabut akses kapan saja di{' '}
            <a
              className='text-foreground underline underline-offset-4'
              href='https://myaccount.google.com/permissions'
              target='_blank'
              rel='noreferrer'
            >
              pengaturan akun Google
            </a>
            .
          </p>
        </Section>

        <Section title='Untuk apa data dipakai'>
          <List
            items={[
              'menjalankan akun, galeri, dan pilihan klien;',
              'mengirim pemberitahuan ke fotografer bila fitur itu dinyalakan;',
              'menjaga keamanan, misalnya membatasi percobaan masuk yang berulang.',
            ]}
          />
          <p>Kami tidak menjual data pribadi dan tidak menampilkan iklan.</p>
        </Section>

        <Section title='Pihak ketiga yang memproses data'>
          <List
            items={[
              'Supabase: database dan penyimpanan gambar pratinjau (server di Singapura);',
              'Vercel: hosting halaman web;',
              'Tencent Cloud: server API;',
              'Google: login Google dan akses Google Drive atas izin Anda;',
              'Resend: pengiriman email pemberitahuan, hanya bila fitur itu dinyalakan.',
            ]}
          />
          <p>
            Sebagian penyedia berada di luar Indonesia, sehingga data dapat diproses di luar negeri.
          </p>
        </Section>

        <Section title='Berapa lama data disimpan'>
          <List
            items={[
              'Galeri, pratinjau, dan pilihan klien tersimpan sampai fotografer menghapus galerinya. Setelah dihapus, gambar pratinjau dan datanya ikut dihapus.',
              'Fotografer dapat menutup akses klien ke sebuah galeri kapan saja tanpa menghapusnya.',
              'Data akun tersimpan selama akun aktif. Untuk menghapus akun, hubungi kami (lihat di bawah).',
              'Salinan cadangan penyedia layanan dapat bertahan sementara setelah penghapusan.',
            ]}
          />
        </Section>

        <Section title='Hak Anda'>
          <p>
            Anda dapat meminta akses, koreksi, atau penghapusan data pribadi Anda. Fotografer dapat
            mengubah nama, nama studio, dan kata sandi langsung di halaman Pengaturan. Klien yang ingin
            pilihannya dihapus sebaiknya menghubungi fotografernya, atau menghubungi kami.
          </p>
        </Section>

        <Section title='Keamanan'>
          <p>
            Koneksi memakai HTTPS. Kata sandi disimpan sebagai hash, tautan galeri berupa token acak,
            dan setiap studio hanya dapat mengakses galerinya sendiri. Tidak ada sistem yang sepenuhnya
            bebas risiko, jadi bagikan tautan galeri hanya kepada orang yang dimaksud.
          </p>
        </Section>

        <Section title='Perubahan kebijakan'>
          <p>
            Bila kebijakan ini berubah, versi terbaru akan tampil di halaman ini dengan tanggal
            berlaku yang diperbarui.
          </p>
        </Section>

        <Section title='Kontak'>
          <p>
            Pertanyaan atau permintaan terkait data pribadi:{' '}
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
