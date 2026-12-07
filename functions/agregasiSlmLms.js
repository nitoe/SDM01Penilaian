/**
 * Agregasi skor SLM dari banyak sumber LMS (tugas + kuis) per siswa × TP (v2).
 * Dipakai sinkronNilaiTugasLms & sinkronNilaiKuisLms agar nilai_tp.slm
 * = rata-rata SEMUA asesmen SLM terkait TP, bukan hanya sinkron terakhir.
 *
 * Aturan (ANTIREGRESI §SLM-Agregasi):
 * - Cocokkan TP lewat id tp_kktp yang di-resolve per dokumen dalam mapel dokumennya sendiri
 *   (bukan filter mapel tugas yang disinkron) → proyek lintas mapel tidak saling menimpa.
 * - Tugas diarsipkan TETAP dihitung (arsip hanya menyembunyikan dari dashboard).
 * - Kuis dibaca lewat tpIds/tpNamaList (+ tpList/tpId/tpNama legacy).
 * - Tugas/kuis yang DIBAGIKAN ke rombel paralel (kelasList) ikut dihitung untuk rombel tujuan:
 *   TP dipetakan ke TP rombel tujuan lewat nama+mapel (tp_kktp per rombel), dan hanya
 *   rekaman siswa rombel tujuan yang dihitung.
 * - Periode: dokumen yang sudah dicap `periodeSlm` (semester+tahun ajaran saat disinkron)
 *   tidak dihitung pada periode lain. Dokumen tanpa cap tetap dihitung (perilaku lama).
 * - Kuis: satu jawaban terbaru per siswa. Rincian komponen disimpan (slmKomponen).
 *
 * v3 (ANTIREGRESI §Sinkron.UbahJenis): sumber yang PINDAH JENIS (SLM → STS/SAS atau sebaliknya) tidak
 * boleh meninggalkan nilai lama. `bersihkanKomponenSlm` mencabut komponen sumber itu dari nilai_tp.slm,
 * `bersihkanAsesmenLama` menghapus nilai_sts/nilai_sas turunan sumber itu di koleksi yang salah, dan
 * `pastikanCakupanAsesmen` memasukkan TP ke asesmen_cakupan (tanpa itu STS/SAS tidak dihitung rapor).
 */
import { logger } from 'firebase-functions'
import { FieldValue } from 'firebase-admin/firestore'

export function tingkatanDariKelas(kelas) {
  const m = String(kelas || '').match(/^(\d+)/)
  return m ? m[1] : String(kelas || '')
}

/** Normalisasi nama TP: huruf kecil, spasi rapat, tanpa awalan «TP 3.». */
export function normNama(s) {
  return String(s ?? '')
    .replace(/[\r\n\u2028\u2029]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
    .replace(/^tp\s*\d+\s*[.:)\-]*\s*/, '')
}

function skor100(skor, total) {
  if (total == null || Number(total) <= 0) return null
  if (skor == null || Number.isNaN(Number(skor))) return null
  return Math.round((Number(skor) / Number(total)) * 1000) / 10
}

function millisJawaban(j) {
  for (const c of [j.createdAt, j.updatedAt]) {
    if (c && typeof c.toMillis === 'function') return c.toMillis()
    if (c && typeof c._seconds === 'number') return c._seconds * 1000
    if (typeof c === 'number') return c
  }
  return 0
}

/** Satu jawaban terbaru per siswa (percobaan terbesar, lalu waktu terbaru). */
export function jawabanTerbaruPerSiswa(docs) {
  const map = new Map()
  for (const j of docs) {
    const key = j.siswaId || j.siswaUid
    if (!key) continue
    const prev = map.get(key)
    if (!prev) {
      map.set(key, j)
      continue
    }
    const perc = Number(j.percobaan) || 0
    const percP = Number(prev.percobaan) || 0
    if (perc > percP || (perc === percP && millisJawaban(j) >= millisJawaban(prev))) map.set(key, j)
  }
  return [...map.values()]
}

/** Id dokumen bobot SLM — HARUS sama dengan idBobotSlm() di LMS (src/lib/rekapNilai.ts). */
export function idBobotSlm(kelas, mapel, tpId) {
  const mapelSlug = String(mapel || '').trim().replace(/\s+/g, '_').replace(/[\/\\#?[\]]/g, '-')
  return `${String(kelas).toUpperCase()}__${mapelSlug}__${tpId}`
}

/**
 * Bobot per sumber untuk satu TP, meniru gabungSumberDenganBobot() di LMS:
 * bila dokumen bobot tersimpan mencakup SEMUA sumber terdeteksi → pakai bobot itu;
 * selain itu (sumber baru / belum diatur) → rata (bobot sama).
 */
export function bobotSumber(kunciTerdeteksi, dokBobot) {
  const peta = new Map()
  const saved = new Map()
  if (dokBobot && Array.isArray(dokBobot.sumber)) {
    for (const x of dokBobot.sumber) {
      if (x && x.id && typeof x.bobot === 'number' && x.bobot > 0) saved.set(String(x.id), x.bobot)
    }
  }
  const lengkap = kunciTerdeteksi.length > 0 && kunciTerdeteksi.every((k) => saved.has(k))
  for (const k of kunciTerdeteksi) peta.set(k, lengkap ? saved.get(k) : 1)
  return peta
}

/** Nilai berbobot (1 desimal) — sama dengan hitungNilaiBerbobot() di LMS. */
export function nilaiBerbobot(komp) {
  let sum = 0
  let tot = 0
  for (const k of komp) {
    const b = typeof k.bobot === 'number' && k.bobot > 0 ? k.bobot : 0
    if (b <= 0 || typeof k.nilai !== 'number') continue
    sum += k.nilai * b
    tot += b
  }
  return tot > 0 ? Math.round((sum / tot) * 10) / 10 : null
}

function clamp100(n) {
  return Math.round(Math.max(0, Math.min(100, Number(n))) * 100) / 100
}

/**
 * Penyelesai label TP (id dokumen atau nama) → {id, nama} dari tp_kktp, dengan cache.
 * Logika sama dengan resolveTpIds lama (id dulu, lalu nama dalam mapel+kelas, cadangan tingkatan).
 */
export function buatPenyelesaiTp(db, kelas) {
  const tingkatan = tingkatanDariKelas(kelas)
  const cacheMapel = new Map()
  const cacheId = new Map()

  async function dokMapel(mapel) {
    const key = String(mapel || '').trim()
    if (cacheMapel.has(key)) return cacheMapel.get(key)
    let docs = []
    try {
      const q = await db.collection('tp_kktp').where('kelas', '==', kelas).where('mapel', '==', key).get()
      docs = q.docs
      if (docs.length === 0) {
        const q2 = await db.collection('tp_kktp').where('mapel', '==', key).get()
        docs = q2.docs.filter((d) => {
          const k = String(d.data().kelas || '')
          return k === kelas || k === tingkatan || k.startsWith(tingkatan)
        })
      }
    } catch (e) {
      logger.warn('penyelesaiTp: query tp_kktp gagal', key, e)
    }
    cacheMapel.set(key, docs)
    return docs
  }

  async function dokId(id) {
    if (cacheId.has(id)) return cacheId.get(id)
    let hasil = null
    try {
      const s = await db.doc(`tp_kktp/${id}`).get()
      if (s.exists)
        hasil = { id, nama: String(s.data().namaTp || s.data().nama || id), mapel: String(s.data().mapel || '') }
    } catch (e) {
      logger.warn('penyelesaiTp: get tp_kktp gagal', id, e)
    }
    cacheId.set(id, hasil)
    return hasil
  }

  async function resolve(mapel, labels) {
    const out = []
    const seen = new Set()
    const tambah = (tp) => {
      if (!tp || seen.has(tp.id)) return
      seen.add(tp.id)
      out.push(tp)
    }
    const sisa = []
    for (const label of labels) {
      const s = String(label || '').trim()
      if (!s) continue
      const byId = await dokId(s)
      if (byId) tambah(byId)
      else sisa.push(s)
    }
    if (sisa.length) {
      const docs = await dokMapel(mapel)
      for (const s of sisa) {
        const n = normNama(s)
        const found = docs.find((d) => normNama(d.data().namaTp || d.data().nama) === n)
        if (found)
          tambah({
            id: found.id,
            nama: String(found.data().namaTp || found.data().nama || s),
            mapel: String(found.data().mapel || mapel || ''),
          })
      }
    }
    return out
  }

  return { resolve }
}

/** Kompatibel dengan versi lama: resolve satu daftar label dalam satu mapel. */
export async function resolveTpIds(db, mapel, kelas, labels) {
  return buatPenyelesaiTp(db, kelas).resolve(mapel, labels)
}

function jenisTugas(d) {
  const j = d.jenisPenilaian
  return j === 'latihan' || j === 'sts' || j === 'sas' || j === 'slm' ? j : 'slm' // legacy = SLM
}
function jenisKuis(d) {
  const j = d.jenisPenilaian
  return j === 'latihan' || j === 'sts' || j === 'sas' || j === 'slm' ? j : 'latihan'
}

/** Label TP tugas dikelompokkan per mapel asal TP: Map<mapel, string[]>. */
function labelTugasPerMapel(d) {
  const per = new Map()
  const add = (mapel, label) => {
    const m = String(mapel || d.mapel || '').trim()
    const l = String(label || '').trim()
    if (!l) return
    if (!per.has(m)) per.set(m, [])
    per.get(m).push(l)
  }
  if (Array.isArray(d.tpList)) {
    for (const t of d.tpList) {
      if (!t) continue
      if (t.id) add(t.mapel, t.id)
      if (t.nama) add(t.mapel, t.nama)
    }
  }
  if (d.tpId) add(d.mapel, d.tpId)
  if (d.tpNama) add(d.mapel, d.tpNama)
  return per
}

function labelKuis(d) {
  const labels = []
  for (const k of ['tpIds', 'tpNamaList']) {
    if (Array.isArray(d[k])) for (const x of d[k]) if (x) labels.push(String(x))
  }
  if (Array.isArray(d.tpList)) {
    for (const t of d.tpList) {
      if (!t) continue
      if (t.id) labels.push(String(t.id))
      if (t.nama) labels.push(String(t.nama))
    }
  }
  if (d.tpId) labels.push(String(d.tpId))
  if (d.tpNama) labels.push(String(d.tpNama))
  return labels
}

/** Rekaman tanpa kelas dianggap milik rombel induk dokumen (bukan rombel tujuan pembagian). */
function kelasCocok(kelasRekaman, kelasTarget, kelasInduk) {
  const k = String(kelasRekaman || '').trim().toUpperCase()
  return k ? k === kelasTarget : kelasInduk === kelasTarget
}

function mapelSama(a, b) {
  const x = normNama(a)
  const y = normNama(b)
  return !x || !y || x === y
}

/** Dokumen sudah dicap periode lain? (cap diberi saat sinkron; tanpa cap = ikut dihitung) */
function periodeLain(d, semester, tahunAjaran) {
  const p = d.periodeSlm
  if (!p || !semester || !tahunAjaran) return false
  return String(p.semester) !== String(semester) || String(p.tahunAjaran) !== String(tahunAjaran)
}

/** Id TP target (rombel C) yang dirujuk dokumen berinduk rombel P. */
function targetDariDok(resolved, kelasInduk, kelasTarget, tpTargets) {
  const out = new Set()
  if (kelasInduk === kelasTarget) {
    const ids = new Set(tpTargets.map((t) => String(t.id)))
    for (const tp of resolved) if (ids.has(tp.id)) out.add(tp.id)
    return out
  }
  for (const tp of resolved) {
    const n = normNama(tp.nama)
    const t = tpTargets.find((x) => normNama(x.nama) === n && mapelSama(x.mapel, tp.mapel))
    if (t) out.add(String(t.id))
  }
  return out
}

async function dokKelasAtauDibagikan(db, koleksi, kelasU) {
  const hasil = new Map()
  for (const q of [
    db.collection(koleksi).where('kelas', '==', kelasU),
    db.collection(koleksi).where('kelasList', 'array-contains', kelasU),
  ]) {
    try {
      for (const d of (await q.get()).docs) hasil.set(d.id, d)
    } catch (e) {
      logger.warn(`agregasiSlm: query ${koleksi} gagal`, e)
    }
  }
  return [...hasil.values()]
}

/**
 * Kumpulkan skor SLM per siswa per TP dari seluruh tugas+kuis yang berlaku untuk rombel `kelas`
 * (dibuat di rombel itu atau dibagikan ke sana).
 * @param {{kelas: string, tpTargets: {id: string, nama?: string, mapel?: string}[], semester?: string, tahunAjaran?: string}} p
 * @returns {{skor: Map<string, Map<string, number[]>>, komponen: Map<string, Map<string, object[]>>, meta: object}}
 */
export async function kumpulkanSkorSlm(db, { kelas, tpTargets, semester, tahunAjaran }) {
  const kelasU = String(kelas || '').toUpperCase()
  const skor = new Map()
  const komponen = new Map()
  const meta = { nTugas: 0, nKuis: 0, tugasIds: [], kuisIds: [] }
  const penyelesaiPer = new Map()
  const penyelesaiUntuk = (k) => {
    if (!penyelesaiPer.has(k)) penyelesaiPer.set(k, buatPenyelesaiTp(db, k))
    return penyelesaiPer.get(k)
  }

  function push(siswaId, tpId, nilai, info) {
    if (nilai == null || Number.isNaN(Number(nilai))) return
    const sid = String(siswaId)
    const tid = String(tpId)
    const v = clamp100(nilai)
    if (!skor.has(sid)) skor.set(sid, new Map())
    if (!komponen.has(sid)) komponen.set(sid, new Map())
    if (!skor.get(sid).has(tid)) skor.get(sid).set(tid, [])
    if (!komponen.get(sid).has(tid)) komponen.get(sid).set(tid, [])
    skor.get(sid).get(tid).push(v)
    komponen.get(sid).get(tid).push({ ...info, nilai: v })
  }

  // ---- Tugas SLM (termasuk yang diarsipkan & yang dibagikan ke rombel ini) ----
  const tugasDocs = await dokKelasAtauDibagikan(db, 'lms_tugas', kelasU)
  const tugasRelevan = new Map() // id -> {data, ids}
  for (const d of tugasDocs) {
    const data = d.data()
    if (jenisTugas(data) !== 'slm' || periodeLain(data, semester, tahunAjaran)) continue
    const induk = String(data.kelas || '').toUpperCase()
    const resolved = []
    for (const [mapel, labels] of labelTugasPerMapel(data)) {
      resolved.push(...(await penyelesaiUntuk(induk).resolve(mapel, labels)))
    }
    const ids = targetDariDok(resolved, induk, kelasU, tpTargets)
    if (ids.size) tugasRelevan.set(d.id, { data, ids, induk })
  }
  meta.nTugas = tugasRelevan.size
  meta.tugasIds = [...tugasRelevan.keys()]

  const idsTugas = meta.tugasIds
  for (let i = 0; i < idsTugas.length; i += 30) {
    const batch = idsTugas.slice(i, i + 30)
    try {
      const ns = await db.collection('lms_nilai_tugas').where('tugasId', 'in', batch).get()
      for (const nd of ns.docs) {
        const n = nd.data()
        const info = tugasRelevan.get(String(n.tugasId || ''))
        if (!info || !n.siswaId) continue
        if (typeof n.nilai !== 'number' || Number.isNaN(n.nilai)) continue
        if (!kelasCocok(n.kelas, kelasU, info.induk)) continue
        for (const tpId of info.ids) {
          push(n.siswaId, tpId, n.nilai, {
            jenis: 'tugas',
            id: String(n.tugasId),
            judul: String(info.data.judul || 'Tugas'),
          })
        }
      }
    } catch (e) {
      logger.warn('agregasiSlm: query lms_nilai_tugas gagal', e)
    }
  }

  // ---- Kuis SLM ----
  const kuisDocs = await dokKelasAtauDibagikan(db, 'lms_kuis', kelasU)
  const kuisRelevan = []
  for (const d of kuisDocs) {
    const data = d.data()
    if (jenisKuis(data) !== 'slm' || data.lombaId || periodeLain(data, semester, tahunAjaran)) continue
    const induk = String(data.kelas || '').toUpperCase()
    const resolved = await penyelesaiUntuk(induk).resolve(data.mapel, labelKuis(data))
    const ids = targetDariDok(resolved, induk, kelasU, tpTargets)
    const tps = resolved
      .map((t) => {
        if (induk === kelasU) return ids.has(t.id) ? t : null
        const n = normNama(t.nama)
        const tg = tpTargets.find((x) => normNama(x.nama) === n && mapelSama(x.mapel, t.mapel))
        return tg ? { id: String(tg.id), nama: t.nama, mapel: t.mapel } : null
      })
      .filter(Boolean)
    if (tps.length) kuisRelevan.push({ id: d.id, data, tps })
  }
  meta.nKuis = kuisRelevan.length
  meta.kuisIds = kuisRelevan.map((k) => k.id)

  for (const k of kuisRelevan) {
    const npt = k.data.nilaiPerTp && typeof k.data.nilaiPerTp === 'object' ? k.data.nilaiPerTp : null
    const npMap = new Map()
    if (npt) for (const [key, v] of Object.entries(npt)) npMap.set(normNama(key), v)
    try {
      const jaw = await db.collection('lms_jawaban').where('kuisId', '==', k.id).get()
      const terbaru = jawabanTerbaruPerSiswa(jaw.docs.map((jd) => ({ ...jd.data(), _id: jd.id })))
      for (const j of terbaru) {
        const siswaId = j.siswaId || j.siswaUid
        if (!siswaId || !kelasCocok(j.kelas, kelasU, String(k.data.kelas || '').toUpperCase())) continue
        let dasar = skor100(j.skorOtomatis, j.totalPoin)
        if (dasar == null && typeof j.skorAkhir === 'number') dasar = j.skorAkhir
        if (dasar == null && typeof j.nilai === 'number') dasar = j.nilai
        for (const tp of k.tps) {
          let nilai = dasar
          const manual = npMap.get(normNama(tp.nama)) ?? npMap.get(normNama(tp.id))
          if (typeof manual === 'number' && Number.isFinite(manual)) nilai = manual
          push(siswaId, tp.id, nilai, { jenis: 'kuis', id: k.id, judul: String(k.data.judul || 'Kuis') })
        }
      }
    } catch (e) {
      logger.warn('agregasiSlm: query lms_jawaban gagal', k.id, e)
    }
  }

  // ---- Bobot per sumber (lms_bobot_slm), sama dengan layar Rekap Nilai LMS ----
  const sumberPerTp = new Map() // tpId -> Set<'tugas:id' | 'kuis:id'>
  const tambahSumber = (tpId, kunci) => {
    if (!sumberPerTp.has(tpId)) sumberPerTp.set(tpId, new Set())
    sumberPerTp.get(tpId).add(kunci)
  }
  for (const [id, info] of tugasRelevan) for (const tpId of info.ids) tambahSumber(String(tpId), `tugas:${id}`)
  for (const k of kuisRelevan) for (const tp of k.tps) tambahSumber(String(tp.id), `kuis:${k.id}`)
  const bobotPerTp = new Map()
  for (const [tpId, kunci] of sumberPerTp) {
    const tp = tpTargets.find((t) => String(t.id) === tpId)
    let dok = null
    try {
      const snap = await db.doc(`lms_bobot_slm/${idBobotSlm(kelasU, tp?.mapel || '', tpId)}`).get()
      if (snap.exists) dok = snap.data()
    } catch (e) {
      logger.warn('agregasiSlm: baca lms_bobot_slm gagal', e)
    }
    bobotPerTp.set(tpId, bobotSumber([...kunci], dok))
  }
  for (const perTp of komponen.values()) {
    for (const [tpId, arr] of perTp) {
      const peta = bobotPerTp.get(tpId)
      for (const k of arr) k.bobot = peta?.get(`${k.jenis}:${k.id}`) ?? 1
    }
  }
  meta.bobotKustom = [...bobotPerTp.values()].some((m) => [...m.values()].some((v) => v !== 1))

  return { skor, komponen, meta }
}

export function rataSkor(arr) {
  if (!arr || arr.length === 0) return null
  return clamp100(arr.reduce((a, b) => a + b, 0) / arr.length)
}

export function nilaiAgregat(skorMap, siswaId, tpId) {
  const m = skorMap.get(String(siswaId))
  return m ? rataSkor(m.get(String(tpId))) : null
}

/**
 * Tulis nilai_tp.slm (rata-rata komponen) + slmKomponen untuk semua siswa yang punya skor pada TP.
 * Dipakai bersama oleh kedua CF sinkron (satu implementasi — jangan duplikasi).
 */
export async function tulisNilaiTpSlm(
  db,
  { tpList, mapelUtama, hasil, kelas, semester, tahunAjaran, uid, overwrite, sumber, namaBySiswa },
) {
  const kelasU = String(kelas).toUpperCase()
  const tingkatan = tingkatanDariKelas(kelasU)
  let ditulis = 0
  let dilewati = 0
  for (const tp of tpList) {
    const mapel = tp.mapel || mapelUtama
    const snap = await db
      .collection('nilai_tp')
      .where('tpId', '==', tp.id)
      .where('mapel', '==', mapel)
      .where('kelas', '==', kelasU)
      .where('semester', '==', semester)
      .where('tahunAjaran', '==', tahunAjaran)
      .get()
    const ada = new Map()
    snap.docs.forEach((d) => {
      const sid = d.data().siswaId
      if (sid) ada.set(String(sid), d.id)
    })
    let batch = db.batch()
    let ops = 0
    for (const [siswaId, perTp] of hasil.skor) {
      const arr = perTp.get(String(tp.id))
      if (!arr || !arr.length) continue
      const foundId = ada.get(siswaId)
      if (foundId && !overwrite) {
        dilewati++
        continue
      }
      const komp = hasil.komponen.get(siswaId)?.get(String(tp.id)) || []
      const base = {
        tpId: tp.id,
        siswaId,
        mapel,
        kelas: kelasU,
        tingkatan,
        semester,
        tahunAjaran,
        slm: nilaiBerbobot(komp) ?? rataSkor(arr),
        slmAgregat: {
          metode: komp.some((x) => x.bobot !== komp[0].bobot) ? 'berbobot' : 'rata',
          nTugas: komp.filter((x) => x.jenis === 'tugas').length,
          nKuis: komp.filter((x) => x.jenis === 'kuis').length,
          nKomponen: arr.length,
        },
        slmKomponen: komp.map((x) => ({ jenis: x.jenis, id: x.id, judul: x.judul, nilai: x.nilai, bobot: x.bobot })),
        updatedAt: FieldValue.serverTimestamp(),
        updatedBy: uid,
        ...sumber,
      }
      const nm = namaBySiswa?.get(siswaId)
      if (nm) base.siswaNama = nm
      if (foundId) batch.update(db.doc(`nilai_tp/${foundId}`), base)
      else batch.set(db.collection('nilai_tp').doc(), { ...base, createdAt: FieldValue.serverTimestamp(), createdBy: uid })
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
  return { ditulis, dilewati }
}

/**
 * Rombel tujuan sinkron: rombel induk + rombel di `kelasList` yang boleh ditulis pengguna.
 * Mengembalikan [{kelas, tpList, dilewatiTp}] dengan TP dipetakan ke TP rombel tujuan
 * (nama + mapel; tp_kktp per rombel). Rombel tanpa TP padanan dilaporkan di `tanpaTp`.
 */
export async function petakanRombelTujuan(db, { kelas, kelasList, tpList, mapelUtama, boleh }) {
  const induk = String(kelas).toUpperCase()
  const semua = [induk]
  for (const k of Array.isArray(kelasList) ? kelasList : []) {
    const u = String(k || '').trim().toUpperCase()
    if (u && !semua.includes(u)) semua.push(u)
  }
  const tujuan = [{ kelas: induk, tpList }]
  const tanpaTp = []
  const tidakBerhak = []
  for (const k of semua) {
    if (k === induk) continue
    const mapelDiK = [...new Set(tpList.map((t) => t.mapel || mapelUtama))]
    if (typeof boleh === 'function' && !mapelDiK.some((m) => boleh(m, k))) {
      tidakBerhak.push(k)
      continue
    }
    const pen = buatPenyelesaiTp(db, k)
    const petaan = []
    for (const tp of tpList) {
      const mapel = tp.mapel || mapelUtama
      if (typeof boleh === 'function' && !boleh(mapel, k)) continue
      const r = await pen.resolve(mapel, [tp.nama])
      const cocok = r.find((x) => normNama(x.nama) === normNama(tp.nama))
      if (cocok && !petaan.some((x) => x.id === cocok.id)) petaan.push({ ...cocok, mapel })
    }
    if (petaan.length) tujuan.push({ kelas: k, tpList: petaan })
    else tanpaTp.push(k)
  }
  return { tujuan, tanpaTp, tidakBerhak }
}

/** Cap periode pada dokumen sumber (sekali, saat pertama disinkron). Tidak menimpa cap lama. */
export async function capPeriodeSlm(ref, data, semester, tahunAjaran) {
  if (data && data.periodeSlm) return
  try {
    await ref.update({ periodeSlm: { semester: String(semester), tahunAjaran: String(tahunAjaran) } })
  } catch (e) {
    logger.warn('capPeriodeSlm gagal', e)
  }
}


/* ==========================================================================
   v3 — sumber pindah jenis / TP belum masuk cakupan (ANTIREGRESI §Sinkron.UbahJenis)
   ========================================================================== */

/**
 * nilai_tp.slm masih «turunan LMS»? Sama dengan jumlahSumberSlm() di Penilaian: slm cocok dengan rata-rata
 * berbobot slmKomponen (toleransi 0,1). Bila tidak cocok, guru menimpa nilai itu secara manual → jangan disentuh.
 */
export function slmMasihTurunanLms(dok) {
  const komp = Array.isArray(dok?.slmKomponen) ? dok.slmKomponen : []
  if (!komp.length) return false
  const slm = parseFloat(String(dok.slm))
  if (!Number.isFinite(slm)) return false
  const bb = (k) => (typeof k.bobot === 'number' && k.bobot > 0 ? k.bobot : 1)
  const tot = komp.reduce((a, k) => a + bb(k), 0)
  if (tot <= 0) return false
  const rata = komp.reduce((a, k) => a + Number(k.nilai) * bb(k), 0) / tot
  return Math.abs(slm - rata) <= 0.1
}

/**
 * Cabut komponen SATU sumber (tugas/kuis) dari nilai_tp.slm untuk TP-TP yang diberikan, lalu hitung ulang dari
 * hasil agregasi terbaru (sumber itu sudah tidak SLM, jadi otomatis tidak ikut). Tidak ada komponen tersisa →
 * dokumen dihapus (cara yang sama dengan Penilaian saat SLM dikosongkan). Dokumen yang SLM-nya sudah ditimpa
 * guru (tidak lagi sama dengan rata-rata komponen) tidak diubah dan dilaporkan di `dilewatiManual`.
 *
 * @param {{sumberJenis: 'tugas'|'kuis', sumberId: string, tpList: {id: string, mapel?: string}[], mapelUtama: string,
 *   kelas: string, semester: string, tahunAjaran: string, uid: string, muatHasil: () => Promise<object>}} p
 */
export async function bersihkanKomponenSlm(db, p) {
  const kelasU = String(p.kelas).toUpperCase()
  const tingkatan = tingkatanDariKelas(kelasU)
  let diperbarui = 0
  let dihapus = 0
  let dilewatiManual = 0
  let hasil = null
  for (const tp of p.tpList) {
    const mapel = tp.mapel || p.mapelUtama
    const snap = await db
      .collection('nilai_tp')
      .where('tpId', '==', tp.id)
      .where('mapel', '==', mapel)
      .where('kelas', '==', kelasU)
      .where('semester', '==', p.semester)
      .where('tahunAjaran', '==', p.tahunAjaran)
      .get()
    let batch = db.batch()
    let ops = 0
    for (const d of snap.docs) {
      const data = d.data()
      const komp = Array.isArray(data.slmKomponen) ? data.slmKomponen : []
      if (!komp.some((k) => k && k.jenis === p.sumberJenis && String(k.id) === String(p.sumberId))) continue
      if (!slmMasihTurunanLms(data)) {
        dilewatiManual++
        continue
      }
      if (!hasil) hasil = await p.muatHasil()
      const siswaId = String(data.siswaId || '')
      const sisa = hasil.komponen.get(siswaId)?.get(String(tp.id)) || []
      if (!sisa.length) {
        batch.delete(d.ref)
        dihapus++
      } else {
        const arr = hasil.skor.get(siswaId)?.get(String(tp.id)) || []
        batch.update(d.ref, {
          slm: nilaiBerbobot(sisa) ?? rataSkor(arr),
          slmAgregat: {
            metode: sisa.some((x) => x.bobot !== sisa[0].bobot) ? 'berbobot' : 'rata',
            nTugas: sisa.filter((x) => x.jenis === 'tugas').length,
            nKuis: sisa.filter((x) => x.jenis === 'kuis').length,
            nKomponen: sisa.length,
          },
          slmKomponen: sisa.map((x) => ({ jenis: x.jenis, id: x.id, judul: x.judul, nilai: x.nilai, bobot: x.bobot })),
          updatedAt: FieldValue.serverTimestamp(),
          updatedBy: p.uid,
        })
        diperbarui++
      }
      ops++
      if (ops >= 400) {
        await batch.commit()
        batch = db.batch()
        ops = 0
      }
    }
    if (ops > 0) await batch.commit()
  }
  return { diperbarui, dihapus, dilewatiManual, tingkatan }
}

/**
 * Hapus nilai_sts / nilai_sas turunan SATU sumber yang kini salah tempat:
 * - koleksi BERBEDA dari jenis sumber saat ini (mis. tugas dulu SAS, kini SLM atau STS), atau
 * - koleksi yang sama tetapi TP-nya tidak lagi dilampirkan pada sumber (TP dilepas).
 * Hanya dokumen bertanda `sumberField == sumberId` pada periode (semester + tahun ajaran) dan rombel tujuan ini.
 * Dokumen yang ditulis sumber lain (last-write) atau diisi manual tidak punya tanda itu dan tidak disentuh.
 *
 * @param {{sumberField: 'sumberTugasId'|'sumberKuisId', sumberId: string, koleksiSaatIni: string,
 *   tpPerKelas: Map<string, Set<string>>, semester: string, tahunAjaran: string}} p
 */
export async function bersihkanAsesmenLama(db, p) {
  let dihapus = 0
  for (const koleksi of ['nilai_sts', 'nilai_sas']) {
    const snap = await db.collection(koleksi).where(p.sumberField, '==', p.sumberId).get()
    let batch = db.batch()
    let ops = 0
    for (const d of snap.docs) {
      const x = d.data()
      if (String(x.semester) !== String(p.semester) || String(x.tahunAjaran) !== String(p.tahunAjaran)) continue
      const kelasDok = String(x.kelas || '').toUpperCase()
      const tpTujuan = p.tpPerKelas.get(kelasDok)
      if (!tpTujuan) continue // rombel di luar tujuan sinkron ini
      const salahKoleksi = koleksi !== p.koleksiSaatIni
      const tpDilepas = !salahKoleksi && !tpTujuan.has(String(x.tpId))
      if (!salahKoleksi && !tpDilepas) continue
      batch.delete(d.ref)
      dihapus++
      ops++
      if (ops >= 400) {
        await batch.commit()
        batch = db.batch()
        ops = 0
      }
    }
    if (ops > 0) await batch.commit()
  }
  return { dihapus }
}

/**
 * Pastikan TP ada di asesmen_cakupan (mapel × kelas × semester × tahun ajaran × jenis). Penilaian hanya
 * menghitung nilai STS/SAS untuk TP yang ada di cakupan (rapor, leger, dan halaman Nilai STS & SAS), jadi nilai
 * yang disinkronkan tanpa cakupan «masuk» tetapi tidak terlihat/terhitung. TP ditambahkan ke dokumen yang ada
 * (bobot relatif 1 untuk TP baru, bobot lama dipertahankan) atau dokumen baru dibuat. Tidak pernah mengurangi cakupan.
 */
export async function pastikanCakupanAsesmen(db, { jenis, tpList, mapelUtama, kelas, semester, tahunAjaran, uid }) {
  const kelasU = String(kelas).toUpperCase()
  const tingkatan = tingkatanDariKelas(kelasU)
  const perMapel = new Map()
  for (const tp of tpList) {
    const m = String(tp.mapel || mapelUtama || '').trim()
    if (!m) continue
    if (!perMapel.has(m)) perMapel.set(m, [])
    if (!perMapel.get(m).includes(String(tp.id))) perMapel.get(m).push(String(tp.id))
  }
  let tpDitambah = 0
  let dokDibuat = 0
  for (const [mapel, ids] of perMapel) {
    const snap = await db
      .collection('asesmen_cakupan')
      .where('kelas', '==', kelasU)
      .where('semester', '==', semester)
      .where('tahunAjaran', '==', tahunAjaran)
      .where('jenis', '==', jenis)
      .get()
    const ada = snap.docs.find((d) => String(d.data().mapel || '').trim() === mapel)
    if (ada) {
      const data = ada.data()
      const lama = Array.isArray(data.tpIds) ? data.tpIds.map(String) : []
      const baru = ids.filter((id) => !lama.includes(id))
      if (!baru.length) continue
      const bobot = {}
      for (const id of lama) {
        const n = Number(data.tpBobot?.[id])
        bobot[id] = Number.isFinite(n) && n > 0 ? n : 1
      }
      for (const id of baru) bobot[id] = 1
      await ada.ref.update({
        tpIds: [...lama, ...baru],
        tpBobot: bobot,
        updatedAt: FieldValue.serverTimestamp(),
        updatedBy: uid,
      })
      tpDitambah += baru.length
    } else {
      const bobot = {}
      for (const id of ids) bobot[id] = 1
      await db.collection('asesmen_cakupan').add({
        mapel,
        kelas: kelasU,
        tingkatan,
        semester,
        tahunAjaran,
        jenis,
        tpIds: ids,
        tpBobot: bobot,
        createdAt: FieldValue.serverTimestamp(),
        createdBy: uid,
      })
      tpDitambah += ids.length
      dokDibuat++
    }
  }
  return { tpDitambah, dokDibuat }
}
