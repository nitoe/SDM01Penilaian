// Uji rumus nilai Akademik. Jalankan: node --experimental-strip-types scripts/cek-rumus-akademik.mjs
import assert from 'node:assert/strict'
import {
  BOBOT_SAS_MAKS, bobotSlmSasEfektif, hitungSlmEfektif, jumlahSumberSlm,
  bobotEfektifPerTp, bobotTpDiSemester,
  hitungNilaiAkhirTP, hitungNilaiAkhirMapel, normalisasiAlokasiTp, normalisasiPersenBobotMapel,
  tentukanLevel, tpMasukSemester, validasiLevels,
} from '../src/lib/akademikRumus.ts'

const levels = [
  { min: 0, maks: 60, deskripsi: 'a' }, { min: 61, maks: 75, deskripsi: 'b' },
  { min: 76, maks: 85, deskripsi: 'c' }, { min: 86, maks: 100, deskripsi: 'd' } ]
const tp = { bobotSlm: 75, bobotSas: 25, tipe: 'pengetahuan', levels }

// SAS kosong → SLM saja
assert.equal(hitungNilaiAkhirTP(80, null, tp), 80)
assert.equal(hitungNilaiAkhirTP(80, '', tp), 80)
// SLM 80, SAS 90 → 80*.75 + 90*.25 = 82,5 → 83
assert.equal(hitungNilaiAkhirTP(80, 90, tp), 83)
// TP lama yang masih tersimpan 60/40 dipotong ke 75/25 (batas SAS 25%, 2026-12-08): 80*.75 + 90*.25 = 82,5 → 83
assert.equal(hitungNilaiAkhirTP(80, 90, { bobotSlm: 60, bobotSas: 40 }), 83)
// TP yang hanya punya SLM: nilai TP = 100% SLM, tidak ada bagian SAS yang «kosong» (tidak dikurangi 25%)
assert.equal(hitungNilaiAkhirTP(80, null, tp), 80)
assert.equal(hitungNilaiAkhirTP(100, undefined, tp), 100)
// Hanya SAS (tanpa SLM) tidak menghasilkan nilai
assert.equal(hitungNilaiAkhirTP(null, 100, tp), null)
// TP tanpa bobot tersimpan → default 75/25
assert.equal(hitungNilaiAkhirTP(80, 90, {}), 83)
assert.equal(hitungNilaiAkhirTP(80, 90, null), 83)

// ── Bobot dipaksa: SAS 0–25, SLM = 100 − SAS ──
assert.equal(BOBOT_SAS_MAKS, 25)
assert.deepEqual(bobotSlmSasEfektif(null), { slm: 75, sas: 25 })
assert.deepEqual(bobotSlmSasEfektif({ bobotSlm: 60, bobotSas: 40 }), { slm: 75, sas: 25 }) // SAS > 25 dipotong
assert.deepEqual(bobotSlmSasEfektif({ bobotSlm: 40, bobotSas: 60 }), { slm: 75, sas: 25 })
assert.deepEqual(bobotSlmSasEfektif({ bobotSlm: 20, bobotSas: 80 }), { slm: 75, sas: 25 })
assert.deepEqual(bobotSlmSasEfektif({ bobotSlm: 80, bobotSas: 20 }), { slm: 80, sas: 20 })
assert.deepEqual(bobotSlmSasEfektif({ bobotSlm: 100, bobotSas: 0 }), { slm: 100, sas: 0 })
assert.deepEqual(bobotSlmSasEfektif({ bobotSlm: 90 }), { slm: 90, sas: 10 }) // hanya SLM → SAS = sisanya
assert.deepEqual(bobotSlmSasEfektif({ bobotSlm: 70 }), { slm: 75, sas: 25 }) // sisanya 30 → dipotong 25
assert.deepEqual(bobotSlmSasEfektif({ bobotSlm: 30 }), { slm: 75, sas: 25 })
assert.deepEqual(bobotSlmSasEfektif({ bobotSas: -5 }), { slm: 100, sas: 0 })
// nilai TP memakai bobot yang sudah dipaksa: SAS 60 → 25 (SLM 75)
assert.equal(hitungNilaiAkhirTP(80, 90, { bobotSlm: 40, bobotSas: 60 }), 83)

// ── Bobot efektif TP dalam satu mapel (keputusan 2026-12-08) ──
const peta = (list, sem = '1') => Object.fromEntries(bobotEfektifPerTp(list, sem))
// belum ada yang diatur → sama rata
assert.deepEqual(peta([{ id: 'a' }, { id: 'b' }, { id: 'c' }]), { a: 1, b: 1, c: 1 })
// semua diatur → apa adanya (0 = tidak dihitung)
assert.deepEqual(peta([{ id: 'a', bobotMapel: 40 }, { id: 'b', bobotMapel: 60 }, { id: 'c', bobotMapel: 0 }]), { a: 40, b: 60, c: 0 })
// diatur SEBAGIAN → yang belum diatur memakai rata-rata yang sudah diatur
assert.deepEqual(peta([{ id: 'a', bobotMapel: 40 }, { id: 'b', bobotMapel: 20 }, { id: 'c' }]), { a: 40, b: 20, c: 30 })
// bobot 0 yang disengaja tidak ikut menurunkan rata-rata
assert.deepEqual(peta([{ id: 'a', bobotMapel: 40 }, { id: 'b', bobotMapel: 0 }, { id: 'c' }]), { a: 40, b: 0, c: 40 })
// semua yang diatur bernilai 0 → yang belum diatur tetap berbobot 1
assert.deepEqual(peta([{ id: 'a', bobotMapel: 0 }, { id: 'c' }]), { a: 0, c: 1 })
// bobotPerSemester dihitung sebagai «diatur»; TP yang tidak berlaku di semester itu tidak ada di peta
assert.deepEqual(peta([{ id: 'a', bobotPerSemester: { '1': 30, '2': 10 } }, { id: 'b', bobotPerSemester: { '2': 50 } }, { id: 'c' }], '1'), { a: 30, c: 30 })
assert.deepEqual(peta([{ id: 'a', semester: '2', bobotMapel: 30 }, { id: 'b' }], '1'), { b: 1 })

// ── STS = satu penugasan SLM tambahan, hanya bila lebih tinggi ──
// SLM 75 dari dua penugasan (70, 80), STS 90 → (75×2 + 90)/3 = 80
assert.equal(hitungSlmEfektif(75, 90, 2), 80)
assert.equal(hitungNilaiAkhirTP(75, null, tp, 90, 2), 80)
// SLM satu penugasan / manual (n = 1): rata-rata SLM dan STS
assert.equal(hitungSlmEfektif(70, 85), 77.5)
assert.equal(hitungNilaiAkhirTP(70, null, tp, 85), 78)
// STS lebih rendah atau sama → tidak dipakai
assert.equal(hitungNilaiAkhirTP(90, null, tp, 60), 90)
assert.equal(hitungNilaiAkhirTP(90, null, tp, 90), 90)
assert.equal(hitungSlmEfektif(90, 90, 3), 90)
// STS kosong / tidak valid → SLM apa adanya
assert.equal(hitungSlmEfektif(80, null, 2), 80)
assert.equal(hitungSlmEfektif(80, '', 2), 80)
assert.equal(hitungSlmEfektif(80, 'x', 2), 80)
// n tidak valid → dianggap 1
assert.equal(hitungSlmEfektif(70, 90, 0), 80)
assert.equal(hitungSlmEfektif(70, 90, NaN), 80)
// STS naik lalu SAS: SLM 70, STS 90 (n=1 → 80), SAS 60 → 80×.75 + 60×.25 = 75
assert.equal(hitungNilaiAkhirTP(70, 60, tp, 90), 75)
// SLM kosong → null (SLM wajib), walaupun STS/SAS ada
assert.equal(hitungNilaiAkhirTP(null, 90, tp), null)
assert.equal(hitungNilaiAkhirTP('', 90, tp, 95), null)
assert.equal(hitungNilaiAkhirTP(null, null, tp, 95), null)
// nilai 0 sah (bukan kosong); STS menaikkan SLM 0
assert.equal(hitungNilaiAkhirTP(0, null, tp), 0)
assert.equal(hitungSlmEfektif(0, 80, 1), 40)

// ── jumlah penugasan SLM ──
const komp = [{ nilai: 70, bobot: 1 }, { nilai: 80, bobot: 1 }]
assert.equal(jumlahSumberSlm({ slm: 75, slmKomponen: komp }), 2) // SLM LMS = rata-rata komponen
assert.equal(jumlahSumberSlm({ slm: 75.04, slmKomponen: komp }), 2) // toleransi pembulatan
assert.equal(jumlahSumberSlm({ slm: 90, slmKomponen: komp }), 1) // guru menimpa manual → 1 penugasan
assert.equal(jumlahSumberSlm({ slm: 85, slmKomponen: [] }), 1)
assert.equal(jumlahSumberSlm({ slm: 85 }), 1)
assert.equal(jumlahSumberSlm({ slm: null, slmKomponen: komp }), 1)
assert.equal(jumlahSumberSlm(null), 1)
assert.equal(jumlahSumberSlm(undefined), 1)
// berbobot: (70×1 + 80×3)/4 = 77,5 → n = 2 (bobot STS = rata-rata bobot, jadi hanya jumlah yang berperan)
assert.equal(jumlahSumberSlm({ slm: 77.5, slmKomponen: [{ nilai: 70, bobot: 1 }, { nilai: 80, bobot: 3 }] }), 2)
// tanpa bobot pada komponen = bobot 1
assert.equal(jumlahSumberSlm({ slm: 80, slmKomponen: [{ nilai: 70 }, { nilai: 80 }, { nilai: 90 }] }), 3)

// Level
assert.equal(tentukanLevel(61, tp).index, 1)
assert.equal(tentukanLevel(86, tp).label, 'Sangat Baik')
assert.equal(tentukanLevel(null, tp), null)

// Nilai mapel: TP tanpa nilai tidak menimbang; kasus "15 dianggap persen" v2 §19.1
assert.equal(hitungNilaiAkhirMapel([{ nilai: 80, bobot: 50 }, { nilai: 90, bobot: 50 }]), 85)
assert.equal(hitungNilaiAkhirMapel([{ nilai: 80, bobot: 50 }, { nilai: null, bobot: 50 }]), 80)
assert.equal(hitungNilaiAkhirMapel([]), null)
assert.equal(hitungNilaiAkhirMapel([{ nilai: 100, bobot: 15 }, { nilai: 0, bobot: 1 }]), Math.round(1500 / 16))

assert.equal(tpMasukSemester({ semester: '1' }, '1'), true)
assert.equal(tpMasukSemester({ semester: '2' }, '1'), false)
assert.equal(tpMasukSemester({}, '2'), true)
// Dual-semester via bobotPerSemester
assert.equal(tpMasukSemester({ bobotPerSemester: { '1': 40, '2': 30 } }, '1'), true)
assert.equal(tpMasukSemester({ bobotPerSemester: { '1': 40, '2': 30 } }, '2'), true)
assert.equal(tpMasukSemester({ bobotPerSemester: { '1': 40 } }, '2'), false)
assert.equal(bobotTpDiSemester({ bobotPerSemester: { '1': 40, '2': 25 } }, '1'), 40)
assert.equal(bobotTpDiSemester({ bobotPerSemester: { '1': 40, '2': 25 } }, '2'), 25)
assert.equal(bobotTpDiSemester({ semester: '1', bobotMapel: 15 }, '1'), 15)
assert.equal(bobotTpDiSemester({ semester: '1', bobotMapel: 15 }, '2'), null)
assert.deepEqual(normalisasiAlokasiTp({ semester: '2', bobotMapel: 20 }), { '2': 20 })
assert.deepEqual(normalisasiAlokasiTp({ bobotPerSemester: { '1': 10, '2': 30 } }), { '1': 10, '2': 30 })

// Normalisasi persen: total selalu 100 dan rasio terjaga
for (const n of [1, 2, 3, 7, 11]) {
  const list = Array.from({ length: n }, (_, i) => ({ id: 't' + i, bobotMapel: undefined }))
  const hasil = normalisasiPersenBobotMapel(list)
  assert.equal(hasil.reduce((a, b) => a + b.bobotBaru, 0), 100, `total 100 untuk ${n} TP`)
}
const r = normalisasiPersenBobotMapel([{ id: 'a', bobotMapel: 3 }, { id: 'b', bobotMapel: 1 }])
assert.deepEqual(r.map((x) => x.bobotBaru), [75, 25])

// Validasi KKTP
assert.equal(validasiLevels([
  { min: 0, maks: 60 }, { min: 61, maks: 75 }, { min: 76, maks: 85 }, { min: 86, maks: 100 }]), null)
assert.match(validasiLevels([
  { min: 0, maks: 60 }, { min: 60, maks: 75 }, { min: 76, maks: 85 }, { min: 86, maks: 100 }]), /tumpang tindih/)
assert.match(validasiLevels([
  { min: 0, maks: 60 }, { min: 61, maks: 75 }, { min: 76, maks: 85 }, { min: 86, maks: 101 }]), /0–100/)

console.log('Semua pemeriksaan rumus Akademik lolos.')
