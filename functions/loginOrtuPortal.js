import { getAuth } from 'firebase-admin/auth'
import { getFirestore } from 'firebase-admin/firestore'
import { logger } from 'firebase-functions'
import { HttpsError, onCall } from 'firebase-functions/v2/https'
import {
  PESAN_GAGAL,
  catatGagal,
  nomorLoginOrtu,
  samaNisn,
  statusKunci,
  susunTokenOrtu,
  validasiInputLogin,
} from './aturanOrtuPortal.js'

/**
 * Login orang tua di portal (nitoe/portal-orangtua): verifikasi NISN di server, lalu terbitkan
 * custom token Firebase Auth (claims: ortuPortal, siswaId, kelas, nama). Klien portal memakai
 * signInWithCustomToken. Token ini HANYA dipakai untuk menulis kuesioner «Kegiatan Anak di Rumah»
 * (dokumen dan foto anaknya sendiri); membaca rapor/nilai tetap lewat sesi NISN lama portal.
 * Wilayah HARUS sama dengan region pemanggil di portal (asia-southeast2), sama seperti loginSiswaLms.
 *
 * Percobaan salah dicatat di ortu_login_gagal/{siswaId} (hanya Admin SDK; rules menolak klien):
 * MAKS_GAGAL kali salah => dikunci DURASI_KUNCI_MS. Pesan galat seragam (anti-enumerasi).
 *
 * Perlu peran «Service Account Token Creator» pada service account runtime agar createCustomToken
 * bisa menandatangani token; sudah dipakai loginSiswaLms (ANTIREGRESI §32).
 */
export const loginOrtuPortal = onCall({ region: 'asia-southeast2', maxInstances: 5 }, async (request) => {
  const input = validasiInputLogin(request.data)
  if (!input.ok) throw new HttpsError('invalid-argument', input.pesan)
  const { siswaId, nisn } = input

  const db = getFirestore()
  const refGagal = db.doc(`ortu_login_gagal/${siswaId}`)
  const [siswaSnap, gagalSnap] = await Promise.all([db.doc(`siswa/${siswaId}`).get(), refGagal.get()])

  const kunci = statusKunci(gagalSnap.exists ? gagalSnap.data() : null, Date.now())
  if (kunci.terkunci) {
    throw new HttpsError(
      'resource-exhausted',
      `Terlalu banyak percobaan salah. Coba lagi sekitar ${kunci.sisaMenit} menit lagi.`,
    )
  }

  const siswa = siswaSnap.exists ? siswaSnap.data() : null
  if (!siswa || siswa.aktif === false) {
    throw new HttpsError('permission-denied', PESAN_GAGAL)
  }
  const nomorTerdaftar = nomorLoginOrtu(siswa)
  if (!nomorTerdaftar) {
    throw new HttpsError('failed-precondition', 'NISN siswa belum terdaftar. Hubungi wali kelas atau admin.')
  }

  if (!samaNisn(nisn, nomorTerdaftar)) {
    await db.runTransaction(async (tx) => {
      const s = await tx.get(refGagal)
      tx.set(refGagal, catatGagal(s.exists ? s.data() : null, Date.now()))
    })
    logger.warn('loginOrtuPortal: NISN salah', { siswaId })
    throw new HttpsError('permission-denied', PESAN_GAGAL)
  }

  if (gagalSnap.exists) await refGagal.delete()

  const { uid, claims } = susunTokenOrtu(siswaId, siswa)
  try {
    const token = await getAuth().createCustomToken(uid, claims)
    return { token, sesi: { id: siswaId, nama: claims.nama, kelas: claims.kelas } }
  } catch (e) {
    logger.error(
      'loginOrtuPortal: gagal membuat custom token. Periksa peran Service Account Token Creator ' +
        'dan API IAM Service Account Credentials (ANTIREGRESI §32).',
      { galat: String(e?.message ?? e) },
    )
    throw new HttpsError('internal', 'Layanan masuk belum siap. Hubungi admin.')
  }
})
