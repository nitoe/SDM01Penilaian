import { deleteField, doc, getDoc, setDoc } from 'firebase/firestore'
import { db } from './firebase'
import { listPengajuanWali } from './mutasi'
import {
  KUNCI_IDENTITAS_FORM,
  type IdentitasRapor,
} from './pelengkapRaporRumus'
import type { PengajuanMutasi } from '../types/mutasi'

/**
 * Lapisan Firestore Pelengkap Rapor. Biodata di koleksi `identitas_siswa` (ID = ID siswa; hanya admin dan
 * wali kelas siswa itu, lihat firestore.rules). Riwayat pindah dibaca dari `pengajuan_mutasi` yang disetujui
 * (wali kelas hanya bisa membaca pengajuan kelasnya; arsip `siswa_mutasi` hanya admin).
 */

export async function getIdentitasRapor(siswaId: string): Promise<IdentitasRapor> {
  const snap = await getDoc(doc(db, 'identitas_siswa', siswaId))
  return snap.exists() ? (snap.data() as IdentitasRapor) : {}
}

const KUNCI_ALAMAT_TERSTRUKTUR = ['rt', 'rw', 'kelurahan', 'kecamatan', 'kodePos'] as const

/**
 * Simpan biodata rapor. Hanya kunci yang dikenal form yang ditulis (merge), sehingga field lain
 * (hp, email, berat badan, dst. dari impor Dapodik) tidak tersentuh.
 * `alamatBaru` diisi HANYA bila teks alamat diubah: alamat jalan diganti teks lengkap itu dan rincian
 * RT/RW/kelurahan/kecamatan/kode pos dihapus agar tidak tercetak dua kali. `null` = alamat tidak disentuh.
 */
export async function simpanIdentitasRapor(
  siswaId: string,
  nilai: Partial<Record<(typeof KUNCI_IDENTITAS_FORM)[number], string>>,
  alamatBaru: string | null,
): Promise<void> {
  const data: Record<string, unknown> = {}
  for (const k of KUNCI_IDENTITAS_FORM) {
    if (k in nilai) data[k] = String(nilai[k] ?? '').trim()
  }
  if (alamatBaru !== null) {
    data.alamatSiswa = alamatBaru.trim()
    for (const k of KUNCI_ALAMAT_TERSTRUKTUR) data[k] = deleteField()
  }
  await setDoc(doc(db, 'identitas_siswa', siswaId), data, { merge: true })
}

/** Semua pengajuan mutasi DISETUJUI di kelas ini (kelas tujuan untuk masuk, kelas asal untuk keluar). */
export async function muatPengajuanDisetujui(kelas: string): Promise<PengajuanMutasi[]> {
  const semua = await listPengajuanWali({ uid: '', kelasWali: [kelas] })
  return semua.filter((p) => p.status === 'disetujui')
}
