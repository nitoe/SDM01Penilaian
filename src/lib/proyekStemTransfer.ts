/**
 * Template, ekspor, dan impor proyek STEM + pembuat prompt untuk AI eksternal (ChatGPT, Gemini, Claude, dst.).
 * Murni (tanpa Firebase) agar bisa diuji di Node: `npx tsx scripts/cek-proyek-stem-transfer.mts`.
 *
 * Format berkas: JSON (mudah dihasilkan dan diedit AI), versi 1:
 * {
 *   format: 'sdm01-proyek-stem', versi: 1,
 *   judul, deskripsi, tanggalMulai ('YYYY-MM-DD' atau ''), tanggalSelesai, jumlahPertemuan,
 *   langkah: string[]                       // satu langkah per pertemuan
 *   dimensi: [{ nama, subdimensi: string[] }]   // nama persis seperti di menu DPL dan alur BSKAP
 *   rubrik: [{ aspek, D, C, B, A, mewakili?: string[] }]   // D=0–74, C=75–83, B=84–89, A=90–100
 * }
 * Nilai siswa TIDAK termasuk. `kelas` dan `periode` pada hasil ekspor hanya informasi (diabaikan saat impor).
 * `mewakili` (opsional) = subdimensi yang diwakili aspek itu; dipakai untuk memeriksa bahwa semua subdimensi
 * terpilih sudah tercakup rubrik, tidak disimpan.
 */
import { daftarNamaSubdimensi } from './alurDplSd'
import { STEM_NILAI_RANGE, type Dpl, type ProyekStem, type RubrikAspekStem } from '../types/kokurikuler'

export const FORMAT_PROYEK_STEM = 'sdm01-proyek-stem'
export const VERSI_FORMAT_PROYEK_STEM = 1
export const MAKS_PERTEMUAN = 24
const JUDUL_PANJANG_WAJAR = 120

const LABEL = ['D', 'C', 'B', 'A'] as const

export interface DimensiFile {
  nama: string
  subdimensi: string[]
}

export interface AspekFile {
  aspek: string
  D: string
  C: string
  B: string
  A: string
  mewakili?: string[]
}

export interface FileProyekStem {
  format: string
  versi: number
  judul: string
  deskripsi: string
  tanggalMulai: string
  tanggalSelesai: string
  jumlahPertemuan: number
  langkah: string[]
  dimensi: DimensiFile[]
  rubrik: AspekFile[]
}

/** Hasil impor siap dimasukkan ke formulir proyek (id rubrik dibuat baru). */
export interface ProyekImporan {
  judul: string
  deskripsi: string
  tanggalMulai: string
  tanggalSelesai: string
  jumlahPertemuan: number
  langkah: string[]
  dplId: string[]
  subdimensi: Record<string, string[]>
  rubrik: RubrikAspekStem[]
}

export interface HasilImporProyek {
  data: ProyekImporan | null
  /** Masalah yang menghentikan impor. */
  galat: string[]
  /** Hal yang diterapkan seperlunya atau dilewati; guru perlu memeriksa. */
  peringatan: string[]
}

/** Samakan huruf besar/kecil, tanda baca, dan spasi agar «Keimanan dan Ketakwaan» ≈ «Keimanan & Ketakwaan». */
export function normNama(s: unknown): string {
  return String(s ?? '')
    .normalize('NFKD')
    .replace(/&/g, ' dan ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .toLowerCase()
}

const teks = (v: unknown): string => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '')

function tanggalValid(v: unknown): string {
  const s = teks(v)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return ''
  const d = new Date(`${s}T00:00:00Z`)
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s ? '' : s
}

export function namaBerkasAman(s: string, maks = 50): string {
  const bersih = String(s || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, maks)
    .replace(/-+$/, '')
  return bersih || 'proyek'
}

export function namaFileProyek(judul: string, kelas: string): string {
  return `proyek-stem_${namaBerkasAman(kelas, 10)}_${namaBerkasAman(judul)}.json`
}

// ── Ekspor ────────────────────────────────────────────────────────────────────

/**
 * Isi berkas dari proyek tersimpan. `subdimensiUntuk` = `subdimensiProyekUntukDpl` (diteruskan dari pemanggil agar
 * berkas ini tetap bebas Firebase). Bila proyek lama tidak punya pilihan subdimensi, seluruh subdimensi dimensi dipakai.
 */
export function eksporProyek(
  p: ProyekStem,
  dpl: Dpl[],
  subdimensiUntuk: (p: ProyekStem, d: Dpl) => string[],
  periodeLabel = '',
): FileProyekStem & { kelas: string; periode: string } {
  const dimensi: DimensiFile[] = []
  for (const id of p.dplId || []) {
    const d = dpl.find((x) => x.id === id)
    if (!d) continue
    const sub = subdimensiUntuk(p, d)
    dimensi.push({ nama: d.nama, subdimensi: sub.length > 0 ? [...sub] : daftarNamaSubdimensi(d.nama) })
  }
  const rubrik: AspekFile[] = (p.rubrik || []).map((r) => ({
    aspek: r.nama,
    D: r.deskripsiRentang?.[0] || '',
    C: r.deskripsiRentang?.[1] || '',
    B: r.deskripsiRentang?.[2] || '',
    A: r.deskripsiRentang?.[3] || '',
  }))
  return {
    format: FORMAT_PROYEK_STEM,
    versi: VERSI_FORMAT_PROYEK_STEM,
    kelas: p.kelas,
    periode: periodeLabel,
    judul: p.judul,
    deskripsi: p.deskripsi || '',
    tanggalMulai: p.tanggalMulai || '',
    tanggalSelesai: p.tanggalSelesai || '',
    jumlahPertemuan: p.jumlahPertemuan || 0,
    langkah: [...(p.scaffolding || [])],
    dimensi,
    rubrik,
  }
}

export const keTeksJson = (o: unknown): string => JSON.stringify(o, null, 2) + '\n'

// ── Template ──────────────────────────────────────────────────────────────────

/** Template berisi contoh lengkap. Judul diawali «Contoh:», jadi tidak bisa terimpor sebelum diganti. */
export function templateProyek(dimensi: DimensiFile[]): string {
  const pakai = dimensi.filter((d) => d.subdimensi.length > 0).slice(0, 2)
  const contoh = pakai.length >= 2 ? pakai : [{ nama: 'Penalaran Kritis', subdimensi: ['Pengambilan keputusan', 'Penyelesaian masalah'] }, { nama: 'Kreativitas', subdimensi: ['Gagasan baru', 'Karya'] }]
  const isi = {
    _petunjuk:
      'Ganti seluruh isi contoh ini. Awali judul dengan kata selain «Contoh:». Nama dimensi dan subdimensi harus persis seperti di menu DPL. Satu langkah per pertemuan. Rubrik: D=0–74, C=75–83, B=84–89, A=90–100. Hapus baris _petunjuk ini bila mau. Nilai siswa tidak diisi di berkas ini.',
    format: FORMAT_PROYEK_STEM,
    versi: VERSI_FORMAT_PROYEK_STEM,
    judul: 'Contoh: Membuat Alat Penjernih Air Sederhana',
    deskripsi:
      'Siswa menyelidiki cara menjernihkan air keruh, merancang alat dari bahan bekas, mengujinya, lalu memperbaiki rancangan. Pertanyaan pemantik: bagaimana air keruh dapat menjadi lebih jernih? Produk akhir: prototipe alat penjernih dan laporan singkat hasil uji.',
    tanggalMulai: '2026-09-07',
    tanggalSelesai: '2026-09-18',
    jumlahPertemuan: 3,
    langkah: [
      'Pertemuan 1: Siswa mengamati air keruh, mengajukan pertanyaan, dan merancang alat penjernih bersama kelompok.',
      'Pertemuan 2: Siswa merakit dan menguji alat, mencatat hasil pengamatan jernih/keruhnya air.',
      'Pertemuan 3: Siswa memperbaiki rancangan berdasarkan hasil uji dan mempresentasikan hasilnya.',
    ],
    dimensi: contoh.map((d) => ({ nama: d.nama, subdimensi: d.subdimensi.slice(0, 2) })),
    rubrik: [
      {
        aspek: 'Rancangan alat',
        D: 'Rancangan belum menunjukkan bagian dan fungsi alat meskipun sudah dibimbing.',
        C: 'Rancangan menunjukkan sebagian bagian alat dengan fungsi yang kurang jelas.',
        B: 'Rancangan menunjukkan bagian alat beserta fungsinya dengan jelas.',
        A: 'Rancangan lengkap, jelas, dan disertai alasan pemilihan bahan secara mandiri.',
        mewakili: [contoh[0].subdimensi[0]],
      },
      {
        aspek: 'Pengujian dan perbaikan',
        D: 'Belum melakukan pengujian atau mencatat hasil meskipun dibimbing.',
        C: 'Melakukan pengujian dan mencatat hasil sebagian dengan bimbingan.',
        B: 'Melakukan pengujian, mencatat hasil, dan memperbaiki rancangan berdasarkan hasil uji.',
        A: 'Melakukan beberapa kali pengujian, membandingkan hasil, dan memperbaiki rancangan secara mandiri.',
        mewakili: [contoh[1].subdimensi[0]],
      },
    ],
  }
  return keTeksJson(isi)
}

// ── Impor ─────────────────────────────────────────────────────────────────────

/** Ambil objek JSON dari teks yang mungkin dibungkus pagar kode atau kalimat pengantar dari AI. */
function ambilJson(mentah: string): { nilai: unknown } | { galat: string } {
  let s = mentah.replace(/^\uFEFF/, '').trim()
  if (!s) return { galat: 'Belum ada teks untuk diperiksa. Tempel hasil AI atau pilih berkas .json.' }
  s = s.replace(/```(?:json|JSON)?/g, '')
  const a = s.indexOf('{')
  const z = s.lastIndexOf('}')
  if (a < 0 || z <= a) return { galat: 'Tidak ditemukan data JSON. Pastikan AI menjawab dengan JSON seperti pada petunjuk.' }
  // Kutip melengkung → lurus (sering terjadi bila AI atau editor mengubahnya).
  const kandidat = s.slice(a, z + 1).replace(/[\u201C\u201D]/g, '"')
  try {
    return { nilai: JSON.parse(kandidat) }
  } catch (e) {
    const pesan = e instanceof Error ? e.message : ''
    return { galat: `JSON tidak valid (${pesan.slice(0, 120)}). Minta AI memperbaikinya: "Keluarkan ulang sebagai JSON valid saja."` }
  }
}

const ambilLevel = (o: Record<string, unknown>): [string, string, string, string] => {
  const arr = Array.isArray(o.deskripsiRentang) ? o.deskripsiRentang : null
  return [
    teks(o.D ?? o.d ?? arr?.[0]),
    teks(o.C ?? o.c ?? arr?.[1]),
    teks(o.B ?? o.b ?? arr?.[2]),
    teks(o.A ?? o.a ?? arr?.[3]),
  ]
}

/**
 * Periksa dan petakan berkas ke data formulir. `dplKelas` = seluruh dimensi kelas (aktif dan nonaktif);
 * hanya dimensi aktif yang dipakai (dimensi ditentukan di menu DPL).
 */
export function parseProyekImpor(mentah: string, dplKelas: Pick<Dpl, 'id' | 'nama' | 'aktif'>[]): HasilImporProyek {
  const galat: string[] = []
  const peringatan: string[] = []
  const gagal = (...g: string[]): HasilImporProyek => ({ data: null, galat: g, peringatan })

  const baca = ambilJson(mentah)
  if ('galat' in baca) return gagal(baca.galat)
  const akar = baca.nilai
  if (!akar || typeof akar !== 'object' || Array.isArray(akar)) return gagal('Isi berkas bukan objek proyek.')
  const o = akar as Record<string, unknown>

  const versi = typeof o.versi === 'number' ? o.versi : 1
  if (versi > VERSI_FORMAT_PROYEK_STEM) {
    return gagal(`Berkas memakai format versi ${versi}, lebih baru dari yang didukung (${VERSI_FORMAT_PROYEK_STEM}). Perbarui aplikasi atau unduh template terbaru.`)
  }
  if (o.format != null && o.format !== FORMAT_PROYEK_STEM) {
    peringatan.push(`Penanda format berkas «${String(o.format)}» tidak dikenal; isi tetap diperiksa.`)
  }

  const judul = teks(o.judul)
  if (!judul) galat.push('Judul proyek kosong.')
  else if (/^contoh\b/i.test(judul)) galat.push('Judul masih berawalan «Contoh:». Ganti seluruh isi contoh dari template dengan proyek Anda.')
  else if (judul.length > JUDUL_PANJANG_WAJAR) peringatan.push(`Judul sangat panjang (${judul.length} karakter); sebaiknya diringkas.`)

  const deskripsi = teks(o.deskripsi)

  // Langkah
  const langkahMentah = Array.isArray(o.langkah) ? o.langkah : Array.isArray(o.scaffolding) ? o.scaffolding : []
  const langkah = langkahMentah.map(teks).filter(Boolean)

  // Jumlah pertemuan
  let jumlah = Math.round(Number(o.jumlahPertemuan))
  if (!Number.isFinite(jumlah) || jumlah < 1) {
    jumlah = langkah.length
    peringatan.push(
      langkah.length > 0
        ? `Jumlah pertemuan tidak valid; dipakai jumlah langkah (${langkah.length}).`
        : 'Jumlah pertemuan tidak valid; isi manual di formulir.',
    )
  } else if (jumlah > MAKS_PERTEMUAN) {
    peringatan.push(`Jumlah pertemuan ${jumlah} melebihi batas ${MAKS_PERTEMUAN}; dipakai ${MAKS_PERTEMUAN}.`)
    jumlah = MAKS_PERTEMUAN
  }
  if (langkah.length === 0) peringatan.push('Tidak ada langkah kegiatan.')
  else if (jumlah > 0 && langkah.length !== jumlah) {
    peringatan.push(`Jumlah langkah (${langkah.length}) berbeda dari jumlah pertemuan (${jumlah}); sesuaikan di formulir bila perlu.`)
  }

  // Tanggal
  const tMulai = tanggalValid(o.tanggalMulai)
  const tSelesai = tanggalValid(o.tanggalSelesai)
  if (teks(o.tanggalMulai) && !tMulai) peringatan.push('Tanggal mulai tidak berformat YYYY-MM-DD; dikosongkan.')
  if (teks(o.tanggalSelesai) && !tSelesai) peringatan.push('Tanggal selesai tidak berformat YYYY-MM-DD; dikosongkan.')
  if (tMulai && tSelesai && tSelesai < tMulai) peringatan.push('Tanggal selesai lebih awal dari tanggal mulai; periksa kembali.')

  // Dimensi + subdimensi (dicocokkan ke menu DPL kelas dan alur resmi)
  const dplId: string[] = []
  const subdimensi: Record<string, string[]> = {}
  const dimensiMentah = Array.isArray(o.dimensi) ? o.dimensi : []
  if (dimensiMentah.length === 0) peringatan.push('Tidak ada dimensi dalam berkas; pilih di langkah Dimensi.')
  for (const dm of dimensiMentah) {
    const dd = dm && typeof dm === 'object' ? (dm as Record<string, unknown>) : {}
    const nama = teks(dd.nama ?? dd.dimensi)
    const d = dplKelas.find((x) => normNama(x.nama) === normNama(nama))
    if (!d) {
      peringatan.push(`Dimensi «${nama || '(tanpa nama)'}» tidak dikenal di kelas ini; dilewati.`)
      continue
    }
    if (!d.aktif) {
      peringatan.push(`Dimensi «${d.nama}» nonaktif; dilewati. Aktifkan lebih dulu di menu DPL bila ingin memakainya.`)
      continue
    }
    if (dplId.includes(d.id)) continue
    const resmi = daftarNamaSubdimensi(d.nama)
    const diminta = Array.isArray(dd.subdimensi) ? dd.subdimensi.map(teks).filter(Boolean) : []
    const cocok: string[] = []
    for (const s of diminta) {
      const r = resmi.find((x) => normNama(x) === normNama(s))
      if (!r) peringatan.push(`Subdimensi «${s}» tidak ada pada dimensi «${d.nama}»; dilewati.`)
      else if (!cocok.includes(r)) cocok.push(r)
    }
    if (cocok.length === 0) {
      peringatan.push(`Dimensi «${d.nama}» dilewati karena tidak ada subdimensi yang cocok.`)
      continue
    }
    dplId.push(d.id)
    subdimensi[d.id] = cocok
  }
  if (dplId.length > 4) {
    peringatan.push(`Proyek maksimal 4 dimensi; hanya 4 pertama yang dipakai (${dplId.length} dimensi ditemukan).`)
    for (const id of dplId.splice(4)) delete subdimensi[id]
  }
  if (dimensiMentah.length > 0 && dplId.length < 2) {
    peringatan.push(`Baru ${dplId.length} dimensi yang cocok; proyek memerlukan 2–4 dimensi. Lengkapi di langkah Dimensi.`)
  }

  // Rubrik
  const stamp = Date.now()
  const rubrik: RubrikAspekStem[] = []
  const rubrikMentah = Array.isArray(o.rubrik) ? o.rubrik : []
  const dipakaiAspek = new Set<string>()
  const terwakili = new Set<string>()
  let adaMewakili = false
  rubrikMentah.forEach((r, i) => {
    const rr = r && typeof r === 'object' ? (r as Record<string, unknown>) : {}
    const nama = teks(rr.aspek ?? rr.nama)
    if (!nama) {
      peringatan.push(`Aspek rubrik ke-${i + 1} tanpa nama; dilewati.`)
      return
    }
    if (dipakaiAspek.has(normNama(nama))) peringatan.push(`Nama aspek «${nama}» muncul lebih dari sekali; pertimbangkan membedakannya.`)
    dipakaiAspek.add(normNama(nama))
    const level = ambilLevel(rr)
    level.forEach((t, k) => {
      if (!t) peringatan.push(`Aspek «${nama}»: deskripsi ${LABEL[k]} (${STEM_NILAI_RANGE[k].min}–${STEM_NILAI_RANGE[k].maks}) kosong.`)
    })
    if (Array.isArray(rr.mewakili)) {
      adaMewakili = true
      for (const s of rr.mewakili.map(teks).filter(Boolean)) terwakili.add(normNama(s))
    }
    rubrik.push({ id: `imp_${stamp}_${i}`, nama, deskripsiRentang: level })
  })
  if (rubrik.length === 0) peringatan.push('Rubrik kosong; susun aspek di langkah Penilaian.')

  // Pemeriksaan cakupan: setiap subdimensi terpilih terwakili minimal satu aspek (bila AI mengisi `mewakili`).
  if (adaMewakili) {
    const belum: string[] = []
    for (const id of dplId) for (const s of subdimensi[id]) if (!terwakili.has(normNama(s))) belum.push(s)
    if (belum.length > 0) {
      peringatan.push(`Subdimensi belum terwakili aspek rubrik mana pun: ${belum.join(', ')}. Tambahkan aspek atau lepas subdimensinya.`)
    }
  }

  if (galat.length > 0) return { data: null, galat, peringatan }
  return {
    data: { judul, deskripsi, tanggalMulai: tMulai, tanggalSelesai: tSelesai, jumlahPertemuan: jumlah, langkah, dplId, subdimensi, rubrik },
    galat,
    peringatan,
  }
}

// ── Prompt untuk AI eksternal ─────────────────────────────────────────────────

export interface OpsiPrompt {
  kelas: string
  periodeLabel: string
  /** Gambaran proyek dari guru (wajib). */
  ide: string
  jumlahPertemuan: number
  durasi?: string
  produkAkhir?: string
  sarana?: string
  /** Hal spesifik yang harus muncul dalam proyek. */
  wajib?: string
  tanggalMulai?: string
  tanggalSelesai?: string
  /** Nama dimensi yang harus dipilih (subset dari `dimensi`). */
  dimensiWajib?: string[]
  /** Dimensi aktif kelas beserta subdimensi resminya. */
  dimensi: DimensiFile[]
}

export function faseDariKelas(kelas: string): string {
  const n = Number(String(kelas).replace(/[^0-9]/g, ''))
  if (n >= 1 && n <= 2) return 'Fase A'
  if (n >= 3 && n <= 4) return 'Fase B'
  if (n >= 5 && n <= 6) return 'Fase C'
  return ''
}

export function buatPromptProyek(o: OpsiPrompt): string {
  const kelasAngka = String(o.kelas).replace(/[^0-9]/g, '') || o.kelas
  const fase = faseDariKelas(o.kelas)
  const n = Math.max(1, Math.min(MAKS_PERTEMUAN, Math.round(o.jumlahPertemuan) || 1))
  const baris = (label: string, nilai?: string) => (nilai && nilai.trim() ? `- ${label}: ${nilai.trim().replace(/\s*\n\s*/g, ' ')}` : '')
  const wajibDim = (o.dimensiWajib || []).filter((x) => o.dimensi.some((d) => d.nama === x))

  const daftarDimensi = o.dimensi
    .map((d) => `• ${d.nama}\n${d.subdimensi.map((s) => `    - ${s}`).join('\n')}`)
    .join('\n')

  const rentang = STEM_NILAI_RANGE.map((r) => `${r.label} = ${r.min}–${r.maks}`).join(', ')

  const konteks = [
    `- Sekolah: SD Muhammadiyah 01 Kukusan (sekolah dasar Islam), Kurikulum Merdeka.`,
    `- Kelas: ${kelasAngka}${fase ? ` (${fase})` : ''}. Periode: ${o.periodeLabel}.`,
    `- Jumlah pertemuan: ${n}.`,
    baris('Durasi tiap pertemuan', o.durasi),
    baris('Tanggal mulai', o.tanggalMulai),
    baris('Tanggal selesai', o.tanggalSelesai),
    baris('Gambaran/ide proyek dari guru', o.ide),
    baris('Produk akhir yang diharapkan', o.produkAkhir),
    baris('Sarana, bahan, dan lokasi yang tersedia', o.sarana),
    baris('Hal spesifik yang WAJIB muncul dalam proyek', o.wajib),
    wajibDim.length ? `- Dimensi yang WAJIB dipilih: ${wajibDim.join('; ')}.` : '',
  ]
    .filter(Boolean)
    .join('\n')

  const skema = `{
  "format": "${FORMAT_PROYEK_STEM}",
  "versi": ${VERSI_FORMAT_PROYEK_STEM},
  "judul": "…",
  "deskripsi": "…",
  "tanggalMulai": "${o.tanggalMulai || ''}",
  "tanggalSelesai": "${o.tanggalSelesai || ''}",
  "jumlahPertemuan": ${n},
  "langkah": ["Pertemuan 1: …", "… (tepat ${n} butir)"],
  "dimensi": [
    { "nama": "nama dimensi persis dari daftar", "subdimensi": ["nama subdimensi persis dari daftar"] }
  ],
  "rubrik": [
    {
      "aspek": "…",
      "D": "… (${STEM_NILAI_RANGE[0].min}–${STEM_NILAI_RANGE[0].maks})",
      "C": "… (${STEM_NILAI_RANGE[1].min}–${STEM_NILAI_RANGE[1].maks})",
      "B": "… (${STEM_NILAI_RANGE[2].min}–${STEM_NILAI_RANGE[2].maks})",
      "A": "… (${STEM_NILAI_RANGE[3].min}–${STEM_NILAI_RANGE[3].maks})",
      "mewakili": ["nama subdimensi yang diukur aspek ini"]
    }
  ]
}`

  return `Kamu adalah perancang pembelajaran SD yang ahli Kurikulum Merdeka dan penilaian kokurikuler. Rancanglah SATU proyek kokurikuler bergaya STEM berdasarkan konteks di bawah, lalu keluarkan hasilnya sebagai JSON yang akan diimpor ke aplikasi penilaian sekolah.

KONTEKS
${konteks}

DIMENSI PROFIL LULUSAN YANG BOLEH DIPAKAI (gunakan nama persis seperti tertulis; sub-butir adalah subdimensi resmi)
${daftarDimensi}

ATURAN ISI
1. Proyek tidak terikat satu mata pelajaran. Aktivitas harus nyata, bisa dikerjakan siswa kelas ${kelasAngka} dengan sarana yang disebutkan, dan menghasilkan produk atau kinerja yang bisa diamati.
2. Dimensi: pilih 2 sampai 4 dimensi dari daftar. Untuk tiap dimensi pilih hanya subdimensi yang benar-benar dikembangkan oleh aktivitas (umumnya 1–3 per dimensi; jangan memilih semua). Tulis nama dimensi dan subdimensi PERSIS seperti pada daftar.
3. Judul: singkat dan konkret (maksimal sekitar 90 karakter). Deskripsi: 3–5 kalimat berisi konteks masalah, pertanyaan pemantik, produk akhir, dan kaitannya dengan dimensi terpilih.
4. Langkah: tepat ${n} butir, satu per pertemuan, berawalan "Pertemuan 1:", "Pertemuan 2:", dan seterusnya. Tiap butir 1–2 kalimat: apa yang dilakukan siswa, peran guru, dan keluaran pertemuan itu. Urutannya membangun menuju produk akhir (mengamati/menyelidiki → merancang → membuat → menguji → memperbaiki → mempresentasikan, sesuaikan dengan jumlah pertemuan).
5. Rubrik: 3 sampai 5 aspek penilaian. Tiap aspek mengukur SATU hal yang teramati dari proses atau produk siswa (hindari aspek samar seperti "sikap baik"). Setiap subdimensi terpilih harus terwakili oleh minimal satu aspek, dan tulis subdimensi itu pada "mewakili". Skor siswa 0–100 dengan rentang ${rentang}.
6. Deskripsi tiap aspek ditulis untuk keempat level (D, C, B, A): satu atau dua kalimat, dapat diamati, memakai bahasa guru, maksimal sekitar 200 karakter. Perbedaan antarlevel harus konkret (ketepatan, kelengkapan, tingkat kemandirian/bimbingan), bukan hanya pergantian kata sifat. Level D menggambarkan capaian yang belum memadai tanpa merendahkan siswa; level A menggambarkan capaian mandiri dan mendalam.
7. Jangan membuat nilai atau nama siswa. Jika tanggal tidak diberikan, isi "" (kosong).

FORMAT KELUARAN (WAJIB)
Jawab HANYA dengan satu objek JSON valid, tanpa pembuka, penutup, penjelasan, atau pagar kode (\`\`\`). Gunakan tanda kutip lurus ("), jangan ada koma di akhir daftar, dan tulis setiap teks dalam satu baris (tanpa baris baru di dalam teks). Bentuknya:
${skema}

PERIKSA SEBELUM MENJAWAB
- Semua nama dimensi dan subdimensi sama persis dengan daftar, dan jumlah dimensi 2–4.
- "langkah" berisi tepat ${n} butir dan "jumlahPertemuan" bernilai ${n}.
- Setiap subdimensi terpilih muncul pada "mewakili" minimal satu aspek, dan setiap aspek memiliki D, C, B, A yang berbeda secara konkret.
- Semua hal spesifik yang diminta pada KONTEKS tercakup di deskripsi, langkah, atau rubrik.
- Keluaran hanya JSON valid.`
}
