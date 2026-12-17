import type { Mapel } from '../types/akademik'

const SEMUA = ['1', '2', '3', '4', '5', '6']

/**
 * Nama resmi mapel akademik (kunci data / penugasan / Firestore).
 * - Urutan di sini = urutan cetak rapor A.1 Muatan Wajib (Al-Islam pertama).
 * - Cetak rapor: Al-Islam → «Pendidikan Agama Islam dan Budi Pekerti».
 * - Nama pendek (IPAS, PJOK) dipakai di UI/input; cetak rapor memakai
 *   `labelMapelRapor` (nama penuh).
 * - Tahsin/Tahfizh tidak ada di sini (modul Tahsin-Tahfizh).
 */
export const MAPEL_BAWAAN: Mapel[] = [
  { id: 'Al-Islam', nama: 'Al-Islam', urutan: 1, tingkatanBerlaku: SEMUA },
  { id: 'Pendidikan Pancasila', nama: 'Pendidikan Pancasila', urutan: 2, tingkatanBerlaku: SEMUA },
  { id: 'Bahasa Indonesia', nama: 'Bahasa Indonesia', urutan: 3, tingkatanBerlaku: SEMUA },
  { id: 'Matematika', nama: 'Matematika', urutan: 4, tingkatanBerlaku: SEMUA },
  { id: 'IPAS', nama: 'IPAS', urutan: 5, tingkatanBerlaku: ['3', '4', '5', '6'] },
  { id: 'Seni Budaya', nama: 'Seni Budaya', urutan: 6, tingkatanBerlaku: SEMUA },
  { id: 'PJOK', nama: 'PJOK', urutan: 7, tingkatanBerlaku: SEMUA },
  { id: 'Bahasa Inggris', nama: 'Bahasa Inggris', urutan: 8, tingkatanBerlaku: SEMUA },
  { id: 'Informatika', nama: 'Informatika', urutan: 9, tingkatanBerlaku: ['4', '5', '6'] },
  // Kurikulum kelas 5–6; tahun ini disembunyikan dari nilai/leger/rapor lewat
  // MAPEL_SEMBUNYI_NILAI_RAPOR di akademikRumus.ts (belum resmi di rapor).
  { id: 'Koding dan Kecerdasan Artifisial', nama: 'Koding dan Kecerdasan Artifisial', urutan: 10, tingkatanBerlaku: ['5', '6'] },
  { id: 'Bahasa Sunda', nama: 'Bahasa Sunda', urutan: 11, tingkatanBerlaku: SEMUA },
  { id: 'Bahasa Arab', nama: 'Bahasa Arab', urutan: 12, tingkatanBerlaku: ['3', '4', '5', '6'] },
  { id: 'Kemuhammadiyahan', nama: 'Kemuhammadiyahan', urutan: 13, tingkatanBerlaku: ['3', '4', '5', '6'] },
]

/**
 * Label mata pelajaran pada **cetak rapor** (STS & Semester).
 * Nama resmi data tetap kunci pendek (Al-Islam / IPAS / PJOK) agar penugasan &
 * query tidak pecah; di printout tampil nama kurikulum penuh.
 * - Al-Islam = pengganti Pendidikan Agama Islam dan Budi Pekerti (urutan 1).
 */
export const LABEL_MAPEL_RAPOR: Readonly<Record<string, string>> = {
  'Al-Islam': 'Pendidikan Agama Islam dan Budi Pekerti',
  IPAS: 'Ilmu Pengetahuan Alam dan Sosial',
  PJOK: 'Pendidikan Jasmani, Olahraga, dan Kesehatan',
}

/** Cocokkan nama resmi tanpa peka huruf (antisipasi "al-islam" di data lama). */
export function labelMapelRapor(nama: string): string {
  const t = String(nama ?? '').trim()
  if (!t) return t
  if (LABEL_MAPEL_RAPOR[t]) return LABEL_MAPEL_RAPOR[t]
  const lower = t.toLowerCase()
  for (const [k, v] of Object.entries(LABEL_MAPEL_RAPOR)) {
    if (k.toLowerCase() === lower) return v
  }
  return t
}
