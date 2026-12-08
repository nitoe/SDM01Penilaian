/**
 * Alur Perkembangan Kompetensi Dimensi Profil Lulusan — jenjang SD/MI (Fase A–C).
 * Sumber: Kepka BSKAP Kemendikdasmen No. 058/H/KR/2025 (25 Sep 2025), Lampiran B.
 *
 * Dokumen resmi menyusun per jenjang (bukan per Fase A/B/C). Untuk SD/MI dipakai
 * tiga tahap: Berkembang → Cakap → Mahir. Aplikasi memetakan ke 4 level observasi (LevelDpl 1–4):
 *   1 Belum Terlihat (kalimat generik, bukan dari alur) · 2 Mulai Terlihat (≈Berkembang)
 *   · 3 Berkembang Sesuai Harapan (≈Cakap) · 4 Sangat Berkembang (≈Mahir).
 *
 * Kelas 1–6 (tingkatan 1–6) memakai rumusan jenjang SD yang sama.
 *
 * LETAK FILE: src/lib (BUKAN src/data). `src/data/` ada di .gitignore untuk data pribadi siswa,
 * sehingga file di sana tidak ikut ter-commit dan repo tidak bisa di-build dari GitHub.
 * Isi file ini teks regulasi publik, bukan data siswa.
 */

import { BATAS_DPL_DESKRIPSI, DPL_NAMA_BAKU } from '../types/kokurikuler'

export type TahapAlurDpl = 'berkembang' | 'cakap' | 'mahir'

export interface SubdimensiAlur {
  nama: string
  berkembang: string
  cakap: string
  mahir: string
}

export interface DimensiAlurDpl {
  /** Kunci selaras DPL_NAMA_BAKU (atau alias yang dinormalisasi). */
  kunci: string
  judulResmi: string
  subdimensi: SubdimensiAlur[]
}

/** Normalisasi nama dimensi untuk pencocokan. */
export function kunciDimensiDpl(nama: string): string {
  return nama
    .trim()
    .toLowerCase()
    .replace(/&/g, 'dan')
    .replace(/terhadap tuhan yang maha esa/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export const ALUR_DPL_SD: DimensiAlurDpl[] = [
  {
    kunci: kunciDimensiDpl('Keimanan & Ketakwaan'),
    judulResmi: 'Keimanan dan Ketakwaan terhadap Tuhan Yang Maha Esa',
    subdimensi: [
      {
        nama: 'Hubungan dengan Tuhan Yang Maha Esa',
        berkembang:
          'Mengenal ajaran Tuhan Yang Maha Esa melalui cerita, doa, dan praktik ibadah sesuai agamanya serta mulai memahami nilai kebaikan dalam kehidupan nyata.',
        cakap:
          'Membiasakan diri melaksanakan ajaran Tuhan Yang Maha Esa dalam kehidupan nyata secara konsisten dengan bimbingan orang tua dan guru serta mampu mensyukurinya.',
        mahir:
          'Melaksanakan ibadah secara mandiri sesuai ajaran Tuhan Yang Maha Esa secara konsisten dalam kehidupan nyata serta menjadi contoh dalam beribadah dan sikap religius di sekolah dan keluarga.',
      },
      {
        nama: 'Hubungan dengan sesama manusia',
        berkembang: 'Mengenal dan mencoba bersikap jujur, peduli, dan bertanggung jawab dengan bimbingan.',
        cakap:
          'Membiasakan bersikap jujur, adil, peduli, dan bertanggung jawab dalam interaksi dalam kehidupan nyata.',
        mahir:
          'Mampu mengajak teman sebaya untuk peduli terhadap lingkungan serta menunjukkan inisiatif dalam menjaga kebersihan lingkungan dan kelestarian alam sekitar.',
      },
      {
        nama: 'Hubungan dengan lingkungan alam',
        berkembang:
          'Menunjukkan pemahaman tentang pentingnya menjaga kebersihan lingkungan dan kelestarian alam dengan bimbingan.',
        cakap: 'Membiasakan menjaga kebersihan lingkungan dan kelestarian alam secara konsisten dan mandiri.',
        mahir:
          'Menjadi contoh bagi teman dalam kepedulian lingkungan serta mampu menunjukkan inisiatif dalam menjaga kebersihan lingkungan dan kelestarian alam.',
      },
    ],
  },
  {
    kunci: kunciDimensiDpl('Kewargaan'),
    judulResmi: 'Kewargaan',
    subdimensi: [
      {
        nama: 'Kewargaan lokal',
        berkembang:
          'Menunjukkan kesadaran atas aturan, norma, dan nilai sosial budaya yang berlaku di keluarga, satuan pendidikan, dan masyarakat.',
        cakap:
          'Berperilaku sesuai aturan, norma, dan nilai sosial budaya yang berlaku di keluarga, satuan pendidikan, dan masyarakat dengan bimbingan.',
        mahir:
          'Berperilaku sesuai aturan, norma, dan nilai sosial budaya yang berlaku di keluarga, satuan pendidikan, dan masyarakat secara mandiri.',
      },
      {
        nama: 'Kewargaan nasional',
        berkembang: 'Menunjukkan kesadaran atas aturan, norma, dan nilai sosial budaya yang berlaku di lingkup nasional.',
        cakap:
          'Berperilaku sesuai aturan, norma, dan nilai sosial budaya yang berlaku di lingkup nasional dengan bimbingan.',
        mahir:
          'Berperilaku sesuai aturan, norma, dan nilai sosial budaya yang berlaku di lingkup nasional secara mandiri.',
      },
      {
        nama: 'Kewargaan global',
        berkembang: 'Mengenali keberadaan negara lain di dunia dan simbol-simbolnya.',
        cakap:
          'Mengenal aturan, norma, dan nilai sosial budaya yang berlaku di lingkup global untuk menguatkan wawasan kebangsaan.',
        mahir:
          'Berperilaku sesuai aturan, norma, dan nilai sosial budaya yang berlaku di lingkup global dan menghargai keberagamannya dengan tetap menjaga identitas diri dan budaya nasional.',
      },
    ],
  },
  {
    kunci: kunciDimensiDpl('Penalaran Kritis'),
    judulResmi: 'Penalaran Kritis',
    subdimensi: [
      {
        nama: 'Penyampaian argumentasi',
        berkembang: 'Menyampaikan argumen sederhana namun belum tepat.',
        cakap: 'Menyampaikan argumen sederhana secara runtut disertai alasan.',
        mahir: 'Menyampaikan argumen sederhana secara runtut disertai alasan secara mandiri.',
      },
      {
        nama: 'Pengambilan keputusan',
        berkembang: 'Mengambil keputusan namun belum logis dan belum berdasarkan informasi yang relevan.',
        cakap: 'Mengambil keputusan secara logis berdasarkan informasi yang relevan.',
        mahir: 'Mengambil keputusan secara logis berdasarkan informasi yang relevan secara mandiri.',
      },
      {
        nama: 'Penyelesaian masalah',
        berkembang: 'Menyelesaikan masalah sederhana dan menghasilkan solusi namun kurang tepat.',
        cakap: 'Menyelesaikan masalah sederhana dan menghasilkan solusi yang tepat sesuai dengan konteks.',
        mahir:
          'Menyelesaikan masalah sederhana dan menghasilkan solusi yang tepat sesuai dengan konteks secara mandiri.',
      },
    ],
  },
  {
    kunci: kunciDimensiDpl('Kreativitas'),
    judulResmi: 'Kreativitas',
    subdimensi: [
      {
        nama: 'Gagasan baru',
        berkembang: 'Menyampaikan gagasan secara sederhana meskipun belum runtut.',
        cakap: 'Menyampaikan gagasan sederhana dengan runtut dan jelas.',
        mahir: 'Menyampaikan beberapa gagasan sederhana dengan jelas, logis, dan relevan.',
      },
      {
        nama: 'Fleksibilitas berpikir',
        berkembang: 'Menemukan solusi masalah sederhana yang ditemui di lingkungan kelas dengan bantuan orang dewasa.',
        cakap: 'Menemukan solusi alternatif dengan mengadaptasi berbagai gagasan.',
        mahir: 'Menemukan beberapa solusi alternatif dan memberikan umpan balik pada alternatif solusinya.',
      },
      {
        nama: 'Karya',
        berkembang: 'Membuat tindakan dan/atau karya sederhana yang kreatif sesuai minat dan kesukaannya.',
        cakap:
          'Membuat tindakan dan/atau karya sederhana yang kreatif dengan berbagai ide yang sesuai minat dan kesukaannya.',
        mahir:
          'Membuat tindakan dan/atau karya sederhana yang kreatif dengan berbagai ide yang sesuai minat dan kesukaannya serta mengkritisi tindakan dan/atau karya yang dihasilkan.',
      },
    ],
  },
  {
    kunci: kunciDimensiDpl('Kolaborasi'),
    judulResmi: 'Kolaborasi',
    subdimensi: [
      {
        nama: 'Peduli',
        berkembang:
          'Mulai menunjukkan kepedulian pada teman sebaya dan anggota keluarga dengan bimbingan guru dan orang tua di lingkungan satuan pendidikan dan keluarga.',
        cakap:
          'Menunjukkan kepedulian secara konsisten pada teman sebaya dan anggota keluarga dengan bimbingan guru dan orang tua di lingkungan satuan pendidikan dan keluarga.',
        mahir:
          'Menunjukkan inisiatif kepedulian secara konsisten pada teman sebaya dan anggota keluarga di lingkungan satuan pendidikan dan keluarga.',
      },
      {
        nama: 'Berbagi',
        berkembang:
          'Mulai berbagi hal yang dianggap penting dan berharga kepada teman sebaya dan anggota keluarga dengan bimbingan guru dan orang tua.',
        cakap:
          'Berbagi hal yang dianggap penting dan berharga kepada teman atau anggota keluarga dengan bimbingan guru dan orang tua.',
        mahir: 'Menunjukkan inisiatif untuk berbagi hal yang dianggap penting dan berharga kepada teman atau anggota keluarga.',
      },
      {
        nama: 'Kerja sama',
        berkembang:
          'Mulai bekerja sama dengan teman sebaya dan anggota keluarga dengan bimbingan guru dan orang tua di lingkungan satuan pendidikan dan keluarga.',
        cakap:
          'Bekerja sama dengan teman sebaya dan anggota keluarga dengan bimbingan guru dan orang tua di lingkungan satuan pendidikan dan keluarga.',
        mahir:
          'Menunjukkan inisiatif untuk bekerja sama dengan teman sebaya dan anggota keluarga di lingkungan satuan pendidikan dan keluarga.',
      },
    ],
  },
  {
    kunci: kunciDimensiDpl('Kemandirian'),
    judulResmi: 'Kemandirian',
    subdimensi: [
      {
        nama: 'Bertanggung jawab',
        berkembang: 'Melakukan upaya mencapai tujuan pembelajaran sesuai arahan.',
        cakap: 'Berlatih menetapkan tujuan pembelajaran untuk dirinya.',
        mahir: 'Berlatih mencapai tujuan pembelajaran yang telah ditentukan sendiri secara tepat waktu.',
      },
      {
        nama: 'Kepemimpinan',
        berkembang: 'Menjalankan peran yang diberikan dalam konteks pembelajaran sesuai arahan.',
        cakap: 'Menjalankan peran yang diberikan dalam konteks pembelajaran dengan arahan minimal.',
        mahir: 'Berinisiatif untuk menjalankan peran dalam konteks pembelajaran secara otonom.',
      },
      {
        nama: 'Pengembangan diri',
        berkembang: 'Mengenal minat dan bakat sebagai potensi diri dengan bimbingan penuh.',
        cakap:
          'Mengenal minat dan bakat sebagai potensi diri dan mengeksplorasi berbagai kegiatan pengembangan diri dengan bimbingan.',
        mahir:
          'Mengenal minat dan bakat sebagai potensi diri dan mengeksplorasi berbagai kegiatan pengembangan diri dengan bimbingan minimal.',
      },
    ],
  },
  {
    kunci: kunciDimensiDpl('Kesehatan'),
    judulResmi: 'Kesehatan',
    subdimensi: [
      {
        nama: 'Hidup bersih dan sehat',
        berkembang:
          'Berperilaku hidup bersih dan sehat dengan memperhatikan dan menjaga kebersihan diri namun masih perlu bimbingan.',
        cakap:
          'Berperilaku hidup bersih dan sehat dengan memperhatikan dan menjaga kebersihan diri dengan bimbingan minimal.',
        mahir:
          'Mengajak orang lain untuk bersama-sama berperilaku hidup bersih dan sehat dengan memperhatikan dan menjaga kebersihan diri secara otonom dan teratur.',
      },
      {
        nama: 'Kebugaran, kesehatan fisik, dan kesehatan mental',
        berkembang:
          'Berperilaku sehat fisik dan mental, menjaga kebugaran dengan berolahraga secara teratur, menerapkan pola makan sehat dan bergizi seimbang, serta mengendalikan emosi dengan bimbingan penuh.',
        cakap:
          'Berperilaku sehat fisik dan mental, menjaga kebugaran dengan berolahraga secara teratur, menerapkan pola makan sehat dan bergizi seimbang, serta mengendalikan emosi dengan bimbingan.',
        mahir:
          'Mengajak teman sebaya agar berperilaku sehat secara fisik dan mental, menjaga kebugaran dengan berolahraga secara teratur, menerapkan pola makan sehat dan bergizi seimbang, serta mengendalikan emosi dengan bimbingan minimal.',
      },
      {
        nama: 'Kesehatan lingkungan',
        berkembang: 'Berperan aktif meningkatkan kesehatan lingkungan rumah dan sekolah dengan bimbingan penuh.',
        cakap: 'Berperan aktif meningkatkan kesehatan lingkungan rumah dan sekolah.',
        mahir: 'Mengajak teman sebaya untuk meningkatkan kesehatan lingkungan rumah dan sekolah.',
      },
    ],
  },
  {
    kunci: kunciDimensiDpl('Komunikasi'),
    judulResmi: 'Komunikasi',
    subdimensi: [
      {
        nama: 'Menyimak',
        berkembang:
          'Mendengarkan secara aktif sejumlah teks lisan yang dipilih untuk mendapatkan informasi eksplisit dan implisit.',
        cakap:
          'Mendengarkan secara aktif sejumlah teks lisan yang dipilih untuk mendapatkan informasi eksplisit dan implisit, dan memberikan tanggapan sederhana.',
        mahir:
          'Mendengarkan secara aktif sejumlah teks lisan yang dipilih untuk mendapatkan informasi eksplisit dan implisit, dan memberikan tanggapan sederhana dan kritis.',
      },
      {
        nama: 'Berbicara',
        berkembang:
          'Menyampaikan, menggali, dan menanggapi secara lisan berbagai jenis informasi melalui teks lisan sederhana namun belum tepat dan lancar.',
        cakap:
          'Menyampaikan, menggali, dan menanggapi secara lisan berbagai jenis informasi melalui teks lisan sederhana secara cukup tepat, lancar, dan efektif.',
        mahir:
          'Menyampaikan, menggali, dan menanggapi secara lisan berbagai jenis informasi melalui teks lisan sederhana secara benar, tepat, lancar, dan efektif.',
      },
      {
        nama: 'Membaca',
        berkembang:
          'Membaca secara aktif sejumlah teks tertulis sederhana yang dipilih untuk mendapatkan informasi eksplisit dan implisit.',
        cakap:
          'Membaca secara aktif sejumlah teks tertulis sederhana yang dipilih untuk mendapatkan informasi eksplisit dan implisit, dan memberikan tanggapan sederhana.',
        mahir:
          'Membaca secara aktif sejumlah teks tertulis sederhana yang dipilih untuk mendapatkan informasi eksplisit dan implisit, dan memberikan tanggapan sederhana dan kritis.',
      },
      {
        nama: 'Menulis',
        berkembang:
          'Menyampaikan, menggali, dan menanggapi berbagai jenis informasi melalui teks tertulis sederhana namun belum tepat dan lancar.',
        cakap:
          'Menyampaikan, menggali, dan menanggapi berbagai jenis informasi melalui teks tertulis sederhana secara cukup tepat, lancar, dan efektif.',
        mahir:
          'Menyampaikan, menggali, dan menanggapi berbagai jenis informasi melalui teks tertulis sederhana secara benar, tepat, lancar, dan efektif.',
      },
    ],
  },
]

const PETA_NAMA: Record<string, string> = {}
for (const n of DPL_NAMA_BAKU) {
  PETA_NAMA[kunciDimensiDpl(n)] = n
}

export function getAlurDimensi(namaDimensi: string): DimensiAlurDpl | null {
  const k = kunciDimensiDpl(namaDimensi)
  return ALUR_DPL_SD.find((d) => d.kunci === k) ?? null
}

/** Filter subdimensi alur menurut pilihan guru. Kosong/undefined = semua. */
export function filterSubdimensiAlur(
  alur: DimensiAlurDpl,
  subdimensiTarget?: string[] | null,
): SubdimensiAlur[] {
  if (!subdimensiTarget || subdimensiTarget.length === 0) return alur.subdimensi
  const set = new Set(subdimensiTarget.map((s) => s.trim().toLowerCase()).filter(Boolean))
  const filtered = alur.subdimensi.filter((s) => set.has(s.nama.trim().toLowerCase()))
  // Jika nama tidak cocok (typo lama), jangan kosongkan total — fallback semua
  return filtered.length > 0 ? filtered : alur.subdimensi
}

/** Daftar nama subdimensi resmi untuk satu dimensi DPL. */
export function daftarNamaSubdimensi(namaDimensi: string): string[] {
  const alur = getAlurDimensi(namaDimensi)
  return alur ? alur.subdimensi.map((s) => s.nama) : []
}

// ── Penggabungan kalimat beberapa subdimensi ─────────────────────────────────

/**
 * Keterangan di ujung kalimat alur yang berlaku untuk seluruh kalimat. Bila semua kalimat yang digabung
 * berakhir dengan keterangan yang sama, keterangan itu ditulis sekali di akhir. Urut dari yang terpanjang.
 */
const KETERANGAN_AKHIR = [
  'dengan bimbingan guru dan orang tua di lingkungan satuan pendidikan dan keluarga',
  'dengan bimbingan guru dan orang tua',
  'dengan bantuan orang dewasa',
  'dengan bimbingan penuh',
  'dengan bimbingan minimal',
  'dengan bimbingan',
  'dengan arahan minimal',
  'sesuai arahan',
  'secara mandiri',
  'secara otonom',
  'secara konsisten',
] as const

/** Jumlah kata minimal awalan yang sama sebelum dua kalimat digabung dengan awalan bersama. */
const MIN_KATA_AWALAN_SAMA = 4

function bersihkanKalimat(s: string): string {
  return s.trim().replace(/\s+/g, ' ').replace(/[.;,\s]+$/, '')
}

function huruf1Kecil(s: string): string {
  return s ? s.charAt(0).toLowerCase() + s.slice(1) : s
}

/** Gabung daftar frasa dengan «, » dan «serta» sebelum frasa terakhir. */
function rangkaiFrasa(frasa: string[]): string {
  if (frasa.length <= 1) return frasa[0] ?? ''
  if (frasa.length === 2) return `${frasa[0]} serta ${frasa[1]}`
  return `${frasa.slice(0, -1).join(', ')}, serta ${frasa[frasa.length - 1]}`
}

/**
 * Gabungkan kalimat capaian beberapa subdimensi dari satu dimensi menjadi satu kalimat yang mudah dibaca.
 * Urutan upaya:
 *  1. Kalimat identik dibuang (dedupe).
 *  2. Keterangan akhir yang sama di semua kalimat («secara mandiri», «dengan bimbingan», …) ditulis sekali.
 *  3. Awalan kata yang sama (≥ 4 kata) ditulis sekali; sisa tiap kalimat dirangkai dengan «serta».
 *     (mis. «…yang berlaku di keluarga, … dan masyarakat» + «…yang berlaku di lingkup nasional»)
 *  4. Bila tidak ada awalan bersama: dua kalimat dirangkai dengan «serta»; tiga atau lebih dengan «;» dan «serta»
 *     (huruf awal kalimat lanjutan menjadi huruf kecil).
 * Tidak pernah memotong di tengah kata: bila melebihi `maks`, kalimat dari belakang dibuang sampai muat
 * (kalimat pertama selalu utuh).
 */
export function gabungKalimatSubdimensi(kalimat: string[], maks = 1000): string {
  let bagian = Array.from(
    new Set(kalimat.map(bersihkanKalimat).filter(Boolean)),
  )
  if (bagian.length === 0) return ''
  if (bagian.length === 1) return `${bagian[0]}.`

  const coba = (daftar: string[]): string => {
    let items = daftar
    // 2. keterangan akhir bersama
    let ket = ''
    for (const k of KETERANGAN_AKHIR) {
      if (items.every((x) => x.toLowerCase().endsWith(` ${k}`) && x.length > k.length + 1)) {
        ket = k
        items = items.map((x) => x.slice(0, x.length - k.length - 1).trim())
        break
      }
    }
    items = Array.from(new Set(items))
    let isi: string
    if (items.length === 1) {
      isi = items[0]
    } else {
      // 3. awalan bersama
      const kata = items.map((x) => x.split(' '))
      let n = 0
      const minLen = Math.min(...kata.map((k) => k.length))
      while (n < minLen && kata.every((k) => k[n].toLowerCase() === kata[0][n].toLowerCase())) n++
      const sisa = kata.map((k) => k.slice(n).join(' '))
      if (n >= MIN_KATA_AWALAN_SAMA && sisa.every((x) => x.length > 0)) {
        isi = `${kata[0].slice(0, n).join(' ')} ${rangkaiFrasa(sisa)}`
      } else {
        // 4. rangkai kalimat utuh: dua kalimat dengan «serta»; tiga atau lebih dengan «;» dan «serta»
        const lanjut = items.slice(1).map(huruf1Kecil)
        isi =
          lanjut.length === 1
            ? `${items[0]} serta ${lanjut[0]}`
            : `${items[0]}; ${lanjut.slice(0, -1).join('; ')}; serta ${lanjut[lanjut.length - 1]}`
      }
    }
    return `${isi}${ket ? ` ${ket}` : ''}.`
  }

  let hasil = coba(bagian)
  while (hasil.length > maks && bagian.length > 1) {
    bagian = bagian.slice(0, -1)
    hasil = coba(bagian)
  }
  return hasil
}

/** Kalimat capaian satu tahap untuk subdimensi terpilih dari satu dimensi. */
export function kalimatTahapAlur(
  namaDimensi: string,
  tahap: TahapAlurDpl,
  subdimensiTarget?: string[] | null,
  maks = 1000,
): string {
  const alur = getAlurDimensi(namaDimensi)
  if (!alur) return ''
  const subs = filterSubdimensiAlur(alur, subdimensiTarget)
  return gabungKalimatSubdimensi(
    subs.map((s) => s[tahap]),
    maks,
  )
}

/** Pemetaan level observasi (1–4) ke tahap alur. Level 1 (Belum Terlihat) tidak punya tahap: null. */
export function tahapDariLevel(level: number): TahapAlurDpl | null {
  if (level === 2) return 'berkembang'
  if (level === 3) return 'cakap'
  if (level === 4) return 'mahir'
  return null
}

/**
 * Kalimat capaian satu dimensi pada satu level (1–4) untuk subdimensi terpilih.
 * Level 1 → kalimat generik «belum menunjukkan…» (menyebut subdimensi bila hanya sebagian yang dipilih).
 * Dipakai deskripsi capaian kokurikuler di rapor; selalu dihitung ulang dari data proyek, tidak disimpan.
 */
export function capaianDimensiPadaLevel(
  namaDimensi: string,
  level: number,
  subdimensiTarget?: string[] | null,
  maks = 1000,
): string {
  const alur = getAlurDimensi(namaDimensi)
  if (!alur) return ''
  const tahap = tahapDariLevel(level)
  if (tahap) return kalimatTahapAlur(namaDimensi, tahap, subdimensiTarget, maks)
  const subs = filterSubdimensiAlur(alur, subdimensiTarget)
  const sebagian = subs.length < alur.subdimensi.length
  const label = sebagian ? ` (${subs.map((s) => s.nama.toLowerCase()).join(', ')})` : ''
  return `Belum menunjukkan indikator dimensi ${namaDimensi}${label} dalam kegiatan yang diamati.`
}

/**
 * Empat kalimat deskripsi level observasi dari alur resmi SD.
 * Level 1 = indikator generik; 2–4 ≈ Berkembang / Cakap / Mahir.
 * `subdimensiTarget` membatasi teks ke subdimensi yang dipilih; subdimensi jamak digabung dengan
 * `gabungKalimatSubdimensi`. `tingkatan` disiapkan untuk perluasan jenjang lain; SD 1–6 memakai rumusan sama.
 */
export function levelDeskripsiDariAlur(
  namaDimensi: string,
  _tingkatan?: string,
  subdimensiTarget?: string[] | null,
): [string, string, string, string] | null {
  const alur = getAlurDimensi(namaDimensi)
  if (!alur) return null
  const max = BATAS_DPL_DESKRIPSI
  return [
    capaianDimensiPadaLevel(namaDimensi, 1, subdimensiTarget, max),
    capaianDimensiPadaLevel(namaDimensi, 2, subdimensiTarget, max),
    capaianDimensiPadaLevel(namaDimensi, 3, subdimensiTarget, max),
    capaianDimensiPadaLevel(namaDimensi, 4, subdimensiTarget, max),
  ]
}

/** True jika keempat slot deskripsi masih kosong / hanya spasi. */
export function levelDeskripsiKosong(
  levelDeskripsi: readonly [string, string, string, string] | string[] | undefined | null,
): boolean {
  if (!levelDeskripsi || levelDeskripsi.length < 4) return true
  return levelDeskripsi.every((s) => !String(s ?? '').trim())
}
