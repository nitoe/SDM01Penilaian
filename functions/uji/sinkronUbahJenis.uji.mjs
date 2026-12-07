// Uji (Firestore tiruan di memori, tanpa jaringan) sinkron nilai LMS saat sumber PINDAH JENIS dan cakupan STS/SAS:
//   node functions/uji/sinkronUbahJenis.uji.mjs
// ANTIREGRESI §Sinkron.UbahJenis
import assert from 'node:assert/strict'
const A = await import('../agregasiSlmLms.js')
const { kumpulkanSkorSlm, tulisNilaiTpSlm, bersihkanKomponenSlm, bersihkanAsesmenLama, pastikanCakupanAsesmen, slmMasihTurunanLms } = A

// ------------------------------------------------------------------ Firestore tiruan minimal
function buatDb(awal = {}) {
  const store = new Map()
  for (const [k, v] of Object.entries(awal)) store.set(k, new Map(Object.entries(v)))
  let seq = 0
  const kol = (n) => {
    if (!store.has(n)) store.set(n, new Map())
    return store.get(n)
  }
  const ref = (n, id) => ({
    id,
    path: `${n}/${id}`,
    async get() {
      const d = kol(n).get(id)
      return { exists: d !== undefined, id, data: () => d, ref: ref(n, id) }
    },
    async update(p) {
      if (!kol(n).has(id)) throw new Error('not-found ' + n + '/' + id)
      kol(n).set(id, { ...kol(n).get(id), ...p })
    },
    async set(p) {
      kol(n).set(id, p)
    },
    async delete() {
      kol(n).delete(id)
    },
  })
  const query = (n, filt = []) => ({
    where: (f, op, v) => query(n, [...filt, [f, op, v]]),
    async get() {
      const docs = []
      for (const [id, d] of kol(n)) {
        const ok = filt.every(([f, op, v]) => {
          const x = d[f]
          if (op === '==') return x === v
          if (op === 'in') return v.includes(x)
          if (op === 'array-contains') return Array.isArray(x) && x.includes(v)
          throw new Error('op ' + op)
        })
        if (ok) docs.push({ id, data: () => d, ref: ref(n, id) })
      }
      return { docs, empty: docs.length === 0 }
    },
    async add(p) {
      const id = `auto${++seq}`
      kol(n).set(id, p)
      return ref(n, id)
    },
    doc: (id) => ref(n, id ?? `auto${++seq}`),
  })
  return {
    collection: (n) => query(n),
    doc: (path) => {
      const [n, id] = path.split('/')
      return ref(n, id)
    },
    batch() {
      const ops = []
      return {
        set: (r, p) => ops.push(() => r.set(p)),
        update: (r, p) => ops.push(() => r.update(p)),
        delete: (r) => ops.push(() => r.delete()),
        async commit() {
          for (const o of ops) await o()
        },
      }
    },
    ambil: (n) => [...kol(n).entries()].map(([id, d]) => ({ id, ...d })),
  }
}

const TP1 = { id: 'tp1', nama: 'Sistem Tata Surya', mapel: 'IPAS' }
const TP2 = { id: 'tp2', nama: 'Gaya', mapel: 'IPAS' }
const dasar = () => ({
  tp_kktp: {
    tp1: { kelas: '5A', mapel: 'IPAS', namaTp: 'Sistem Tata Surya' },
    tp2: { kelas: '5A', mapel: 'IPAS', namaTp: 'Gaya' },
  },
  lms_tugas: {
    T1: { kelas: '5A', mapel: 'IPAS', judul: 'Poster', jenisPenilaian: 'slm', tpList: [{ id: 'tp1' }] },
    T2: { kelas: '5A', mapel: 'IPAS', judul: 'Laporan', jenisPenilaian: 'slm', tpList: [{ id: 'tp1' }] },
    T3: { kelas: '5A', mapel: 'IPAS', judul: 'Proyek', jenisPenilaian: 'slm', tpList: [{ id: 'tp2' }] },
  },
  lms_nilai_tugas: {
    n1a: { tugasId: 'T1', siswaId: 's1', kelas: '5A', nilai: 90 },
    n1b: { tugasId: 'T1', siswaId: 's2', kelas: '5A', nilai: 70 },
    n2a: { tugasId: 'T2', siswaId: 's1', kelas: '5A', nilai: 80 },
    n2b: { tugasId: 'T2', siswaId: 's2', kelas: '5A', nilai: 60 },
    n3a: { tugasId: 'T3', siswaId: 's1', kelas: '5A', nilai: 95 },
  },
})
const P = { semester: '1', tahunAjaran: '2026/2027' }
const hasilSlm = (db, tps) => kumpulkanSkorSlm(db, { kelas: '5A', tpTargets: tps, ...P })
const sinkronSlm = async (db, tps, sumber) => {
  const hasil = await hasilSlm(db, tps)
  return tulisNilaiTpSlm(db, { tpList: tps, mapelUtama: 'IPAS', hasil, kelas: '5A', ...P, uid: 'u1', overwrite: true, sumber, namaBySiswa: new Map() })
}
const tpDoc = (db, tp, siswa) => db.ambil('nilai_tp').find((d) => d.tpId === tp && d.siswaId === siswa)

// ------------------------------------------------------------------ 0. kondisi awal: SLM dua tugas, rata-rata
{
  const db = buatDb(dasar())
  await sinkronSlm(db, [TP1, TP2], { sumberTugasId: 'T1' })
  assert.equal(db.ambil('nilai_tp').length, 3, 's1×tp1, s2×tp1, s1×tp2')
  assert.equal(tpDoc(db, 'tp1', 's1').slm, 85, '(90+80)/2')
  assert.equal(tpDoc(db, 'tp1', 's1').slmKomponen.length, 2)

  // PERTANYAAN «apakah tugas yang sama dimuat berkali-kali?» → tidak: sinkron ulang memperbarui dokumen yang sama
  await sinkronSlm(db, [TP1, TP2], { sumberTugasId: 'T1' })
  await sinkronSlm(db, [TP1, TP2], { sumberTugasId: 'T1' })
  assert.equal(db.ambil('nilai_tp').length, 3, 'sinkron berulang TIDAK menggandakan dokumen')
  assert.equal(tpDoc(db, 'tp1', 's1').slmKomponen.length, 2, 'komponen tidak berlipat')
  assert.equal(tpDoc(db, 'tp1', 's1').slm, 85)
}

// ------------------------------------------------------------------ 1. skenario laporan: SLM → SAS
{
  const db = buatDb(dasar())
  await sinkronSlm(db, [TP1, TP2], { sumberTugasId: 'T1' })
  // guru mengubah T1 dari SLM ke SAS (tersimpan di lms_tugas)
  await db.doc('lms_tugas/T1').update({ jenisPenilaian: 'sas' })

  // GEJALA LAMA: tanpa pembersihan, nilai_tp.slm tetap memuat T1 (85, dua komponen)
  assert.equal(tpDoc(db, 'tp1', 's1').slm, 85)

  const r = await bersihkanKomponenSlm(db, {
    sumberJenis: 'tugas', sumberId: 'T1', tpList: [TP1], mapelUtama: 'IPAS', kelas: '5A', ...P, uid: 'u1',
    muatHasil: () => hasilSlm(db, [TP1]),
  })
  assert.deepEqual([r.diperbarui, r.dihapus, r.dilewatiManual], [2, 0, 0])
  assert.equal(tpDoc(db, 'tp1', 's1').slm, 80, 'tinggal T2 (80)')
  assert.equal(tpDoc(db, 'tp1', 's2').slm, 60)
  assert.deepEqual(tpDoc(db, 'tp1', 's1').slmKomponen.map((k) => k.id), ['T2'])
  assert.equal(tpDoc(db, 'tp1', 's1').slmAgregat.nKomponen, 1)
  assert.ok(tpDoc(db, 'tp2', 's1'), 'TP lain tidak tersentuh')
  assert.equal(tpDoc(db, 'tp2', 's1').slm, 95)

  // idempoten: dijalankan lagi tidak mengubah apa-apa
  const r2 = await bersihkanKomponenSlm(db, {
    sumberJenis: 'tugas', sumberId: 'T1', tpList: [TP1], mapelUtama: 'IPAS', kelas: '5A', ...P, uid: 'u1',
    muatHasil: () => hasilSlm(db, [TP1]),
  })
  assert.deepEqual([r2.diperbarui, r2.dihapus], [0, 0])
}

// ------------------------------------------------------------------ 2. sumber SLM satu-satunya pindah jenis → nilai_tp dihapus
{
  const db = buatDb(dasar())
  await sinkronSlm(db, [TP1, TP2], { sumberTugasId: 'T1' })
  await db.doc('lms_tugas/T3').update({ jenisPenilaian: 'sas' })
  const r = await bersihkanKomponenSlm(db, {
    sumberJenis: 'tugas', sumberId: 'T3', tpList: [TP2], mapelUtama: 'IPAS', kelas: '5A', ...P, uid: 'u1',
    muatHasil: () => hasilSlm(db, [TP2]),
  })
  assert.deepEqual([r.diperbarui, r.dihapus], [0, 1])
  assert.equal(tpDoc(db, 'tp2', 's1'), undefined, 'tanpa sumber SLM lagi → SLM kosong, bukan angka basi')
}

// ------------------------------------------------------------------ 3. SLM yang sudah ditimpa guru tidak disentuh
{
  const db = buatDb(dasar())
  await sinkronSlm(db, [TP1], { sumberTugasId: 'T1' })
  const d = tpDoc(db, 'tp1', 's1')
  await db.doc(`nilai_tp/${d.id}`).update({ slm: 99 }) // guru mengubah manual di Penilaian
  assert.equal(slmMasihTurunanLms(tpDoc(db, 'tp1', 's1')), false)
  await db.doc('lms_tugas/T1').update({ jenisPenilaian: 'sas' })
  const r = await bersihkanKomponenSlm(db, {
    sumberJenis: 'tugas', sumberId: 'T1', tpList: [TP1], mapelUtama: 'IPAS', kelas: '5A', ...P, uid: 'u1',
    muatHasil: () => hasilSlm(db, [TP1]),
  })
  assert.deepEqual([r.diperbarui, r.dihapus, r.dilewatiManual], [1, 0, 1], 's2 dibersihkan, s1 (manual) dilewati')
  assert.equal(tpDoc(db, 'tp1', 's1').slm, 99, 'nilai manual guru tetap')
}

// ------------------------------------------------------------------ 4. asesmen lama: koleksi salah / TP dilepas / sumber lain aman
{
  const mk = (extra) => ({ tpId: 'tp1', siswaId: 's1', mapel: 'IPAS', kelas: '5A', semester: '1', tahunAjaran: '2026/2027', nilai: 90, ...extra })
  const db = buatDb({
    nilai_sts: {
      sts_salah: mk({ sumberTugasId: 'T1' }), // T1 dulu STS, kini SAS
      sts_lain: mk({ sumberTugasId: 'T9' }), // sumber lain
      sts_manual: mk({}), // input manual guru
    },
    nilai_sas: {
      sas_ok: mk({ sumberTugasId: 'T1' }), // koleksi benar, TP masih dilampirkan
      sas_tp_dilepas: mk({ sumberTugasId: 'T1', tpId: 'tpX' }),
      sas_periode_lain: mk({ sumberTugasId: 'T1', semester: '2' }),
      sas_rombel_lain: mk({ sumberTugasId: 'T1', kelas: '5B' }),
    },
  })
  const r = await bersihkanAsesmenLama(db, {
    sumberField: 'sumberTugasId', sumberId: 'T1', koleksiSaatIni: 'nilai_sas',
    tpPerKelas: new Map([['5A', new Set(['tp1'])]]), ...P,
  })
  assert.equal(r.dihapus, 2)
  assert.deepEqual(db.ambil('nilai_sts').map((d) => d.id).sort(), ['sts_lain', 'sts_manual'])
  assert.deepEqual(db.ambil('nilai_sas').map((d) => d.id).sort(), ['sas_ok', 'sas_periode_lain', 'sas_rombel_lain'])

  // SAS → SLM: kedua koleksi asesmen dibersihkan
  const r2 = await bersihkanAsesmenLama(db, {
    sumberField: 'sumberTugasId', sumberId: 'T1', koleksiSaatIni: 'nilai_tp',
    tpPerKelas: new Map([['5A', new Set(['tp1'])]]), ...P,
  })
  assert.equal(r2.dihapus, 1, 'sas_ok')
  assert.deepEqual(db.ambil('nilai_sas').map((d) => d.id).sort(), ['sas_periode_lain', 'sas_rombel_lain'])
}

// ------------------------------------------------------------------ 5. cakupan STS/SAS
{
  const db = buatDb({})
  const per = { jenis: 'sas', mapelUtama: 'IPAS', kelas: '5a', ...P, uid: 'u1' }
  // belum ada cakupan → dibuat (tanpa ini rapor mengabaikan seluruh nilai SAS)
  let r = await pastikanCakupanAsesmen(db, { ...per, tpList: [TP1] })
  assert.deepEqual([r.tpDitambah, r.dokDibuat], [1, 1])
  let c = db.ambil('asesmen_cakupan')
  assert.equal(c.length, 1)
  assert.deepEqual([c[0].mapel, c[0].kelas, c[0].tingkatan, c[0].jenis, c[0].semester, c[0].tahunAjaran], ['IPAS', '5A', '5', 'sas', '1', '2026/2027'])
  assert.deepEqual(c[0].tpIds, ['tp1']); assert.deepEqual(c[0].tpBobot, { tp1: 1 })

  // sudah ada → tidak berubah
  r = await pastikanCakupanAsesmen(db, { ...per, tpList: [TP1] })
  assert.deepEqual([r.tpDitambah, r.dokDibuat], [0, 0]); assert.equal(db.ambil('asesmen_cakupan').length, 1)

  // cakupan ada tetapi TP baru belum → ditambah, bobot lama dipertahankan, tidak ada dokumen kedua
  await db.doc(`asesmen_cakupan/${c[0].id}`).update({ tpBobot: { tp1: 3 } })
  r = await pastikanCakupanAsesmen(db, { ...per, tpList: [TP1, TP2] })
  assert.deepEqual([r.tpDitambah, r.dokDibuat], [1, 0])
  c = db.ambil('asesmen_cakupan')
  assert.equal(c.length, 1); assert.deepEqual(c[0].tpIds, ['tp1', 'tp2']); assert.deepEqual(c[0].tpBobot, { tp1: 3, tp2: 1 })

  // jenis lain (STS) terpisah dari SAS
  r = await pastikanCakupanAsesmen(db, { ...per, jenis: 'sts', tpList: [TP1] })
  assert.equal(r.dokDibuat, 1); assert.equal(db.ambil('asesmen_cakupan').length, 2)

  // cakupan lama tanpa tpBobot → semua TP mendapat bobot 1
  const db2 = buatDb({ asesmen_cakupan: { x: { mapel: 'IPAS', kelas: '5A', tingkatan: '5', ...P, jenis: 'sas', tpIds: ['tp1'] } } })
  await pastikanCakupanAsesmen(db2, { ...per, tpList: [TP2] })
  assert.deepEqual(db2.ambil('asesmen_cakupan')[0].tpBobot, { tp1: 1, tp2: 1 })
}

console.log('sinkronUbahJenis.uji: semua lulus')
