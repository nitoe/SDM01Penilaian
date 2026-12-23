/**
 * Publikasi CAPAIAN Rapor Semester ke portal orang tua — TANPA lembar rapor lengkap.
 *
 * Sumber: sama dengan Leger tab Rapor / cetak rapor semester (`muatDataRaporSasKelas` →
 * `hitungSasMapel` / nilai akhir rapor). BUKAN capaian STS dan BUKAN nilai SAS murni.
 *
 * Koleksi:
 * - rapor_capaian_publikasi/{kelas}_{tahun}_{sem} — gerbang published
 * - rapor_capaian_ortu/{siswaId}_{tahun}_{sem} — snapshot per siswa (hanya nilai + kalimat capaian)
 */
import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
} from 'firebase/firestore'
import { auth, db } from './firebase'
import { kalimatCapaian } from './asesmenRumus'
import { muatDataRaporSasKelas } from './raporSas'
import { cariWaliKelasLengkap } from './penandatangan'
import type { AppUser } from '../types/user'
import type { DataRaporSts } from './raporHtml'
import type { Semester } from '../types/akademik'

export interface RaporCapaianPublikasi {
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
  snapshotIds?: string[]
  nSiswa?: number
}

function uid(): string {
  const u = auth.currentUser
  if (!u) throw new Error('Belum login.')
  return u.uid
}

function teks(v: unknown): string {
  return String(v ?? '').trim()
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

export function idRaporCapaianPublikasi(
  kelas: string,
  tahunAjaran: string,
  semester: string,
): string {
  return `${kelas}_${tahunAjaran}_${semester}`.replace(/\//g, '-')
}

export function idRaporCapaianOrtu(
  siswaId: string,
  tahunAjaran: string,
  semester: string,
): string {
  return `${siswaId}_${tahunAjaran}_${semester}`.replace(/\//g, '-')
}

/** Baris mapel untuk portal: nilai akhir rapor + kalimat capaian final. */
function barisCapaianOrtu(d: DataRaporSts) {
  return d.daftarNilai.map((item) => ({
    mapel: item.labelMapel,
    mapelKode: item.mapel,
    muatan: item.muatan,
    urutan: item.urutan ?? 0,
    nilaiAkhir: item.nilaiAkhir,
    capaian: kalimatCapaian(
      item.capaianTerbaik,
      item.capaianPerluBimbingan,
      item.levelIndexTerbaik,
      item.levelIndexTerendah,
    ),
  }))
}

export async function getRaporCapaianPublikasi(
  kelas: string,
  tahunAjaran: string,
  semester: string,
): Promise<RaporCapaianPublikasi | null> {
  const id = idRaporCapaianPublikasi(kelas, tahunAjaran, semester)
  const snap = await getDoc(doc(db, 'rapor_capaian_publikasi', id))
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
    snapshotIds: Array.isArray(d.snapshotIds) ? d.snapshotIds.map(String) : undefined,
    nSiswa: typeof d.nSiswa === 'number' ? d.nSiswa : undefined,
  }
}

async function tulisSnapshotCapaian(opts: {
  kelas: string
  tahunAjaran: string
  semester: Semester
  profil: AppUser
  published: boolean
}): Promise<string[]> {
  const wali = await cariWaliKelasLengkap(opts.kelas, opts.profil)
  const daftar = await muatDataRaporSasKelas({
    kelas: opts.kelas,
    waliNama: wali.nama,
    role: opts.profil.role,
    waliNbm: wali.nbm,
    semester: opts.semester,
    tahunAjaran: opts.tahunAjaran,
  })

  const ids: string[] = []
  for (let i = 0; i < daftar.length; i += 400) {
    const batch = writeBatch(db)
    for (const d of daftar.slice(i, i + 400)) {
      const id = idRaporCapaianOrtu(d.siswa.id, opts.tahunAjaran, opts.semester)
      ids.push(id)
      batch.set(doc(db, 'rapor_capaian_ortu', id), {
        siswaId: d.siswa.id,
        nama: teks(d.siswa.nama),
        nisn: teks(d.siswa.nisn || d.siswa.nipd),
        kelas: d.kelas,
        semester: d.semester,
        tahunAjaran: d.tahunAjaran,
        /** Penanda jenis: capaian rapor semester (bukan STS). */
        jenis: 'rapor_semester',
        baris: barisCapaianOrtu(d),
        published: opts.published,
        updatedAt: serverTimestamp(),
      })
    }
    await batch.commit()
  }
  return ids
}

async function tandaiSnapshot(ids: string[], published: boolean): Promise<void> {
  const unik = [...new Set(ids.filter(Boolean))]
  for (let i = 0; i < unik.length; i += 400) {
    const batch = writeBatch(db)
    for (const id of unik.slice(i, i + 400)) {
      batch.set(
        doc(db, 'rapor_capaian_ortu', id),
        { published, updatedAt: serverTimestamp() },
        { merge: true },
      )
    }
    await batch.commit()
  }
}

/**
 * Hitung capaian dari nilai akhir rapor (Leger Rapor) → snapshot per siswa → gerbang published.
 * Tidak menulis lembar rapor semester / absensi / ekskul / TTD.
 */
export async function publikasikanCapaianRapor(opts: {
  kelas: string
  tahunAjaran: string
  semester: Semester
  profil: AppUser
  namaPublisher: string
}): Promise<{ nSiswa: number }> {
  const ids = await tulisSnapshotCapaian({
    kelas: opts.kelas,
    tahunAjaran: opts.tahunAjaran,
    semester: opts.semester,
    profil: opts.profil,
    published: true,
  })
  if (!ids.length) {
    throw new Error(
      'Belum ada data capaian rapor untuk kelas ini. Pastikan nilai SLM/STS/SAS dan Leger tab Rapor sudah terisi.',
    )
  }

  const id = idRaporCapaianPublikasi(opts.kelas, opts.tahunAjaran, opts.semester)
  await setDoc(
    doc(db, 'rapor_capaian_publikasi', id),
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
      snapshotIds: ids,
      nSiswa: ids.length,
      updatedAt: serverTimestamp(),
    },
    { merge: true },
  )
  return { nSiswa: ids.length }
}

export async function batalkanPublikasiCapaianRapor(
  kelas: string,
  tahunAjaran: string,
  semester: Semester,
): Promise<void> {
  const id = idRaporCapaianPublikasi(kelas, tahunAjaran, semester)
  const prev = await getRaporCapaianPublikasi(kelas, tahunAjaran, semester)
  const ids = prev?.snapshotIds ?? []
  if (ids.length) {
    await tandaiSnapshot(ids, false)
  } else {
    // Fallback: query by kelas + periode
    const q = query(
      collection(db, 'rapor_capaian_ortu'),
      where('kelas', '==', kelas),
      where('tahunAjaran', '==', tahunAjaran),
      where('semester', '==', semester),
    )
    const snap = await getDocs(q)
    await tandaiSnapshot(
      snap.docs.map((d) => d.id),
      false,
    )
  }
  await setDoc(
    doc(db, 'rapor_capaian_publikasi', id),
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
