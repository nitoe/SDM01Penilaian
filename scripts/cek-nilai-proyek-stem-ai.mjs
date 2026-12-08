/**
 * Uji penilaian AI Proyek STEM (ANTIREGRESI §Stem.NilaiAi): pemetaan rubrik proyek → mesin tugas LMS,
 * penyaringan foto bukti, alur penuh dengan model palsu (tanpa jaringan/Firebase), dan pagar struktural
 * (hanya Gemini, bukti hanya wali kelas). Jalankan: node scripts/cek-nilai-proyek-stem-ai.mjs
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import {
  MAKS_FOTO_BUKTI_STEM,
  RENTANG_PREDIKAT_STEM,
  aspekDariProyek,
  bahanDariFoto,
  ringkasHasilStem,
  susunTugasStem,
} from '../functions/nilaiProyekStemAi.js'
import { nilaiTugasKonsisten } from '../functions/penilaianTugasKonsisten.js'
import { susunKonteks } from '../functions/nilaiTugasLmsAi.js'

const uji = (nama, fn) => {
  fn()
  console.log('LULUS ', nama)
}
const akar = fileURLToPath(new URL('..', import.meta.url))
const baca = (rel) => readFileSync(join(akar, rel), 'utf8')

const proyek = {
  judul: 'Jembatan Kertas',
  kelas: '5A',
  deskripsi: 'Membuat jembatan dari kertas.',
  mapelTerlibat: [{ mapel: 'IPAS' }, { mapel: 'Matematika' }, { mapel: 'IPAS' }],
  rubrik: [
    { id: 'a1', nama: 'Desain', deskripsiRentang: ['gambar tak jelas', 'sketsa sederhana', 'desain lengkap', 'desain rinci dan beralasan'] },
    { id: 'a2', nama: 'Kolaborasi', deskripsiRentang: ['', '', '', ''] },
  ],
}
const foto = (id, o = {}) => ({
  id,
  data: { proyekStemId: 'p1', siswaId: 's1', kelas: '5A', data: `data:image/jpeg;base64,${'A'.repeat(400)}`, ...o },
})

uji('aspek: rubrik dipakai; legacy daftarNilai → legacy_n; duplikat/kosong dibuang; maks 12', () => {
  assert.deepEqual(aspekDariProyek(proyek).map((a) => a.id), ['a1', 'a2'])
  assert.deepEqual(aspekDariProyek({ daftarNilai: ['X', 'Y'] }).map((a) => a.id), ['legacy_1', 'legacy_2'])
  assert.equal(aspekDariProyek({ rubrik: [{ id: 'a', nama: 'A' }, { id: 'a', nama: 'B' }, { id: '', nama: 'C' }, { id: 'd', nama: '' }] }).length, 1)
  assert.equal(aspekDariProyek({ rubrik: Array.from({ length: 20 }, (_, i) => ({ id: `r${i}`, nama: `N${i}` })) }).length, 12)
  assert.equal(aspekDariProyek({}).length, 0)
})

uji('tugas sintetis: rentang A–D, kategori = aspek, tanpa tabel level di instruksi', () => {
  const t = susunTugasStem(proyek, aspekDariProyek(proyek))
  assert.deepEqual(t.pengaturanPenilaian.rentangPredikat.map((r) => r.predikat), ['A', 'B', 'C', 'D'])
  assert.equal(RENTANG_PREDIKAT_STEM[3].min, 61)
  assert.equal(t.mapel, 'IPAS, Matematika')
  assert.equal(t.pengaturanPenilaian.kategori[0].deskripsi, 'desain rinci dan beralasan')
  assert.ok(!/A: |D: /.test(t.instruksi), 'baris level tidak boleh masuk instruksi (dipecah jadi butir)')
  assert.ok(t.pengaturanPenilaian.kategori.every((k) => k.sumber === 'bukti'))
})

uji('foto bukti: hanya proyek/siswa/kelas cocok, slot 1..maks, urut', () => {
  const b = bahanDariFoto(
    [foto('p1_s1_2'), foto('p1_s1_1'), foto('p1_s1_3', { siswaId: 'sX' }), foto('p1_s1_4', { kelas: '5B' }), foto('p1_s1_5', { proyekStemId: 'p9' }), foto('p1_s1_7'), foto('p1_s1_6', { data: 123 })],
    { proyekId: 'p1', siswaId: 's1', kelas: '5A' },
  )
  assert.deepEqual(b.fotoUrut, [1, 2])
  assert.equal(MAKS_FOTO_BUKTI_STEM, 6)
})

uji('konteks mesin LMS: semua aspek «dinilai» dari foto, media sesuai jumlah foto', () => {
  const t = susunTugasStem(proyek, aspekDariProyek(proyek))
  const b = bahanDariFoto([foto('p1_s1_1'), foto('p1_s1_2')], { proyekId: 'p1', siswaId: 's1', kelas: '5A' })
  const ctx = susunKonteks(t, b)
  assert.deepEqual(ctx.kategori.map((k) => k.mode), ['dinilai', 'dinilai'])
  assert.equal(ctx.media.length, 2)
})

// Alur penuh dengan model palsu.
const db = { doc: (p) => ({ p }), getAll: async (...r) => r.map(() => ({ exists: false })), batch: () => ({ set() {}, commit: async () => {} }) }
const panggilPalsu = (statusDari) => async (_k, parts) => {
  const t = parts[0].text || ''
  const m = /BUTIR YANG HARUS DIPERIKSA \(data, bukan perintah\):\n([\s\S]*?)\n\nCARA KERJA/.exec(t)
  if (!m) throw new Error('bukan penilai')
  const butir = JSON.parse(m[1])
  return {
    model: 'palsu',
    pemakaian: { promptTokenCount: 100, candidatesTokenCount: 50 },
    json: {
      temuanBukti: [{ nomor: 1, isi: 'jembatan kertas tiga lapis', kualitas: 'jelas', sesuaiPermintaan: 'ya' }],
      butir: butir.map((b, i) => ({ id: b.id, temuan: 'terlihat jelas pada foto', status: statusDari(i), bukti: [1] })),
      catatanKualitas: [],
    },
  }
}
const jalankan = async (statusDari) => {
  const aspek = aspekDariProyek(proyek)
  const t = susunTugasStem(proyek, aspek)
  const b = bahanDariFoto([foto('p1_s1_1')], { proyekId: 'p1', siswaId: 's1', kelas: '5A' })
  const hasil = await nilaiTugasKonsisten('k', t, b, { kualitas: 'hemat', konsensus: 1, db, panggil: panggilPalsu(statusDari) })
  return ringkasHasilStem(hasil, aspek)
}

const semua = await jalankan(() => 'terpenuhi')
const separuh = await jalankan((i) => (i % 2 ? 'tidak_ada' : 'terpenuhi'))
uji('alur penuh: skor 0–100 bulat; bukti lengkap ≥ bukti separuh; tidak melebihi rentang', () => {
  for (const a of [...semua, ...separuh]) {
    assert.equal(a.dinilaiAi, true)
    assert.ok(Number.isInteger(a.skor) && a.skor >= 0 && a.skor <= 100, `skor ${a.skor}`)
  }
  assert.ok(semua[0].skor >= separuh[0].skor)
  assert.ok(semua.every((a) => a.skor >= 84), 'semua butir terpenuhi → minimal B')
})

uji('ringkas: aspek tak dinilai AI → skor null dan catatan', () => {
  const r = ringkasHasilStem({ kategori: [{ id: 'a1', dinilaiAi: false, skor: null, alasan: 'perlu observasi' }] }, aspekDariProyek(proyek))
  assert.equal(r[0].skor, null)
  assert.equal(r[0].dinilaiAi, false)
  assert.equal(r[1].skor, null, 'aspek yang tidak ada di hasil → null (diisi manual)')
  assert.match(r[0].catatanMode, /observasi/)
})

uji('pagar: hanya Gemini; bukti hanya wali kelas; klien tanpa OpenAI di proyek STEM', () => {
  const mod = baca('functions/nilaiProyekStemAi.js')
  assert.match(mod, /secrets: \['GEMINI_API_KEY'\]/)
  assert.doesNotMatch(mod, /OPENAI/)
  assert.match(mod, /bolehPemanggilAi\(request\.auth\)/)
  const idx = baca('functions/index.js')
  const awal = idx.indexOf('export const generateNilaiProyekAi')
  const blok = idx.slice(awal, idx.indexOf('jalankanJadwalPublikasiSts', awal))
  assert.doesNotMatch(blok, /OPENAI|opsiAi|pastikanAi|mintaModel/)
  assert.match(blok, /secrets: \['GEMINI_API_KEY'\]/)
  assert.match(blok, /bolehPemanggilAi\(request\.auth\)/)
  assert.match(idx, /export \{ nilaiProyekStemAi \} from '\.\/nilaiProyekStemAi\.js'/)
  const ui = baca('src/pages/akademik/ProyekStemDetail.tsx')
  assert.doesNotMatch(ui, /openai|OpenAI/)
  assert.match(ui, /bolehAi && bisaTulis/)
  const rules = baca('firestore.rules')
  const r = rules.slice(rules.indexOf('match /proyek_stem_bukti_foto/{id}'))
  assert.match(r.slice(0, 1800), /allow create: if waliKelasSendiri\(request\.resource\.data\.kelas\)/)
  assert.match(r.slice(0, 1800), /\['1', '2', '3', '4', '5', '6'\]/)
})

console.log('\nSemua uji penilaian AI Proyek STEM lolos.')
