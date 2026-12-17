import type {
  LevelHasil,
  LevelKktp,
  Mapel,
  TipeTp,
  TujuanPembelajaran,
} from '../types/akademik'

// Berkas ini MURNI (tanpa Firebase) supaya bisa diuji lewat `node scripts/cek-rumus-akademik.mjs`.

/* ==========================================================================
   Konstanta & helper murni (tanpa Firestore) — rumus ini SATU-SATUNYA sumber
   kebenaran perhitungan nilai. Jangan menghitung ulang di halaman lain
   (v2 antiregresi §8.5).
   ========================================================================== */

export const LEVEL_LABEL: Record<TipeTp, string[]> = {
  pengetahuan: ['Perlu Bimbingan', 'Cukup', 'Baik', 'Sangat Baik'],
  kinerja: ['Mulai Berkembang', 'Layak', 'Cakap', 'Mahir'],
}

/** Selaras skala predikat AI: D 0–74 · C 75–83 · B 84–89 · A 90–100 */
export const LEVEL_RANGE_DEFAULT: Pick<LevelKktp, 'min' | 'maks'>[] = [
  { min: 0, maks: 74 },
  { min: 75, maks: 83 },
  { min: 84, maks: 89 },
  { min: 90, maks: 100 },
]

export function faseDariTingkatan(tingkatan: string | number): string {
  const t = parseInt(String(tingkatan), 10)
  if (t <= 2) return 'A'
  if (t <= 4) return 'B'
  return 'C'
}

/** "4A" / "4" → "4". */
export function tingkatanDariKelas(kelas: string): string {
  return String(kelas || '').replace(/[^0-9]/g, '')
}

/**
 * Mapel yang disembunyikan dari daftar nilai, leger, dan cetak rapor untuk tahun ajaran ini
 * (belum resmi masuk rapor). Nama = nama resmi `MAPEL_BAWAAN`.
 * Hapus entri di sini bila mapel sudah resmi dimasukkan ke rapor.
 */
export const MAPEL_SEMBUNYI_NILAI_RAPOR: ReadonlySet<string> = new Set([
  'Koding dan Kecerdasan Artifisial',
])

/**
 * True bila mapel boleh ditampilkan/dihitung untuk tingkatan kelas itu
 * (input nilai, leger, rapor, setup TP yang memakai filter ini).
 * - Mapel di `MAPEL_SEMBUNYI_NILAI_RAPOR` selalu false (tahun ini belum di rapor).
 * - `tingkatanBerlaku` kosong/tidak ada → berlaku di semua tingkatan.
 */
export function mapelBerlakuDiTingkatan(mapel: Mapel | null | undefined, tingkatan: string): boolean {
  if (!mapel) return true
  if (MAPEL_SEMBUNYI_NILAI_RAPOR.has(mapel.nama)) return false
  if (!Array.isArray(mapel.tingkatanBerlaku) || !mapel.tingkatanBerlaku.length) return true
  return mapel.tingkatanBerlaku.includes(String(tingkatan))
}

type Angka = number | string | null | undefined
const kosong = (v: Angka) => v === '' || v === null || v === undefined

/** Bobot default nilai akhir TP: SLM 75% + SAS 25% (v. 2026-12: SLM dasar rapor, SAS pelengkap). */
export const BOBOT_SLM_DEFAULT = 75
export const BOBOT_SAS_DEFAULT = 25
/** Batas atas bobot SAS (dipaksa): tidak pernah melebihi SLM — SLM minimal 60%. */
/**
 * Batas atas bobot SAS di satu TP (persen) = 25. Diturunkan dari 40 (2026-12-08): bobot 40% hanya adil bila
 * SAS berupa proyek yang merangkum SEMUA mapel dan SEMUA TP, padahal tidak semua TP diikutkan di SAS.
 * 25% adalah ambang atas; TP tanpa SAS dihitung 100% SLM.
 */
export const BOBOT_SAS_MAKS = 25

/**
 * Bobot SLM/SAS efektif (persen, jumlah selalu 100) dari satu TP.
 * - SAS = bobotSas (bila ada), selain itu 100 − bobotSlm, selain itu default 25.
 * - SAS dipaksa ke rentang 0…BOBOT_SAS_MAKS; SLM = 100 − SAS.
 * Pemaksaan ada di sini agar data lama/impor yang melanggar batas tetap terhitung benar.
 */
export function bobotSlmSasEfektif(
  tp: Pick<TujuanPembelajaran, 'bobotSlm' | 'bobotSas'> | null | undefined,
): { slm: number; sas: number } {
  const ada = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
  const bSasTp = tp?.bobotSas
  const bSlmTp = tp?.bobotSlm
  let sas = BOBOT_SAS_DEFAULT
  if (ada(bSasTp)) sas = bSasTp
  else if (ada(bSlmTp)) sas = 100 - bSlmTp
  sas = Math.min(BOBOT_SAS_MAKS, Math.max(0, sas))
  return { slm: 100 - sas, sas }
}

/** Komponen SLM minimal yang dibutuhkan untuk menghitung jumlah penugasan. */
type DokSlm = { slm?: Angka; slmKomponen?: { nilai: number; bobot?: number }[] | null } | null | undefined

/**
 * Jumlah penugasan SLM yang membentuk nilai SLM satu TP satu siswa.
 * - SLM dari LMS: banyaknya komponen (`slmKomponen`) selama SLM masih sama dengan rata-rata berbobotnya.
 * - SLM manual (tanpa rincian, atau sudah ditimpa guru sehingga berbeda dari rata-rata komponen): 1 penugasan.
 */
export function jumlahSumberSlm(dok: DokSlm): number {
  const komp = Array.isArray(dok?.slmKomponen) ? dok.slmKomponen : []
  if (!dok || !komp.length || kosong(dok.slm)) return 1
  const bb = (k: { bobot?: number }) => (typeof k.bobot === 'number' && k.bobot > 0 ? k.bobot : 1)
  const tot = komp.reduce((a, k) => a + bb(k), 0)
  const rata = komp.reduce((a, k) => a + k.nilai * bb(k), 0) / tot
  const slm = parseFloat(String(dok.slm))
  return Math.abs(slm - rata) <= 0.1 ? komp.length : 1
}

/**
 * SLM efektif: STS dipakai hanya bila lebih tinggi dari SLM, sebagai SATU penugasan tambahan
 * dengan bobot setara rata-rata penugasan SLM (sehingga = (SLM × n + STS) / (n + 1), n = jumlah penugasan SLM).
 * STS yang sama atau lebih rendah tidak dipakai. Tidak dibulatkan (pembulatan di nilai akhir TP).
 */
export function hitungSlmEfektif(nilaiSlm: Angka, nilaiSts: Angka = null, jumlahSumber = 1): number | null {
  if (kosong(nilaiSlm)) return null
  const slm = parseFloat(String(nilaiSlm))
  if (kosong(nilaiSts)) return slm
  const sts = parseFloat(String(nilaiSts))
  if (!Number.isFinite(sts) || !(sts > slm)) return slm
  const n = Number.isFinite(jumlahSumber) && jumlahSumber >= 1 ? Math.floor(jumlahSumber) : 1
  return (slm * n + sts) / (n + 1)
}

/**
 * Nilai akhir satu TP.
 * SLM efektif (lihat hitungSlmEfektif); SLM kosong → null (SLM wajib diisi guru).
 * SAS kosong → SLM efektif saja; SAS ada → SLM efektif × bobot SLM + SAS × bobot SAS
 * (default 75/25, SAS maksimal 25% — lihat bobotSlmSasEfektif).
 * `jumlahSumberSlm`: banyak penugasan pembentuk SLM (default 1); ambil dari jumlahSumberSlm(dokumen nilai_tp).
 */
export function hitungNilaiAkhirTP(
  nilaiSlm: Angka,
  nilaiSas: Angka,
  tp: Pick<TujuanPembelajaran, 'bobotSlm' | 'bobotSas'> | null | undefined,
  nilaiSts: Angka = null,
  jumlahSumber = 1,
): number | null {
  const efektif = hitungSlmEfektif(nilaiSlm, nilaiSts, jumlahSumber)
  if (efektif === null) return null
  if (kosong(nilaiSas)) return Math.round(efektif)
  const b = bobotSlmSasEfektif(tp)
  return Math.round(efektif * (b.slm / 100) + parseFloat(String(nilaiSas)) * (b.sas / 100))
}

/** Level KKTP dari nilai akhir TP; di luar rentang → level terakhir (perilaku v2). */
export function tentukanLevel(
  nilaiAkhirTP: Angka,
  tp: Pick<TujuanPembelajaran, 'tipe' | 'levels'>,
): LevelHasil | null {
  if (kosong(nilaiAkhirTP)) return null
  const n = parseFloat(String(nilaiAkhirTP))
  const labels = LEVEL_LABEL[tp.tipe] || LEVEL_LABEL.pengetahuan
  const levels = tp.levels || []
  if (!levels.length) return null
  for (let i = 0; i < levels.length; i++) {
    if (n >= levels[i].min && n <= levels[i].maks) {
      return { index: i, label: labels[i], deskripsi: levels[i].deskripsi || '' }
    }
  }
  const last = levels.length - 1
  return { index: last, label: labels[last], deskripsi: levels[last]?.deskripsi || '' }
}

/**
 * Apakah TP dialokasikan ke semester tertentu.
 * - Jika `bobotPerSemester` ada: key semester harus terisi (boleh 0).
 * - Legacy: field `semester` eksklusif; tanpa semester = ikut semua (belum dikelompokkan).
 */
export function tpMasukSemester(
  tp: {
    semester?: string | null
    bobotPerSemester?: Partial<Record<string, number>> | null
  },
  semester: string,
): boolean {
  const bps = tp.bobotPerSemester
  if (bps && typeof bps === 'object' && Object.keys(bps).length > 0) {
    return Object.prototype.hasOwnProperty.call(bps, semester) && bps[semester] != null
  }
  return !tp.semester || tp.semester === semester
}

/**
 * Bobot % TP di dalam nilai akhir mapel untuk satu semester.
 * Prefer `bobotPerSemester[semester]`; fallback legacy `bobotMapel` bila semester cocok.
 * Mengembalikan null jika TP tidak dialokasikan ke semester itu.
 */
export function bobotTpDiSemester(
  tp: {
    semester?: string | null
    bobotMapel?: number | null
    bobotPerSemester?: Partial<Record<string, number>> | null
  },
  semester: string,
): number | null {
  const bps = tp.bobotPerSemester
  if (bps && typeof bps === 'object' && Object.keys(bps).length > 0) {
    if (!Object.prototype.hasOwnProperty.call(bps, semester) || bps[semester] == null) return null
    return Number(bps[semester])
  }
  if (!tp.semester || tp.semester === semester) {
    return tp.bobotMapel != null ? Number(tp.bobotMapel) : 1
  }
  return null
}

/** Bobot TP di semester ini sudah DIATUR guru (bukan bawaan)? Hanya bermakna bila TP berlaku di semester itu. */
export function bobotTpDiaturGuru(
  tp: {
    bobotMapel?: number | null
    bobotPerSemester?: Partial<Record<string, number>> | null
  },
): boolean {
  const bps = tp.bobotPerSemester
  if (bps && typeof bps === 'object' && Object.keys(bps).length > 0) return true
  return tp.bobotMapel != null
}

/**
 * Bobot EFEKTIF tiap TP dalam satu daftar TP mapel untuk satu semester (kunci = id TP; TP yang tidak
 * berlaku di semester itu tidak ada di peta; pemanggil memakai `?? 0`).
 * - Tidak ada TP yang diatur guru → semua berbobot sama (rata-rata biasa).
 * - Semua diatur → bobot guru apa adanya (0 = tidak dihitung).
 * - Diatur SEBAGIAN → TP yang belum diatur memakai RATA-RATA bobot TP yang sudah diatur (yang > 0), agar tidak
 *   nyaris diabaikan karena bawaan 1 berhadapan dengan bobot puluhan (keputusan 2026-12-08, opsi A).
 * Dipakai SEMUA perhitungan nilai akhir mapel; jangan memanggil bobotTpDiSemester langsung untuk itu.
 */
export function bobotEfektifPerTp(
  tpList: {
    id: string
    semester?: string | null
    bobotMapel?: number | null
    bobotPerSemester?: Partial<Record<string, number>> | null
  }[],
  semester: string,
): Map<string, number> {
  const peta = new Map<string, number>()
  const belumDiatur: string[] = []
  const nilaiDiatur: number[] = []
  for (const tp of tpList) {
    const b = bobotTpDiSemester(tp, semester)
    if (b == null) continue
    const angka = Number.isFinite(b) ? b : 0
    peta.set(tp.id, angka)
    if (bobotTpDiaturGuru(tp)) {
      if (angka > 0) nilaiDiatur.push(angka)
    } else {
      belumDiatur.push(tp.id)
    }
  }
  if (belumDiatur.length && nilaiDiatur.length) {
    const rata = nilaiDiatur.reduce((a, n) => a + n, 0) / nilaiDiatur.length
    for (const id of belumDiatur) peta.set(id, rata)
  }
  return peta
}

/** Normalisasi dokumen TP lama → bentuk alokasi modern (tanpa menulis Firestore). */
export function normalisasiAlokasiTp(tp: {
  semester?: string | null
  bobotMapel?: number | null
  bobotPerSemester?: Partial<Record<string, number>> | null
}): Partial<Record<'1' | '2', number>> {
  const bps = tp.bobotPerSemester
  if (bps && typeof bps === 'object' && Object.keys(bps).length > 0) {
    const out: Partial<Record<'1' | '2', number>> = {}
    if (bps['1'] != null) out['1'] = Number(bps['1'])
    if (bps['2'] != null) out['2'] = Number(bps['2'])
    return out
  }
  if (tp.semester === '1' || tp.semester === '2') {
    return { [tp.semester]: tp.bobotMapel != null ? Number(tp.bobotMapel) : 1 }
  }
  return {}
}

/** Rata-rata tertimbang nilai akhir TP; dinormalisasi terhadap entri yang punya nilai. */
export function hitungNilaiAkhirMapel(entries: { nilai: Angka; bobot?: number | null }[]): number | null {
  const valid = (entries || [])
    .map((e) => ({ nilai: e?.nilai, bobot: e?.bobot ?? 1 }))
    .filter((e) => !kosong(e.nilai) && e.bobot > 0)
  if (!valid.length) return null
  const totalBobot = valid.reduce((a, e) => a + e.bobot, 0)
  const total = valid.reduce((a, e) => a + parseFloat(String(e.nilai)) * e.bobot, 0)
  return Math.round(total / totalBobot)
}

/**
 * Ubah bobot satu kelompok TP (SATU semester) jadi persen bulat yang total tepat 100,
 * tanpa mengubah rasio (largest remainder). Pemanggil wajib menyaring ke satu semester.
 */
export function normalisasiPersenBobotMapel(
  tpList: Pick<TujuanPembelajaran, 'id' | 'bobotMapel'>[],
): { id: string; bobotBaru: number }[] {
  if (!tpList.length) return []
  const asal = tpList.map((tp) => Math.max(0, tp.bobotMapel ?? 1))
  const total = asal.reduce((a, b) => a + b, 0)
  const eksak = total > 0 ? asal.map((v) => (v / total) * 100) : tpList.map(() => 100 / tpList.length)
  const lantai = eksak.map(Math.floor)
  const sisa = 100 - lantai.reduce((a, b) => a + b, 0)
  const urutan = eksak.map((v, i) => ({ i, frac: v - lantai[i] })).sort((a, b) => b.frac - a.frac)
  const hasil = [...lantai]
  for (let k = 0; k < sisa && k < urutan.length; k++) hasil[urutan[k].i] += 1
  return tpList.map((tp, i) => ({ id: tp.id, bobotBaru: hasil[i] }))
}

/**
 * Validasi 4 level KKTP: angka 0–100, min ≤ maks, naik tanpa tumpang tindih.
 * (Validasi ini TAMBAHAN dibanding v2, yang hanya memeriksa nama TP.)
 * @returns pesan galat, atau null bila valid.
 */
export function validasiLevels(levels: LevelKktp[]): string | null {
  if (levels.length !== 4) return 'KKTP harus terdiri dari 4 level.'
  for (let i = 0; i < 4; i++) {
    const { min, maks } = levels[i]
    if (![min, maks].every((v) => Number.isFinite(v) && v >= 0 && v <= 100)) {
      return `Level ${i + 1}: rentang harus berupa angka 0–100.`
    }
    if (min > maks) return `Level ${i + 1}: nilai minimum lebih besar dari maksimum.`
    if (i > 0 && min <= levels[i - 1].maks) {
      return `Level ${i + 1} tumpang tindih dengan level ${i}. Minimum harus lebih besar dari maksimum level sebelumnya.`
    }
  }
  return null
}
