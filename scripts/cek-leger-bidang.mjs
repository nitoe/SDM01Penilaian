// Uji Leger guru bidang studi (mode «Mapel yang diampu»).
// Jalankan (aksesAkademik → tpImport memakai impor tanpa ekstensi, jadi dibundel dulu):
//   npx esbuild scripts/cek-leger-bidang.mjs --bundle --platform=node --format=esm --outfile=scripts/_cek.mjs \
//     && node scripts/_cek.mjs; rm -f scripts/_cek.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { aksesMapelAmpu, aksesMapelKelas } from '../src/lib/aksesAkademik.ts'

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

console.log('Semua pemeriksaan Leger bidang studi lolos.')
