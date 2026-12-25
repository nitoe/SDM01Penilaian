/**
 * Sinkron skor kuis LMS (online/offline) → nilai Penilaian.
 * - latihan: ditolak
 * - slm → nilai_tp.slm  (AGREGAT rata-rata semua tugas+kuis SLM terkait TP yang sama; rincian di
 *         slmKomponen — lihat agregasiSlmLms.js v2)
 * - sts → nilai_sts.nilai
 * - sas → nilai_sas.nilai
 *
 * Kuis yang PINDAH JENIS (mis. SLM → SAS) dibersihkan saat disinkron ulang, dan TP STS/SAS dimasukkan ke
 * asesmen_cakupan (ANTIREGRESI §Sinkron.UbahJenis) — sama dengan sinkronNilaiTugasLms.
 *
 * Deploy: firebase deploy --only functions:sinkronNilaiKuisLms
 */
import { onCall, HttpsError } from 'firebase-functions/v2/https'
import { getFirestore, FieldValue } from 'firebase-admin/firestore'
import { logger } from 'firebase-functions'
import {
  bersihkanAsesmenLama,
  bersihkanKomponenSlm,
  capPeriodeSlm,
  jawabanTerbaruPerSiswa,
  kumpulkanSkorSlm,
  pastikanCakupanAsesmen,
  petakanRombelTujuan,
  normNama,
  resolveTpIds,
  tingkatanDariKelas,
  tulisNilaiTpSlm,
} from './agregasiSlmLms.js'

function bolehMapelKelas(profil, mapel, kelas) {
  if (!profil || profil.aktif === false) return false
  if (profil.role === 'admin') return true
  if (!['guru', 'guru_akademik', 'guru_tahsin_tahfizh'].includes(profil.role)) return false
  const pk = Array.isArray(profil.penugasanKelasMapel) ? profil.penugasanKelasMapel : []
  if (pk.includes(`${kelas}::${mapel}`)) return true
  const wali = Array.isArray(profil.waliKelas) ? profil.waliKelas : []
  return wali.includes(kelas)
}

function skor100(skor, total) {
  if (!total || total <= 0) return 0
  return Math.round((Number(skor) / Number(total)) * 1000) / 10
}

export const sinkronNilaiKuisLms = onCall(
  { region: 'asia-southeast2', maxInstances: 5, timeoutSeconds: 120 },
  async (request) => {
    if (!request.auth) throw new HttpsError('unauthenticated', 'Harus login.')
    if (request.auth.token?.lmsSiswa === true) {
      throw new HttpsError('permission-denied', 'Akun siswa tidak boleh sinkron nilai.')
    }

    const kuisId = request.data?.kuisId
    if (typeof kuisId !== 'string' || !kuisId) {
      throw new HttpsError('invalid-argument', 'kuisId wajib.')
    }
    const overwrite = request.data?.overwrite !== false

    const db = getFirestore()
    const uid = request.auth.uid
    const profilSnap = await db.doc(`users/${uid}`).get()
    if (!profilSnap.exists) throw new HttpsError('permission-denied', 'Profil tidak ditemukan.')
    const profil = profilSnap.data()

    const kuisSnap = await db.doc(`lms_kuis/${kuisId}`).get()
    if (!kuisSnap.exists) throw new HttpsError('not-found', 'Kuis tidak ditemukan.')
    const kuis = kuisSnap.data()
    const kelas = String(kuis.kelas || '').toUpperCase()
    const mapel = String(kuis.mapel || '').trim()
    const jenis = String(kuis.jenisPenilaian || 'latihan')

    if (!bolehMapelKelas(profil, mapel, kelas)) {
      throw new HttpsError('permission-denied', 'Bukan pengampu kelas×mapel ini.')
    }
    if (jenis === 'latihan') {
      throw new HttpsError(
        'failed-precondition',
        'Kuis latihan tidak masuk nilai rapor. Ubah jenis penilaian ke SLM/STS/SAS dulu.',
      )
    }
    if (!['slm', 'sts', 'sas'].includes(jenis)) {
      throw new HttpsError('failed-precondition', `Jenis penilaian tidak dikenal: ${jenis}`)
    }

    const labels = [
      ...(Array.isArray(kuis.tpIds) ? kuis.tpIds : []),
      ...(Array.isArray(kuis.tpNamaList) ? kuis.tpNamaList : []),
    ]
    const uniqueLabels = [...new Set(labels.map(String).filter(Boolean))]
    if (uniqueLabels.length === 0) {
      throw new HttpsError(
        'failed-precondition',
        'Kuis belum punya daftar TP. Isi TP di Atur kuis sebelum sinkron.',
      )
    }

    const tpList = await resolveTpIds(db, mapel, kelas, uniqueLabels)
    if (tpList.length === 0) {
      throw new HttpsError(
        'failed-precondition',
        'TP di kuis tidak cocok dengan data tp_kktp (nama/mapel/kelas). Periksa penamaan TP.',
      )
    }

    // Periode: argumen klien → field dokumen kuis (migrasi) → config/akademik → default sekolah
    const cfgSnap = await db.doc('config/akademik').get()
    const cfg = cfgSnap.exists ? cfgSnap.data() : {}
    const semArg = request.data?.semester
    const semDoc = kuis.semester
    const semCfg = cfg.semesterAktif ?? cfg.semester
    const semester =
      semArg === '1' || semArg === '2'
        ? semArg
        : semDoc === '1' || semDoc === '2'
          ? semDoc
          : semCfg === '2'
            ? '2'
            : semCfg === '1'
              ? '1'
              : '2'
    const taArg =
      typeof request.data?.tahunAjaran === 'string' ? request.data.tahunAjaran.trim() : ''
    const taDoc = typeof kuis.tahunAjaran === 'string' ? String(kuis.tahunAjaran).trim() : ''
    const taCfg = String(cfg.tahunAjaran || cfg.tahun || '').trim()
    const tahunAjaran = taArg || taDoc || taCfg || '2026/2027'
    const tingkatan = tingkatanDariKelas(kelas)

    const jawSnap = await db.collection('lms_jawaban').where('kuisId', '==', kuisId).get()
    const semua = jawSnap.docs.map((d) => ({ _id: d.id, ...d.data() }))
    const terbaru = jawabanTerbaruPerSiswa(semua).filter((j) => j.siswaId)

    if (terbaru.length === 0) {
      throw new HttpsError('failed-precondition', 'Belum ada jawaban siswa untuk disinkronkan.')
    }

    const nilaiPerTpKuis =
      kuis.nilaiPerTp && typeof kuis.nilaiPerTp === 'object' ? kuis.nilaiPerTp : null

    let ditulis = 0
    let dilewati = 0
    const koleksi = jenis === 'slm' ? 'nilai_tp' : jenis === 'sts' ? 'nilai_sts' : 'nilai_sas'
    const namaBySiswa = new Map()
    for (const j of terbaru) {
      if (j.siswaId && j.siswaNama) namaBySiswa.set(String(j.siswaId), String(j.siswaNama))
    }
    const npMap = new Map()
    if (nilaiPerTpKuis) for (const [key, v] of Object.entries(nilaiPerTpKuis)) npMap.set(normNama(key), v)

    // Rombel tujuan: induk + rombel paralel yang diberi kuis ini dan boleh ditulis pengguna.
    const { tujuan, tanpaTp, tidakBerhak } = await petakanRombelTujuan(db, {
      kelas,
      kelasList: kuis.kelasList,
      tpList,
      mapelUtama: mapel,
      boleh: (m, k) => bolehMapelKelas(profil, m, k),
    })
    const rombel = []
    let agregatMeta = null
    const bersih = { slmDiperbarui: 0, slmDihapus: 0, slmDilewatiManual: 0, asesmenDihapus: 0 }
    const cakupan = { tpDitambah: 0, dokDibuat: 0 }

    for (const tj of tujuan) {
      const kelasT = tj.kelas
      const tpListT = tj.tpList
      const tinggiT = tingkatanDariKelas(kelasT)
      const ditulisAwal = ditulis

      if (jenis === 'slm') {
        // SLM: rata-rata semua tugas+kuis SLM rombel ini yang terkait TP (bukan skor kuis ini saja)
        const hasil = await kumpulkanSkorSlm(db, {
          kelas: kelasT,
          tpTargets: tpListT,
          semester,
          tahunAjaran,
        })
        if (kelasT === kelas) agregatMeta = hasil.meta
        logger.info('sinkronNilaiKuisLms agregasi SLM', { kelas: kelasT, ...hasil.meta })
        const r = await tulisNilaiTpSlm(db, {
          tpList: tpListT,
          mapelUtama: mapel,
          hasil,
          kelas: kelasT,
          semester,
          tahunAjaran,
          uid,
          overwrite,
          sumber: { sumberKuisId: kuisId },
          namaBySiswa,
        })
        ditulis += r.ditulis
        dilewati += r.dilewati
      } else {
        for (const tp of tpListT) {
          const mapelTp = tp.mapel || mapel
          const existingSnap = await db
            .collection(koleksi)
            .where('tpId', '==', tp.id)
            .where('mapel', '==', mapelTp)
            .where('kelas', '==', kelasT)
            .where('semester', '==', semester)
            .where('tahunAjaran', '==', tahunAjaran)
            .get()
          const existingBySiswa = new Map()
          existingSnap.docs.forEach((d) => {
            const sid = d.data().siswaId
            if (sid) existingBySiswa.set(String(sid), d.id)
          })
          let batch = db.batch()
          let ops = 0
          for (const j of terbaru) {
            const siswaId = String(j.siswaId)
            const kj = String(j.kelas || kelas).toUpperCase()
            if (kj !== kelasT) {
              if (kelasT === kelas) dilewati++ // rombel lain
              continue
            }
            const foundId = existingBySiswa.get(siswaId)
            if (foundId && !overwrite) {
              dilewati++
              continue
            }
            let nilai = skor100(j.skorOtomatis, j.totalPoin)
            const manual = npMap.get(normNama(tp.nama)) ?? npMap.get(normNama(tp.id))
            if (typeof manual === 'number' && Number.isFinite(manual)) nilai = manual
            nilai = Math.round(Math.max(0, Math.min(100, Number(nilai) || 0)) * 100) / 100
            const base = {
              tpId: tp.id,
              siswaId,
              mapel: mapelTp,
              kelas: kelasT,
              tingkatan: tinggiT,
              semester,
              tahunAjaran,
              nilai,
              updatedAt: FieldValue.serverTimestamp(),
              updatedBy: uid,
              sumberKuisId: kuisId,
            }
            if (j.siswaNama) base.siswaNama = String(j.siswaNama)
            if (foundId) {
              batch.update(db.doc(`${koleksi}/${foundId}`), base)
            } else {
              batch.set(db.collection(koleksi).doc(), {
                ...base,
                createdAt: FieldValue.serverTimestamp(),
                createdBy: uid,
              })
            }
            ditulis++
            ops++
            if (ops >= 400) {
              await batch.commit()
              batch = db.batch()
              ops = 0
            }
          }
          if (ops > 0) await batch.commit()
        }
      }
      const ditulisRombel = ditulis - ditulisAwal

      // STS/SAS: TP harus masuk asesmen_cakupan, kalau tidak Penilaian tidak menampilkan/menghitungnya.
      if (jenis !== 'slm' && ditulisRombel > 0) {
        const c = await pastikanCakupanAsesmen(db, {
          jenis,
          tpList: tpListT,
          mapelUtama: mapel,
          kelas: kelasT,
          semester,
          tahunAjaran,
          uid,
        })
        cakupan.tpDitambah += c.tpDitambah
        cakupan.dokDibuat += c.dokDibuat
      }

      // Bersihkan sisa jenis lama kuis ini (SLM ↔ STS/SAS, atau TP yang dilepas).
      if (jenis !== 'slm') {
        const b = await bersihkanKomponenSlm(db, {
          sumberJenis: 'kuis',
          sumberId: kuisId,
          tpList: tpListT,
          mapelUtama: mapel,
          kelas: kelasT,
          semester,
          tahunAjaran,
          uid,
          muatHasil: () => kumpulkanSkorSlm(db, { kelas: kelasT, tpTargets: tpListT, semester, tahunAjaran }),
        })
        bersih.slmDiperbarui += b.diperbarui
        bersih.slmDihapus += b.dihapus
        bersih.slmDilewatiManual += b.dilewatiManual
      }
      const a = await bersihkanAsesmenLama(db, {
        sumberField: 'sumberKuisId',
        sumberId: kuisId,
        koleksiSaatIni: koleksi,
        tpPerKelas: new Map([[kelasT, new Set(tpListT.map((t) => String(t.id)))]]),
        semester,
        tahunAjaran,
      })
      bersih.asesmenDihapus += a.dihapus

      rombel.push({ kelas: kelasT, nTp: tpListT.length, ditulis: ditulisRombel })
    }

    if (jenis === 'slm') await capPeriodeSlm(kuisSnap.ref, kuis, semester, tahunAjaran)

    // tandai kuis
    await kuisSnap.ref.update({
      terakhirSinkronAt: FieldValue.serverTimestamp(),
      terakhirSinkronOleh: uid,
      terakhirSinkronRingkas: {
        jenis,
        nSiswa: terbaru.length,
        nTp: tpList.length,
        ditulis,
        dilewati,
        ...(agregatMeta
          ? { agregat: { metode: 'rata', nTugas: agregatMeta.nTugas, nKuis: agregatMeta.nKuis } }
          : {}),
        semester,
        tahunAjaran,
        rombel,
        dibersihkan: bersih,
        cakupan,
      },
      updatedAt: FieldValue.serverTimestamp(),
    })

    logger.info('sinkronNilaiKuisLms', { kuisId, jenis, ditulis, dilewati, uid })

    return {
      ok: true,
      jenis,
      semester,
      tahunAjaran,
      nSiswa: terbaru.length,
      nTp: tpList.length,
      tp: tpList.map((t) => t.nama),
      ditulis,
      dilewati,
      koleksi,
      rombel,
      rombelTanpaTp: tanpaTp,
      rombelTidakBerhak: tidakBerhak,
      dibersihkan: bersih,
      cakupan,
    }
  },
)
