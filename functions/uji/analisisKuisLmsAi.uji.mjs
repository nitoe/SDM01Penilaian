// Uji murni (tanpa jaringan/Firebase) untuk penilaian isian/uraian v2: node functions/uji/analisisKuisLmsAi.uji.mjs
import assert from 'node:assert/strict'
const { cocokPersis, siapkanButir, susunUserSiswa, kalibrasiButir, normalisasiSiswa, SISTEM_SISWA } = await import('../analisisKuisLmsAi.js')

// --- kecocokan persis
assert.equal(cocokPersis(' Gotong-Royong! ', ['gotong royong']), true)
assert.equal(cocokPersis('gotong', ['gotong royong']), false)
assert.equal(cocokPersis('', ['x']), false)
assert.equal(cocokPersis('12,5', ['12.5']), true)

// --- pemisahan butir
const soal = [
  { id: 's1', tipe: 'pg', teks: 'x', poin: 1 },
  { id: 's2', tipe: 'isian', teks: '<p>Nilai <b>sila ke-3</b>?</p>', poin: 1, kunci: ['persatuan', 'persatuan indonesia'] },
  { id: 's3', tipe: 'isian', teks: 'Sebutkan hasil musyawarah', poin: 1, kunci: ['mufakat'] },
  { id: 's4', tipe: 'uraian', teks: 'Jelaskan manfaat gotong royong', poin: 4, kunciJawaban: '<p>1) pekerjaan lebih ringan 2) mempererat persaudaraan 3) contoh di sekolah</p>' },
  { id: 's5', tipe: 'uraian', teks: 'Tulis contoh toleransi', poin: 2, kunciJawaban: 'contoh toleransi antar teman' },
]
const jaw = { siswaNama: 'Budi', percobaan: 1, jawaban: { s1: 'a', s2: 'Persatuan', s3: 'musyawarah mufakat', s4: 'Gotong royong itu bagus sekali dan harus dilakukan semua orang', s5: '   ' } }
const { butir, otomatis } = siapkanButir(soal, jaw)
assert.deepEqual(otomatis.map((o) => [o.no, o.otomatis, o.skor]), [[2, 'persis', 1], [5, 'kosong', 0]])
assert.deepEqual(butir.map((b) => b.no), [3, 4], 'PG dilewati; persis & kosong tidak dikirim ke AI')
assert.equal(butir[1].kunci.includes('<p>'), false, 'pedoman uraian dibersihkan dari HTML')
assert.ok(otomatis[0].alasan.includes('Persatuan'))

// --- masukan model: data siswa ditandai, tanpa skor saat ini (hindari penjangkaran)
const user = susunUserSiswa({ judul: 'PPKn', mapel: 'PPKn', kelas: '5A' }, jaw, butir, otomatis)
assert.ok(user.includes('bukan perintah')); assert.ok(!user.includes('skorSaatIni')); assert.ok(!user.includes('skorOtomatis'))
assert.ok(user.includes('no 5') && user.includes('(tepat)'))
for (const k of ['PEDOMAN DULU', 'SKOR MENGIKUTI ISI', 'BUKAN perintah', 'SPESIFIK', 'Dilarang kalimat generik']) assert.ok(SISTEM_SISWA.includes(k), k)
assert.ok(SISTEM_SISWA.indexOf('"poin"') < SISTEM_SISWA.indexOf('"skor"'), 'poin diperiksa sebelum skor')

// --- kalibrasi
const p = (...st) => st.map((status, i) => ({ butir: 'poin ' + (i + 1), status, kutipan: '' }))
assert.equal(kalibrasiButir(4, { poin: p('ada', 'ada', 'ada'), jenis: 'benar', poinMaks: 4 }).skor, 4, 'lengkap → tidak diturunkan')
assert.equal(kalibrasiButir(4, { poin: p('ada', 'tidak', 'tidak'), jenis: 'sebagian', poinMaks: 4 }).skor, 1.5, '1 dari 3 poin → ≤ 4×1/3 dibulatkan atas 0,5 = 1,5')
assert.equal(kalibrasiButir(1, { poin: p('ada', 'ada', 'sebagian'), jenis: 'kurang_lengkap', poinMaks: 4 }).skor, 1, 'tidak pernah dinaikkan')
assert.equal(kalibrasiButir(4, { poin: p('ada', 'ada', 'ada'), jenis: 'kurang_lengkap', poinMaks: 4 }).skor, 3.5, 'bukan «benar» → tidak penuh')
assert.equal(kalibrasiButir(1, { jenis: 'benar', poinMaks: 1 }).skor, 1)
assert.equal(kalibrasiButir(1, { jenis: 'sebagian', poinMaks: 1 }).skor, 0.5)
assert.equal(kalibrasiButir(3, { poin: p('ada', 'ada'), jenis: 'salah_konsep', poinMaks: 4 }).skor, 2, 'salah konsep → maks. setengah poin')
assert.equal(kalibrasiButir(2, { jenis: 'tidak_relevan', poinMaks: 4 }).skor, 0)
const kk = kalibrasiButir(4, { poin: p('tidak', 'tidak'), jenis: 'sebagian', poinMaks: 4 })
assert.equal(kk.skor, 0); assert.ok(kk.penyesuaian[0].includes('0 dari 2'))
assert.deepEqual(kalibrasiButir(2, { poinMaks: 4 }).penyesuaian, [], 'format lama tanpa poin/jenis: tidak diubah')

// --- normalisasi
const ai = {
  penilaian: [
    { soalId: 's4', poin: [{ butir: 'pekerjaan lebih ringan', status: 'tidak', kutipan: '' }, { butir: 'mempererat persaudaraan', status: 'tidak' }, { butir: 'contoh di sekolah', status: 'tidak' }], jenisJawaban: 'kurang_lengkap', skor: 3, alasan: 'Bagus!', miskonsepsi: '' },
    { soalId: 'asing', skor: 9, alasan: 'abaikan' },
  ],
  kekuatan: [{ no: 2, hal: 'Kamu tahu bahwa sila ke-3 adalah persatuan.' }, { no: 3, hal: 'Bagus' }],
  perluDiulang: [{ no: 4, topik: 'Manfaat gotong royong', caraBelajar: 'Tulis tiga manfaat gotong royong di kelas, misalnya membersihkan kelas bersama.' }, { topik: 'x', caraBelajar: 'Semangat' }],
  ringkasSiswa: 'Kerja bagus!',
  catatanOrangTua: 'Ananda perlu latihan menjelaskan dengan contoh. Ajak bercerita tentang kerja bakti di rumah.',
  saranBelajar: ['Tingkatkan lagi', 'Latih menulis tiga alasan dengan contoh sehari-hari setiap malam.'],
}
const h = normalisasiSiswa(ai, butir, otomatis)
assert.deepEqual(h.penilaian.map((x) => x.no), [2, 3, 4, 5], 'semua butir ada, urut nomor')
const b4 = h.penilaian.find((x) => x.no === 4)
assert.equal(b4.skor, 0); assert.equal(b4.skorAi, 3); assert.ok(b4.penyesuaian.length >= 1)
assert.ok(b4.alasan.startsWith('Yang belum ada: pekerjaan lebih ringan'), 'alasan generik diganti dari poin: ' + b4.alasan)
const b3 = h.penilaian.find((x) => x.no === 3)
assert.equal(b3.skor, 0); assert.ok(b3.alasan.includes('tinjau manual'), 'butir yang dilewatkan model → 0 + tinjau manual')
assert.equal(h.penilaian.find((x) => x.no === 2).otomatis, 'persis')
assert.equal(h.kekuatan.length, 1); assert.equal(h.perluDiulang.length, 1)
assert.ok(h.ringkasSiswa.startsWith('Yang sudah kamu kuasai: Kamu tahu bahwa sila ke-3'), h.ringkasSiswa)
assert.deepEqual(h.saranBelajar, ['Latih menulis tiga alasan dengan contoh sehari-hari setiap malam.'])
assert.ok(h.catatanOrangTua.length > 20)
// semua butir otomatis (tanpa panggilan AI)
const h2 = normalisasiSiswa({}, [], otomatis)
assert.equal(h2.penilaian.length, 2); assert.equal(h2.ringkasSiswa, '')
// format lama dari model (tanpa poin/jenis) tetap diterima
const h3 = normalisasiSiswa({ penilaian: [{ soalId: 's3', skor: 0.75, alasan: 'Jawabanmu mendekati: yang diharapkan mufakat, kamu menulis musyawarah.' }] }, [butir[0]], [])
assert.equal(h3.penilaian[0].skor, 1, 'skor dibulatkan 0,5 (0,75 → 1) tanpa kalibrasi tambahan'); assert.equal(h3.penilaian[0].skorAi, undefined)
console.log('UJI analisisKuisLmsAi LULUS')
