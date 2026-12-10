/**
 * Lapisan data Kokurikuler: DPL, Proyek STEM, nilai DPL per siswa, 7KAIH.
 * Tidak menulis ke nilai_tp / SLM / STS / SAS. Proyek STEM tidak terikat mapel/TP; yang dipilih guru
 * per proyek adalah DPL beserta subdimensinya (`ProyekStem.subdimensiDpl`).
 */
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
} from 'firebase/firestore'
import { db } from './firebase'
import { tingkatanDariKelas } from './akademikRumus'
import type { Semester } from '../types/akademik'
import type {
  CatatanKebiasaan,
  Dpl,
  G7kaih,
  LevelDpl,
  MapelTerlibatStem,
  NilaiDplStem,
  NilaiProyekStem,
  ProyekStem,
  RubrikAspekStem,
} from '../types/kokurikuler'
import {
  BATAS_7KAIH_CATATAN,
  BATAS_DPL_DESKRIPSI,
  BATAS_NILAI_DPL_DESKRIPSI,
  BATAS_STEM_JUDUL,
  BATAS_SUBDIMENSI_PER_DPL,
  DAFTAR_KEBIASAAN_7KAIH,
  DPL_NAMA_BAKU,
} from '../types/kokurikuler'
import {
  capaianDimensiPadaLevel,
  daftarNamaSubdimensi,
  levelDeskripsiDariAlur,
  levelDeskripsiKosong,
} from './alurDplSd'

export interface PeriodeScope {
  tahunAjaran: string
  semester: Semester
}

function potong(s: string, max: number): string {
  return s.trim().slice(0, max)
}

function normalisasiLevelDeskripsi(raw: unknown): [string, string, string, string] {
  const arr = Array.isArray(raw) ? raw : []
  return [
    potong(String(arr[0] ?? ''), BATAS_DPL_DESKRIPSI),
    potong(String(arr[1] ?? ''), BATAS_DPL_DESKRIPSI),
    potong(String(arr[2] ?? ''), BATAS_DPL_DESKRIPSI),
    potong(String(arr[3] ?? ''), BATAS_DPL_DESKRIPSI),
  ]
}

function normalisasiSubdimensiTarget(raw: unknown): string[] {
  if (!Array.isArray(raw)) return []
  return raw
    .map((x) => potong(String(x ?? ''), 80))
    .filter(Boolean)
    .slice(0, 12)
}

/** Peta `dplId → nama subdimensi`; entri kosong dibuang, nama dipotong, jumlah dibatasi. */
function normalisasiSubdimensiDpl(raw: unknown): Record<string, string[]> {
  const out: Record<string, string[]> = {}
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out
  for (const [dplId, v] of Object.entries(raw as Record<string, unknown>)) {
    const id = dplId.trim()
    if (!id) continue
    const daftar = [...new Set(normalisasiSubdimensiTarget(v))].slice(0, BATAS_SUBDIMENSI_PER_DPL)
    if (daftar.length > 0) out[id] = daftar
  }
  return out
}

function dariDocDpl(id: string, data: Record<string, unknown>): Dpl {
  return {
    id,
    kelas: String(data.kelas ?? ''),
    tingkatan: String(data.tingkatan ?? ''),
    nama: String(data.nama ?? ''),
    urutan: Number(data.urutan) || 0,
    aktif: data.aktif === true,
    levelDeskripsi: normalisasiLevelDeskripsi(data.levelDeskripsi),
    subdimensiTarget: normalisasiSubdimensiTarget(data.subdimensiTarget),
  }
}

// ── DPL ──────────────────────────────────────────────────────────────────────

/** Kunci nama untuk deteksi duplikat (tanpa spasi berlebih, case-insensitive). */
function namaDplKey(nama: string): string {
  return nama.trim().toLowerCase().replace(/\s+/g, ' ')
}

/** ID deterministik seed baku — mencegah double-create saat race TabStem + TabDpl. */
function idDplBaku(kelas: string, urutan: number): string {
  const k = kelas.trim().replace(/[^a-zA-Z0-9]/g, '_')
  return `dpl_${k}_${urutan}`
}

/** Pilih satu dokumen DPL yang dipertahankan bila ada duplikat nama. */
function pilihDplUtama(dup: Dpl[]): Dpl {
  return [...dup].sort((a, b) => {
    if (a.aktif !== b.aktif) return a.aktif ? -1 : 1
    const da = a.levelDeskripsi.filter((x) => x.trim()).length
    const db = b.levelDeskripsi.filter((x) => x.trim()).length
    if (da !== db) return db - da
    if (a.urutan !== b.urutan) return a.urutan - b.urutan
    return a.id.localeCompare(b.id)
  })[0]!
}

function dedupeDplByNama(list: Dpl[]): Dpl[] {
  const byName = new Map<string, Dpl[]>()
  for (const d of list) {
    const key = namaDplKey(d.nama) || d.id
    const arr = byName.get(key) ?? []
    arr.push(d)
    byName.set(key, arr)
  }
  const out: Dpl[] = []
  for (const arr of byName.values()) {
    out.push(pilihDplUtama(arr))
  }
  out.sort((a, b) => a.urutan - b.urutan || a.nama.localeCompare(b.nama, 'id'))
  return out
}

export async function getDplByKelas(
  kelas: string,
  opts?: { hanyaAktif?: boolean },
): Promise<Dpl[]> {
  const s = await getDocs(query(collection(db, 'dpl'), where('kelas', '==', kelas)))
  let list = s.docs.map((d) => dariDocDpl(d.id, d.data() as Record<string, unknown>))
  list = dedupeDplByNama(list)
  if (opts?.hanyaAktif) list = list.filter((d) => d.aktif)
  return list
}

/**
 * Pastikan 8 nama baku ada untuk kelas (tidak aktif).
 * - ID seed deterministik → aman dari race TabStem + TabDpl.
 * - Duplikat nama (sisa seed lama) dibersihkan: satu dokumen dipertahankan, sisanya dihapus.
 * - Nama baku yang belum ada ditambahkan; yang sudah ada tidak digandakan.
 */
export async function pastikanDplBaku(kelas: string): Promise<Dpl[]> {
  const k = kelas.trim()
  if (!k) return []

  const s = await getDocs(query(collection(db, 'dpl'), where('kelas', '==', k)))
  const raw = s.docs.map((d) => dariDocDpl(d.id, d.data() as Record<string, unknown>))

  const byName = new Map<string, Dpl[]>()
  for (const d of raw) {
    const key = namaDplKey(d.nama) || d.id
    const arr = byName.get(key) ?? []
    arr.push(d)
    byName.set(key, arr)
  }

  const tingkatan = tingkatanDariKelas(k)
  const batch = writeBatch(db)
  let ops = 0

  // Hapus duplikat nama — pertahankan yang paling lengkap/aktif
  for (const arr of byName.values()) {
    if (arr.length <= 1) continue
    const keep = pilihDplUtama(arr)
    for (const d of arr) {
      if (d.id === keep.id) continue
      batch.delete(doc(db, 'dpl', d.id))
      ops++
    }
  }

  // Seed nama baku yang belum ada (ID deterministik) + deskripsi dari alur resmi SD
  for (let i = 0; i < DPL_NAMA_BAKU.length; i++) {
    const nama = DPL_NAMA_BAKU[i]
    const key = namaDplKey(nama)
    if (byName.has(key)) continue
    const id = idDplBaku(k, i + 1)
    const targetSub = daftarNamaSubdimensi(nama)
    const dariAlur = levelDeskripsiDariAlur(nama, tingkatan, targetSub) ?? ['', '', '', '']
    batch.set(
      doc(db, 'dpl', id),
      {
        kelas: k,
        tingkatan,
        nama,
        urutan: i + 1,
        aktif: false,
        levelDeskripsi: dariAlur,
        subdimensiTarget: targetSub,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      },
      { merge: true },
    )
    ops++
    byName.set(key, [
      {
        id,
        kelas: k,
        tingkatan,
        nama,
        urutan: i + 1,
        aktif: false,
        levelDeskripsi: dariAlur,
        subdimensiTarget: targetSub,
      },
    ])
  }

  // Isi deskripsi kosong pada dokumen yang sudah ada (tidak menimpa isian guru)
  for (const arr of byName.values()) {
    const keep = pilihDplUtama(arr)
    if (!levelDeskripsiKosong(keep.levelDeskripsi)) continue
    const targetSub =
      keep.subdimensiTarget.length > 0
        ? keep.subdimensiTarget
        : daftarNamaSubdimensi(keep.nama)
    const dariAlur = levelDeskripsiDariAlur(keep.nama, tingkatan, targetSub)
    if (!dariAlur) continue
    batch.set(
      doc(db, 'dpl', keep.id),
      {
        levelDeskripsi: dariAlur,
        // backfill target bila belum ada
        ...(keep.subdimensiTarget.length === 0 && targetSub.length > 0
          ? { subdimensiTarget: targetSub }
          : {}),
        updatedAt: serverTimestamp(),
      },
      { merge: true },
    )
    ops++
  }

  if (ops > 0) {
    await batch.commit()
  }
  return getDplByKelas(k)
}

/**
 * Isi `levelDeskripsi` dari alur BSKAP untuk DPL kelas ini.
 * Default: hanya yang masih kosong. `paksa=true` menimpa semua.
 * Mengembalikan jumlah dokumen yang diubah.
 */
export async function isiDeskripsiDplDariAlur(
  kelas: string,
  opts?: { paksa?: boolean },
): Promise<number> {
  const k = kelas.trim()
  if (!k) return 0
  const list = await getDplByKelas(k)
  const tingkatan = tingkatanDariKelas(k)
  const batch = writeBatch(db)
  let n = 0
  for (const d of list) {
    if (!opts?.paksa && !levelDeskripsiKosong(d.levelDeskripsi)) continue
    const targetSub =
      d.subdimensiTarget.length > 0 ? d.subdimensiTarget : daftarNamaSubdimensi(d.nama)
    const dariAlur = levelDeskripsiDariAlur(d.nama, tingkatan, targetSub)
    if (!dariAlur) continue
    batch.set(
      doc(db, 'dpl', d.id),
      {
        levelDeskripsi: dariAlur,
        ...(d.subdimensiTarget.length === 0 && targetSub.length > 0
          ? { subdimensiTarget: targetSub }
          : {}),
        updatedAt: serverTimestamp(),
      },
      { merge: true },
    )
    n++
  }
  if (n > 0) await batch.commit()
  return n
}

export async function simpanDpl(input: {
  id?: string
  kelas: string
  nama: string
  urutan: number
  aktif: boolean
  levelDeskripsi: [string, string, string, string]
  subdimensiTarget?: string[]
}): Promise<string> {
  const tingkatan = tingkatanDariKelas(input.kelas)
  const data = {
    kelas: input.kelas,
    tingkatan,
    nama: potong(input.nama, 80),
    urutan: input.urutan,
    aktif: !!input.aktif,
    levelDeskripsi: normalisasiLevelDeskripsi(input.levelDeskripsi),
    subdimensiTarget: normalisasiSubdimensiTarget(input.subdimensiTarget ?? []),
    updatedAt: serverTimestamp(),
  }
  if (input.id) {
    await setDoc(doc(db, 'dpl', input.id), data, { merge: true })
    return input.id
  }
  const ref = await addDoc(collection(db, 'dpl'), {
    ...data,
    createdAt: serverTimestamp(),
  })
  return ref.id
}

export async function hapusDpl(id: string): Promise<void> {
  await deleteDoc(doc(db, 'dpl', id))
}

// ── Proyek STEM ──────────────────────────────────────────────────────────────

function normalisasiMapelTerlibat(raw: unknown): MapelTerlibatStem[] {
  if (!Array.isArray(raw)) return []
  return raw
    .filter((x) => x && typeof x === 'object')
    .map((x) => {
      const o = x as Record<string, unknown>
      const jenis = String(o.jenisNilai ?? 'SLM').toUpperCase() === 'SAS' ? 'SAS' : 'SLM'
      return {
        mapel: potong(String(o.mapel ?? ''), 80),
        tpId: potong(String(o.tpId ?? ''), 120),
        namaTp: potong(String(o.namaTp ?? ''), 200) || undefined,
        jenisNilai: jenis as 'SLM' | 'SAS',
      }
    })
    .filter((m) => m.mapel)
}

function normalisasiScaffolding(raw: unknown): string[] {
  if (!Array.isArray(raw)) return []
  return raw.map((s) => potong(String(s ?? ''), 300)).filter(Boolean).slice(0, 12)
}

function normalisasiDaftarNilai(raw: unknown): string[] {
  if (!Array.isArray(raw)) return []
  return raw.map((s) => potong(String(s ?? ''), 200)).filter(Boolean).slice(0, 10)
}

function normalisasiRubrik(raw: unknown): RubrikAspekStem[] {
  if (!Array.isArray(raw)) return []
  const out: RubrikAspekStem[] = []
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue
    const o = item as Record<string, unknown>
    const id = potong(String(o.id ?? ''), 40)
    const nama = potong(String(o.nama ?? ''), 120)
    if (!id || !nama) continue
    const dr = Array.isArray(o.deskripsiRentang) ? o.deskripsiRentang : []
    const deskripsiRentang: [string, string, string, string] = [
      potong(String(dr[0] ?? ''), 400),
      potong(String(dr[1] ?? ''), 400),
      potong(String(dr[2] ?? ''), 400),
      potong(String(dr[3] ?? ''), 400),
    ]
    out.push({
      id,
      nama,
      mapel: potong(String(o.mapel ?? ''), 80) || undefined,
      deskripsiRentang,
    })
    if (out.length >= 12) break
  }
  return out
}

/** Bangun rubrik dari daftarNilai legacy jika rubrik kosong. */
function rubrikDariLegacy(daftar: string[]): RubrikAspekStem[] {
  return daftar.slice(0, 10).map((nama, i) => ({
    id: `legacy_${i + 1}`,
    nama,
    deskripsiRentang: ['', '', '', ''] as [string, string, string, string],
  }))
}

function dariDocProyek(id: string, data: Record<string, unknown>): ProyekStem {
  const daftarNilai = normalisasiDaftarNilai(data.daftarNilai)
  let rubrik = normalisasiRubrik(data.rubrik)
  if (!rubrik.length && daftarNilai.length) {
    rubrik = rubrikDariLegacy(daftarNilai)
  }
  return {
    id,
    kelas: String(data.kelas ?? ''),
    tingkatan: String(data.tingkatan ?? ''),
    semester: String(data.semester ?? '1') as Semester,
    tahunAjaran: String(data.tahunAjaran ?? ''),
    judul: String(data.judul ?? ''),
    deskripsi: potong(String(data.deskripsi ?? ''), 2000) || undefined,
    mapelTerlibat: normalisasiMapelTerlibat(data.mapelTerlibat),
    dplId: Array.isArray(data.dplId) ? data.dplId.map((x) => String(x)).filter(Boolean) : [],
    subdimensiDpl: normalisasiSubdimensiDpl(data.subdimensiDpl),
    tanggalMulai: String(data.tanggalMulai ?? ''),
    tanggalSelesai: String(data.tanggalSelesai ?? ''),
    jumlahPertemuan: Number(data.jumlahPertemuan) || 0,
    scaffolding: normalisasiScaffolding(data.scaffolding),
    daftarNilai,
    rubrik,
  }
}

export async function getProyekStemByKelas(
  kelas: string,
  p: PeriodeScope,
): Promise<ProyekStem[]> {
  const s = await getDocs(
    query(
      collection(db, 'proyek_stem'),
      where('kelas', '==', kelas),
      where('semester', '==', p.semester),
      where('tahunAjaran', '==', p.tahunAjaran),
    ),
  )
  return s.docs
    .map((d) => dariDocProyek(d.id, d.data() as Record<string, unknown>))
    .sort((a, b) => (b.tanggalMulai || '').localeCompare(a.tanggalMulai || ''))
}

/**
 * Baca satu proyek by ID.
 * Fallback: bila getDoc ditolak rules (jarang) tapi kelas diketahui, query by kelas lalu cari id.
 */
export async function getProyekStemById(
  id: string,
  opts?: { kelas?: string; periode?: PeriodeScope },
): Promise<ProyekStem | null> {
  try {
    const d = await getDoc(doc(db, 'proyek_stem', id))
    if (d.exists()) return dariDocProyek(d.id, d.data() as Record<string, unknown>)
  } catch (e) {
    // Permission / network — coba lewat query kelas bila tersedia
    console.warn('getProyekStemById getDoc gagal, coba query kelas', e)
  }
  if (opts?.kelas && opts?.periode) {
    const list = await getProyekStemByKelas(opts.kelas, opts.periode)
    return list.find((p) => p.id === id) ?? null
  }
  if (opts?.kelas) {
    // Tanpa periode: scan semua proyek kelas (masih diizinkan rules selama wali kelas)
    const s = await getDocs(query(collection(db, 'proyek_stem'), where('kelas', '==', opts.kelas)))
    const found = s.docs.find((d) => d.id === id)
    return found ? dariDocProyek(found.id, found.data() as Record<string, unknown>) : null
  }
  return null
}

/**
 * Subdimensi yang diamati proyek untuk satu DPL.
 * Urutan: pilihan proyek → `Dpl.subdimensiTarget` (data lama) → `[]` (= seluruh subdimensi dimensi).
 */
export function subdimensiProyekUntukDpl(p: Pick<ProyekStem, 'subdimensiDpl'>, d: Dpl): string[] {
  const dariProyek = p.subdimensiDpl?.[d.id]
  if (dariProyek && dariProyek.length > 0) return dariProyek
  return d.subdimensiTarget.length > 0 ? d.subdimensiTarget : []
}

/**
 * Kalimat capaian satu DPL pada satu level (1–4) untuk proyek ini, dirangkai dari alur BSKAP
 * menurut subdimensi yang dipilih guru di proyek. Selalu dihitung ulang, tidak bergantung teks tersimpan.
 */
export function capaianDplProyek(
  p: Pick<ProyekStem, 'subdimensiDpl'>,
  d: Dpl,
  level: LevelDpl,
  maks = 1000,
): string {
  return capaianDimensiPadaLevel(d.nama, level, subdimensiProyekUntukDpl(p, d), maks)
}

export async function simpanProyekStem(input: {
  id?: string
  kelas: string
  semester: Semester
  tahunAjaran: string
  judul: string
  deskripsi?: string
  dplId: string[]
  /** `dplId → nama subdimensi`; setiap DPL terpilih wajib punya ≥ 1 subdimensi. */
  subdimensiDpl: Record<string, string[]>
  tanggalMulai: string
  tanggalSelesai: string
  jumlahPertemuan: number
  scaffolding?: string[]
  daftarNilai?: string[]
  rubrik?: RubrikAspekStem[]
}): Promise<string> {
  const dplId = [...new Set(input.dplId.map((x) => x.trim()).filter(Boolean))].slice(0, 4)
  if (dplId.length < 2 || dplId.length > 4) {
    throw new Error('Pilih 2–4 DPL yang diamati lewat proyek ini.')
  }
  const semuaSub = normalisasiSubdimensiDpl(input.subdimensiDpl)
  // Simpan hanya subdimensi untuk DPL yang terpilih (DPL yang dilepas tidak meninggalkan sisa).
  const subdimensiDpl: Record<string, string[]> = {}
  for (const id of dplId) {
    const sub = semuaSub[id]
    if (!sub || sub.length === 0) {
      throw new Error('Pilih minimal satu subdimensi untuk setiap DPL yang diamati.')
    }
    subdimensiDpl[id] = sub
  }
  const rubrik = normalisasiRubrik(input.rubrik)
  const data = {
    kelas: input.kelas,
    tingkatan: tingkatanDariKelas(input.kelas),
    semester: input.semester,
    tahunAjaran: input.tahunAjaran,
    judul: potong(input.judul, BATAS_STEM_JUDUL),
    deskripsi: potong(input.deskripsi ?? '', 2000),
    dplId,
    subdimensiDpl,
    tanggalMulai: input.tanggalMulai || '',
    tanggalSelesai: input.tanggalSelesai || '',
    jumlahPertemuan: Math.max(0, Math.floor(Number(input.jumlahPertemuan) || 0)),
    scaffolding: normalisasiScaffolding(input.scaffolding),
    daftarNilai: normalisasiDaftarNilai(input.daftarNilai),
    rubrik,
    updatedAt: serverTimestamp(),
  }
  if (input.id) {
    // mergeFields: `subdimensiDpl` (peta) diganti utuh, bukan digabung; `mapelTerlibat` lama tidak disentuh.
    await setDoc(doc(db, 'proyek_stem', input.id), data, { mergeFields: Object.keys(data) })
    return input.id
  }
  const ref = await addDoc(collection(db, 'proyek_stem'), {
    ...data,
    // rules create mensyaratkan field ini; proyek baru tidak terikat mapel.
    mapelTerlibat: [],
    createdAt: serverTimestamp(),
  })
  return ref.id
}

export async function hapusProyekStem(id: string): Promise<void> {
  await deleteDoc(doc(db, 'proyek_stem', id))
}

// ── Nilai DPL per siswa × proyek (koleksi `kokurikuler`) ─────────────────────

/** ID deterministik: proyek × siswa × DPL. */
export function idNilaiDpl(proyekStemId: string, siswaId: string, dplId: string): string {
  return `${proyekStemId}__${siswaId}__${dplId}`.replace(/[/\\]/g, '_')
}

/**
 * Map: siswaId → { dplId → { id, level, deskripsi } }
 */
export async function getNilaiDplByProyek(
  proyekStemId: string,
  kelas: string,
): Promise<Record<string, Record<string, { id: string; level: LevelDpl; deskripsi: string }>>> {
  const s = await getDocs(
    query(
      collection(db, 'kokurikuler'),
      where('proyekStemId', '==', proyekStemId),
      where('kelas', '==', kelas),
    ),
  )
  const map: Record<string, Record<string, { id: string; level: LevelDpl; deskripsi: string }>> = {}
  s.forEach((d) => {
    const data = d.data() as NilaiDplStem
    const sid = String(data.siswaId ?? '')
    const did = String(data.dplId ?? '')
    if (!sid || !did) return
    if (!map[sid]) map[sid] = {}
    const lvl = Number(data.level)
    map[sid][did] = {
      id: d.id,
      level: (lvl >= 1 && lvl <= 4 ? lvl : 1) as LevelDpl,
      deskripsi: String(data.deskripsi ?? ''),
    }
  })
  return map
}

export async function simpanNilaiDpl(input: {
  siswaId: string
  dplId: string
  kelas: string
  semester: Semester
  tahunAjaran: string
  proyekStemId: string
  level: LevelDpl
  deskripsi: string
}): Promise<void> {
  const id = idNilaiDpl(input.proyekStemId, input.siswaId, input.dplId)
  await setDoc(doc(db, 'kokurikuler', id), {
    siswaId: input.siswaId,
    dplId: input.dplId,
    kelas: input.kelas,
    tingkatan: tingkatanDariKelas(input.kelas),
    semester: input.semester,
    tahunAjaran: input.tahunAjaran,
    proyekStemId: input.proyekStemId,
    level: input.level,
    deskripsi: potong(input.deskripsi, BATAS_NILAI_DPL_DESKRIPSI),
    updatedAt: serverTimestamp(),
  })
}

// ── 7KAIH ────────────────────────────────────────────────────────────────────

export function idG7kaih(siswaId: string, tahunAjaran: string, semester: Semester): string {
  return `${siswaId}_${tahunAjaran}_${semester}`.replace(/[/\\]/g, '_')
}

function normalisasiLevel7kaih(raw: unknown): LevelDpl | null {
  if (raw === null || raw === undefined || raw === '') return null
  const n = Math.round(Number(raw))
  return n >= 1 && n <= 4 ? (n as LevelDpl) : null
}

function normalisasiKebiasaan(raw: unknown): Record<string, CatatanKebiasaan> {
  const out: Record<string, CatatanKebiasaan> = {}
  const src = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  for (const k of DAFTAR_KEBIASAAN_7KAIH) {
    const item = src[k.id]
    if (item && typeof item === 'object') {
      const o = item as Record<string, unknown>
      // catatan/dplId adalah data lama: dipertahankan bila ada, tidak pernah dibuat baru oleh UI.
      const catatan = potong(String(o.catatan ?? ''), BATAS_7KAIH_CATATAN)
      const dplId = String(o.dplId ?? '')
      out[k.id] = {
        level: normalisasiLevel7kaih(o.level),
        ...(catatan ? { catatan } : {}),
        ...(dplId ? { dplId } : {}),
      }
    } else {
      out[k.id] = { level: null }
    }
  }
  return out
}

export async function getG7kaihByKelas(
  kelas: string,
  p: PeriodeScope,
): Promise<Record<string, G7kaih>> {
  const s = await getDocs(
    query(
      collection(db, 'g7kaih'),
      where('kelas', '==', kelas),
      where('semester', '==', p.semester),
      where('tahunAjaran', '==', p.tahunAjaran),
    ),
  )
  const map: Record<string, G7kaih> = {}
  s.forEach((d) => {
    const data = d.data() as Record<string, unknown>
    const siswaId = String(data.siswaId ?? '')
    if (!siswaId) return
    map[siswaId] = {
      id: d.id,
      siswaId,
      kelas: String(data.kelas ?? ''),
      tingkatan: String(data.tingkatan ?? ''),
      semester: String(data.semester ?? p.semester) as Semester,
      tahunAjaran: String(data.tahunAjaran ?? p.tahunAjaran),
      kebiasaan: normalisasiKebiasaan(data.kebiasaan),
    }
  })
  return map
}

export async function simpanG7kaih(input: {
  siswaId: string
  kelas: string
  semester: Semester
  tahunAjaran: string
  kebiasaan: Record<string, CatatanKebiasaan>
}): Promise<void> {
  const id = idG7kaih(input.siswaId, input.tahunAjaran, input.semester)
  await setDoc(doc(db, 'g7kaih', id), {
    siswaId: input.siswaId,
    kelas: input.kelas,
    tingkatan: tingkatanDariKelas(input.kelas),
    semester: input.semester,
    tahunAjaran: input.tahunAjaran,
    kebiasaan: normalisasiKebiasaan(input.kebiasaan),
    updatedAt: serverTimestamp(),
  })
}

/** Simpan 7KAIH banyak siswa sekaligus (batch). Dipakai tabel isian: hanya baris yang berubah. */
export async function simpanG7kaihBanyak(input: {
  kelas: string
  semester: Semester
  tahunAjaran: string
  items: { siswaId: string; kebiasaan: Record<string, CatatanKebiasaan> }[]
}): Promise<void> {
  const tingkatan = tingkatanDariKelas(input.kelas)
  for (let i = 0; i < input.items.length; i += 400) {
    const batch = writeBatch(db)
    for (const it of input.items.slice(i, i + 400)) {
      batch.set(doc(db, 'g7kaih', idG7kaih(it.siswaId, input.tahunAjaran, input.semester)), {
        siswaId: it.siswaId,
        kelas: input.kelas,
        tingkatan,
        semester: input.semester,
        tahunAjaran: input.tahunAjaran,
        kebiasaan: normalisasiKebiasaan(it.kebiasaan),
        updatedAt: serverTimestamp(),
      })
    }
    await batch.commit()
  }
}


// ── Nilai proyek STEM (skor 0–100 per aspek rubrik) ─────────────────────────

function idNilaiProyek(proyekStemId: string, siswaId: string): string {
  return `${proyekStemId}_${siswaId}`
}

function dariDocNilaiProyek(id: string, data: Record<string, unknown>): NilaiProyekStem {
  const raw = data.nilai && typeof data.nilai === 'object' ? (data.nilai as Record<string, unknown>) : {}
  const nilai: Record<string, number | null> = {}
  for (const [k, v] of Object.entries(raw)) {
    if (v === null || v === undefined || v === '') {
      nilai[k] = null
    } else {
      const n = Math.round(Number(v))
      if (Number.isFinite(n)) nilai[k] = Math.max(0, Math.min(100, n))
    }
  }
  return {
    id,
    proyekStemId: String(data.proyekStemId ?? ''),
    siswaId: String(data.siswaId ?? ''),
    kelas: String(data.kelas ?? ''),
    tingkatan: String(data.tingkatan ?? ''),
    semester: String(data.semester ?? '1') as Semester,
    tahunAjaran: String(data.tahunAjaran ?? ''),
    nilai,
  }
}

export async function getNilaiProyekByProyek(
  proyekStemId: string,
  kelas?: string,
): Promise<NilaiProyekStem[]> {
  // Prefer filter kelas agar list lolos rules (waliKelasSendiri(resource.data.kelas)).
  // Query hanya by kelas (tanpa composite index), lalu saring proyekStemId di klien.
  if (kelas) {
    const s = await getDocs(
      query(collection(db, 'nilai_proyek_stem'), where('kelas', '==', kelas)),
    )
    return s.docs
      .map((d) => dariDocNilaiProyek(d.id, d.data() as Record<string, unknown>))
      .filter((n) => n.proyekStemId === proyekStemId)
  }
  const s = await getDocs(
    query(collection(db, 'nilai_proyek_stem'), where('proyekStemId', '==', proyekStemId)),
  )
  return s.docs.map((d) => dariDocNilaiProyek(d.id, d.data() as Record<string, unknown>))
}

/** Rapikan skor: kosong/NaN → null, selain itu bulatkan dan jepit ke 0–100. Dipakai semua jalur simpan skor proyek. */
function bersihkanSkorProyek(nilai: Record<string, number | null>): Record<string, number | null> {
  const bersih: Record<string, number | null> = {}
  for (const [k, v] of Object.entries(nilai)) {
    if (v === null || v === undefined || (typeof v === 'number' && Number.isNaN(v))) {
      bersih[k] = null
    } else {
      const n = Math.round(Number(v))
      if (Number.isFinite(n)) bersih[k] = Math.max(0, Math.min(100, n))
    }
  }
  return bersih
}

export async function simpanNilaiProyek(input: {
  proyekStemId: string
  siswaId: string
  kelas: string
  semester: Semester
  tahunAjaran: string
  nilai: Record<string, number | null>
}): Promise<void> {
  const id = idNilaiProyek(input.proyekStemId, input.siswaId)
  await setDoc(
    doc(db, 'nilai_proyek_stem', id),
    {
      proyekStemId: input.proyekStemId,
      siswaId: input.siswaId,
      kelas: input.kelas,
      tingkatan: tingkatanDariKelas(input.kelas),
      semester: input.semester,
      tahunAjaran: input.tahunAjaran,
      nilai: bersihkanSkorProyek(input.nilai),
      updatedAt: serverTimestamp(),
    },
    { merge: true },
  )
}

/** Satu siswa pada simpan massal: skor aspek + level DPL (opsional) yang ikut diperbarui. */
export interface ItemSimpanNilaiProyek {
  siswaId: string
  nilai: Record<string, number | null>
  dpl: { dplId: string; level: LevelDpl; deskripsi: string }[]
}

/** Batas operasi per batch Firestore adalah 500; sisakan ruang. */
const BATAS_OP_BATCH_STEM = 400

/**
 * Simpan skor proyek + level DPL banyak siswa sekaligus lewat `writeBatch`.
 * Satu permintaan jaringan per batch (biasanya satu untuk satu kelas) dan atomik per batch, menggantikan
 * puluhan `setDoc` berurutan yang rawan terputus di jaringan lambat (sebagian tersimpan, sebagian tidak).
 * Dokumen identik dengan `simpanNilaiProyek` + `simpanNilaiDpl` (ID deterministik, isi sama), jadi aman
 * diulang bila koneksi terputus. Tidak menyentuh koleksi lain.
 */
export async function simpanNilaiProyekBanyak(input: {
  proyekStemId: string
  kelas: string
  semester: Semester
  tahunAjaran: string
  items: ItemSimpanNilaiProyek[]
}): Promise<void> {
  const tingkatan = tingkatanDariKelas(input.kelas)
  let batch = writeBatch(db)
  let ops = 0
  const komit = async () => {
    if (ops === 0) return
    await batch.commit()
    batch = writeBatch(db)
    ops = 0
  }
  for (const it of input.items) {
    // Satu siswa (skor + semua DPL-nya) selalu di batch yang sama.
    if (ops + 1 + it.dpl.length > BATAS_OP_BATCH_STEM) await komit()
    batch.set(
      doc(db, 'nilai_proyek_stem', idNilaiProyek(input.proyekStemId, it.siswaId)),
      {
        proyekStemId: input.proyekStemId,
        siswaId: it.siswaId,
        kelas: input.kelas,
        tingkatan,
        semester: input.semester,
        tahunAjaran: input.tahunAjaran,
        nilai: bersihkanSkorProyek(it.nilai),
        updatedAt: serverTimestamp(),
      },
      { merge: true },
    )
    ops++
    for (const d of it.dpl) {
      batch.set(doc(db, 'kokurikuler', idNilaiDpl(input.proyekStemId, it.siswaId, d.dplId)), {
        siswaId: it.siswaId,
        dplId: d.dplId,
        kelas: input.kelas,
        tingkatan,
        semester: input.semester,
        tahunAjaran: input.tahunAjaran,
        proyekStemId: input.proyekStemId,
        level: d.level,
        deskripsi: potong(d.deskripsi, BATAS_NILAI_DPL_DESKRIPSI),
        updatedAt: serverTimestamp(),
      })
      ops++
    }
  }
  await komit()
}
