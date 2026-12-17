import { initializeApp } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { getFirestore } from 'firebase-admin/firestore'
import { logger } from 'firebase-functions'
import { HttpsError, onCall } from 'firebase-functions/v2/https'
import { onSchedule } from 'firebase-functions/v2/scheduler'
import { FieldValue } from 'firebase-admin/firestore'
import { periksaPenghapusan } from './aturan.js'
import {
  bolehPemanggilAi,
  bolehPemanggilAiAset,
  mintaModel,
  mintaModelVision,
  normalisasiAset,
  normalisasiEkskul,
  normalisasiKktp,
  normalisasiNilaiProyek,
  normalisasiStem,
  normalisasiTp,
  normalisasiCatatanWali,
  susunPromptAset,
  susunPromptEkskul,
  susunPromptKktp,
  susunPromptNilaiProyek,
  susunPromptStem,
  susunPromptTp,
  susunPromptCatatanWali,
} from './generateAi.js'
import { KUALITAS, panggilGeminiMultimodal } from './nilaiTugasLmsAi.js'
import {
  mintaModelBuku,
  mintaSampulBuku,
  normalisasiBukuMeta,
  susunPromptBukuMeta,
  susunPromptSampul,
} from './generateBukuAi.js'
import {
  generateSoalLmsDenganAi,
  generateIlustrasiSoalDenganAi,
} from './generateSoalLmsAi.js'
import {
  generateMateriHalamanDenganAi,
  generateIlustrasiMateriDenganAi,
} from './generateMateriLmsAi.js'
import { generatePengumumanDenganAi } from './generatePengumumanLmsAi.js'
import {
  generateKategoriTugasDenganAi,
  generateIsiTugasDenganAi,
} from './generateTugasLmsAi.js'

export { loginSiswaLms } from './loginSiswaLms.js'
export { loginOrtuPortal } from './loginOrtuPortal.js'

initializeApp()

/**
 * Hapus akun staf SEPENUHNYA: user Firebase Authentication + dokumen users/{uid}.
 * Hanya administrator aktif. Wilayah HARUS sama dengan REGION_FUNGSI di src/lib/akunGuruData.ts.
 * Urutan: Auth dulu, profil kemudian. Bila langkah kedua gagal, panggil ulang: user Auth yang sudah
 * tidak ada dianggap berhasil.
 */
export const hapusAkunAuth = onCall({ region: 'asia-southeast2', maxInstances: 3 }, async (request) => {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'Masuk dulu sebagai administrator.')
  }
  const uidTarget = request.data?.uid
  if (typeof uidTarget !== 'string' || uidTarget.length === 0 || uidTarget.length > 128) {
    throw new HttpsError('invalid-argument', 'UID akun tidak valid.')
  }
  const uidPemanggil = request.auth.uid

  const db = getFirestore()
  const [pemanggilSnap, targetSnap, adminSnap] = await Promise.all([
    db.doc(`users/${uidPemanggil}`).get(),
    db.doc(`users/${uidTarget}`).get(),
    db.collection('users').where('role', '==', 'admin').get(),
  ])
  const jumlahAdminAktif = adminSnap.docs.filter((d) => d.data().aktif !== false).length

  const hasil = periksaPenghapusan({
    uidPemanggil,
    uidTarget,
    pemanggil: pemanggilSnap.exists ? pemanggilSnap.data() : null,
    target: targetSnap.exists ? targetSnap.data() : null,
    jumlahAdminAktif,
  })
  if (!hasil.ok) {
    throw new HttpsError(hasil.kode, hasil.pesan)
  }

  let authDihapus = true
  try {
    await getAuth().deleteUser(uidTarget)
  } catch (err) {
    if (err?.code === 'auth/user-not-found') {
      authDihapus = false
    } else {
      logger.error('hapusAkunAuth: gagal menghapus user Auth', { uidTarget, kode: err?.code })
      throw new HttpsError('internal', 'Gagal menghapus user di Firebase Authentication. Coba lagi.')
    }
  }
  await db.doc(`users/${uidTarget}`).delete()

  logger.info('hapusAkunAuth: akun dihapus', { oleh: uidPemanggil, uidTarget, authDihapus })
  return { authDihapus, authSudahTidakAda: !authDihapus }
})

const opsiAi = {
  region: 'asia-southeast2',
  maxInstances: 2,
  timeoutSeconds: 120,
  secrets: ['GEMINI_API_KEY', 'OPENAI_API_KEY'],
}

function kunciProvider(provider) {
  if (provider === 'openai') return process.env.OPENAI_API_KEY || ''
  if (provider === 'gemini') return process.env.GEMINI_API_KEY || ''
  return ''
}

function pastikanAi(request) {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Masuk dulu.')
  if (!bolehPemanggilAi(request.auth)) {
    logger.warn('generateAi ditolak: akun tidak berhak', { uid: request.auth.uid })
    throw new HttpsError('permission-denied', 'Fitur ini tidak tersedia untuk akun Anda.')
  }
  const provider = request.data?.provider
  if (provider !== 'gemini' && provider !== 'openai') {
    throw new HttpsError('invalid-argument', 'Pilih Gemini atau OpenAI.')
  }
  return provider
}

export const generateTpAi = onCall(opsiAi, async (request) => {
  const provider = pastikanAi(request)
  const prompt = susunPromptTp(request.data || {})
  if (!prompt.ok) throw new HttpsError('invalid-argument', prompt.pesan)
  try {
    const json = await mintaModel(provider, kunciProvider(provider), prompt.sistem, prompt.user)
    const tp = normalisasiTp(json)
    logger.info('generateTpAi', { uid: request.auth.uid, provider, jumlah: tp.length })
    return { tp }
  } catch (err) {
    logger.error('generateTpAi gagal', { pesan: err?.message })
    throw new HttpsError('internal', err?.message || 'Gagal menyusun TP.')
  }
})

export const generateKktpAi = onCall(opsiAi, async (request) => {
  const provider = pastikanAi(request)
  const prompt = susunPromptKktp(request.data || {})
  if (!prompt.ok) throw new HttpsError('invalid-argument', prompt.pesan)
  try {
    const json = await mintaModel(provider, kunciProvider(provider), prompt.sistem, prompt.user)
    const deskripsi = normalisasiKktp(json)
    logger.info('generateKktpAi', { uid: request.auth.uid, provider })
    return { deskripsi }
  } catch (err) {
    logger.error('generateKktpAi gagal', { pesan: err?.message })
    throw new HttpsError('internal', err?.message || 'Gagal menyusun KKTP.')
  }
})

/** Catatan wali kelas dari capaian rapor semester. Hanya akun AI (UID+email). */
export const generateCatatanWaliAi = onCall(opsiAi, async (request) => {
  const provider = pastikanAi(request)
  const prompt = susunPromptCatatanWali(request.data || {})
  if (!prompt.ok) throw new HttpsError('invalid-argument', prompt.pesan)
  try {
    const json = await mintaModel(provider, kunciProvider(provider), prompt.sistem, prompt.user)
    const hasil = normalisasiCatatanWali(json)
    logger.info('generateCatatanWaliAi', {
      uid: request.auth.uid,
      provider,
      panjang: hasil.catatan.length,
    })
    return hasil
  } catch (err) {
    logger.error('generateCatatanWaliAi gagal', { pesan: err?.message })
    throw new HttpsError('internal', err?.message || 'Gagal menyusun catatan wali.')
  }
})

/** Generate data inventaris aset Sarpras dari foto (vision). Hanya 2 akun pemilik. */
export const generateAsetAi = onCall(opsiAi, async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Masuk dulu.')
  if (!bolehPemanggilAiAset(request.auth)) {
    logger.warn('generateAsetAi ditolak: akun tidak berhak', { uid: request.auth.uid })
    throw new HttpsError('permission-denied', 'Fitur ini tidak tersedia untuk akun Anda.')
  }
  const provider = request.data?.provider
  if (provider !== 'gemini' && provider !== 'openai') {
    throw new HttpsError('invalid-argument', 'Pilih Gemini atau OpenAI.')
  }
  const imageBase64 = request.data?.imageBase64
  const mimeType = request.data?.mimeType || 'image/jpeg'
  if (typeof imageBase64 !== 'string' || imageBase64.length < 100) {
    throw new HttpsError('invalid-argument', 'Foto wajib diunggah.')
  }
  const kategori = Array.isArray(request.data?.kategori) ? request.data.kategori : []
  const sumber = Array.isArray(request.data?.sumber) ? request.data.sumber : []
  const ruang = Array.isArray(request.data?.ruang) ? request.data.ruang : []
  const prompt = susunPromptAset({ kategori, sumber, ruang })
  try {
    const json = await mintaModelVision(
      provider,
      kunciProvider(provider),
      prompt.sistem,
      prompt.user,
      imageBase64,
      mimeType,
    )
    const aset = normalisasiAset(json, kategori, sumber)
    logger.info('generateAsetAi', { uid: request.auth.uid, provider, nama: aset.nama })
    return { aset }
  } catch (err) {
    logger.error('generateAsetAi gagal', { pesan: err?.message })
    throw new HttpsError('internal', err?.message || 'Gagal menganalisis foto aset.')
  }
})


/**
 * Generate usulan aktivitas & deskripsi capaian ekstrakurikuler (C/B/A).
 * Hanya administrator aktif (dicek di Firestore users/{uid}.role).
 * CORS otomatis ditangani onCall — function HARUS di-deploy agar preflight lolos.
 */
export const generateEkskulAi = onCall(opsiAi, async (request) => {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'Masuk dulu.')
  }
  const uid = request.auth.uid
  const db = getFirestore()
  const profil = await db.doc(`users/${uid}`).get()
  const data = profil.exists ? profil.data() : null
  if (!data || data.role !== 'admin' || data.aktif === false) {
    logger.warn('generateEkskulAi ditolak: bukan admin', { uid })
    throw new HttpsError('permission-denied', 'Fitur generate AI ekstrakurikuler hanya untuk administrator.')
  }
  const provider = request.data?.provider
  if (provider !== 'gemini' && provider !== 'openai') {
    throw new HttpsError('invalid-argument', 'Pilih Gemini atau OpenAI.')
  }
  const prompt = susunPromptEkskul(request.data || {})
  if (!prompt.ok) throw new HttpsError('invalid-argument', prompt.pesan)
  try {
    const json = await mintaModel(provider, kunciProvider(provider), prompt.sistem, prompt.user)
    const hasil = normalisasiEkskul(json, prompt.mode)
    logger.info('generateEkskulAi', {
      uid,
      provider,
      mode: prompt.mode,
      aktivitas: hasil.aktivitas.length,
      deskripsi: hasil.deskripsi.length,
    })
    return hasil
  } catch (err) {
    logger.error('generateEkskulAi gagal', { pesan: err?.message })
    throw new HttpsError('internal', err?.message || 'Gagal menyusun usulan ekstrakurikuler.')
  }
})

/** Rancang Proyek STEM dari keterangan aktivitas: pilih mapel/TP & 3 DPL dari katalog, scaffolding, rubrik berdeskripsi. */
export const generateStemAi = onCall(opsiAi, async (request) => {
  const provider = pastikanAi(request)
  const prompt = susunPromptStem(request.data || {})
  if (!prompt.ok) throw new HttpsError('invalid-argument', prompt.pesan)
  try {
    const json = await mintaModel(provider, kunciProvider(provider), prompt.sistem, prompt.user)
    const hasil = normalisasiStem(json, {
      tpIdsSah: prompt.tpIdsSah,
      dplIdsSah: prompt.dplIdsSah,
      dplKosongIds: prompt.dplKosongIds,
      tpById: prompt.tpById,
    })
    if (!hasil.judul) {
      throw new Error('Model tidak menghasilkan judul proyek yang valid.')
    }
    if (hasil.mapelTerlibat.length < 2) {
      throw new Error('Model tidak memilih minimal 2 mapel/TP dari katalog. Coba perjelas ide atau lengkapi TP kelas.')
    }
    if (hasil.dplId.length < 3) {
      throw new Error('Model tidak memilih 3 DPL dari katalog. Coba lagi atau perjelas keterangan aktivitas.')
    }
    logger.info('generateStemAi', {
      uid: request.auth.uid,
      provider,
      mapel: hasil.mapelTerlibat.length,
      dpl: hasil.dplId.length,
      rubrik: hasil.rubrik.length,
      dplLevel: hasil.dplLevel.length,
      pertemuan: hasil.jumlahPertemuan,
    })
    return hasil
  } catch (err) {
    logger.error('generateStemAi gagal', { pesan: err?.message })
    throw new HttpsError('internal', err?.message || 'Gagal merancang Proyek STEM.')
  }
})

/**
 * Isi skor aspek rubrik proyek STEM dari predikat huruf (D…A+) TANPA bukti (input langsung, seperti «Predikat AI»
 * di tugas LMS). Hanya akun AI terdaftar. Hanya Gemini: tidak memakai secret OPENAI_API_KEY, sehingga fungsi ini
 * tetap dapat dideploy walau secret itu tidak ada. Parameter `provider` dari klien lama diabaikan.
 * Penilaian dari BUKTI foto: `nilaiProyekStemAi` (nilaiProyekStemAi.js). ANTIREGRESI §Stem.NilaiAi.
 */
export const generateNilaiProyekAi = onCall(
  { region: 'asia-southeast2', maxInstances: 2, timeoutSeconds: 180, secrets: ['GEMINI_API_KEY'] },
  async (request) => {
    if (!request.auth) throw new HttpsError('unauthenticated', 'Masuk dulu.')
    if (!bolehPemanggilAi(request.auth)) {
      logger.warn('generateNilaiProyekAi ditolak: akun tidak berhak', { uid: request.auth.uid })
      throw new HttpsError('permission-denied', 'Fitur ini tidak tersedia untuk akun Anda.')
    }
    const prompt = susunPromptNilaiProyek(request.data || {})
    if (!prompt.ok) throw new HttpsError('invalid-argument', prompt.pesan)
    try {
      // `mulai` digeser agar anggaran waktu panggilan (480 dtk) tersisa ±150 dtk: muat dalam batas fungsi 180 dtk.
      const r = await panggilGeminiMultimodal(
        process.env.GEMINI_API_KEY || '',
        [{ text: prompt.user }],
        prompt.sistem,
        KUALITAS.hemat.models,
        { kualitas: 'hemat', mulai: Date.now() - 330_000 },
      )
      const hasil = normalisasiNilaiProyek(r.json, {
        aspekIdsSah: prompt.aspekIdsSah,
        min: prompt.min,
        max: prompt.max,
      })
      logger.info('generateNilaiProyekAi', {
        uid: request.auth.uid,
        model: r.model,
        predikat: prompt.predikat,
        aspek: prompt.aspekIdsSah.size,
      })
      return hasil
    } catch (err) {
      logger.error('generateNilaiProyekAi gagal', { pesan: err?.message })
      throw new HttpsError('internal', err?.message || 'Gagal mengisi nilai proyek lewat AI.')
    }
  },
)

/**
 * Rilis otomatis rapor STS yang sudah dijadwalkan.
 * Berjalan setiap menit. Hanya membalik flag published pada salinan yang
 * sudah disiapkan saat guru menekan Jadwalkan — tidak menghitung ulang nilai.
 */
export const jalankanJadwalPublikasiSts = onSchedule(
  {
    schedule: 'every 1 minutes',
    region: 'asia-southeast2',
    timeZone: 'Asia/Jakarta',
    maxInstances: 1,
  },
  async () => {
    const db = getFirestore()
    const now = new Date()
    const snap = await db.collection('sts_publikasi').get()
    let dijalankan = 0

    for (const docSnap of snap.docs) {
      const d = docSnap.data() || {}
      if (d.published === true) continue
      const raw = d.jadwalAt
      const jadwal = raw?.toDate ? raw.toDate() : raw ? new Date(raw) : null
      if (!jadwal || Number.isNaN(jadwal.getTime()) || jadwal > now) continue

      const ids = Array.isArray(d.snapshotIds) ? d.snapshotIds.map(String).filter(Boolean) : []
      if (!ids.length) {
        logger.warn('jadwal tanpa snapshotIds, dilewati', { id: docSnap.id })
        continue
      }

      for (let i = 0; i < ids.length; i += 400) {
        const batch = db.batch()
        for (const id of ids.slice(i, i + 400)) {
          batch.set(
            db.doc(`rapor_sts_ortu/${id}`),
            { published: true, updatedAt: FieldValue.serverTimestamp() },
            { merge: true },
          )
        }
        await batch.commit()
      }

      await docSnap.ref.set(
        {
          published: true,
          publishedAt: FieldValue.serverTimestamp(),
          publishedBy: d.jadwalOleh || null,
          publishedByNama: d.jadwalOlehNama || 'Jadwal',
          jadwalAt: null,
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true },
      )
      dijalankan += 1
      logger.info('jadwal publikasi dijalankan', { id: docSnap.id, n: ids.length })
    }

    if (dijalankan) logger.info('jalankanJadwalPublikasiSts selesai', { dijalankan })
  },
)


/**
 * Cek staf perpustakaan boleh generate AI: admin sistem, atau peranPerpus admin/pustakawan.
 */
async function pastikanPerpusAi(request) {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Masuk dulu.')
  const uid = request.auth.uid
  const db = getFirestore()
  const snap = await db.doc(`users/${uid}`).get()
  if (!snap.exists) {
    throw new HttpsError('permission-denied', 'Profil pengguna tidak ditemukan.')
  }
  const u = snap.data() || {}
  if (u.aktif === false) {
    throw new HttpsError('permission-denied', 'Akun tidak aktif.')
  }
  const peran = u.peranPerpus
  const ok =
    u.role === 'admin' || peran === 'admin' || peran === 'pustakawan'
  if (!ok) {
    logger.warn('generateBukuAi ditolak: bukan pustakawan/admin', { uid, role: u.role, peran })
    throw new HttpsError('permission-denied', 'Hanya admin atau pustakawan yang boleh generate AI buku.')
  }
  return uid
}

const opsiAiBuku = {
  region: 'asia-southeast2',
  maxInstances: 2,
  timeoutSeconds: 120,
  secrets: ['GEMINI_API_KEY'],
}

const opsiAiSampul = {
  region: 'asia-southeast2',
  maxInstances: 2,
  timeoutSeconds: 180,
  secrets: ['GEMINI_API_KEY'],
}

/** Metadata buku dari judul (opsional ISBN) via Gemini. */
export const generateBukuMetaAi = onCall(opsiAiBuku, async (request) => {
  const uid = await pastikanPerpusAi(request)
  const prompt = susunPromptBukuMeta(request.data || {})
  if (!prompt.ok) throw new HttpsError('invalid-argument', prompt.pesan)
  try {
    const apiKey = process.env.GEMINI_API_KEY || ''
    const json = await mintaModelBuku(apiKey, prompt.sistem, prompt.user)
    const meta = normalisasiBukuMeta(json, prompt.judul)
    logger.info('generateBukuMetaAi', { uid, judul: meta.judul })
    return meta
  } catch (err) {
    logger.error('generateBukuMetaAi gagal', { pesan: err?.message })
    throw new HttpsError('internal', err?.message || 'Gagal generate metadata buku.')
  }
})

/** Sampul buku (gambar) via gemini-3.1-flash-lite-image. Mengembalikan data URL (dikompres di client). */
export const generateBukuSampulAi = onCall(opsiAiSampul, async (request) => {
  const uid = await pastikanPerpusAi(request)
  const prompt = susunPromptSampul(request.data || {})
  if (!prompt.ok) throw new HttpsError('invalid-argument', prompt.pesan)
  try {
    const apiKey = process.env.GEMINI_API_KEY || ''
    const dataUrl = await mintaSampulBuku(apiKey, prompt.prompt)
    // Batas payload callable ~10MB. Kompres final di client (kecilkanFoto → perpus_foto ~110k).
    if (!dataUrl || !dataUrl.startsWith('data:image/')) {
      throw new Error('Gemini tidak mengembalikan gambar sampul.')
    }
    if (dataUrl.length > 4_000_000) {
      throw new Error('Gambar sampul terlalu besar dari model AI. Coba lagi atau unggah manual.')
    }
    logger.info('generateBukuSampulAi', {
      uid,
      judul: String(request.data?.judul || '').slice(0, 80),
      gaya: prompt.gaya || null,
      ukuran: dataUrl.length,
    })
    return { dataUrl }
  } catch (err) {
    logger.error('generateBukuSampulAi gagal', { pesan: err?.message })
    throw new HttpsError('internal', err?.message || 'Gagal membuat sampul AI.')
  }
})

/** Bank soal LMS: generate teks soal (JSON). Hanya UID+email AI. */
export const generateSoalLmsAi = onCall(opsiAi, async (request) => {
  const provider = pastikanAi(request)
  if (provider !== 'gemini') {
    throw new HttpsError('invalid-argument', 'Generate soal LMS saat ini hanya mendukung Gemini.')
  }
  try {
    const apiKey = kunciProvider('gemini')
    const hasil = await generateSoalLmsDenganAi(apiKey, request.data || {})
    logger.info('generateSoalLmsAi', {
      uid: request.auth.uid,
      tipe: request.data?.tipe,
      jumlah: hasil.soal?.length,
    })
    return hasil
  } catch (err) {
    if (err?.code === 'invalid-argument') throw new HttpsError('invalid-argument', err.message)
    logger.error('generateSoalLmsAi gagal', { pesan: err?.message })
    throw new HttpsError('internal', err?.message || 'Gagal membuat soal AI.')
  }
})

/** Bank soal LMS: generate ilustrasi fungsional (data URL). Terpisah dari teks soal. */
export const generateIlustrasiSoalLmsAi = onCall(
  { ...opsiAi, timeoutSeconds: 120 },
  async (request) => {
    const provider = pastikanAi(request)
    if (provider !== 'gemini') {
      throw new HttpsError('invalid-argument', 'Ilustrasi soal LMS saat ini hanya mendukung Gemini.')
    }
    try {
      const apiKey = kunciProvider('gemini')
      const hasil = await generateIlustrasiSoalDenganAi(apiKey, request.data || {})
      if (!hasil.dataUrl || !hasil.dataUrl.startsWith('data:image/')) {
        throw new Error('Gemini tidak mengembalikan gambar.')
      }
      if (hasil.dataUrl.length > 4_000_000) {
        throw new Error('Gambar terlalu besar. Coba lagi dengan petunjuk lebih sederhana.')
      }
      logger.info('generateIlustrasiSoalLmsAi', {
        uid: request.auth.uid,
        ukuran: hasil.dataUrl.length,
      })
      return hasil
    } catch (err) {
      if (err?.code === 'invalid-argument') throw new HttpsError('invalid-argument', err.message)
      logger.error('generateIlustrasiSoalLmsAi gagal', { pesan: err?.message })
      throw new HttpsError('internal', err?.message || 'Gagal membuat ilustrasi AI.')
    }
  },
)



/** LMS Materi multi-halaman: generate teks SATU halaman (JSON). Hanya UID+email AI. */
export const generateMateriLmsAi = onCall(opsiAi, async (request) => {
  const provider = pastikanAi(request)
  if (provider !== 'gemini') {
    throw new HttpsError('invalid-argument', 'Generate materi LMS saat ini hanya mendukung Gemini.')
  }
  try {
    const apiKey = kunciProvider('gemini')
    const hasil = await generateMateriHalamanDenganAi(apiKey, request.data || {})
    logger.info('generateMateriLmsAi', {
      uid: request.auth.uid,
      mapel: String(request.data?.mapel || '').slice(0, 40),
      indeks: request.data?.indeksHalaman,
    })
    return hasil
  } catch (err) {
    if (err?.code === 'invalid-argument') throw new HttpsError('invalid-argument', err.message)
    logger.error('generateMateriLmsAi gagal', { pesan: err?.message })
    throw new HttpsError('internal', err?.message || 'Gagal membuat materi AI.')
  }
})

/** LMS Pengumuman ruang kelas: HTML hangat ayah/bunda·ananda. Hanya UID+email AI. */
export const generatePengumumanLmsAi = onCall(opsiAi, async (request) => {
  const provider = pastikanAi(request)
  if (provider !== 'gemini') {
    throw new HttpsError('invalid-argument', 'Generate pengumuman LMS saat ini hanya mendukung Gemini.')
  }
  try {
    const apiKey = kunciProvider('gemini')
    const hasil = await generatePengumumanDenganAi(apiKey, request.data || {})
    logger.info('generatePengumumanLmsAi', {
      uid: request.auth.uid,
      mapel: String(request.data?.mapel || '').slice(0, 40),
    })
    return hasil
  } catch (err) {
    if (err?.code === 'invalid-argument') throw new HttpsError('invalid-argument', err.message)
    logger.error('generatePengumumanLmsAi gagal', { pesan: err?.message })
    throw new HttpsError('internal', err?.message || 'Gagal membuat pengumuman AI.')
  }
})

/** LMS Materi: generate ilustrasi blok gambar (data URL). Terpisah dari teks halaman. */
export const generateIlustrasiMateriLmsAi = onCall(
  { ...opsiAi, timeoutSeconds: 120 },
  async (request) => {
    const provider = pastikanAi(request)
    if (provider !== 'gemini') {
      throw new HttpsError('invalid-argument', 'Ilustrasi materi LMS saat ini hanya mendukung Gemini.')
    }
    try {
      const apiKey = kunciProvider('gemini')
      const hasil = await generateIlustrasiMateriDenganAi(apiKey, request.data || {})
      if (!hasil.dataUrl || !hasil.dataUrl.startsWith('data:image/')) {
        throw new Error('Gemini tidak mengembalikan gambar.')
      }
      if (hasil.dataUrl.length > 4_000_000) {
        throw new Error('Gambar terlalu besar. Coba petunjuk lebih sederhana.')
      }
      logger.info('generateIlustrasiMateriLmsAi', {
        uid: request.auth.uid,
        ukuran: hasil.dataUrl.length,
      })
      return hasil
    } catch (err) {
      if (err?.code === 'invalid-argument') throw new HttpsError('invalid-argument', err.message)
      logger.error('generateIlustrasiMateriLmsAi gagal', { pesan: err?.message })
      throw new HttpsError('internal', err?.message || 'Gagal membuat ilustrasi materi AI.')
    }
  },
)


/** LMS Tugas: generate kategori rubrik (4–6) dari isi tugas. */
export const generateKategoriTugasLmsAi = onCall(opsiAi, async (request) => {
  const provider = pastikanAi(request)
  if (provider !== 'gemini') {
    throw new HttpsError('invalid-argument', 'Generate kategori tugas hanya mendukung Gemini.')
  }
  try {
    const apiKey = kunciProvider('gemini')
    const hasil = await generateKategoriTugasDenganAi(apiKey, request.data || {})
    logger.info('generateKategoriTugasLmsAi', {
      uid: request.auth.uid,
      n: hasil.kategori?.length,
    })
    return hasil
  } catch (err) {
    if (err?.code === 'invalid-argument') throw new HttpsError('invalid-argument', err.message)
    logger.error('generateKategoriTugasLmsAi gagal', { pesan: err?.message })
    throw new HttpsError('internal', err?.message || 'Gagal generate kategori tugas.')
  }
})

/** LMS Tugas: generate deskripsi + instruksi dari pengaturan (judul wajib). */
export const generateIsiTugasLmsAi = onCall(opsiAi, async (request) => {
  const provider = pastikanAi(request)
  if (provider !== 'gemini') {
    throw new HttpsError('invalid-argument', 'Generate isi tugas hanya mendukung Gemini.')
  }
  try {
    const apiKey = kunciProvider('gemini')
    const hasil = await generateIsiTugasDenganAi(apiKey, request.data || {})
    logger.info('generateIsiTugasLmsAi', {
      uid: request.auth.uid,
      len: hasil.instruksi?.length,
    })
    return hasil
  } catch (err) {
    if (err?.code === 'invalid-argument') throw new HttpsError('invalid-argument', err.message)
    logger.error('generateIsiTugasLmsAi gagal', { pesan: err?.message })
    throw new HttpsError('internal', err?.message || 'Gagal generate isi tugas.')
  }
})

export { nilaiKuisLms } from './nilaiKuisLms.js'
export { latihanMandiriLms } from './latihanMandiriLms.js'
export { nilaiManualKuisLms } from './nilaiManualKuisLms.js'
export { analisisKuisLmsAi } from './analisisKuisLmsAi.js'
export { perbaikiDikteLmsAi } from './perbaikiDikteLmsAi.js'
export { transkripDikteLmsAi } from './transkripDikteLmsAi.js'
export { simpanJawabanOfflineKuis } from './simpanJawabanOfflineKuis.js'
export { sinkronNilaiKuisLms } from './sinkronNilaiKuisLms.js'
export { sinkronNilaiTugasLms } from './sinkronNilaiTugasLms.js'
export { nilaiTugasLmsAi, predikatTugasLmsAi } from './nilaiTugasLmsAi.js'
export { nilaiProyekStemAi } from './nilaiProyekStemAi.js'
export { resetJawabanKuisLms } from './resetJawabanKuisLms.js'
export { klasifikasiDomainTkaLmsAi } from './klasifikasiDomainTkaLmsAi.js'
export { hitungUlangNilaiKuisLms } from './hitungUlangNilaiKuisLms.js'
