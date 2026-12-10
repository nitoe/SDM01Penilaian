// Uji bukti capaian DPL dari Proyek STEM untuk deskripsi kokurikuler (tanpa Firebase).
// Jalankan: npx tsx scripts/cek-capaian-stem.mts
import assert from 'node:assert/strict'
import { buktiStemPerDpl, gabungSubdimensiProyek, susunDrafDenganBatas } from '../src/lib/capaianStemRumus.ts'
import { levelDplDariNilaiStem } from '../src/types/kokurikuler.ts'
import { BATAS_KOKURIKULER } from '../src/types/raporData.ts'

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

const dpl = [
  { id: 'a', nama: 'Kolaborasi', subdimensiTarget: [] as string[] },
  { id: 'b', nama: 'Kreativitas', subdimensiTarget: [] as string[] },
  { id: 'c', nama: 'Komunikasi', subdimensiTarget: [] as string[] },
  { id: 'd', nama: 'Kewargaan', subdimensiTarget: [] as string[] },
]
const proyek = (o: Partial<Parameters<typeof buktiStemPerDpl>[1][number]> = {}) => ({
  judul: 'Alat Penjernih Air',
  dplId: ['a', 'b', 'd'],
  subdimensiDpl: { a: ['Peduli', 'Kerja sama'], b: ['Karya'], d: ['Kewargaan lokal', 'Kewargaan nasional'] } as Record<string, string[]>,
  skorSiswa: 86 as number | null,
  levelTersimpan: {} as Record<string, number>,
  ...o,
})

uji('level dari skor pecahan dibulatkan (83,5 → B = level 3; 74,5 → C = level 2)', () => {
  assert.equal(levelDplDariNilaiStem(83.5), 3)
  assert.equal(levelDplDariNilaiStem(74.5), 2)
})

uji('satu proyek: satu entri per DPL terpilih, level dari skor', () => {
  const b = buktiStemPerDpl(dpl, [proyek()])
  assert.deepEqual(b.map((x) => x.dplNama), ['Kolaborasi', 'Kreativitas', 'Kewargaan'])
  assert.ok(b.every((x) => x.level === 3))
})

uji('dua proyek: skor DPL yang sama dirata-rata (bukan level terendah)', () => {
  const p1 = proyek({ skorSiswa: 92 }) // level 4
  const p2 = proyek({ judul: 'Kebun Sekolah', skorSiswa: 80 }) // level 2
  const b = buktiStemPerDpl(dpl, [p1, p2]).find((x) => x.dplNama === 'Kolaborasi')!
  assert.equal(b.skor, 86)
  assert.equal(b.level, 3)
  assert.equal(b.proyekJudul, 'Alat Penjernih Air dan Kebun Sekolah')
})

uji('dua proyek: subdimensi digabung menurut urutan alur', () => {
  const p1 = proyek({ subdimensiDpl: { a: ['Kerja sama'] } })
  const p2 = proyek({ judul: 'B', subdimensiDpl: { a: ['Peduli'] } })
  const b = buktiStemPerDpl(dpl, [p1, p2]).find((x) => x.dplNama === 'Kolaborasi')!
  assert.deepEqual(b.subdimensi, ['Peduli', 'Kerja sama'])
})

uji('proyek tanpa pilihan subdimensi → seluruh subdimensi', () => {
  assert.deepEqual(gabungSubdimensiProyek('Kolaborasi', [['Peduli'], []]), [])
  const b = buktiStemPerDpl(dpl, [proyek({ subdimensiDpl: {} })]).find((x) => x.dplNama === 'Kolaborasi')!
  assert.deepEqual(b.subdimensi, [])
  assert.ok(b.deskripsi.length > 0)
})

uji('DPL di luar proyek dan DPL tanpa skor/level dilewati', () => {
  const b = buktiStemPerDpl(dpl, [proyek({ skorSiswa: null })])
  assert.equal(b.length, 0)
})

uji('skor kosong → cadangan rata-rata level tersimpan', () => {
  const b = buktiStemPerDpl(dpl, [proyek({ skorSiswa: null, levelTersimpan: { a: 4, b: 2 } })])
  assert.deepEqual(b.map((x) => [x.dplNama, x.level]), [['Kolaborasi', 4], ['Kreativitas', 2]])
})

uji('level 3–4: kalimat capaian dari alur, dirangkai dengan «yaitu»', () => {
  const { teks } = susunDrafDenganBatas(dpl, [proyek()], [])
  // Tiga DPL level sama → satu ringkasan, lalu satu kalimat rincian per DPL («Pada …, Ananda …»); nama DPL huruf kecil.
  assert.match(teks, /^Ananda berkembang sesuai harapan dalam kolaborasi, kreativitas, dan kewargaan\./)
  assert.match(teks, /Pada kolaborasi, Ananda menunjukkan kepedulian/)
  assert.ok(!teks.includes('terlihat dari') && !teks.includes(', yaitu'))
})

uji('satu DPL berkapaian → satu kalimat «…, yaitu …» (tanpa ringkasan yang berulang)', () => {
  const { teks } = susunDrafDenganBatas(dpl, [proyek({ dplId: ['a'], subdimensiDpl: { a: ['Peduli'] } })], [])
  assert.match(teks, /^Ananda berkembang sesuai harapan dalam kolaborasi, yaitu menunjukkan kepedulian/)
  assert.ok(!teks.includes('Pada kolaborasi'))
})

uji('level 1 (predikat D): bukti berupa nama subdimensi di «masih perlu», bukan kalimat alur', () => {
  const { teks, bukti } = susunDrafDenganBatas(dpl, [proyek({ skorSiswa: 60 })], [])
  assert.equal(bukti[0].level, 1)
  assert.match(teks, /masih perlu dikembangkan dalam kolaborasi, terutama terkait aspek peduli dan kerja sama/)
  assert.ok(!/belum menunjukkan indikator/i.test(teks))
  assert.ok(!teks.startsWith('Ananda mulai terlihat') && !teks.startsWith('Ananda berkembang'))
})

uji('level 2 (predikat C): masuk paragraf capaian dengan kalimat alur Berkembang', () => {
  const { teks, bukti } = susunDrafDenganBatas(dpl, [proyek({ skorSiswa: 80, dplId: ['a'], subdimensiDpl: { a: ['Peduli'] } })], [])
  assert.equal(bukti[0].level, 2)
  assert.match(teks, /^Ananda mulai terlihat dalam kolaborasi, yaitu /)
  assert.ok(teks.includes('kepedulian') || teks.includes('peduli'))
  assert.ok(!/masih perlu dikembangkan dalam kolaborasi/.test(teks))
})

uji('draf ≤ batas rapor meski empat dimensi dengan semua subdimensi', () => {
  const besar = proyek({ dplId: ['a', 'b', 'c', 'd'], subdimensiDpl: {}, skorSiswa: 95 })
  const kaih = [{ label: 'Beribadah', level: 4 }, { label: 'Tidur Cepat', level: 1 }]
  const { teks } = susunDrafDenganBatas(dpl, [besar], kaih)
  assert.ok(teks.length <= BATAS_KOKURIKULER, `panjang ${teks.length}`)
  assert.ok(['kolaborasi', 'kreativitas', 'komunikasi', 'kewargaan'].every((n) => teks.includes(n)))
  // Empat DPL level sama → satu ringkasan + satu kalimat rincian per DPL, dalam tiga paragraf.
  assert.ok(teks.split('\n\n').length === 3, 'tiga paragraf')
  assert.equal((teks.match(/Pada (kolaborasi|kreativitas|komunikasi|kewargaan), Ananda /g) ?? []).length, 4)
})

uji('batas lebih kecil: kalimat capaian dipadatkan, semua DPL dan 7KAIH tetap tertulis, tidak terpotong kata', () => {
  const besar = proyek({ dplId: ['a', 'b', 'c', 'd'], subdimensiDpl: {}, skorSiswa: 95 })
  const kaih = [{ label: 'Beribadah', level: 4 }, { label: 'Tidur Cepat', level: 1 }]
  const { teks, dipadatkan } = susunDrafDenganBatas(dpl, [besar], kaih, 1200)
  assert.ok(dipadatkan)
  assert.ok(teks.length <= 1200, `panjang ${teks.length}`)
  assert.ok(['kolaborasi', 'kreativitas', 'komunikasi', 'kewargaan'].every((n) => teks.includes(n)))
  assert.ok(teks.includes('beribadah') && teks.endsWith('.'))
})

uji('tanpa proyek: hanya kalimat 7KAIH; tanpa data apa pun: kosong', () => {
  const k = susunDrafDenganBatas(dpl, [], [{ label: 'Beribadah', level: 4 }])
  assert.ok(k.teks.startsWith('Dalam kesehariannya, Ananda sudah terbiasa beribadah.'))
  assert.equal(susunDrafDenganBatas(dpl, [], []).teks, '')
})

uji('batas sangat kecil: pemotongan terakhir jatuh di batas kalimat/paragraf, bukan di tengah kata', () => {
  const besar = proyek({ dplId: ['a', 'b', 'c', 'd'], subdimensiDpl: {}, skorSiswa: 95 })
  const { teks } = susunDrafDenganBatas(dpl, [besar], [{ label: 'Beribadah', level: 4 }], 300)
  assert.ok(teks.length <= 300, `panjang ${teks.length}`)
  assert.ok(teks.endsWith('.'), teks.slice(-30))
})

if (gagal) {
  console.log(`\n${gagal} uji GAGAL`)
  process.exit(1)
}
console.log('\nSemua uji capaian STEM lolos.')
