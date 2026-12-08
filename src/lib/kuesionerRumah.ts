/**
 * Lapisan data kuesioner «Kegiatan Anak di Rumah» sisi wali kelas (ANTIREGRESI §Kuesioner.Rumah).
 * Orang tua menulis lewat portal-orangtua; di app ini wali kelas membuka/menutup jendela,
 * membaca isian + foto, menandai ditinjau, dan menghapus foto setelah rapor semester selesai.
 */
import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore'
import { deleteObject, getDownloadURL, ref } from 'firebase/storage'
import { auth, db, storage } from './firebase'
import {
  awalanFotoRumah,
  bersihkanJawaban,
  idGerbangRumah,
  idKuesionerRumah,
  kebiasaanDariPathFoto,
  pathFotoSah,
  slugTa,
  type PeriodeRumah,
} from './kuesionerRumahRumus.ts'
import type { GerbangKuesionerRumah, KuesionerRumah } from '../types/kuesionerRumah.ts'
import { BATAS_FOTO_RUMAH } from '../types/kuesionerRumah.ts'

function ms(v: unknown): number | null {
  const t = v as { toMillis?: () => number } | null | undefined
  return t && typeof t.toMillis === 'function' ? t.toMillis() : null
}

function dariDoc(id: string, d: Record<string, unknown>, p: PeriodeRumah): KuesionerRumah {
  const siswaId = String(d.siswaId ?? '')
  const kelas = String(d.kelas ?? '')
  const fotoMentah = Array.isArray(d.foto) ? d.foto : []
  return {
    id,
    siswaId,
    kelas,
    tahunAjaran: String(d.tahunAjaran ?? p.tahunAjaran),
    semester: (String(d.semester ?? p.semester) === '2' ? '2' : '1') as '1' | '2',
    jawaban: bersihkanJawaban(d.jawaban),
    foto: fotoMentah.filter((x) => pathFotoSah(x, kelas, siswaId, p)).slice(0, BATAS_FOTO_RUMAH) as string[],
    cerita: String(d.cerita ?? '').slice(0, 500),
    versiBank: Number.isInteger(d.versiBank) ? (d.versiBank as number) : 0,
    dikirimAt: ms(d.dikirimAt),
    ditinjauAt: ms(d.ditinjauAt),
    ditinjauOleh: String(d.ditinjauOleh ?? ''),
    fotoDihapusAt: ms(d.fotoDihapusAt),
  }
}

export async function getGerbangRumah(kelas: string, p: PeriodeRumah): Promise<GerbangKuesionerRumah> {
  const id = idGerbangRumah(kelas, p)
  const s = await getDoc(doc(db, 'kuesioner_rumah_gerbang', id))
  const d = s.exists() ? (s.data() as Record<string, unknown>) : null
  return { id, kelas, tahunAjaran: p.tahunAjaran, semester: p.semester, buka: d?.buka === true }
}

export async function setGerbangRumah(kelas: string, p: PeriodeRumah, buka: boolean): Promise<void> {
  await setDoc(doc(db, 'kuesioner_rumah_gerbang', idGerbangRumah(kelas, p)), {
    kelas,
    tahunAjaran: p.tahunAjaran,
    semester: p.semester,
    buka,
    // Tidak menyimpan uid staf: dokumen gerbang dibaca publik oleh portal (ANTIREGRESI §Kuesioner.Rumah).
    updatedAt: serverTimestamp(),
  })
}

/** Semua isian satu kelas pada satu periode, dikunci per siswaId. */
export async function getKuesionerRumahByKelas(
  kelas: string,
  p: PeriodeRumah,
): Promise<Record<string, KuesionerRumah>> {
  const s = await getDocs(
    query(
      collection(db, 'kuesioner_rumah'),
      where('kelas', '==', kelas),
      where('tahunAjaran', '==', p.tahunAjaran),
      where('semester', '==', p.semester),
    ),
  )
  const map: Record<string, KuesionerRumah> = {}
  s.forEach((d) => {
    const data = d.data() as Record<string, unknown>
    const siswaId = String(data.siswaId ?? '')
    if (siswaId) map[siswaId] = dariDoc(d.id, data, p)
  })
  return map
}

export async function urlFotoRumah(path: string): Promise<string> {
  return getDownloadURL(ref(storage, path))
}

/** Tandai isian sudah ditinjau wali kelas (tidak mengubah jawaban). */
export async function tandaiDitinjau(idDokumen: string): Promise<void> {
  await updateDoc(doc(db, 'kuesioner_rumah', idDokumen), {
    ditinjauAt: serverTimestamp(),
    ditinjauOleh: auth.currentUser?.uid ?? '',
    updatedAt: serverTimestamp(),
  })
}

/**
 * Hapus semua foto kelas pada periode ini (dipakai setelah rapor semester selesai) lalu
 * kosongkan daftar foto di dokumennya. Hanya path yang lolos pathFotoSah yang disentuh.
 * Berkas yang sudah tidak ada dianggap berhasil. Mengembalikan jumlah berkas terhapus dan galat.
 */
export async function hapusFotoPeriode(
  kelas: string,
  p: PeriodeRumah,
  data: Record<string, KuesionerRumah>,
): Promise<{ terhapus: number; galat: number }> {
  let terhapus = 0
  let galat = 0
  for (const k of Object.values(data)) {
    if (k.foto.length === 0) continue
    let semuaBeres = true
    for (const path of k.foto) {
      if (!pathFotoSah(path, kelas, k.siswaId, p)) continue
      try {
        await deleteObject(ref(storage, path))
        terhapus++
      } catch (e) {
        if ((e as { code?: string }).code === 'storage/object-not-found') {
          terhapus++
        } else {
          console.error(e)
          galat++
          semuaBeres = false
        }
      }
    }
    if (semuaBeres) {
      await updateDoc(doc(db, 'kuesioner_rumah', k.id), {
        foto: [],
        fotoDihapusAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    }
  }
  return { terhapus, galat }
}

// Fungsi path/ID murni berada di kuesionerRumahRumus.ts (agar bisa diuji tanpa Firebase); diekspor ulang di sini.
export { awalanFotoRumah, idGerbangRumah, idKuesionerRumah, kebiasaanDariPathFoto, pathFotoSah, slugTa }
export type { PeriodeRumah }
