const HEART = 'M0 4C-6 0-7-4-4-6c2-1.4 3.5-.4 4 1 .5-1.4 2-2.4 4-1 3 2 2 6-4 10Z'
const PLUM = 'var(--brand-700)'
const INK = '#412c3a'

/** Siluet isi foto: momen yang biasa dipotret studio (pasangan, wisuda, keluarga). */
const SCENES = {
  couple: 'M18 46v-9c0-6 4-9 9-9s9 3 9 9v9ZM27 25a6 6 0 1 0 0-12 6 6 0 0 0 0 12ZM34 46v-11c0-6 4-9 9-9s9 3 9 9v11ZM43 22a6 6 0 1 0 0-12 6 6 0 0 0 0 12Z',
  grad: 'M23 46v-7c0-7 5-11 12-11s12 4 12 11v7ZM35 27a7 7 0 1 0 0-14 7 7 0 0 0 0 14ZM23 13l12-6 12 6-12 6Z',
  family: 'M10 46v-10c0-5 3-8 8-8s8 3 8 8v10ZM18 25a5.5 5.5 0 1 0 0-11 5.5 5.5 0 0 0 0 11ZM44 46v-10c0-5 3-8 8-8s8 3 8 8v10ZM52 25a5.5 5.5 0 1 0 0-11 5.5 5.5 0 0 0 0 11ZM28 46v-6c0-4 3-6 7-6s7 2 7 6v6ZM35 32a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9Z',
}

function Step({ x, y, n, label }: { x: number; y: number; n: number; label: string }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <circle r='10' fill='#fff' />
      <text y='4' textAnchor='middle' fontSize='12' fontWeight='700' fill={PLUM}>
        {n}
      </text>
      <text y='28' textAnchor='middle' fontSize='13' fontWeight='600' fill='#fff'>
        {label}
      </text>
    </g>
  )
}

/** Alur Memora dalam satu gambar: folder Drive studio, klien memilih di HP, studio terima nama file. Murni hiasan. */
export function AuthArt({ className }: { className?: string }) {
  // x, y, warna latar, isi, dipilih klien
  const photos: Array<[number, number, string, keyof typeof SCENES, boolean]> = [
    [186, 62, '#f0c9a8', 'couple', true],
    [262, 62, '#c9b3c4', 'family', false],
    [186, 122, '#b9c7b4', 'family', false],
    [262, 122, 'var(--brand-300)', 'grad', true],
    [186, 182, '#bfc3dc', 'grad', false],
    [262, 182, '#f0c9a8', 'couple', true],
  ]
  const files = ['IMG_0142', 'IMG_0187', 'IMG_0203']
  return (
    <svg viewBox='0 0 520 372' className={className} aria-hidden focusable='false'>
      <ellipse cx='260' cy='170' rx='250' ry='150' fill='#fff' opacity='.06' />

      {/* 1. Folder Drive milik studio */}
      <g transform='translate(14 104)'>
        <path d='M0 14a10 10 0 0 1 10-10h32l12 12h50a10 10 0 0 1 10 10v76a10 10 0 0 1-10 10H10a10 10 0 0 1-10-10Z' fill='var(--brand-300)' />
        <rect x='14' y='22' width='84' height='60' rx='5' fill='#fff' transform='rotate(-5 56 52)' />
        <rect y='42' width='114' height='70' rx='10' fill='#f3e5ed' />
        <text x='57' y='74' textAnchor='middle' fontSize='13' fontWeight='700' fill={PLUM}>
          Wisuda Dina
        </text>
        <text x='57' y='93' textAnchor='middle' fontSize='11' fill={INK}>
          300 foto
        </text>
      </g>

      {/* 2. Klien memilih di HP */}
      <rect x='172' y='16' width='176' height='300' rx='26' fill='var(--brand-900)' />
      <rect x='178' y='22' width='164' height='288' rx='21' fill='#fff' />
      <rect x='232' y='28' width='56' height='10' rx='5' fill='var(--brand-900)' />
      <text x='188' y='54' fontSize='11' fontWeight='700' fill={INK}>
        Galeri Dina
      </text>
      {photos.map(([x, y, bg, scene, picked]) => (
        <g key={`${x}-${y}`} transform={`translate(${x} ${y})`}>
          <rect width='70' height='54' rx='7' fill={bg} />
          <path d={SCENES[scene]} fill={INK} opacity='.6' transform='translate(0 8)' />
          {picked && <rect width='70' height='54' rx='7' fill='none' stroke={PLUM} strokeWidth='3' />}
          <circle cx='58' cy='12' r='9' fill='#fff' />
          <path d={HEART} transform='translate(58 12)' fill={picked ? 'var(--favorite)' : 'none'} stroke={picked ? 'none' : INK} strokeWidth='1.2' />
        </g>
      ))}
      <text x='188' y='269' fontSize='11' fontWeight='600' fill={INK}>
        3 / 10 dipilih
      </text>
      <rect x='276' y='255' width='56' height='20' rx='10' fill={PLUM} />
      <text x='304' y='269' textAnchor='middle' fontSize='11' fontWeight='600' fill='#fff'>
        Kirim
      </text>
      <rect x='232' y='297' width='56' height='4' rx='2' fill='#ded6dc' />

      {/* 3. Studio menerima nama file untuk dicari di Lightroom */}
      <g transform='translate(386 92)'>
        <rect width='122' height='142' rx='12' fill='#fff' />
        <text x='14' y='25' fontSize='12' fontWeight='700' fill={INK}>
          Pilihan klien
        </text>
        {files.map((f, i) => (
          <g key={f} transform={`translate(14 ${42 + i * 22})`}>
            <circle cx='6' cy='5' r='7' fill='#17623b' />
            <path d='M3 5l2 2 4-4' fill='none' stroke='#fff' strokeWidth='1.6' />
            <text x='20' y='9' fontSize='11' fill={INK}>
              {f}
            </text>
          </g>
        ))}
        <rect x='14' y='108' width='94' height='22' rx='11' fill={PLUM} />
        <text x='61' y='123' textAnchor='middle' fontSize='11' fontWeight='600' fill='#fff'>
          Salin nama
        </text>
      </g>

      <g fill='none' stroke='#fff' strokeWidth='2' strokeDasharray='4 5' opacity='.75'>
        <path d='M76 100C96 56 130 44 164 56' />
        <path d='M354 56C392 44 426 58 440 82' />
      </g>
      <g fill='#fff' opacity='.85'>
        <path d='M170 59l-11 1 4-9Z' />
        <path d='M444 90l-9-7 9-4Z' />
      </g>

      <Step x={71} y={334} n={1} label='Folder Drive' />
      <Step x={260} y={334} n={2} label='Klien memilih' />
      <Step x={447} y={334} n={3} label='Anda edit' />
    </svg>
  )
}
