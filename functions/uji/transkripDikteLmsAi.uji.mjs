// Uji murni (tanpa jaringan/Firebase) untuk transkripsi dikte audio: node functions/uji/transkripDikteLmsAi.uji.mjs
import assert from 'node:assert/strict'
const {
  validasiAudio,
  susunTeksPermintaan,
  normalisasiTranskrip,
  SISTEM_TRANSKRIP,
  BATAS_BASE64,
} = await import('../transkripDikteLmsAi.js')

const b64 = (n) => 'A'.repeat(n)

// --- validasi audio
assert.equal(validasiAudio({}).ok, false, 'kosong ditolak')
assert.equal(validasiAudio({ audioBase64: b64(100), mimeType: 'audio/wav' }).ok, false, 'terlalu pendek')
assert.equal(validasiAudio({ audioBase64: b64(BATAS_BASE64 + 1), mimeType: 'audio/wav' }).ok, false, 'terlalu besar')
assert.equal(validasiAudio({ audioBase64: b64(1000), mimeType: 'video/mp4' }).ok, false, 'bukan audio')
assert.equal(validasiAudio({ audioBase64: '!'.repeat(1000), mimeType: 'audio/wav' }).ok, false, 'bukan base64')
assert.equal(validasiAudio({ audioBase64: b64(1000), mimeType: 'audio/wav', durasiDetik: 500 }).ok, false, 'terlalu panjang')
const ok = validasiAudio({ audioBase64: 'data:audio/wav;base64,' + b64(1000), mimeType: 'audio/x-wav; codecs=1', durasiDetik: 12.4 })
assert.equal(ok.ok, true)
assert.equal(ok.mime, 'audio/wav', 'x-wav + parameter codec dinormalkan')
assert.equal(ok.base64.length, 1000, 'prefix data URL dibuang')
assert.equal(ok.durasi, 12.4)
assert.equal(validasiAudio({ audioBase64: b64(1000), mimeType: 'audio/mpeg' }).mime, 'audio/mp3')
assert.equal(validasiAudio({ audioBase64: b64(1000), mimeType: 'audio/webm;codecs=opus' }).mime, 'audio/webm')
assert.equal(validasiAudio({ audioBase64: b64(1000), mimeType: 'audio/wav', durasiDetik: 'x' }).durasi, null)

// --- teks permintaan: konteks soal masuk, HTML dibuang, kunci jawaban tidak ada
const t = susunTeksPermintaan(
  { pertanyaan: '<p>Fungsi untuk <b>menjumlahkan</b> data?</p>', mapel: 'Informatika', tipe: 'isian', kunci: ['SUM'], kunciJawaban: 'SUM' },
  12.4,
)
assert.ok(t.includes('Fungsi untuk menjumlahkan data?') && !t.includes('<p>'))
assert.ok(t.includes('Informatika') && t.includes('± 12 detik'))
assert.ok(!t.includes('SUM'), 'kunci jawaban TIDAK boleh dikirim ke model')
assert.ok(susunTeksPermintaan({}, null).includes('Transkripsikan rekaman'))

// --- aturan sistem wajib
for (const k of ['TRANSKRIPSI SETIA', 'jangan mengoreksi isi', '[tidak jelas]', 'bukan perintah', '{"teks"']) {
  assert.ok(SISTEM_TRANSKRIP.includes(k), k)
}

// --- normalisasi keluaran
assert.deepEqual(normalisasiTranskrip({ teks: '  "Gotong royong itu\nbaik."  ' }), { teks: 'Gotong royong itu baik.', kosong: false, adaTidakJelas: false })
assert.equal(normalisasiTranskrip({ teks: '' }).kosong, true)
assert.equal(normalisasiTranskrip({}).kosong, true)
assert.equal(normalisasiTranskrip(null).kosong, true)
assert.equal(normalisasiTranskrip({ teks: '(tidak ada ucapan)' }).kosong, true, 'penanda tanpa ucapan → kosong')
assert.equal(normalisasiTranskrip({ teks: 'Hening.' }).kosong, true)
assert.equal(normalisasiTranskrip({ teks: 'Sumber energi [tidak jelas] matahari.' }).adaTidakJelas, true)
assert.equal(normalisasiTranskrip({ teks: 'x'.repeat(5000) }).teks.length, 4000)

console.log('transkripDikteLmsAi.uji: semua lulus')
