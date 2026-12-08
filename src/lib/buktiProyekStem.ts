/**
 * Foto bukti karya siswa untuk penilaian AI Proyek STEM (koleksi `proyek_stem_bukti_foto`).
 * Satu dokumen per foto, ID `{proyekStemId}_{siswaId}_{slot}` (slot 1..MAKS_FOTO_BUKTI_STEM), data URL JPEG.
 * Ditulis wali kelas proyek; dibaca Cloud Function `nilaiProyekStemAi` lewat Admin SDK.
 * Tidak menyentuh nilai_proyek_stem / nilai_tp / SLM.
 */
import { collection, deleteDoc, doc, getDocs, query, serverTimestamp, setDoc, where } from 'firebase/firestore'
import { db } from './firebase'
import { BATAS_FOTO_BUKTI_KARAKTER, MAKS_FOTO_BUKTI_STEM, type FotoBuktiStem } from '../types/kokurikuler'

const KOLEKSI = 'proyek_stem_bukti_foto'

export const idFotoBukti = (proyekStemId: string, siswaId: string, slot: number | string) =>
  `${proyekStemId}_${siswaId}_${slot}`

/** Foto bukti satu siswa pada satu proyek, urut slot. Query wajib memuat kelas (rules). */
export async function getFotoBukti(proyekStemId: string, siswaId: string, kelas: string): Promise<FotoBuktiStem[]> {
  const snap = await getDocs(
    query(
      collection(db, KOLEKSI),
      where('kelas', '==', kelas),
      where('proyekStemId', '==', proyekStemId),
      where('siswaId', '==', siswaId),
    ),
  )
  return snap.docs
    .map((d) => ({ id: d.id, ...(d.data() as Omit<FotoBuktiStem, 'id'>) }))
    .filter((f) => typeof f.data === 'string')
    .sort((a, b) => Number(a.slot) - Number(b.slot))
}

/** Slot kosong terkecil (1..MAKS) atau null bila penuh. */
export function slotKosong(ada: FotoBuktiStem[]): number | null {
  const dipakai = new Set(ada.map((f) => Number(f.slot)))
  for (let s = 1; s <= MAKS_FOTO_BUKTI_STEM; s++) if (!dipakai.has(s)) return s
  return null
}

/**
 * Simpan satu foto ke slot KOSONG (dokumen baru; gunakan `slotKosong`). Mengganti foto = hapus lalu simpan:
 * rules update hanya mengizinkan perubahan `data`/`updatedAt`, sedangkan setDoc menulis ulang `createdAt`.
 */
export async function simpanFotoBukti(p: {
  proyekStemId: string
  siswaId: string
  kelas: string
  slot: number
  dataUrl: string
}): Promise<void> {
  if (p.slot < 1 || p.slot > MAKS_FOTO_BUKTI_STEM) throw new Error('Slot foto tidak valid.')
  if (p.dataUrl.length > BATAS_FOTO_BUKTI_KARAKTER) throw new Error('Foto terlalu besar setelah dikompres.')
  await setDoc(doc(db, KOLEKSI, idFotoBukti(p.proyekStemId, p.siswaId, p.slot)), {
    proyekStemId: p.proyekStemId,
    siswaId: p.siswaId,
    kelas: p.kelas,
    slot: String(p.slot),
    data: p.dataUrl,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  })
}

export async function hapusFotoBukti(proyekStemId: string, siswaId: string, slot: number | string): Promise<void> {
  await deleteDoc(doc(db, KOLEKSI, idFotoBukti(proyekStemId, siswaId, slot)))
}

function muatGambar(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      URL.revokeObjectURL(url)
      resolve(img)
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('Berkas bukan gambar yang dapat dibaca.'))
    }
    img.src = url
  })
}

/**
 * Kompres foto ke JPEG data URL ≤ BATAS_FOTO_BUKTI_KARAKTER. Sisi terpanjang 1600 px (tulisan kecil tetap
 * terbaca AI), kualitas diturunkan bertahap, lalu ukuran dikecilkan bila masih terlalu besar.
 */
export async function kompresFotoBukti(file: File): Promise<string> {
  if (!/^image\//i.test(file.type)) throw new Error('Pilih berkas gambar (JPG/PNG/HEIC dari kamera).')
  const img = await muatGambar(file)
  let sisi = 1600
  for (let putaran = 0; putaran < 5; putaran++) {
    const skala = Math.min(1, sisi / Math.max(img.naturalWidth, img.naturalHeight))
    const w = Math.max(1, Math.round(img.naturalWidth * skala))
    const h = Math.max(1, Math.round(img.naturalHeight * skala))
    const kanvas = document.createElement('canvas')
    kanvas.width = w
    kanvas.height = h
    const ctx = kanvas.getContext('2d')
    if (!ctx) throw new Error('Peramban tidak mendukung pemrosesan gambar.')
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, w, h)
    ctx.drawImage(img, 0, 0, w, h)
    for (const mutu of [0.82, 0.72, 0.62, 0.52]) {
      const url = kanvas.toDataURL('image/jpeg', mutu)
      if (url.length <= BATAS_FOTO_BUKTI_KARAKTER) return url
    }
    sisi = Math.round(sisi * 0.8)
  }
  throw new Error('Foto terlalu besar untuk dikompres. Coba foto lain.')
}
