/**
 * Publikasikan 10 besar peringkat Leger Rapor ke portal orang tua.
 *
 * Snapshot ditulis di penilaian (rumus = Leger tab Rapor). Portal hanya membaca
 * dokumen ini — tidak menghitung ulang (hindari mismatch STS/TKA).
 *
 * Koleksi:
 * - rapor_peringkat_publikasi/{kelas}_{tahun}_{sem} — gerbang published
 * - rapor_peringkat_ortu/{kelas}_{tahun}_{sem} — snapshot ranking (top padat ≤10)
 */
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore'
import { auth, db } from './firebase'
import {
  muatPeringkatRaporKelas,
  potongTopPeringkat,
  type BarisPeringkatRapor,
  type HasilPeringkatRaporKelas,
} from './legerPeringkat'
import type { Semester } from '../types/akademik'

export interface RaporPeringkatPublikasi {
  id: string
  kelas: string
  tahunAjaran: string
  semester: '1' | '2'
  published: boolean
  publishedAt: Date | null
  publishedBy: string | null
  publishedByNama: string
  revokedAt?: Date | null
  revokedBy?: string | null
  /** Jumlah baris di snapshot top (bisa >10 bila seri di rank 10). */
  nTop?: number
  nSiswaBerNilai?: number
  nMapelLengkap?: number
}

export interface SnapshotBarisOrtu {
  ranking: number
  siswaId: string
  nama: string
  rata: number
  total: number | null
  nTerisi: number
  /** Nilai mapel dibulatkan untuk tampilan; null = belum ada. */
  nilaiMapel: (number | null)[]
}

export interface SnapshotPeringkatOrtu {
  kelas: string
  tahunAjaran: string
  semester: '1' | '2'
  published: boolean
  labelsMapel: string[]
  namaMapel: string[]
  nMapelLengkap: number
  nSiswa: number
  nSiswaBerNilai: number
  /** Aturan ranking (portal boleh menampilkan teks ini). */
  aturan: string
  top: SnapshotBarisOrtu[]
  publishedAt?: unknown
  publishedByNama?: string
  updatedAt?: unknown
}

function uid(): string {
  const u = auth.currentUser
  if (!u) throw new Error('Belum login.')
  return u.uid
}

/** ID stabil, selaras portal (slash tahun ajaran → '-'). */
export function idRaporPeringkatPublikasi(
  kelas: string,
  tahunAjaran: string,
  semester: string,
): string {
  return `${kelas}_${tahunAjaran}_${semester}`.replace(/\//g, '-')
}

function toDate(v: unknown): Date | null {
  if (!v) return null
  if (v instanceof Date) return v
  if (
    typeof v === 'object' &&
    v !== null &&
    'toDate' in v &&
    typeof (v as { toDate: () => Date }).toDate === 'function'
  ) {
    try {
      return (v as { toDate: () => Date }).toDate()
    } catch {
      return null
    }
  }
  if (typeof v === 'string' || typeof v === 'number') {
    const d = new Date(v)
    return Number.isNaN(d.getTime()) ? null : d
  }
  return null
}

export async function getRaporPeringkatPublikasi(
  kelas: string,
  tahunAjaran: string,
  semester: string,
): Promise<RaporPeringkatPublikasi | null> {
  const id = idRaporPeringkatPublikasi(kelas, tahunAjaran, semester)
  const snap = await getDoc(doc(db, 'rapor_peringkat_publikasi', id))
  if (!snap.exists()) return null
  const d = snap.data()
  return {
    id,
    kelas: String(d.kelas ?? kelas),
    tahunAjaran: String(d.tahunAjaran ?? tahunAjaran),
    semester: d.semester === '2' ? '2' : '1',
    published: d.published === true,
    publishedAt: toDate(d.publishedAt),
    publishedBy: d.publishedBy ? String(d.publishedBy) : null,
    publishedByNama: String(d.publishedByNama ?? ''),
    revokedAt: toDate(d.revokedAt),
    revokedBy: d.revokedBy ? String(d.revokedBy) : null,
    nTop: typeof d.nTop === 'number' ? d.nTop : undefined,
    nSiswaBerNilai: typeof d.nSiswaBerNilai === 'number' ? d.nSiswaBerNilai : undefined,
    nMapelLengkap: typeof d.nMapelLengkap === 'number' ? d.nMapelLengkap : undefined,
  }
}

export async function getSnapshotPeringkatOrtu(
  kelas: string,
  tahunAjaran: string,
  semester: string,
): Promise<SnapshotPeringkatOrtu | null> {
  const id = idRaporPeringkatPublikasi(kelas, tahunAjaran, semester)
  const snap = await getDoc(doc(db, 'rapor_peringkat_ortu', id))
  if (!snap.exists()) return null
  return snap.data() as SnapshotPeringkatOrtu
}

const ATURAN_TEKS =
  'Peringkat dari rata-rata nilai akhir rapor (Leger tab Rapor), bukan nilai SAS murni. ' +
  'Semua siswa yang sudah punya minimal satu nilai mapel ikut diperingkat. ' +
  'Rata-rata sama = peringkat sama (padat). Penanda (n/m) = jumlah mapel terisi.'

function barisKeSnapshot(b: BarisPeringkatRapor): SnapshotBarisOrtu {
  return {
    ranking: b.peringkat as number,
    siswaId: b.siswaId,
    nama: b.nama,
    rata: b.rata as number,
    total: b.total,
    nTerisi: b.nTerisi,
    nilaiMapel: b.nilaiPerMapel.map((n) =>
      n == null || !Number.isFinite(n) ? null : Math.round(n),
    ),
  }
}

function hasilKePayload(
  hasil: HasilPeringkatRaporKelas,
  namaPublisher: string,
  published: boolean,
): SnapshotPeringkatOrtu {
  const top = potongTopPeringkat(hasil, 10).map(barisKeSnapshot)
  return {
    kelas: hasil.kelas,
    tahunAjaran: hasil.tahunAjaran,
    semester: hasil.semester,
    published,
    labelsMapel: hasil.labelsMapel,
    namaMapel: hasil.namaMapel,
    nMapelLengkap: hasil.nMapelLengkap,
    nSiswa: hasil.nSiswa,
    nSiswaBerNilai: hasil.nSiswaBerNilai,
    aturan: ATURAN_TEKS,
    top,
    publishedByNama: namaPublisher.trim() || 'Guru',
  }
}

/**
 * Hitung Leger Rapor kelas → tulis snapshot top ≤10 + gerbang published.
 */
export async function publikasikanPeringkatRapor(opts: {
  kelas: string
  tahunAjaran: string
  semester: Semester
  role: string
  namaPublisher: string
}): Promise<{ nTop: number; nSiswaBerNilai: number; nMapelLengkap: number }> {
  const hasil = await muatPeringkatRaporKelas({
    kelas: opts.kelas,
    tahunAjaran: opts.tahunAjaran,
    semester: opts.semester,
    role: opts.role,
  })
  if (hasil.nSiswaBerNilai === 0) {
    throw new Error(
      'Belum ada nilai akhir rapor untuk kelas ini. Isi SLM/STS/SAS dulu, lalu buka Leger tab Rapor untuk memeriksa.',
    )
  }

  const payload = hasilKePayload(hasil, opts.namaPublisher, true)
  const id = idRaporPeringkatPublikasi(opts.kelas, opts.tahunAjaran, opts.semester)

  await setDoc(doc(db, 'rapor_peringkat_ortu', id), {
    ...payload,
    publishedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  })

  await setDoc(
    doc(db, 'rapor_peringkat_publikasi', id),
    {
      kelas: opts.kelas,
      tahunAjaran: opts.tahunAjaran,
      semester: opts.semester,
      published: true,
      publishedAt: serverTimestamp(),
      publishedBy: uid(),
      publishedByNama: opts.namaPublisher.trim() || 'Guru',
      revokedAt: null,
      revokedBy: null,
      nTop: payload.top.length,
      nSiswaBerNilai: hasil.nSiswaBerNilai,
      nMapelLengkap: hasil.nMapelLengkap,
      updatedAt: serverTimestamp(),
    },
    { merge: true },
  )

  return {
    nTop: payload.top.length,
    nSiswaBerNilai: hasil.nSiswaBerNilai,
    nMapelLengkap: hasil.nMapelLengkap,
  }
}

/** Sembunyikan ranking di portal (snapshot tetap ada, published=false). */
export async function batalkanPublikasiPeringkatRapor(
  kelas: string,
  tahunAjaran: string,
  semester: Semester,
): Promise<void> {
  const id = idRaporPeringkatPublikasi(kelas, tahunAjaran, semester)
  const prev = await getDoc(doc(db, 'rapor_peringkat_ortu', id))
  if (prev.exists()) {
    await setDoc(
      doc(db, 'rapor_peringkat_ortu', id),
      { published: false, updatedAt: serverTimestamp() },
      { merge: true },
    )
  }
  await setDoc(
    doc(db, 'rapor_peringkat_publikasi', id),
    {
      kelas,
      tahunAjaran,
      semester,
      published: false,
      revokedAt: serverTimestamp(),
      revokedBy: uid(),
      updatedAt: serverTimestamp(),
    },
    { merge: true },
  )
}

/** Pratinjau ranking tanpa menulis (untuk UI sebelum publish). */
export async function pratinjauPeringkatRapor(opts: {
  kelas: string
  tahunAjaran: string
  semester: Semester
  role: string
}): Promise<HasilPeringkatRaporKelas> {
  return muatPeringkatRaporKelas(opts)
}
