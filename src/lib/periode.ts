import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  where,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore'
import { db } from './firebase'
import type { PeriodeAkademik, Semester } from '../types/periode'
import { buatIdPeriode } from '../types/periode'

const KOLEKSI = 'periode_akademik'

function kePeriode(id: string, data: Record<string, unknown>): PeriodeAkademik {
  return {
    id,
    tahunAjaran: String(data.tahunAjaran ?? ''),
    semester: data.semester === '2' ? '2' : '1',
    aktif: data.aktif !== false,
    label: typeof data.label === 'string' ? data.label : undefined,
    tglRaporKelas1sampai6Sem1:
      typeof data.tglRaporKelas1sampai6Sem1 === 'string'
        ? data.tglRaporKelas1sampai6Sem1
        : undefined,
    tglRaporKelas1sampai5Sem2:
      typeof data.tglRaporKelas1sampai5Sem2 === 'string'
        ? data.tglRaporKelas1sampai5Sem2
        : undefined,
    tglRaporKelas6Sem2:
      typeof data.tglRaporKelas6Sem2 === 'string' ? data.tglRaporKelas6Sem2 : undefined,
    tglRaporSts: typeof data.tglRaporSts === 'string' ? data.tglRaporSts : undefined,
    kotaRapor: typeof data.kotaRapor === 'string' ? data.kotaRapor : undefined,
    isDefault: data.isDefault === true,
    createdAt: data.createdAt,
    updatedAt: data.updatedAt,
  }
}

function urutkan(list: PeriodeAkademik[]): PeriodeAkademik[] {
  return [...list].sort((a, b) => {
    // Tahun ajaran desc (2026/2027 > 2025/2026)
    if (a.tahunAjaran !== b.tahunAjaran) return b.tahunAjaran.localeCompare(a.tahunAjaran)
    // Semester desc (2 > 1)
    return Number(b.semester) - Number(a.semester)
  })
}

/**
 * Semua periode (untuk admin).
 * Sort di klien — tidak butuh composite index Firestore.
 * Ini menghindari error "Gagal memuat daftar periode" saat indeks belum di-deploy.
 */

/**
 * Retry ringan untuk write Firestore yang gagal karena transport (QUIC / timeout).
 * Hanya untuk error jaringan; permission-denied langsung dilempar.
 */
async function withRetry<T>(fn: () => Promise<T>, label: string, max = 3): Promise<T> {
  let last: unknown
  for (let i = 0; i < max; i++) {
    try {
      return await fn()
    } catch (err) {
      last = err
      const msg = err instanceof Error ? err.message : String(err)
      const code =
        err && typeof err === 'object' && 'code' in err
          ? String((err as { code?: string }).code)
          : ''
      const isNet =
        /timeout|network|QUIC|UNAVAILABLE|deadline|offline|failed to get document/i.test(
          msg + ' ' + code,
        ) ||
        code === 'unavailable' ||
        code === 'deadline-exceeded'
      if (!isNet || i === max - 1) throw err
      // backoff: 400ms, 900ms, …
      await new Promise((r) => setTimeout(r, 400 * (i + 1) * (i + 1)))
      console.warn(`[periode] retry ${i + 1}/${max} setelah gagal ${label}:`, msg)
    }
  }
  throw last
}

/**
 * Sinkronkan config/akademik agar kode legacy (yang masih baca semesterAktif/tahunAjaran)
 * selalu cocok dengan periode default.
 * Hanya field konteks periode yang diubah — identitas sekolah tidak disentuh.
 * Tanggal rapor ditulis ulang (termasuk null) agar perubahan / pengosongan titi mangsa ikut.
 */
async function sinkronConfigDariPeriode(p: {
  tahunAjaran: string
  semester: Semester
  kotaRapor?: string | null
  tglRaporKelas1sampai6Sem1?: string | null
  tglRaporKelas1sampai5Sem2?: string | null
  tglRaporKelas6Sem2?: string | null
}): Promise<void> {
  const data: Record<string, unknown> = {
    tahunAjaran: p.tahunAjaran.trim(),
    semesterAktif: p.semester,
    updatedAt: serverTimestamp(),
  }
  if (p.kotaRapor != null) {
    data.kotaRapor = typeof p.kotaRapor === 'string' && p.kotaRapor.trim() ? p.kotaRapor.trim() : null
  }
  // Field legacy tanggal rapor (masih dibaca beberapa path lama)
  if (p.semester === '1') {
    const t = typeof p.tglRaporKelas1sampai6Sem1 === 'string' ? p.tglRaporKelas1sampai6Sem1.trim() : ''
    data.tglRapor = t || null
  }
  if (p.semester === '2') {
    const t15 =
      typeof p.tglRaporKelas1sampai5Sem2 === 'string' ? p.tglRaporKelas1sampai5Sem2.trim() : ''
    const t6 = typeof p.tglRaporKelas6Sem2 === 'string' ? p.tglRaporKelas6Sem2.trim() : ''
    data.tglRapor1sampai5 = t15 || null
    data.tglRapor = t6 || null
  }
  await withRetry(
    () => setDoc(doc(db, 'config', 'akademik'), data, { merge: true }),
    'sinkron config/akademik',
  )
}

export async function listSemuaPeriode(): Promise<PeriodeAkademik[]> {
  const snap = await getDocs(collection(db, KOLEKSI))
  const list = snap.docs.map((d) => kePeriode(d.id, d.data() as Record<string, unknown>))
  return urutkan(list)
}

/**
 * Periode aktif saja.
 * Query where aktif==true agar bisa dibaca di halaman login (sebelum auth)
 * sesuai rules: read diizinkan bila resource.data.aktif == true.
 */
export async function listPeriodeAktif(): Promise<PeriodeAkademik[]> {
  const snap = await getDocs(query(collection(db, KOLEKSI), where('aktif', '==', true)))
  const list = snap.docs.map((d) => kePeriode(d.id, d.data() as Record<string, unknown>))
  return urutkan(list)
}

export async function getPeriode(id: string): Promise<PeriodeAkademik | null> {
  const snap = await getDoc(doc(db, KOLEKSI, id))
  return snap.exists() ? kePeriode(snap.id, snap.data() as Record<string, unknown>) : null
}

export interface SimpanPeriodeInput {
  tahunAjaran: string
  semester: Semester
  aktif?: boolean
  label?: string
  tglRaporKelas1sampai6Sem1?: string
  tglRaporKelas1sampai5Sem2?: string
  tglRaporKelas6Sem2?: string
  tglRaporSts?: string
  kotaRapor?: string
  isDefault?: boolean
}

/**
 * Buat atau perbarui. ID dihitung dari tahun+semester.
 *
 * Urutan aman terhadap gagal jaringan:
 * 1) tulis dokumen periode (utama) — jika ini gagal, seluruh operasi gagal
 * 2) jika isDefault: matikan default lain (hanya jika perlu) + sinkron config
 *    Kegagalan langkah 2 tidak menghapus hasil langkah 1; error menjelaskan
 *    bahwa periode sudah tersimpan dan minta coba «Jadikan default» / simpan ulang.
 */
export async function simpanPeriode(input: SimpanPeriodeInput): Promise<string> {
  const id = buatIdPeriode(input.tahunAjaran, input.semester)
  const ref = doc(db, KOLEKSI, id)
  const existing = await withRetry(() => getDoc(ref), 'baca periode')
  const sudahDefault = existing.exists() && existing.data()?.isDefault === true

  const data: Record<string, unknown> = {
    tahunAjaran: input.tahunAjaran.trim(),
    semester: input.semester,
    aktif: input.aktif !== false,
    label: input.label?.trim() || null,
    // Hanya field tanggal yang relevan disimpan; field semester lain di-null
    // agar dokumen satu-semester tidak membawa sisa data semester lawan.
    tglRaporKelas1sampai6Sem1: input.tglRaporKelas1sampai6Sem1?.trim() || null,
    tglRaporKelas1sampai5Sem2: input.tglRaporKelas1sampai5Sem2?.trim() || null,
    tglRaporKelas6Sem2: input.tglRaporKelas6Sem2?.trim() || null,
    tglRaporSts: input.tglRaporSts?.trim() || null,
    kotaRapor: input.kotaRapor?.trim() || null,
    isDefault: input.isDefault === true,
    updatedAt: serverTimestamp(),
  }
  if (!existing.exists()) {
    data.createdAt = serverTimestamp()
  }

  await withRetry(() => setDoc(ref, data, { merge: true }), 'tulis periode')

  if (input.isDefault) {
    try {
      // Skip batch clear bila dokumen ini sudah default — mengurangi write & risiko timeout
      if (!sudahDefault) {
        const semua = await listSemuaPeriode()
        const batch = writeBatch(db)
        let n = 0
        for (const p of semua) {
          if (p.id !== id && p.isDefault) {
            batch.update(doc(db, KOLEKSI, p.id), {
              isDefault: false,
              updatedAt: serverTimestamp(),
            })
            n++
          }
        }
        if (n) await withRetry(() => batch.commit(), 'matikan default lain')
      }
      // Selalu sinkron config agar titi mangsa / kota rapor ikut terbarui di path legacy
      await sinkronConfigDariPeriode({
        tahunAjaran: input.tahunAjaran,
        semester: input.semester,
        kotaRapor: input.kotaRapor ?? null,
        tglRaporKelas1sampai6Sem1: input.tglRaporKelas1sampai6Sem1 ?? null,
        tglRaporKelas1sampai5Sem2: input.tglRaporKelas1sampai5Sem2 ?? null,
        tglRaporKelas6Sem2: input.tglRaporKelas6Sem2 ?? null,
      })
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err)
      console.warn('[periode] periode tersimpan, sinkron default/config gagal:', detail)
      throw new Error(
        `Periode dan tanggal rapor sudah tersimpan, tetapi sinkronisasi config gagal: ${detail}. ` +
          'Muat ulang halaman lalu coba Simpan lagi, atau tekan «Jadikan default» pada baris periode. ' +
          'Jika pesan berisi timeout/QUIC, periksa koneksi internet lalu coba sekali lagi.',
      )
    }
  }
  return id
}

export async function toggleAktifPeriode(id: string, aktif: boolean): Promise<void> {
  await withRetry(
    () => updateDoc(doc(db, KOLEKSI, id), { aktif, updatedAt: serverTimestamp() }),
    'toggle aktif',
  )
}

export async function setDefaultPeriode(id: string): Promise<void> {
  const semua = await listSemuaPeriode()
  const target = semua.find((p) => p.id === id)
  if (!target) throw new Error(`Periode ${id} tidak ditemukan.`)

  const batch = writeBatch(db)
  for (const p of semua) {
    batch.update(doc(db, KOLEKSI, p.id), {
      isDefault: p.id === id,
      // Default otomatis juga diaktifkan agar bisa dipilih guru
      ...(p.id === id ? { aktif: true } : {}),
      updatedAt: serverTimestamp(),
    })
  }
  await withRetry(() => batch.commit(), 'set default batch')

  // Sinkron config/akademik → kode legacy tetap konsisten
  await sinkronConfigDariPeriode({
    tahunAjaran: target.tahunAjaran,
    semester: target.semester,
    kotaRapor: target.kotaRapor ?? null,
    tglRaporKelas1sampai6Sem1: target.tglRaporKelas1sampai6Sem1 ?? null,
    tglRaporKelas1sampai5Sem2: target.tglRaporKelas1sampai5Sem2 ?? null,
    tglRaporKelas6Sem2: target.tglRaporKelas6Sem2 ?? null,
  })
}

export async function hapusPeriode(id: string): Promise<void> {
  const target = await getPeriode(id)
  await withRetry(() => deleteDoc(doc(db, KOLEKSI, id)), 'hapus periode')

  // Jika yang dihapus adalah default, pilih pengganti (aktif terbaru) lalu sinkron config
  if (target?.isDefault) {
    const sisa = await listSemuaPeriode()
    const pengganti = sisa.find((p) => p.aktif) ?? sisa[0]
    if (pengganti) {
      await setDefaultPeriode(pengganti.id)
    }
  }
}
