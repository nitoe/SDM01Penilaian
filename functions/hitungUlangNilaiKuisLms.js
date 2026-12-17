/**
 * Cloud Function: hitung ulang skor lms_jawaban berdasarkan snapshot kunci
 * di lms_kuis.soal saat ini (setelah koreksi kunci / kunci ganda PG).
 *
 * - Soal objektif (pg/pgk/bs/jodoh/isian): dihitung ulang dari kunci snapshot.
 * - Soal uraian / yang sudah dinilaiManual: skor manual dipertahankan.
 * - totalPoin mengikuti snapshot kuis saat ini.
 *
 * ANTIREGRESI §Kuis.HitungUlangNilai
 * Deploy: firebase deploy --only functions:hitungUlangNilaiKuisLms
 */
import { onCall, HttpsError } from 'firebase-functions/v2/https'
import { getFirestore, FieldValue } from 'firebase-admin/firestore'
import { logger } from 'firebase-functions'

const MAPEL_TKA = ['TKA Matematika', 'TKA Bahasa Indonesia', 'TKA IPA']
const EMAIL_AKSES_KHUSUS_TKA = 'arif.azwar79@gmail.com'
const EMAIL_ADMIN_LMS = 'arif.nitoe@gmail.com'
const KELAS_TKA = ['6A', '6B']

function profilGuru(db, uid) {
  return db.doc(`users/${uid}`).get()
}

function bolehMapelKelas(profil, mapel, kelas) {
  if (!profil || profil.aktif === false) return false
  if (profil.role === 'admin') return true
  if (!['guru', 'guru_akademik', 'guru_tahsin_tahfizh'].includes(profil.role)) return false
  const k = String(kelas || '').toUpperCase()
  const m = String(mapel || '').trim()
  const pk = Array.isArray(profil.penugasanKelasMapel) ? profil.penugasanKelasMapel : []
  if (pk.includes(`${k}::${m}`)) return true
  const wali = Array.isArray(profil.waliKelas) ? profil.waliKelas : []
  return wali.includes(k)
}

function bolehTka(profil, email, kelasSiswa) {
  if (!profil || profil.aktif === false) return false
  if (profil.role === 'admin') return true
  if (String(email || '').toLowerCase() === EMAIL_AKSES_KHUSUS_TKA) return true
  if (String(email || '').toLowerCase() === EMAIL_ADMIN_LMS) return true
  if (!['guru', 'guru_akademik'].includes(profil.role)) return false
  const k = String(kelasSiswa || '').toUpperCase()
  if (!KELAS_TKA.includes(k)) return false
  const wali = Array.isArray(profil.waliKelas) ? profil.waliKelas : []
  return wali.includes(k)
}

function bolehTkaGlobal(profil, email) {
  if (!profil || profil.aktif === false) return false
  if (profil.role === 'admin') return true
  const e = String(email || '').toLowerCase()
  return e === EMAIL_AKSES_KHUSUS_TKA || e === EMAIL_ADMIN_LMS
}

function normalisasi(s) {
  return String(s ?? '').trim().toLowerCase().replace(/\s+/g, ' ')
}

function sebagaiAngka(s) {
  const t = String(s ?? '').trim().replace(/\s/g, '').replace(',', '.')
  if (!/^-?\d+(\.\d+)?$/.test(t)) return null
  return Number(t)
}

/** Selaras nilaiKuisLms / simpanJawabanOfflineKuis (termasuk kunci ganda PG). */
function nilaiSatuSoal(soal, jawabanSiswa) {
  const poin = Number(soal.poin) || 1
  const tipe = soal.tipe

  if (tipe === 'pg') {
    const kunciList = Array.isArray(soal.kunci)
      ? soal.kunci.map(String).filter((k) => k)
      : soal.kunci != null && String(soal.kunci) !== ''
        ? [String(soal.kunci)]
        : []
    const jawab = typeof jawabanSiswa === 'string' ? jawabanSiswa : ''
    const benar = kunciList.length > 0 && kunciList.includes(jawab)
    return { benar, skor: benar ? poin : 0, butuhManual: false }
  }

  if (tipe === 'pgk') {
    const kunci = Array.isArray(soal.kunci) ? soal.kunci : []
    const jawab = Array.isArray(jawabanSiswa) ? jawabanSiswa : []
    const setK = new Set(kunci)
    const setJ = new Set(jawab)
    const benarSemua = kunci.length === jawab.length && kunci.every((k) => setJ.has(k))
    if (soal.nilaiParsial) {
      const benar = jawab.filter((j) => setK.has(j)).length
      const salah = jawab.filter((j) => !setK.has(j)).length
      const skor = Math.max(0, (benar - salah) / Math.max(kunci.length, 1)) * poin
      return { benar: benarSemua, skor: Math.round(skor * 100) / 100, butuhManual: false }
    }
    return { benar: benarSemua, skor: benarSemua ? poin : 0, butuhManual: false }
  }

  if (tipe === 'isian') {
    const kunci = Array.isArray(soal.kunci) ? soal.kunci : []
    const mentah = String(jawabanSiswa ?? '').trim()
    const j = soal.abaikanKapital !== false ? normalisasi(mentah) : mentah
    const angkaJ = sebagaiAngka(mentah)
    const cocok = kunci.some((k) => {
      if (k == null || String(k).trim() === '') return false
      const kk = soal.abaikanKapital !== false ? normalisasi(k) : String(k).trim()
      if (kk === j) return true
      const angkaK = sebagaiAngka(k)
      return angkaJ !== null && angkaK !== null && angkaJ === angkaK
    })
    return { benar: cocok, skor: cocok ? poin : 0, butuhManual: false }
  }

  if (tipe === 'jodoh') {
    const pasangan = Array.isArray(soal.pasangan) ? soal.pasangan : []
    if (!jawabanSiswa || typeof jawabanSiswa !== 'object' || Array.isArray(jawabanSiswa)) {
      return { benar: false, skor: 0, butuhManual: false }
    }
    const j = jawabanSiswa
    const benarN = pasangan.filter((p) => p && j[p.id] === p.id).length
    if (pasangan.length === 0) return { benar: false, skor: 0, butuhManual: false }
    if (soal.nilaiParsial) {
      const skor = (benarN / pasangan.length) * poin
      return { benar: benarN === pasangan.length, skor: Math.round(skor * 100) / 100, butuhManual: false }
    }
    const ok = benarN === pasangan.length
    return { benar: ok, skor: ok ? poin : 0, butuhManual: false }
  }

  if (tipe === 'bs') {
    const pernyataan = Array.isArray(soal.pernyataan) ? soal.pernyataan : []
    if (!jawabanSiswa || typeof jawabanSiswa !== 'object' || Array.isArray(jawabanSiswa)) {
      return { benar: false, skor: 0, butuhManual: false }
    }
    const j = jawabanSiswa
    const benarN = pernyataan.filter((p) => p && j[p.id] === p.benar).length
    if (pernyataan.length === 0) return { benar: false, skor: 0, butuhManual: false }
    if (soal.nilaiParsial) {
      const skor = (benarN / pernyataan.length) * poin
      return { benar: benarN === pernyataan.length, skor: Math.round(skor * 100) / 100, butuhManual: false }
    }
    const ok = benarN === pernyataan.length
    return { benar: ok, skor: ok ? poin : 0, butuhManual: false }
  }

  if (tipe === 'uraian') {
    const ada = typeof jawabanSiswa === 'string' && jawabanSiswa.trim().length > 0
    return { benar: false, skor: 0, butuhManual: ada }
  }

  return { benar: false, skor: 0, butuhManual: true }
}

/**
 * Hitung ulang satu dokumen jawaban.
 * Pertahankan skor manual (dinilaiManual / uraian yang sudah diisi skor guru).
 */
function hitungUlangSatu(soalList, jawDoc) {
  const jawaban = jawDoc.jawaban && typeof jawDoc.jawaban === 'object' ? jawDoc.jawaban : {}
  const detailLama = Array.isArray(jawDoc.detail) ? jawDoc.detail : []
  const byIdLama = new Map(detailLama.map((d) => [d.soalId, d]))

  let totalSkor = 0
  let totalPoin = 0
  let butuhManual = false
  const detail = []

  for (const soal of soalList) {
    const sid = soal.id
    const poin = Number(soal.poin) || 1
    totalPoin += poin
    const lama = byIdLama.get(sid)
    const jawab = jawaban[sid]

    // Pertahankan skor yang sudah dinilai manual guru
    if (lama && (lama.dinilaiManual === true || (soal.tipe === 'uraian' && typeof lama.skor === 'number' && lama.skor > 0 && lama.butuhManual !== true))) {
      const skor = Number(lama.skor) || 0
      totalSkor += skor
      const full = skor >= poin
      detail.push({
        soalId: sid,
        tipe: soal.tipe,
        benar: full,
        skor,
        butuhManual: soal.tipe === 'uraian' && skor <= 0,
        dinilaiManual: true,
      })
      if (soal.tipe === 'uraian' && skor <= 0) butuhManual = true
      continue
    }

    if (soal.tipe === 'uraian') {
      // Belum dinilai manual — tetap butuh manual, skor 0
      const ada = typeof jawab === 'string' && jawab.trim().length > 0
      detail.push({
        soalId: sid,
        tipe: 'uraian',
        benar: false,
        skor: 0,
        butuhManual: ada,
      })
      if (ada) butuhManual = true
      continue
    }

    const hasil = nilaiSatuSoal(soal, jawab)
    totalSkor += hasil.skor
    if (hasil.butuhManual) butuhManual = true
    detail.push({
      soalId: sid,
      tipe: soal.tipe,
      benar: hasil.benar,
      skor: hasil.skor,
      butuhManual: !!hasil.butuhManual,
    })
  }

  const skorAkhir = Math.round(totalSkor * 100) / 100
  return {
    skorOtomatis: skorAkhir,
    totalPoin,
    detail,
    status: butuhManual ? 'sebagian_manual' : 'selesai',
  }
}

export const hitungUlangNilaiKuisLms = onCall(
  { region: 'asia-southeast2', maxInstances: 5, timeoutSeconds: 120 },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError('unauthenticated', 'Harus login sebagai guru.')
    }
    if (request.auth.token?.lmsSiswa === true) {
      throw new HttpsError('permission-denied', 'Akun siswa tidak boleh menghitung ulang nilai.')
    }

    const { kuisId } = request.data || {}
    if (typeof kuisId !== 'string' || !kuisId.trim()) {
      throw new HttpsError('invalid-argument', 'kuisId wajib.')
    }

    const db = getFirestore()
    const uid = request.auth.uid
    const email = request.auth.token?.email || ''
    const profilSnap = await profilGuru(db, uid)
    if (!profilSnap.exists) {
      throw new HttpsError('permission-denied', 'Profil guru tidak ditemukan.')
    }
    const profil = profilSnap.data()

    const kuisSnap = await db.doc(`lms_kuis/${kuisId}`).get()
    if (!kuisSnap.exists) {
      throw new HttpsError('not-found', 'Kuis tidak ditemukan.')
    }
    const kuis = kuisSnap.data()
    const mapel = String(kuis.mapel || '').trim()
    const lombaId = typeof kuis.lombaId === 'string' ? kuis.lombaId.trim() : ''
    const isTka = MAPEL_TKA.includes(mapel)
    const isLomba = !!lombaId && String(kuis.kelas || '').toUpperCase() === 'LB'
    const soalList = Array.isArray(kuis.soal) ? kuis.soal : []
    if (soalList.length === 0) {
      throw new HttpsError('failed-precondition', 'Kuis tidak punya soal di snapshot.')
    }

    // ---- Otorisasi (selaras resetJawabanKuisLms) ----
    if (isLomba) {
      const lombaSnap = await db.doc(`lms_lomba/${lombaId}`).get()
      if (!lombaSnap.exists) {
        throw new HttpsError('not-found', 'Lomba tidak ditemukan.')
      }
      const lomba = lombaSnap.data()
      const uids = Array.isArray(lomba.guruPengampuUids) ? lomba.guruPengampuUids.map(String) : []
      const pengampu = lomba.guruPengampuUid === uid || uids.includes(uid)
      const adminOk =
        profil.role === 'admin' || String(email || '').toLowerCase() === EMAIL_ADMIN_LMS
      if (!pengampu && !adminOk) {
        throw new HttpsError('permission-denied', 'Hanya pengampu lomba atau admin yang boleh menghitung ulang.')
      }
    } else if (isTka) {
      if (!bolehTkaGlobal(profil, email)) {
        // Wali 6A/6B boleh untuk rombelnya — cek setelah ada jawaban
        const wali = Array.isArray(profil.waliKelas) ? profil.waliKelas : []
        const okWali = wali.some((k) => KELAS_TKA.includes(String(k).toUpperCase()))
        if (!okWali && profil.role !== 'admin') {
          throw new HttpsError('permission-denied', 'Anda tidak berhak menghitung ulang nilai kuis TKA ini.')
        }
      }
    } else {
      if (profil.role !== 'admin') {
        const kelasUtama = String(kuis.kelas || '').toUpperCase()
        const kelasList = Array.isArray(kuis.kelasList)
          ? kuis.kelasList.map((x) => String(x).toUpperCase())
          : []
        const kandidat = new Set()
        if (kelasUtama) kandidat.add(kelasUtama)
        for (const k of kelasList) if (k) kandidat.add(k)
        let ada = false
        for (const k of kandidat) {
          if (bolehMapelKelas(profil, mapel, k)) {
            ada = true
            break
          }
        }
        if (kandidat.size > 0 && !ada) {
          throw new HttpsError('permission-denied', 'Anda bukan pengampu kelas×mapel kuis ini.')
        }
      }
    }

    const snap = await db.collection('lms_jawaban').where('kuisId', '==', kuisId).get()
    if (snap.empty) {
      return {
        ok: true,
        diubah: 0,
        total: 0,
        pesan: 'Tidak ada dokumen jawaban untuk dihitung ulang.',
      }
    }

    // TKA non-global: pastikan semua kelas jawaban boleh diakses
    if (isTka && !bolehTkaGlobal(profil, email)) {
      for (const d of snap.docs) {
        const k = String(d.data().kelas || '').toUpperCase()
        if (k && !bolehTka(profil, email, k)) {
          throw new HttpsError(
            'permission-denied',
            `Anda tidak berhak menghitung ulang jawaban siswa kelas ${k}.`,
          )
        }
      }
    }

    let diubah = 0
    let batch = db.batch()
    let ops = 0
    const MAX_OPS = 400

    for (const d of snap.docs) {
      const data = d.data()
      const hasil = hitungUlangSatu(soalList, data)
      const skorLama = Number(data.skorOtomatis) || 0
      const totalLama = Number(data.totalPoin) || 0
      // Selalu tulis agar detail.benar/skor per soal ikut kunci baru
      batch.update(d.ref, {
        skorOtomatis: hasil.skorOtomatis,
        totalPoin: hasil.totalPoin,
        detail: hasil.detail,
        status: hasil.status,
        dihitungUlangPada: FieldValue.serverTimestamp(),
        dihitungUlangOleh: uid,
      })
      diubah += 1
      ops += 1
      if (ops >= MAX_OPS) {
        await batch.commit()
        batch = db.batch()
        ops = 0
      }
      void skorLama
      void totalLama
    }
    if (ops > 0) {
      await batch.commit()
    }

    // Catatan di dokumen kuis (audit ringan)
    try {
      await db.doc(`lms_kuis/${kuisId}`).update({
        terakhirHitungUlangPada: FieldValue.serverTimestamp(),
        terakhirHitungUlangOleh: uid,
        terakhirHitungUlangJumlah: diubah,
      })
    } catch (e) {
      logger.warn('Gagal menulis audit hitung ulang di kuis', { kuisId, err: String(e) })
    }

    logger.info('hitungUlangNilaiKuisLms selesai', { kuisId, diubah, uid })

    return {
      ok: true,
      diubah,
      total: snap.size,
      pesan: `Nilai dihitung ulang untuk ${diubah} dari ${snap.size} jawaban.`,
    }
  },
)
