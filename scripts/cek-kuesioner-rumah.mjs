// Uji kuesioner «Kegiatan Anak di Rumah» (rumus, bank pertanyaan, aturan login portal, kesesuaian rules).
// Jalankan: node --experimental-strip-types scripts/cek-kuesioner-rumah.mjs   (dari root repo)
// ANTIREGRESI §Kuesioner.Rumah.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { awalanFotoRumah, bersihkanJawaban, hitungUsulan, normalisasiDokumen, rencanaSinkron, idGerbangRumah, idKuesionerRumah, kebiasaanDariPathFoto, pathFotoSah, skorButir, slugTa } from '../src/lib/kuesionerRumahRumus.ts'
import { BANK_KUESIONER_RUMAH, OPSI_FREKUENSI, OPSI_KETERANGAN, VERSI_BANK_KUESIONER } from '../src/types/kuesionerRumah.ts'
import { DAFTAR_KEBIASAAN_7KAIH } from '../src/types/kokurikuler.ts'
import { MAKS_GAGAL, catatGagal, nomorLoginOrtu, samaNisn, statusKunci, susunTokenOrtu, validasiInputLogin } from '../functions/aturanOrtuPortal.js'

// ── Bank pertanyaan ─────────────────────────────────────────────
assert.equal(VERSI_BANK_KUESIONER, 2)
assert.equal(OPSI_FREKUENSI.length, 4)
assert.equal(OPSI_KETERANGAN.length, 4)
assert.equal(OPSI_FREKUENSI[3], 'Selalu', 'puncak skala = Selalu (setiap hari)')
assert.deepEqual(BANK_KUESIONER_RUMAH.map((g) => g.kebiasaanId), DAFTAR_KEBIASAAN_7KAIH.map((k) => k.id), 'urutan/id kebiasaan = 7KAIH')
const semuaId = BANK_KUESIONER_RUMAH.flatMap((g) => g.pertanyaan.map((p) => p.id))
assert.equal(semuaId.length, 28)
assert.equal(new Set(semuaId).size, 28)
for (const g of BANK_KUESIONER_RUMAH) {
  assert.ok(g.pertanyaan.length >= 3 && g.pertanyaan.length <= 5)
  g.pertanyaan.forEach((p, i) => assert.equal(p.id, `${g.kebiasaanId}_${i + 1}`))
  assert.ok(g.pertanyaan.some((p) => p.balik), `${g.kebiasaanId} punya butir negatif`)
  for (const p of g.pertanyaan) assert.ok(!/7\s*KAIH|G7KAIH|kebiasaan anak indonesia/i.test(p.teks), 'tidak menyebut nama program')
}

// ── Kesesuaian dengan rules ─────────────────────────────────────
const fr = readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8')
const blok = fr.slice(fr.indexOf('function kunciJawabanRumah()'), fr.indexOf('function gerbangRumahBuka'))
const kunciRules = [...blok.matchAll(/'([A-Za-z]+_\d)'/g)].map((m) => m[1])
assert.deepEqual(kunciRules, semuaId, 'kunci di firestore.rules = bank pertanyaan')
const sr = readFileSync(new URL('../storage.rules', import.meta.url), 'utf8')
const polaStorage = sr.match(/\^\(([^)]*)\)_\[12\]/)[1].split('|')
assert.deepEqual(polaStorage, DAFTAR_KEBIASAAN_7KAIH.map((k) => k.id), 'nama berkas di storage.rules = id kebiasaan')
assert.match(fr, /!\('ortuPortal' in request\.auth\.token\)/)
assert.match(sr, /!\('ortuPortal' in request\.auth\.token\)/)

// ── Rumus ───────────────────────────────────────────────────────
assert.equal(skorButir(0, false), 1); assert.equal(skorButir(3, false), 4)
assert.equal(skorButir(0, true), 4); assert.equal(skorButir(3, true), 1)

const ideal = {}
for (const g of BANK_KUESIONER_RUMAH) for (const p of g.pertanyaan) ideal[p.id] = p.balik ? 0 : 3
let u = hitungUsulan(ideal)
assert.equal(u.seragam, false, 'jawaban ideal beda indeks → bukan seragam')
for (const g of BANK_KUESIONER_RUMAH) assert.equal(u.perKebiasaan[g.kebiasaanId].level, 4)

const buruk = {}
for (const g of BANK_KUESIONER_RUMAH) for (const p of g.pertanyaan) buruk[p.id] = p.balik ? 3 : 0
u = hitungUsulan(buruk)
for (const g of BANK_KUESIONER_RUMAH) assert.equal(u.perKebiasaan[g.kebiasaanId].level, 1)

// Semua «hampir setiap hari» termasuk butir negatif → seragam + level campuran
const semua3 = Object.fromEntries(semuaId.map((id) => [id, 3]))
u = hitungUsulan(semua3)
assert.equal(u.seragam, true)
assert.equal(u.terjawab, 28)

// Kurang dari 2 butir terjawab → belum teramati (null), bukan level 1
u = hitungUsulan({ bangunPagi_1: 0 })
assert.equal(u.perKebiasaan.bangunPagi.level, null)
assert.equal(u.perKebiasaan.bangunPagi.rata, null)
assert.equal(u.perKebiasaan.bangunPagi.terjawab, 1)
// 2 butir terjawab → dihitung. bangunPagi_1=2 (skor 3), bangunPagi_2 balik=1 (skor 3) → 3
u = hitungUsulan({ bangunPagi_1: 2, bangunPagi_2: 1 })
assert.equal(u.perKebiasaan.bangunPagi.level, 3)
// pembulatan 2.5 → 3
u = hitungUsulan({ bangunPagi_1: 1, bangunPagi_3: 2 })
assert.equal(u.perKebiasaan.bangunPagi.rata, 2.5)
assert.equal(u.perKebiasaan.bangunPagi.level, 3)
// kosong
u = hitungUsulan({})
assert.equal(u.terjawab, 0); assert.equal(u.seragam, false)
assert.ok(Object.values(u.perKebiasaan).every((x) => x.level === null))
// butir sedikit & sama → bukan seragam
assert.equal(hitungUsulan({ bangunPagi_1: 3, bangunPagi_3: 3 }).seragam, false)

// Pembersihan input rusak
assert.deepEqual(bersihkanJawaban({ bangunPagi_1: 4, bangunPagi_2: -1, bangunPagi_3: 1.5, x_1: 2, bangunPagi_4: '2', beribadah_1: 0 }), { beribadah_1: 0 })
assert.deepEqual(bersihkanJawaban(null), {}); assert.deepEqual(bersihkanJawaban('a'), {})

// ── ID & path ───────────────────────────────────────────────────
const P = { tahunAjaran: '2026/2027', semester: '1' }
assert.equal(slugTa('2026/2027'), '2026-2027')
assert.equal(idGerbangRumah('5A', P), '5A_2026-2027_1')
assert.equal(idKuesionerRumah('abc123', P), 'abc123_2026-2027_1')
assert.equal(awalanFotoRumah('5A', 'abc123', P), 'kuesioner_rumah/2026-2027/1/5A/abc123/')
const ok = 'kuesioner_rumah/2026-2027/1/5A/abc123/tidurCepat_2.jpg'
assert.equal(pathFotoSah(ok, '5A', 'abc123', P), true)
assert.equal(kebiasaanDariPathFoto(ok), 'tidurCepat')
for (const bad of [
  'kuesioner_rumah/2026-2027/1/5A/lain/tidurCepat_2.jpg',
  'kuesioner_rumah/2026-2027/2/5A/abc123/tidurCepat_2.jpg',
  'kuesioner_rumah/2026-2027/1/5A/abc123/tidurCepat_3.jpg',
  'kuesioner_rumah/2026-2027/1/5A/abc123/../x/tidurCepat_1.jpg',
  'lms/pengumpulan/t1/abc123_1.mp4',
  'kuesioner_rumah/2026-2027/1/5A/abc123/lain_1.jpg',
  42, null,
]) assert.equal(pathFotoSah(bad, '5A', 'abc123', P), false, String(bad))


// ── Normalisasi dokumen dari portal + sinkron ke tabel 7KAIH ───────────────
const ts = (ms) => ({ toMillis: () => ms })
const dokPortal = (siswaId, jawaban, extra = {}) => ({
  siswaId, kelas: '5A', tahunAjaran: '2026/2027', semester: '1', versiBank: 2, jawaban,
  foto: [`kuesioner_rumah/2026-2027/1/5A/${siswaId}/tidurCepat_1.jpg`, 'kuesioner_rumah/2026-2027/1/5A/orang_lain/tidurCepat_1.jpg', 7],
  cerita: 'c'.repeat(900), dikirimAt: ts(1000), updatedAt: ts(1000), ...extra,
})
const n1 = normalisasiDokumen('s1_2026-2027_1', dokPortal('s1', { bangunPagi_1: 3, bangunPagi_2: 0, tidak_dikenal: 1, beribadah_1: 9 }), P)
assert.deepEqual(n1.jawaban, { bangunPagi_1: 3, bangunPagi_2: 0 })
assert.deepEqual(n1.foto, ['kuesioner_rumah/2026-2027/1/5A/s1/tidurCepat_1.jpg'], 'path milik siswa lain dibuang')
assert.equal(n1.cerita.length, 500); assert.equal(n1.dikirimAt, 1000); assert.equal(n1.ditinjauAt, null)
assert.equal(normalisasiDokumen('x', { siswaId: 's9', semester: '2' }, P).semester, '2')

const bagus = (id) => normalisasiDokumen(`${id}_2026-2027_1`, dokPortal(id, ideal), P)
const data = {
  s1: bagus('s1'),                                                                  // lengkap, level 4 semua
  s2: normalisasiDokumen('s2_x', dokPortal('s2', ideal, { dikirimAt: null }), P),   // hanya draf
  s3: normalisasiDokumen('s3_x', dokPortal('s3', semua3), P),                       // seragam
  s4: normalisasiDokumen('s4_x', dokPortal('s4', { bangunPagi_1: 3, bangunPagi_3: 3, tidurCepat_1: 0 }), P), // sebagian
}
const kosong = {}
let h = rencanaSinkron({ siswaIds: ['s1', 's2', 's3', 's4', 's5'], data, levelSekarang: kosong, timpa: false, sertakanSeragam: false })
assert.deepEqual(Object.keys(h.isi).sort(), ['s1', 's4'])
assert.equal(Object.keys(h.isi.s1).length, 7); assert.ok(Object.values(h.isi.s1).every((v) => v === 4))
assert.deepEqual(h.isi.s4, { bangunPagi: 4 }, 'tidurCepat 1 butir → belum teramati, tidak diisi')
assert.equal(h.ringkasan.belumMengirim, 2, 's2' + ' (hanya draf) dan s5 (tanpa dokumen)')
assert.deepEqual(h.ringkasan.siswaSeragam, ['s3'])
assert.equal(h.ringkasan.selDiisi, 8); assert.equal(h.ringkasan.siswaDiisi, 2)
// sel yang sudah terisi tidak ditimpa kecuali diminta
const lv = { s1: { bangunPagi: 2, beribadah: 4, olahraga: null } }
h = rencanaSinkron({ siswaIds: ['s1'], data, levelSekarang: lv, timpa: false, sertakanSeragam: false })
assert.equal(h.isi.s1.bangunPagi, undefined); assert.equal(h.ringkasan.selSudahAda, 1); assert.equal(h.ringkasan.selSudahSama, 1)
assert.equal(h.isi.s1.olahraga, 4)
h = rencanaSinkron({ siswaIds: ['s1'], data, levelSekarang: lv, timpa: true, sertakanSeragam: false })
assert.equal(h.isi.s1.bangunPagi, 4); assert.equal(h.ringkasan.selSudahAda, 0)
// seragam ikut bila diminta
h = rencanaSinkron({ siswaIds: ['s3'], data, levelSekarang: kosong, timpa: false, sertakanSeragam: true })
assert.ok(h.isi.s3 && h.ringkasan.siswaSeragam.length === 0)

// ── Login orang tua ─────────────────────────────────────────────
assert.equal(nomorLoginOrtu({ nisn: ' 0012345678 ', nis: '9' }), '0012345678')
assert.equal(nomorLoginOrtu({ nisn: '', nis: '777' }), '777')
assert.equal(nomorLoginOrtu({ nipd: '55' }), '55')
assert.equal(nomorLoginOrtu({}), '')
const t = susunTokenOrtu('s1', { kelas: ' 5a ', nama: 'Budi', nisn: '1' })
assert.equal(t.uid, 'ortu_portal_s1')
assert.deepEqual(t.claims, { ortuPortal: true, siswaId: 's1', kelas: '5A', nama: 'Budi' })
assert.ok(!('lmsSiswa' in t.claims), 'bukan token siswa LMS')
assert.equal(susunTokenOrtu('s1', { nama: 'x'.repeat(200) }).claims.nama.length, 80)
assert.equal(samaNisn('0012345678', '0012345678'), true)
assert.equal(samaNisn('1234', '0012345678'), false)
assert.equal(validasiInputLogin({ siswaId: 's1', nisn: '123' }).ok, true)
assert.equal(validasiInputLogin({ siswaId: '', nisn: '123' }).ok, false)
// penguncian
let rec = null
for (let i = 0; i < MAKS_GAGAL; i++) rec = catatGagal(rec, 1_000)
assert.equal(statusKunci(rec, 1_000).terkunci, true)
assert.equal(statusKunci(rec, 1_000 + 11 * 60_000).terkunci, false)

console.log('cek-kuesioner-rumah: semua lolos')
