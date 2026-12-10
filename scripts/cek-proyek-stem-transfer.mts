// Uji template/ekspor/impor proyek STEM, prompt AI, dan impor nilai (tanpa Firebase).
// Jalankan: npx tsx scripts/cek-proyek-stem-transfer.mts
import assert from 'node:assert/strict'
import {
  buatPromptProyek,
  eksporProyek,
  namaFileProyek,
  parseProyekImpor,
  panduanProyekStemUntukAi,
  templateProyek,
  type DimensiFile,
} from '../src/lib/proyekStemTransfer.ts'
import { daftarNamaSubdimensi } from '../src/lib/alurDplSd.ts'
import { namaFileNilai, parseNilaiProyekRows, susunLembarNilai } from '../src/lib/nilaiProyekTransfer.ts'
import type { Dpl, ProyekStem } from '../src/types/kokurikuler.ts'

let gagal = 0
const uji = (nama: string, f: () => void) => {
  try {
    f()
    console.log(`LULUS  ${nama}`)
  } catch (e) {
    gagal++
    console.log(`GAGAL  ${nama}\n       ${(e as Error).message.split('\n')[0]}`)
  }
}

const dplKelas = ['Keimanan & Ketakwaan', 'Kewargaan', 'Penalaran Kritis', 'Kreativitas', 'Kolaborasi', 'Kemandirian'].map(
  (nama, i) => ({ id: 'd' + i, nama, aktif: true }),
).concat([{ id: 'dx', nama: 'Kesehatan', aktif: false }])
const dplLengkap = dplKelas.map((d) => ({ ...d, kelas: '4A', tingkatan: 'SD', urutan: 0, levelDeskripsi: ['', '', '', ''], subdimensiTarget: [] })) as unknown as Dpl[]

const proyek = {
  id: 'p1', kelas: '4A', tingkatan: '4', semester: '1', tahunAjaran: '2026/2027', judul: 'Filter Air Sederhana', deskripsi: 'Desk.',
  mapelTerlibat: [], dplId: ['d2', 'd3'], subdimensiDpl: { d2: ['Pengambilan keputusan'], d3: ['Gagasan baru', 'Karya'] },
  tanggalMulai: '2026-09-01', tanggalSelesai: '2026-09-12', jumlahPertemuan: 2, scaffolding: ['Pertemuan 1: a', 'Pertemuan 2: b'],
  rubrik: [{ id: 'r1', nama: 'Rancangan', deskripsiRentang: ['d', 'c', 'b', 'a'] }],
} as unknown as ProyekStem
const sub = (p: ProyekStem, d: Dpl) => p.subdimensiDpl?.[d.id] ?? []

uji('ekspor → impor mengembalikan semua info proyek (bulat-balik)', () => {
  const berkas = JSON.stringify(eksporProyek(proyek, dplLengkap, sub, 'Ganjil 2026/2027'))
  const h = parseProyekImpor(berkas, dplKelas)
  assert.equal(h.galat.length, 0)
  assert.ok(h.data)
  const d = h.data!
  assert.equal(d.judul, 'Filter Air Sederhana')
  assert.equal(d.jumlahPertemuan, 2)
  assert.deepEqual(d.langkah, ['Pertemuan 1: a', 'Pertemuan 2: b'])
  assert.deepEqual(d.dplId, ['d2', 'd3'])
  assert.deepEqual(d.subdimensi.d3, ['Gagasan baru', 'Karya'])
  assert.deepEqual(d.rubrik[0].deskripsiRentang, ['d', 'c', 'b', 'a'])
  assert.equal(d.tanggalMulai, '2026-09-01')
  assert.equal(h.peringatan.length, 0, h.peringatan.join('|'))
})

uji('template kerangka kosong tidak bisa diimpor mentah (judul kosong)', () => {
  const dim: DimensiFile[] = ['Penalaran Kritis', 'Kreativitas'].map((n) => ({ nama: n, subdimensi: daftarNamaSubdimensi(n) }))
  const t = JSON.parse(templateProyek(dim))
  assert.ok(Array.isArray(t._katalogDimensi) && t._katalogDimensi.length === 2)
  assert.equal(t.judul, '')
  assert.deepEqual(t.dimensi, [])
  const h = parseProyekImpor(templateProyek(dim), dplKelas)
  assert.equal(h.data, null)
  assert.match(h.galat[0], /Judul|kosong/i)
})

uji('template diisi dari katalog terimpor valid (simulasi keluaran AI)', () => {
  const dim: DimensiFile[] = ['Penalaran Kritis', 'Kreativitas'].map((n) => ({ nama: n, subdimensi: daftarNamaSubdimensi(n) }))
  const t = JSON.parse(templateProyek(dim))
  t.judul = 'Roket Air Sederhana'
  t.deskripsi = 'Siswa merancang dan menguji roket dari botol bekas.'
  t.jumlahPertemuan = 3
  t.langkah = ['Pertemuan 1: a', 'Pertemuan 2: b', 'Pertemuan 3: c']
  t.dimensi = [
    { nama: 'Penalaran Kritis', subdimensi: [dim[0].subdimensi[0]] },
    { nama: 'Kreativitas', subdimensi: [dim[1].subdimensi[0]] },
  ]
  t.rubrik = [
    { aspek: 'Rancangan', D: 'd', C: 'c', B: 'b', A: 'a', mewakili: [dim[0].subdimensi[0]] },
    { aspek: 'Uji coba', D: 'd', C: 'c', B: 'b', A: 'a', mewakili: [dim[1].subdimensi[0]] },
  ]
  delete t._petunjuk
  delete t._katalogDimensi
  const h = parseProyekImpor(JSON.stringify(t), dplKelas)
  assert.ok(h.data, h.galat.join('|'))
  assert.equal(h.data!.judul, 'Roket Air Sederhana')
  assert.equal(h.data!.dplId.length, 2)
  assert.equal(h.data!.rubrik.length, 2)
})

uji('keluaran AI berantakan: pagar kode, pengantar, kutip melengkung, nama tidak persis', () => {
  const ai = `Tentu! Ini hasilnya:\n\`\`\`json\n{"format":"sdm01-proyek-stem","versi":1,"judul":“Kebun Mini”,"deskripsi":"x","tanggalMulai":"","tanggalSelesai":"",
  "jumlahPertemuan":2,"langkah":["Pertemuan 1: a","Pertemuan 2: b"],
  "dimensi":[{"nama":"penalaran kritis","subdimensi":["pengambilan keputusan","Hal Asing"]},{"nama":"Keimanan dan Ketakwaan","subdimensi":["Hubungan dengan lingkungan alam"]}],
  "rubrik":[{"aspek":"Perencanaan","D":"a","C":"b","B":"c","A":"d","mewakili":["Pengambilan keputusan"]}]}\n\`\`\`\nSemoga membantu`
  const h = parseProyekImpor(ai, dplKelas)
  assert.ok(h.data, h.galat.join('|'))
  assert.deepEqual(h.data!.dplId, ['d2', 'd0'])
  assert.deepEqual(h.data!.subdimensi.d2, ['Pengambilan keputusan'])
  assert.ok(h.peringatan.some((p) => p.includes('Hal Asing')))
  assert.ok(h.peringatan.some((p) => p.includes('belum terwakili') && p.includes('Hubungan dengan lingkungan alam')))
})

uji('dimensi nonaktif atau tak dikenal dilewati dengan peringatan; <2 dimensi diperingatkan', () => {
  const ai = JSON.stringify({ judul: 'X', jumlahPertemuan: 1, langkah: ['a'], dimensi: [{ nama: 'Kesehatan', subdimensi: ['Hidup bersih dan sehat'] }, { nama: 'Ngarang', subdimensi: ['x'] }, { nama: 'Kreativitas', subdimensi: ['Karya'] }], rubrik: [] })
  const h = parseProyekImpor(ai, dplKelas)
  assert.ok(h.data)
  assert.deepEqual(h.data!.dplId, ['d3'])
  assert.ok(h.peringatan.some((p) => p.includes('nonaktif')))
  assert.ok(h.peringatan.some((p) => p.includes('tidak dikenal')))
  assert.ok(h.peringatan.some((p) => p.includes('2–4 dimensi')))
})

uji('galat: bukan JSON, judul kosong, versi lebih baru', () => {
  assert.equal(parseProyekImpor('halo', dplKelas).data, null)
  assert.equal(parseProyekImpor('{"judul":""}', dplKelas).data, null)
  assert.match(parseProyekImpor('{"versi":9,"judul":"a"}', dplKelas).galat[0], /versi 9/)
})

uji('jumlah langkah ≠ pertemuan, tanggal tidak valid, level kosong diperingatkan', () => {
  const ai = JSON.stringify({ judul: 'X', jumlahPertemuan: 3, langkah: ['a', 'b'], tanggalMulai: '09/09/2026', dimensi: [], rubrik: [{ aspek: 'A1', D: 'x', C: '', B: 'y', A: 'z' }] })
  const h = parseProyekImpor(ai, dplKelas)
  assert.ok(h.data)
  assert.equal(h.data!.tanggalMulai, '')
  assert.ok(h.peringatan.some((p) => p.includes('berbeda dari jumlah pertemuan')))
  assert.ok(h.peringatan.some((p) => p.includes('YYYY-MM-DD')))
  assert.ok(h.peringatan.some((p) => p.includes('deskripsi C')))
})

uji('prompt memuat semua dimensi aktif + subdimensi persis, jumlah langkah, rentang, dan konteks', () => {
  const dimensi: DimensiFile[] = ['Penalaran Kritis', 'Kreativitas'].map((n) => ({ nama: n, subdimensi: daftarNamaSubdimensi(n) }))
  const p = buatPromptProyek({ kelas: '4A', periodeLabel: 'Ganjil 2026/2027', ide: 'Menjernihkan air', jumlahPertemuan: 5, wajib: 'kunjungan ke taman', produkAkhir: 'prototipe', dimensiWajib: ['Kreativitas'], dimensi })
  for (const d of dimensi) { assert.ok(p.includes(d.nama)); for (const s of d.subdimensi) assert.ok(p.includes(s), s) }
  assert.ok(p.includes('tepat 5 butir'))
  assert.ok(p.includes('D = 0–74') && p.includes('A = 90–100'))
  assert.ok(p.includes('Fase B') && p.includes('kunjungan ke taman') && p.includes('Dimensi yang WAJIB dipilih: Kreativitas'))
  assert.ok(p.includes('sdm01-proyek-stem'))
})


uji('panduan AI memuat katalog dimensi dan perintah tanya tanggal', () => {
  const dim: DimensiFile[] = ['Penalaran Kritis', 'Kreativitas'].map((n) => ({ nama: n, subdimensi: daftarNamaSubdimensi(n) }))
  const p = panduanProyekStemUntukAi(dim, { kelas: '4A', periodeLabel: 'Ganjil 2026/2027' })
  assert.ok(p.includes('Penalaran Kritis') && p.includes('Kreativitas'))
  assert.ok(p.includes(dim[0].subdimensi[0]))
  assert.ok(/TANYAKAN/i.test(p))
  assert.ok(p.includes('YYYY-MM-DD'))
  assert.ok(p.includes('sdm01-proyek-stem'))
  assert.ok(p.includes('Kelas: 4A'))
})
uji('nama berkas aman', () => {
  assert.equal(namaFileProyek('Alat Penjernih Air: Uji & Coba!', '4A'), 'proyek-stem_4a_alat-penjernih-air-uji-coba.json')
  assert.match(namaFileNilai('ekspor', 'Filter Air', '4A', new Date('2026-12-09T00:00:00Z')), /^nilai-proyek_4a_filter-air_2026-12-09\.xlsx$/)
})

// ── nilai ──
const aspek = [{ id: 'r1', nama: 'Identifikasi Masalah', deskripsiRentang: ['a', 'b', 'c', 'd'] }, { id: 'r2', nama: 'Uji Coba', deskripsiRentang: ['', '', '', ''] }]
const siswa = [{ id: 's1', nama: 'Aisyah Nur', nis: '0012' }, { id: 's2', nama: 'Bagas P.', nis: '0013' }, { id: 's3', nama: 'Citra', nis: '' }]

uji('lembar template: judul kolom, baris siswa kosong, rubrik, petunjuk', () => {
  const l = susunLembarNilai({ judul: 'J', kelas: '4A', periodeLabel: 'P', aspek, siswa, mode: 'template' })
  assert.deepEqual(l.map((x) => x.nama), ['Nilai', 'Rubrik', 'Petunjuk'])
  assert.deepEqual(l[0].baris[0], ['Nama siswa', 'NIS', 'Identifikasi Masalah', 'Uji Coba'])
  assert.equal(l[0].baris.length, 4)
  assert.deepEqual(l[0].baris[1], ['Aisyah Nur', '0012', null, null])
})

uji('lembar ekspor: nilai, rata-rata, predikat', () => {
  const l = susunLembarNilai({ judul: 'J', kelas: '4A', periodeLabel: 'P', aspek, siswa, mode: 'ekspor', skor: { s1: { r1: 80, r2: 90 } }, rata: (id) => (id === 's1' ? 85 : null), predikat: (n) => (n == null ? null : 'B') })
  assert.deepEqual(l[0].baris[0].slice(-2), ['Rata-rata', 'Predikat'])
  assert.deepEqual(l[0].baris[1], ['Aisyah Nur', '0012', 80, 90, 85, 'B'])
  assert.deepEqual(l[0].baris[2], ['Bagas P.', '0013', null, null, null, null])
})

uji('impor nilai: cocok lewat NIS/nama, abaikan Rata/Predikat, lewati nilai tak valid, laporkan tak dikenal', () => {
  const rows: unknown[][] = [
    ['Nama siswa', 'NIS', 'Uji Coba', 'Identifikasi Masalah', 'Rata-rata', 'Predikat'],
    ['nama salah', '0012', 88, '90,4', 99, 'A'],
    ['Bagas P.', '', 'abc', 101, null, null],
    ['Citra', null, 75, null, null, null],
    ['Orang Asing', '999', 70, 70, null, null],
    [null, null, null, null, null, null],
  ]
  const h = parseNilaiProyekRows(rows, aspek, siswa)
  assert.equal(h.galat, null)
  assert.deepEqual(h.isi.sort(), [['s1', 'r1', 90], ['s1', 'r2', 88], ['s3', 'r2', 75]].sort())
  assert.equal(h.dilewati, 2)
  assert.deepEqual(h.siswaTakDikenal, ['Orang Asing'])
  assert.equal(h.siswaTerisi, 2)
})

uji('impor nilai: tanpa kolom aspek yang cocok / tanpa judul → galat; aspek hilang dilaporkan', () => {
  assert.ok(parseNilaiProyekRows([['x', 'y']], aspek, siswa).galat)
  assert.ok(parseNilaiProyekRows([['Nama siswa', 'NIS', 'Lain']], aspek, siswa).galat)
  const h = parseNilaiProyekRows([['Nama siswa', 'Uji Coba'], ['Citra', 70]], aspek, siswa)
  assert.deepEqual(h.aspekTakAda, ['Identifikasi Masalah'])
  assert.equal(h.isi.length, 1)
})

uji('impor nilai: nama kembar tanpa NIS tidak ditebak', () => {
  const kembar = [{ id: 'a', nama: 'Sama', nis: '' }, { id: 'b', nama: 'Sama', nis: '' }]
  const h = parseNilaiProyekRows([['Nama siswa', 'Uji Coba'], ['Sama', 80]], aspek, kembar)
  assert.equal(h.isi.length, 0)
  assert.deepEqual(h.siswaTakDikenal, ['Sama'])
})

console.log(gagal ? `\n${gagal} uji gagal.` : '\nSemua uji transfer proyek/nilai STEM lolos.')
if (gagal) process.exit(1)
