// Aturan murni login portal orang tua (Cloud Function loginOrtuPortal). Dipisah dari handler supaya
// bisa diuji tanpa Firebase. Uji: node scripts/cek-kuesioner-rumah.mjs (dari root repo).
//
// Validasi input, pembandingan NISN, dan penguncian percobaan salah SENGAJA memakai fungsi yang sama
// dengan login siswa LMS (aturanSiswaLms.js) agar perilakunya seragam dan hanya ada satu sumber aturan.
export {
  DURASI_KUNCI_MS,
  MAKS_GAGAL,
  PESAN_GAGAL,
  catatGagal,
  samaNisn,
  statusKunci,
  validasiInputLogin,
} from './aturanSiswaLms.js'

/**
 * NISN yang dipakai untuk mencocokkan masukan orang tua. Sama dengan login klien portal
 * (portal-orangtua/assets/firebase.js `loginOrangtua`): NISN bila terisi, selain itu NIS, lalu NIPD.
 * Hasil kosong berarti siswa belum punya nomor yang bisa dipakai.
 * @param {Record<string, unknown> | null | undefined} siswa dokumen siswa/{id}
 */
export function nomorLoginOrtu(siswa) {
  const nisn = String(siswa?.nisn ?? '').trim()
  if (nisn) return nisn
  return String(siswa?.nis ?? siswa?.nipd ?? '').trim()
}

/**
 * UID Firebase Auth + custom claims untuk orang tua yang masuk lewat portal. Claims dibaca
 * firestore.rules dan storage.rules: ortuPortal (penanda), siswaId (id dokumen siswa/{id}),
 * kelas (huruf besar). Penanda `ortuPortal` membuat `isLoggedIn()` bernilai false di rules, jadi
 * aturan lama yang hanya memeriksa «sudah login» tidak ikut terbuka untuk orang tua
 * (ANTIREGRESI §Kuesioner.Rumah).
 */
export function susunTokenOrtu(siswaId, siswa) {
  return {
    uid: `ortu_portal_${siswaId}`,
    claims: {
      ortuPortal: true,
      siswaId,
      kelas: String(siswa?.kelas ?? '').trim().toUpperCase(),
      nama: String(siswa?.nama ?? '').trim().slice(0, 80),
    },
  }
}
