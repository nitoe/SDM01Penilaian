// Uji Leger guru bidang studi (mode «Mapel yang diampu»).
// Jalankan (aksesAkademik → tpImport memakai impor tanpa ekstensi, jadi dibundel dulu):
//   npx esbuild scripts/cek-leger-bidang.mjs --bundle --platform=node --format=esm --outfile=scripts/_cek.mjs \
//     && node scripts/_cek.mjs; rm -f scripts/_cek.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { aksesMapelAmpu, aksesMapelKelas } from '../src/lib/aksesAkademik.ts'
import { komponenRaporMapel, nilaiSasMapel } from '../src/lib/asesmenRumus.ts'

const master = [
  { id: 'Matematika', nama: 'Matematika', tingkatanBerlaku: ['1', '2', '3', '4', '5', '6'] },
  { id: 'PJOK', nama: 'PJOK', tingkatanBerlaku: ['1', '2', '3', '4', '5', '6'] },
  { id: 'IPAS', nama: 'IPAS', tingkatanBerlaku: ['3', '4', '5', '6'] },
  { id: 'Bahasa Inggris', nama: 'Bahasa Inggris', tingkatanBerlaku: ['1', '2', '3', '4', '5', '6'] },
]

// 1. Guru bidang murni: hanya pasangan penugasan, nama resmi master (alias PJOK panjang).
const bidang = {
  role: 'guru_akademik',
  waliKelas: [],
  penugasan: [
    { kelas: '1A', mapel: 'Pendidikan Jasmani, Olahraga, dan Kesehatan' },
    { kelas: '2B', mapel: 'PJOK' },
    { kelas: '2B', mapel: 'PJOK' },
  ],
}
assert.deepEqual(aksesMapelAmpu(bidang, master), [
  { mapel: 'PJOK', kelas: '1A' },
  { mapel: 'PJOK', kelas: '2B' },
])

// 2. Wali + bidang: mode mapel TIDAK memuat seluruh mapel kelas wali (beda dengan aksesMapelKelas).
const waliPlusBidang = {
  role: 'guru',
  waliKelas: ['3A'],
  penugasan: [{ kelas: '5B', mapel: 'Bahasa Inggris' }],
}
assert.deepEqual(aksesMapelAmpu(waliPlusBidang, master), [{ mapel: 'Bahasa Inggris', kelas: '5B' }])
assert.ok(aksesMapelKelas(waliPlusBidang, master).some((x) => x.kelas === '3A' && x.mapel === 'Matematika'))
assert.ok(!aksesMapelAmpu(waliPlusBidang, master).some((x) => x.kelas === '3A'))

// 3. Mapel yang tidak berlaku di tingkatan kelas tidak ikut (IPAS di kelas 1).
assert.deepEqual(
  aksesMapelAmpu({ role: 'guru_akademik', waliKelas: [], penugasan: [{ kelas: '1A', mapel: 'IPAS' }] }, master),
  [],
)

// 4. Admin tidak memakai mode mapel (sudah melihat semua kelas di mode kelas).
assert.deepEqual(aksesMapelAmpu({ role: 'admin', waliKelas: [], penugasan: [{ kelas: '1A', mapel: 'PJOK' }] }, master), [])

// 5. Leger.tsx: mode mapel wajib menyaring kolom mapel lewat aksesMapelAmpu per kelas,
//    dan rumus nilai tetap fungsi bersama (tidak ada jalur hitung kedua — ANTIREGRESI §Leger.RaporRincian).
const leger = readFileSync(new URL('../src/pages/akademik/Leger.tsx', import.meta.url), 'utf8')
assert.ok(leger.includes('aksesMapelAmpu(profile, mapelList)'), 'Leger memakai aksesMapelAmpu')
assert.ok(leger.includes(".filter((m) => !ampuDiKelas || ampuDiKelas.has(m.nama))"), 'kolom disaring ke mapel ampu')
assert.ok(leger.includes('if (!kelasBoleh.includes(kelas)) return'), 'tidak memuat kelas di luar hak mode')
assert.ok(leger.includes('nilaiSasMapel(tpSemester, dataRapor(src), siswaId, semester)'), 'tab Rapor tetap nilaiSasMapel')
assert.ok(leger.includes('hitungStsMapel(tpList, nilai, siswaId, semester'), 'tab STS/SAS tetap hitungStsMapel')
assert.ok(!/isGuruTahsinRole/.test(leger), 'mode mapel tidak dibuka untuk peran tahsin saja')

// 6. Leger Rapor guru bidang: SLM (efektif, STS sudah masuk) | SAS (cakupan) | Rapor (= nilaiSasMapel).
const tp = (id, nomorTp) => ({ id, nomorTp, semester: '1', bobotPerSemester: { 1: 50 }, bobotMapel: 50 })
const tpSem = [tp('t1', 1), tp('t2', 2)]
const data = {
  slm: { t1: { s1: { slm: 80 } }, t2: { s1: { slm: 90 } } },
  sts: { t1: { s1: { nilai: 90 } }, t2: { s1: { nilai: 60 } } },
  sas: { t1: { s1: { nilai: 70 } }, t2: { s1: { nilai: 100 } } },
  cakupanSas: new Set(['t1']),
}
const k = komponenRaporMapel(tpSem, data, 's1', '1')
// t1: SLM efektif (80+90)/2 = 85 (STS lebih tinggi); t2: STS 60 lebih rendah → 90. Rata 87,5 → 88.
assert.equal(k.slm, 88)
// SAS hanya TP cakupan (t1 = 70); SAS t2 (100) di luar cakupan tidak dipakai.
assert.equal(k.sas, 70)
// Rapor: t1 = round(85×0,75 + 70×0,25) = 81; t2 = 90 → 85,5 → 86; identik dengan cetak rapor.
assert.equal(k.rapor, 86)
assert.equal(k.rapor, nilaiSasMapel(tpSem, data, 's1', '1'))
// Cakupan SAS kosong → SAS «–», rapor = SLM efektif saja.
const tanpaCakupan = komponenRaporMapel(tpSem, { ...data, cakupanSas: new Set() }, 's1', '1')
assert.equal(tanpaCakupan.sas, null)
assert.equal(tanpaCakupan.rapor, tanpaCakupan.slm)
// Siswa tanpa nilai → semua null.
assert.deepEqual(komponenRaporMapel(tpSem, data, 'x', '1'), { slm: null, sas: null, rapor: null })
assert.ok(leger.includes("const pecahRapor = mode === 'mapel' && jenis === 'rapor'"), 'kolom SLM|SAS|Rapor hanya mode mapel tab Rapor')
assert.ok(!/>\s*STS\s*</.test(leger.slice(leger.indexOf('function SubKolomRapor'), leger.indexOf('function SelKomponenRapor'))), 'tanpa kolom STS')

console.log('Semua pemeriksaan Leger bidang studi lolos.')
