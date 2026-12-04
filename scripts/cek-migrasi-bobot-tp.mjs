// Uji analisis migrasi bobot TP (tanpa Firestore). Jalankan: node scripts/cek-migrasi-bobot-tp.mjs
import assert from 'node:assert/strict'
import { analisisBobotTp, bobotTersimpan, parseTarget } from './migrasi-bobot-tp.mjs'

assert.deepEqual(parseTarget(undefined), { slm: 75, sas: 25 })
assert.deepEqual(parseTarget('70/30'), { slm: 70, sas: 30 })
assert.throws(() => parseTarget('50/50'), /SAS harus 0–40/)
assert.throws(() => parseTarget('70/20'), /harus 100/)
assert.throws(() => parseTarget('abc'), /berbentuk/)

assert.deepEqual(bobotTersimpan({ bobotSlm: 60, bobotSas: 40 }), { slm: 60, sas: 40, tersimpan: true })
assert.equal(bobotTersimpan({}).tersimpan, false)
assert.deepEqual(bobotTersimpan({ bobotSlm: 70 }), { slm: 70, sas: 30, tersimpan: true })

const docs = [
  { id: 'a', data: { mapel: 'Matematika', kelas: '5A', nomorTp: 1, bobotSlm: 60, bobotSas: 40 } },
  { id: 'b', data: { mapel: 'Matematika', kelas: '5A', nomorTp: 2, bobotSlm: 75, bobotSas: 25 } },
  { id: 'c', data: { mapel: 'IPAS', kelas: '5B', nomorTp: 1 } },
  { id: 'd', data: { mapel: 'IPAS', kelas: '5B', nomorTp: 2, bobotSlm: 50, bobotSas: 50 } },
]
const h = analisisBobotTp(docs)
assert.equal(h.total, 4)
assert.equal(h.sudahTarget, 1)
assert.equal(h.perluUbah, 3)
assert.equal(h.tanpaBobot, 1)
assert.equal(h.sebaran['60/40'], 1)
assert.equal(h.sebaran['(tidak tersimpan)'], 1)
assert.deepEqual(h.perubahan.map((p) => p.id), ['a', 'c', 'd'])
assert.deepEqual(h.perubahan[0].sebelum, { bobotSlm: 60, bobotSas: 40 })
assert.deepEqual(h.perubahan[1].sebelum, { bobotSlm: null, bobotSas: null })
assert.deepEqual(h.perubahan[0].sesudah, { bobotSlm: 75, bobotSas: 25 })
assert.deepEqual(h.perMapelKelas['Matematika | 5A'], { total: 2, perluUbah: 1 })

const satuKelas = analisisBobotTp(docs, { slm: 75, sas: 25 }, { kelas: '5b' })
assert.equal(satuKelas.total, 2)
assert.equal(satuKelas.perluUbah, 2)
assert.equal(analisisBobotTp([]).total, 0)

console.log('cek-migrasi-bobot-tp: semua uji lulus')
