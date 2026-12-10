/**
 * Bukti capaian DPL dari Proyek STEM untuk deskripsi kokurikuler rapor (fungsi murni, tanpa Firebase).
 *
 * Satu entri per DPL per siswa:
 *  - level = rata-rata skor proyek yang memuat DPL itu, dipetakan ke level 1–4. Satu proyek per semester =
 *    level proyek itu; dua proyek atau lebih = rata-rata (keputusan sekolah). Bila skor tidak tersedia,
 *    dipakai rata-rata level tersimpan.
 *  - subdimensi = gabungan pilihan semua proyek yang memuat DPL itu (urutan alur resmi).
 *  - deskripsi: level 2–4 = kalimat capaian dari alur BSKAP untuk level dan subdimensi itu
 *    (`capaianDimensiPadaLevel`), dihitung ulang, bukan teks tersimpan.
 *    Level 2 ≈ Berkembang (predikat STEM C); 3 ≈ Cakap (B); 4 ≈ Mahir (A).
 *    Level 1 = nama subdimensi yang perlu dikembangkan (kalimat alur level rendah «belum menunjukkan»
 *    tidak cocok masuk klausa «masih perlu» sebagai bukti positif).
 * Hasilnya dikirim ke `susunDraftDeskripsiKokurikuler` (deskripsiKokurikulerRumus.ts).
 */
import { levelDplDariNilaiStem, type Dpl } from '../types/kokurikuler'
import { capaianDimensiPadaLevel, daftarNamaSubdimensi } from './alurDplSd'
import {
  gabungDaftar,
  susunDraftDeskripsiKokurikuler,
  type Bukti7kaih,
  type BuktiStem,
} from './deskripsiKokurikulerRumus'
import { BATAS_KOKURIKULER } from '../types/raporData'

export interface BahanDplProyek {
  judul: string
  dplId: string[]
  subdimensiDpl: Record<string, string[]>
  /** Rata-rata skor aspek rubrik siswa pada proyek ini (0–100); null = tidak ada skor. */
  skorSiswa: number | null
  /** Level tersimpan per DPL (`kokurikuler`), cadangan bila skor tidak ada. */
  levelTersimpan: Record<string, number>
}

export type BuktiStemPerDpl = BuktiStem & { proyekJudul: string; skor: number | null; subdimensi: string[] }

/** Gabungan subdimensi beberapa proyek. Bila ada proyek tanpa pilihan (= seluruh subdimensi), hasilnya `[]`. */
export function gabungSubdimensiProyek(namaDimensi: string, daftar: string[][]): string[] {
  if (daftar.length === 0 || daftar.some((x) => x.length === 0)) return []
  const set = new Set(daftar.flat().map((x) => x.trim().toLowerCase()))
  return daftarNamaSubdimensi(namaDimensi).filter((n) => set.has(n.trim().toLowerCase()))
}

/**
 * Bukti STEM satu siswa, satu entri per DPL (urutan `dpl`). DPL tanpa skor maupun level tersimpan dilewati.
 * `maks` membatasi panjang kalimat capaian per DPL (subdimensi paling belakang dibuang, tidak memotong kata).
 */
export function buktiStemPerDpl(
  dpl: Pick<Dpl, 'id' | 'nama' | 'subdimensiTarget'>[],
  proyek: BahanDplProyek[],
  maks = 1000,
): BuktiStemPerDpl[] {
  const hasil: BuktiStemPerDpl[] = []
  for (const d of dpl) {
    const terkait = proyek.filter((p) => p.dplId.includes(d.id))
    const skorAda = terkait.filter((p) => p.skorSiswa != null)
    let level: number | null = null
    let skor: number | null = null
    let dipakai = skorAda
    if (skorAda.length > 0) {
      skor = skorAda.reduce((a, p) => a + (p.skorSiswa as number), 0) / skorAda.length
      level = levelDplDariNilaiStem(skor)
    } else {
      dipakai = terkait.filter((p) => p.levelTersimpan[d.id] >= 1)
      if (dipakai.length > 0) {
        const rata = dipakai.reduce((a, p) => a + p.levelTersimpan[d.id], 0) / dipakai.length
        level = Math.min(4, Math.max(1, Math.round(rata)))
      }
    }
    if (level == null || dipakai.length === 0) continue
    const subProyek = dipakai.map((p) => {
      const pilih = p.subdimensiDpl[d.id]
      if (pilih && pilih.length > 0) return pilih
      return d.subdimensiTarget.length > 0 ? d.subdimensiTarget : []
    })
    const subdimensi = gabungSubdimensiProyek(d.nama, subProyek)
    const namaSub = (subdimensi.length > 0 ? subdimensi : daftarNamaSubdimensi(d.nama)).map((n) =>
      n.trim().toLowerCase(),
    )
    // Level 2–4 (predikat C/B/A): kalimat alur BSKAP. Level 1 (D): hanya nama aspek untuk «masih perlu».
    hasil.push({
      dplNama: d.nama,
      level,
      deskripsi:
        level >= 2
          ? capaianDimensiPadaLevel(d.nama, level, subdimensi, maks)
          : namaSub.length > 0
            ? `aspek ${gabungDaftar(namaSub)}`
            : '',
      penghubung: 'yaitu',
      proyekJudul: [...new Set(dipakai.map((p) => p.judul.trim()).filter(Boolean))].join(' dan '),
      skor: skor == null ? null : Math.round(skor * 100) / 100,
      subdimensi,
    })
  }
  return hasil
}

/**
 * Susun draf deskripsi kokurikuler satu siswa dan jaga panjangnya ≤ batas rapor: bila terlalu panjang,
 * kalimat capaian per DPL dipadatkan bertahap (subdimensi paling belakang dibuang, tidak memotong kata).
 */
export function susunDrafDenganBatas(
  dpl: Pick<Dpl, 'id' | 'nama' | 'subdimensiTarget'>[],
  proyek: BahanDplProyek[],
  kebiasaan: Bukti7kaih[],
  batas = BATAS_KOKURIKULER,
): { teks: string; bukti: BuktiStemPerDpl[]; dipadatkan: boolean } {
  let maks = 1000
  let bukti = buktiStemPerDpl(dpl, proyek, maks)
  let teks = susunDraftDeskripsiKokurikuler(bukti, kebiasaan)
  let dipadatkan = false
  while (teks.length > batas && maks > 120) {
    maks = Math.max(120, Math.floor(maks * 0.7))
    bukti = buktiStemPerDpl(dpl, proyek, maks)
    teks = susunDraftDeskripsiKokurikuler(bukti, kebiasaan)
    dipadatkan = true
  }
  if (teks.length > batas) {
    const potong = teks.slice(0, batas)
    // Batas kalimat: titik diikuti spasi ATAU baris baru (draf berparagraf memakai «.\n\n»).
    const titik = Math.max(potong.lastIndexOf('. '), potong.lastIndexOf('.\n'))
    teks = titik > 0 ? potong.slice(0, titik + 1) : potong
  }
  return { teks, bukti, dipadatkan }
}
