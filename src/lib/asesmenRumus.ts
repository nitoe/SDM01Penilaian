import type { TujuanPembelajaran } from '../types/akademik.ts'
import {
  bobotEfektifPerTp,
  bobotSlmSasEfektif,
  hitungNilaiAkhirMapel,
  hitungNilaiAkhirTP,
  hitungSlmEfektif,
  jumlahSumberSlm,
  tentukanLevel,
} from './akademikRumus.ts'

// Rumus murni nilai STS/SAS untuk rapor cetak (ANTIREGRESI §21). Tanpa Firebase agar bisa diuji:
// node --experimental-strip-types scripts/cek-laporan-cetak.mjs

type TpRumus = Pick<TujuanPembelajaran, 'id' | 'semester' | 'bobotMapel' | 'bobotPerSemester' | 'bobotSlm' | 'bobotSas'>
/** tpId → siswaId → entri */
type PerTp<T> = Record<string, Record<string, T> | undefined>

/**
 * Bobot TP untuk rata-rata leger/rapor STS (atau SAS).
 * Prioritas: tpBobot cakupan (jika > 0) → 1 (setara).
 * TIDAK memakai bobot semester — itu untuk nilai akhir mapel, bukan leger STS.
 */
export function bobotUntukCakupan(
  tpId: string,
  tpBobot?: Record<string, number> | null,
): number {
  const n = tpBobot?.[tpId]
  if (n != null && Number.isFinite(n) && n > 0) return Number(n)
  return 1
}

/**
 * @deprecated Nama lama — dulu memakai bobot semester.
 * Sekarang setara dengan bobotUntukCakupan tanpa peta (selalu 1).
 * Tetap diekspor agar impor lama tidak putus; pemanggil sebaiknya pakai bobotUntukCakupan + tpBobot.
 */
export function bobotUntukSts(
  _tp: Pick<TpRumus, 'semester' | 'bobotMapel' | 'bobotPerSemester'>,
  _semester: string,
): number {
  return 1
}

export type SumberSas = {
  slm: PerTp<{ slm: number; slmKomponen?: { nilai: number; bobot?: number }[] | null }>
  sts: PerTp<{ nilai: number }>
  sas: PerTp<{ nilai: number }>
  cakupanSas: Set<string>
}

/**
 * SAS dipakai untuk TP ini hanya bila TP masuk cakupan SAS (Nilai STS & SAS → atur cakupan SAS).
 * Cakupan kosong = belum ada TP yang di-SAS-kan → nilai SAS yang tercatat tidak dipakai (disengaja,
 * dijaga cek-rapor-sas.mjs). Tidak semua TP di-SAS-kan.
 */
function sasBerlakuUntukTp(tpId: string, cakupanSas: Set<string>): boolean {
  return cakupanSas.has(tpId)
}

const angkaAtauNull = (v: unknown): number | null => {
  if (v === null || v === undefined || v === '') return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}

/**
 * Nilai akhir satu TP: SLM, STS (bila lebih tinggi ditambahkan sebagai satu penugasan SLM lagi),
 * dan SAS bila berlaku untuk TP itu (lihat sasBerlakuUntukTp). Bobot SLM/SAS per TP (default 75/25, SAS maks 25).
 */
function nilaiAkhirPerTp(tp: TpRumus & Pick<TujuanPembelajaran, 'tipe' | 'levels'>, data: SumberSas, siswaId: string) {
  const sas = sasBerlakuUntukTp(tp.id, data.cakupanSas) ? angkaAtauNull(data.sas[tp.id]?.[siswaId]?.nilai) : null
  const dokSlm = data.slm[tp.id]?.[siswaId]
  return hitungNilaiAkhirTP(dokSlm?.slm, sas, tp, angkaAtauNull(data.sts[tp.id]?.[siswaId]?.nilai), jumlahSumberSlm(dokSlm))
}

/** Uraian perhitungan nilai akhir satu TP satu siswa (untuk rincian di Leger Rapor; angka sama dengan nilaiAkhirPerTp). */
export interface RincianTp {
  tpId: string
  nomorTp: number | null
  namaTp: string
  /** Bobot TP di nilai akhir mapel semester ini (0 = tidak dihitung). */
  bobotTp: number
  slm: number | null
  /** Jumlah penugasan pembentuk SLM (dasar bobot STS). */
  jumlahSumber: number
  sts: number | null
  /** STS lebih tinggi dari SLM sehingga ikut dihitung. */
  stsDipakai: boolean
  slmEfektif: number | null
  /** Nilai SAS yang tercatat (apa adanya), walau tidak dipakai. */
  sasTercatat: number | null
  sasDipakai: boolean
  bobotSlm: number
  bobotSas: number
  akhir: number | null
}

export function rincianNilaiTp(
  tpSemester: (TpRumus & Partial<Pick<TujuanPembelajaran, 'nomorTp' | 'namaTp'>>)[],
  data: SumberSas,
  siswaId: string,
  semester: string,
): RincianTp[] {
  const bobotTp = bobotEfektifPerTp(tpSemester, semester)
  return tpSemester.map((tp) => {
    const dokSlm = data.slm[tp.id]?.[siswaId]
    const slm = angkaAtauNull(dokSlm?.slm)
    const n = jumlahSumberSlm(dokSlm)
    const sts = angkaAtauNull(data.sts[tp.id]?.[siswaId]?.nilai)
    const sasTercatat = angkaAtauNull(data.sas[tp.id]?.[siswaId]?.nilai)
    const sasDipakai = sasTercatat != null && sasBerlakuUntukTp(tp.id, data.cakupanSas)
    const b = bobotSlmSasEfektif(tp)
    return {
      tpId: tp.id,
      nomorTp: tp.nomorTp ?? null,
      namaTp: tp.namaTp ?? '',
      bobotTp: bobotTp.get(tp.id) ?? 0,
      slm,
      jumlahSumber: n,
      sts,
      stsDipakai: slm != null && sts != null && sts > slm,
      slmEfektif: hitungSlmEfektif(slm, sts, n),
      sasTercatat,
      sasDipakai,
      bobotSlm: b.slm,
      bobotSas: b.sas,
      akhir: nilaiAkhirPerTp(tp as TpRumus & Pick<TujuanPembelajaran, 'tipe' | 'levels'>, data, siswaId),
    }
  })
}

/**
 * Nilai SAS (akhir) mapel + bahan capaian satu siswa. Sama dengan "Akhir" di halaman Nilai STS & SAS:
 * per TP digabung (SLM, STS, SAS), lalu dirata-rata menurut bobot TP semester (bobot 0 tidak dihitung).
 * Capaian: deskripsi KKTP TP bernilai akhir tertinggi dan terendah (pola v1/v2), TP terendah hanya bila beda TP.
 */
export function hitungSasMapel(
  tpSemester: TpUntukCapaian[],
  data: SumberSas,
  siswaId: string,
  semester: string,
): HasilStsMapel {
  const hasil: HasilStsMapel = { nilaiAkhir: null, capaianTerbaik: '', capaianPerluBimbingan: '', levelIndexTerbaik: null, levelIndexTerendah: null }
  if (!tpSemester.length) return hasil
  const bobotTp = bobotEfektifPerTp(tpSemester, semester)
  const perTp = tpSemester.map((tp) => ({
    tp,
    nilai: nilaiAkhirPerTp(tp, data, siswaId),
    bobot: bobotTp.get(tp.id) ?? 0,
  }))
  hasil.nilaiAkhir = hitungNilaiAkhirMapel(perTp.map((x) => ({ nilai: x.nilai, bobot: x.bobot })))
  const terisi = perTp
    .filter((x) => x.nilai != null && Number.isFinite(x.nilai))
    .map((x) => ({ tp: x.tp as TpUntukCapaian, nilai: Number(x.nilai) }))
  isiCapaianDariTerisi(hasil, terisi)
  return hasil
}

/** Nilai SAS (akhir) mapel satu siswa saja (tanpa capaian). */
export function nilaiSasMapel(
  tpSemester: TpRumus[],
  data: SumberSas,
  siswaId: string,
  semester: string,
): number | null {
  const bobotTp = bobotEfektifPerTp(tpSemester, semester)
  return hitungNilaiAkhirMapel(
    tpSemester.map((tp) => ({
      nilai: nilaiAkhirPerTp(tp as TpRumus & Pick<TujuanPembelajaran, 'tipe' | 'levels'>, data, siswaId),
      bobot: bobotTp.get(tp.id) ?? 0,
    })),
  )
}

/**
 * Komponen nilai rapor satu mapel satu siswa untuk Leger Rapor guru bidang studi:
 * - `slm`  : rata-rata tertimbang bobot TP semester dari **SLM efektif** per TP (SLM + STS bila lebih
 *            tinggi, sebagai satu penugasan lagi — `hitungSlmEfektif`). STS tidak ditampilkan terpisah
 *            karena sudah masuk ke SLM. TP tanpa SLM tidak dihitung (sama dengan rapor).
 * - `sas`  : rata-rata tertimbang bobot TP semester dari nilai SAS pada TP yang masuk cakupan SAS
 *            (`sasBerlakuUntukTp`) — hanya SAS yang ikut dihitung di rapor. Cakupan kosong → null.
 * - `rapor`: nilai akhir mapel, identik dengan `nilaiSasMapel` (cetak rapor semester).
 * Catatan: rapor ≠ SLM×75% + SAS×25% secara umum, karena SAS hanya berlaku pada TP cakupan SAS dan
 * bobot SLM/SAS bisa berbeda per TP; penggabungan tetap per TP (lihat rincianNilaiTp).
 */
export function komponenRaporMapel(
  tpSemester: TpRumus[],
  data: SumberSas,
  siswaId: string,
  semester: string,
): { slm: number | null; sas: number | null; rapor: number | null } {
  if (!tpSemester.length) return { slm: null, sas: null, rapor: null }
  const bobotTp = bobotEfektifPerTp(tpSemester, semester)
  const slm = hitungNilaiAkhirMapel(
    tpSemester.map((tp) => {
      const dokSlm = data.slm[tp.id]?.[siswaId]
      return {
        nilai: hitungSlmEfektif(
          angkaAtauNull(dokSlm?.slm),
          angkaAtauNull(data.sts[tp.id]?.[siswaId]?.nilai),
          jumlahSumberSlm(dokSlm),
        ),
        bobot: bobotTp.get(tp.id) ?? 0,
      }
    }),
  )
  const sas = hitungNilaiAkhirMapel(
    tpSemester.map((tp) => ({
      nilai: sasBerlakuUntukTp(tp.id, data.cakupanSas) ? angkaAtauNull(data.sas[tp.id]?.[siswaId]?.nilai) : null,
      bobot: bobotTp.get(tp.id) ?? 0,
    })),
  )
  return { slm, sas, rapor: nilaiSasMapel(tpSemester, data, siswaId, semester) }
}

/**
 * Muatan Yayasan pada rapor (A.2) — mengikuti rapor v1 (ISMUBA di luar Al-Islam): Bahasa Arab dan
 * Kemuhammadiyahan. Mapel lain masuk Muatan Wajib (A.1). Ubah di sini bila susunan rapor berubah.
 */
export const MUATAN_YAYASAN = ['Bahasa Arab', 'Kemuhammadiyahan'] as const

export function muatanMapel(nama: string): 'wajib' | 'yayasan' {
  return (MUATAN_YAYASAN as readonly string[]).includes(nama) ? 'yayasan' : 'wajib'
}

/** TP minimal untuk menyusun fragmen capaian (perlu namaTp sebagai cadangan). */
export type TpUntukCapaian = TpRumus & Pick<TujuanPembelajaran, 'tipe' | 'levels' | 'namaTp'>

/**
 * Fragmen capaian dari satu TP + nilainya.
 * Utama: deskripsi KKTP pada level yang cocok dengan nilai.
 * Cadangan: nama TP (huruf awal kecil) agar baris capaian tetap muncul
 * bila guru belum mengisi deskripsi level tersebut.
 */
export function fragmenDariTpNilai(
  nilai: number,
  tp: Pick<TujuanPembelajaran, 'tipe' | 'levels' | 'namaTp'>,
): { deskripsi: string; levelIndex: number | null } {
  const lv = tentukanLevel(nilai, tp)
  const desk = String(lv?.deskripsi ?? '').trim()
  if (desk) return { deskripsi: desk, levelIndex: lv?.index ?? null }
  const nama = String(tp.namaTp ?? '').trim()
  if (!nama) return { deskripsi: '', levelIndex: lv?.index ?? null }
  return {
    deskripsi: nama.charAt(0).toLowerCase() + nama.slice(1),
    levelIndex: lv?.index ?? null,
  }
}

/**
 * Isi capaianTerbaik + capaianPerluBimbingan dari daftar TP yang punya nilai.
 * - ≥1 TP terisi → selalu ada capaianTerbaik
 * - ≥2 TP berbeda → selalu ada capaianPerluBimbingan (TP nilai terendah)
 * Ini menjamin setiap mapel menampilkan dua baris bila ada diferensiasi TP.
 */
export function isiCapaianDariTerisi(
  hasil: Pick<HasilStsMapel, 'capaianTerbaik' | 'capaianPerluBimbingan' | 'levelIndexTerbaik' | 'levelIndexTerendah'>,
  terisi: { tp: TpUntukCapaian; nilai: number }[],
): void {
  if (!terisi.length) return
  const urut = [...terisi].sort((a, b) => Number(b.nilai) - Number(a.nilai))
  const terbaik = urut[0]
  const terendah = urut[urut.length - 1]
  const best = fragmenDariTpNilai(terbaik.nilai, terbaik.tp)
  hasil.capaianTerbaik = best.deskripsi
  hasil.levelIndexTerbaik = best.levelIndex
  if (terendah.tp.id !== terbaik.tp.id) {
    const worst = fragmenDariTpNilai(terendah.nilai, terendah.tp)
    hasil.capaianPerluBimbingan = worst.deskripsi
    hasil.levelIndexTerendah = worst.levelIndex
  }
}

export interface HasilStsMapel {
  nilaiAkhir: number | null
  /** deskripsi KKTP TP bernilai tertinggi (tanpa awalan kalimat) */
  capaianTerbaik: string
  /** deskripsi KKTP TP bernilai terendah; kosong bila hanya satu TP terisi */
  capaianPerluBimbingan: string
  /**
   * Indeks level KKTP (0–3) dari nilai TP tertinggi.
   * Dipakai memilih awalan kalimat agar tidak selalu "sangat baik"
   * (mis. nilai 34 → level 0 → "Masih memerlukan bimbingan dalam …").
   */
  levelIndexTerbaik: number | null
  /**
   * Indeks level KKTP (0–3) dari nilai TP terendah (bila beda TP).
   * Awalan baris kedua mengikuti level ini — "perlu bimbingan/peningkatan"
   * HANYA jika level benar-benar rendah (0–1), bukan untuk nilai 82 (level 2).
   */
  levelIndexTerendah: number | null
}

/**
 * Nilai akhir STS + bahan kalimat capaian satu mapel untuk satu siswa.
 *
 * - Nilai akhir: hanya dari `tpCakupan` (TP yang masuk Setup Cakupan STS).
 * - Bobot: `tpBobot` dari dokumen cakupan (relatif antar TP STS). Default setara (1).
 *   Tidak memakai bobot semester.
 * - Capaian terbaik/terburuk: dari `tpUntukCapaian` bila diberikan, else `tpCakupan`.
 */
export function hitungStsMapel(
  tpCakupan: TpUntukCapaian[],
  sts: PerTp<{ nilai: number }>,
  siswaId: string,
  _semester: string,
  tpUntukCapaian?: TpUntukCapaian[],
  tpBobot?: Record<string, number> | null,
): HasilStsMapel {
  const hasil: HasilStsMapel = {
    nilaiAkhir: null,
    capaianTerbaik: '',
    capaianPerluBimbingan: '',
    levelIndexTerbaik: null,
    levelIndexTerendah: null,
  }

  const pool = tpUntukCapaian ?? tpCakupan
  const nilaiDari = (daftar: TpUntukCapaian[]) =>
    hitungNilaiAkhirMapel(
      daftar.map((tp) => ({
        nilai: sts[tp.id]?.[siswaId]?.nilai ?? null,
        bobot: bobotUntukCakupan(tp.id, tpBobot),
      })),
    )

  // Utama: cakupan STS. Fallback: pool ber-nilai (hindari capaian tanpa angka).
  hasil.nilaiAkhir = nilaiDari(tpCakupan)
  if (hasil.nilaiAkhir == null && pool.length) {
    hasil.nilaiAkhir = nilaiDari(pool)
  }

  const terisi = pool
    .map((tp) => ({ tp, nilai: sts[tp.id]?.[siswaId]?.nilai ?? null }))
    .filter((x) => x.nilai != null && Number.isFinite(x.nilai))
    .map((x) => ({ tp: x.tp, nilai: Number(x.nilai) }))
  isiCapaianDariTerisi(hasil, terisi)
  return hasil
}

const akhiriTitik = (t: string) => (/[.!?]$/.test(t.trim()) ? t.trim() : `${t.trim()}.`)

/**
 * Fragmen deskripsi KKTP untuk disambung setelah "… dalam …".
 * Huruf pertama dipaksa kecil agar tidak muncul kapital di tengah kalimat
 * (banyak isian guru/AI masih diawali huruf besar). Kalimat berikutnya di
 * dalam fragmen yang sudah diawali kapital (mis. ". Menjawab …") tetap utuh.
 */
export function fragmenCapaian(teks: string): string {
  const s = String(teks ?? '').trim()
  if (!s) return ''
  return s.charAt(0).toLowerCase() + s.slice(1)
}

/**
 * Awalan capaian sesuai level KKTP (0–3).
 * Dipakai untuk TP terbaik maupun TP terendah yang nilainya masih baik/sangat baik.
 */
export const AWALAN_CAPAIAN_LEVEL = [
  'Masih memerlukan bimbingan dalam',       // 0 — sangat rendah
  'Mencapai kompetensi dengan cukup baik dalam', // 1
  'Mencapai kompetensi dengan baik dalam',       // 2
  'Mencapai kompetensi dengan sangat baik dalam', // 3
] as const

/** @deprecated alias — pakai AWALAN_CAPAIAN_LEVEL */
export const AWALAN_CAPAIAN_TERBAIK = AWALAN_CAPAIAN_LEVEL

/** Awalan perbaikan — HANYA untuk TP terendah ber-level rendah (0–1). */
export const AWALAN_CAPAIAN_PERLU = 'Perlu peningkatan dalam'

export function awalanCapaianTerbaik(levelIndex: number | null | undefined): string {
  if (levelIndex == null || !Number.isFinite(levelIndex)) {
    return 'Mencapai kompetensi dalam'
  }
  const i = Math.max(0, Math.min(3, Math.floor(Number(levelIndex))))
  return AWALAN_CAPAIAN_LEVEL[i]
}

/**
 * Awalan baris TP terendah.
 * - Level 0: "Masih memerlukan bimbingan dalam …" (nilai sangat rendah)
 * - Level 1: "Perlu peningkatan dalam …" (masih perlu penguatan)
 * - Level 2–3: awalan capaian positif (bukan "perlu …") — mis. nilai 82 tidak boleh
 *   ditulis seolah butuh bimbingan.
 */
export function awalanCapaianTerendah(levelIndex: number | null | undefined): string {
  if (levelIndex == null || !Number.isFinite(levelIndex)) {
    return AWALAN_CAPAIAN_PERLU
  }
  const i = Math.max(0, Math.min(3, Math.floor(Number(levelIndex))))
  if (i === 0) return AWALAN_CAPAIAN_LEVEL[0]
  if (i === 1) return AWALAN_CAPAIAN_PERLU
  return AWALAN_CAPAIAN_LEVEL[i]
}

/**
 * Kalimat capaian rapor.
 * - Baris 1: TP nilai tertinggi — awalan sesuai level nilai itu.
 * - Baris 2: TP nilai terendah (bila beda TP) — awalan sesuai level nilai terendah
 *   ("perlu bimbingan/peningkatan" hanya jika level 0–1).
 */
export function kalimatCapaian(
  terbaik: string,
  perlu: string,
  levelIndexTerbaik?: number | null,
  levelIndexTerendah?: number | null,
): string[] {
  const hasil: string[] = []
  const b = fragmenCapaian(terbaik)
  const p = fragmenCapaian(perlu)
  if (b) hasil.push(akhiriTitik(`${awalanCapaianTerbaik(levelIndexTerbaik)} ${b}`))
  if (p) hasil.push(akhiriTitik(`${awalanCapaianTerendah(levelIndexTerendah)} ${p}`))
  return hasil
}
