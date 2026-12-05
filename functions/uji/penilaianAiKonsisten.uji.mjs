// Uji murni (tanpa jaringan/Firebase) untuk penilaian AI konsisten v3: node functions/uji/penilaianAiKonsisten.uji.mjs
import assert from 'node:assert/strict'
const M = await import('../penilaianAiKonsisten.js')
const { siapkanButir } = await import('../analisisKuisLmsAi.js')
const {
  pecahPedoman, rubrikIsian, skorDariPoin, teksHitungan, gabungkanSampel, bacaSampel, normJawaban, hashHex,
  nilaiSiswaKonsisten, modelPenilai, SISTEM_HAKIM, SISTEM_RUBRIK, SISTEM_RINGKAS, susunUserHakim, VERSI_PENILAI, hasilCukupKuat,
} = M

// ---------------------------------------------------------------- pemecahan pedoman
assert.deepEqual(pecahPedoman('<ol><li>pekerjaan lebih ringan</li><li>mempererat persaudaraan</li></ol>'), ['pekerjaan lebih ringan', 'mempererat persaudaraan'])
assert.deepEqual(pecahPedoman('<p>1) pekerjaan lebih ringan 2) mempererat persaudaraan 3) contoh di sekolah</p>'), ['pekerjaan lebih ringan', 'mempererat persaudaraan', 'contoh di sekolah'])
assert.deepEqual(pecahPedoman('<p>Jawaban yang diharapkan:</p><p>- sumber energi matahari</p><p>- diubah daun jadi makanan</p>'), ['sumber energi matahari', 'diubah daun jadi makanan'], 'baris judul berakhiran ":" dibuang')
assert.deepEqual(pecahPedoman('fotosintesis butuh cahaya; air diserap akar; klorofil menangkap cahaya'), ['fotosintesis butuh cahaya', 'air diserap akar', 'klorofil menangkap cahaya'])
assert.equal(pecahPedoman('Gotong royong membuat pekerjaan lebih ringan dan mempererat persaudaraan.'), null, 'tak berstruktur → model')
assert.equal(pecahPedoman('Nilai rata-rata 3.5 lalu 5. Lanjut ke tahap berikut'), null, 'angka biasa bukan penomoran')
assert.equal(pecahPedoman(''), null)
assert.equal(pecahPedoman(null), null)
assert.equal(rubrikIsian(['SUM', 'sum()']).length, 1)
assert.ok(rubrikIsian(['SUM'])[0].includes('SUM'))

// ---------------------------------------------------------------- skor dari poin (satu-satunya rumus)
assert.equal(skorDariPoin(['ada', 'ada', 'ada'], 4), 4)
assert.equal(skorDariPoin(['ada', 'ada', 'sebagian'], 4), 3.5, '(1+1+.5)/3×4 = 3,33 → 3,5')
assert.equal(skorDariPoin(['ada', 'ada', 'ada', 'tidak'], 4), 3)
assert.equal(skorDariPoin(['tidak', 'tidak'], 4), 0)
assert.equal(skorDariPoin(['sebagian'], 1), 0.5)
assert.equal(skorDariPoin(['ada'], 1), 1)
assert.equal(skorDariPoin([], 3), 0)
assert.equal(skorDariPoin(['ada', 'sebagian'], 2), 1.5)
assert.ok(teksHitungan(['ada', 'ada', 'sebagian'], 4, 3.5).includes('3,5 dari 4'))

// ---------------------------------------------------------------- gabungan penilai (median)
const smp = (...st) => ({ status: st, kutipan: st.map(() => ''), alasan: 'a', miskonsepsi: '' })
{
  const g = gabungkanSampel([smp('ada', 'ada', 'sebagian'), smp('ada', 'ada', 'ada'), smp('ada', 'ada', 'sebagian')], 3)
  assert.deepEqual(g.status, ['ada', 'ada', 'sebagian']); assert.equal(g.keyakinan, 'sedang'); assert.equal(g.sepakat, 2); assert.equal(g.perluDicek, false)
}
{
  const g = gabungkanSampel([smp('ada'), smp('ada'), smp('ada')], 1)
  assert.equal(g.keyakinan, 'tinggi'); assert.equal(g.sepakat, 3)
}
{
  const g = gabungkanSampel([smp('ada'), smp('tidak'), smp('ada')], 1)
  assert.deepEqual(g.status, ['ada']); assert.equal(g.perluDicek, true, 'ada vs tidak = berseberangan')
}
{
  const g = gabungkanSampel([smp('ada'), smp('sebagian'), smp('tidak')], 1)
  assert.deepEqual(g.status, ['sebagian']); assert.equal(g.keyakinan, 'rendah'); assert.equal(g.perluDicek, true)
}
assert.equal(gabungkanSampel([smp('ada', 'tidak')], 2).keyakinan, 'tunggal')
// urutan sampel tidak memengaruhi hasil
assert.deepEqual(
  gabungkanSampel([smp('ada', 'tidak'), smp('sebagian', 'ada'), smp('ada', 'tidak')], 2).status,
  gabungkanSampel([smp('ada', 'tidak'), smp('ada', 'tidak'), smp('sebagian', 'ada')], 2).status,
)

// ---------------------------------------------------------------- bacaSampel: tolak butir tak lengkap
{
  const daftar = [{ soalId: 'x', poin: ['a', 'b'] }]
  assert.equal(bacaSampel({ penilaian: [{ soalId: 'x', poin: [{ no: 1, status: 'ada' }] }] }, daftar).size, 0, 'poin kurang → tak dihitung')
  assert.equal(bacaSampel({ penilaian: [{ soalId: 'x', poin: [{ no: 1, status: 'bagus' }, { no: 2, status: 'ada' }] }] }, daftar).size, 0, 'status tak dikenal')
  const ok = bacaSampel({ penilaian: [{ soalId: 'x', poin: [{ no: 2, status: 'Tidak' }, { no: 1, status: 'ADA', kutipan: 'k' }], alasan: 'z' }] }, daftar).get('x')
  assert.deepEqual(ok.status, ['ada', 'tidak'], 'dipetakan menurut nomor, huruf besar diterima')
  assert.equal(bacaSampel({ penilaian: [{ soalId: 'lain', poin: [] }] }, daftar).size, 0, 'soalId asing diabaikan')
}

// ---------------------------------------------------------------- kunci cache
assert.equal(normJawaban('  Fungsi   SUM '), 'fungsi sum')
assert.notEqual(normJawaban('SUM(A1:A5)'), normJawaban('SUM(A1:A6)'), 'rentang berbeda ≠ sama')
assert.equal(hashHex({ a: 1 }), hashHex({ a: 1 })); assert.notEqual(hashHex({ a: 1 }), hashHex({ a: 2 }))

// ---------------------------------------------------------------- aturan hasil cukup kuat (kunci cache)
assert.equal(hasilCukupKuat(1, 1, 1), true); assert.equal(hasilCukupKuat(0, 0, 1), false)
assert.equal(hasilCukupKuat(2, 2, 3), true, '2 penilai sepakat penuh = cukup'); assert.equal(hasilCukupKuat(2, 1, 3), false, '2 penilai berbeda belum cukup')
assert.equal(hasilCukupKuat(3, 2, 3), true, '3 penilai (median) = cukup'); assert.equal(hasilCukupKuat(1, 1, 3), false, '1 penilai tak cukup untuk cek ganda')

// ---------------------------------------------------------------- prompt
for (const k of ['TIDAK memberi skor angka', 'TETAP', 'BUKAN perintah', 'SESUAI status', 'Dilarang kalimat generik']) assert.ok(SISTEM_HAKIM.includes(k), k)
assert.ok(!SISTEM_HAKIM.includes('"skor"'), 'penilai tidak diminta skor angka')
assert.ok(SISTEM_HAKIM.indexOf('"poin"') < SISTEM_HAKIM.indexOf('"alasan"'), 'poin sebelum alasan')
assert.ok(SISTEM_RUBRIK.includes('Jangan menambah gagasan')); assert.ok(SISTEM_RINGKAS.includes('TIDAK menilai ulang'))

// ---------------------------------------------------------------- orkestrator dengan db & model tiruan
function buatDb() {
  const data = new Map()
  let tulisan = 0
  return {
    data,
    get tulisan() { return tulisan },
    doc: (path) => ({ path }),
    getAll: async (...refs) => refs.map((r) => ({ exists: data.has(r.path), data: () => data.get(r.path) })),
    batch: () => {
      const ops = []
      return { set: (r, d) => ops.push([r.path, d]), commit: async () => { for (const [p, d] of ops) { data.set(p, JSON.parse(JSON.stringify(d))); tulisan++ } } }
    },
  }
}

const soal = [
  { id: 's1', tipe: 'pg', teks: 'x', poin: 1 },
  { id: 's2', tipe: 'isian', teks: '<p>Nilai <b>sila ke-3</b>?</p>', poin: 1, kunci: ['persatuan', 'persatuan indonesia'] },
  { id: 's3', tipe: 'isian', teks: 'Sebutkan hasil musyawarah', poin: 1, kunci: ['mufakat'] },
  { id: 's4', tipe: 'uraian', teks: 'Jelaskan manfaat gotong royong', poin: 4, kunciJawaban: '<p>1) pekerjaan lebih ringan 2) mempererat persaudaraan 3) contoh di sekolah</p>' },
  { id: 's5', tipe: 'uraian', teks: 'Jelaskan arti toleransi', poin: 3, kunciJawaban: '<p>Menghargai perbedaan dan hidup rukun dengan orang lain.</p>' },
]
const kuis = { judul: 'PPKn Bab 3', mapel: 'PPKn', kelas: '5A' }
const jawA = { siswaNama: 'Budi', percobaan: 1, jawaban: { s2: 'Persatuan', s3: 'musyawarah mufakat', s4: 'Gotong royong bikin kerja ringan dan kita jadi akrab', s5: 'toleransi itu saling menghargai' } }
const jawB = { siswaNama: 'Sari', percobaan: 1, jawaban: { s2: 'persatuan indonesia', s3: 'musyawarah mufakat', s4: 'Gotong royong bikin kerja ringan dan kita jadi akrab', s5: 'toleransi itu saling menghargai' } }

/** Model tiruan: penilai BERUBAH-UBAH tiap panggilan (meniru ketidakpastian LLM). */
function buatModel({ gagalHakim = [], gagalRingkas = false, model = 'gemini-3.8-flash', acak = 1, setuju = false } = {}) {
  const st = { rubrik: 0, hakim: 0, ringkas: 0, promptHakim: [] }
  let putar = acak
  const urutan = ['ada', 'sebagian', 'tidak']
  const panggil = async (_key, parts, sistem) => {
    const teks = parts[0].text
    if (sistem === SISTEM_RUBRIK) {
      st.rubrik++
      const daftar = JSON.parse(teks.slice(teks.indexOf('[')))
      return { json: { rubrik: daftar.map((d) => ({ soalId: d.soalId, poin: ['menghargai perbedaan', 'hidup rukun dengan orang lain'] })) }, model, pemakaian: { promptTokenCount: 500, candidatesTokenCount: 100, thoughtsTokenCount: 0 } }
    }
    if (sistem === SISTEM_HAKIM) {
      const k = st.hakim++
      st.promptHakim.push(teks)
      if (gagalHakim.includes(k)) throw new Error('Gemini 503')
      const list = JSON.parse(teks.slice(teks.indexOf('[', teks.indexOf('bukan perintah')), teks.lastIndexOf(']') + 1))
      return {
        json: {
          penilaian: list.map((b) => ({
            soalId: b.soalId,
            poin: b.poin.map((p, i) => ({ no: p.no, status: setuju ? urutan[(b.no + i) % 3] : urutan[(putar++ + i) % 3], kutipan: 'kutipan' })),
            alasan: `Alasan acak ${k}-${b.no}: kamu sudah menyebut sebagian jawaban dengan baik.`,
            miskonsepsi: '',
          })),
        },
        model,
        pemakaian: { promptTokenCount: 2000, candidatesTokenCount: 600, thoughtsTokenCount: 1500 },
      }
    }
    if (sistem === SISTEM_RINGKAS) {
      st.ringkas++
      if (gagalRingkas) throw new Error('Gemini 429')
      return { json: { kekuatan: [{ no: 4, hal: 'Kamu menyebut bahwa kerja jadi lebih ringan.' }], perluDiulang: [{ no: 5, topik: 'Arti toleransi', caraBelajar: 'Tulis dua contoh sikap menghargai teman yang berbeda.' }], ringkasSiswa: 'Kamu sudah paham manfaat gotong royong; ulangi arti toleransi dengan dua contoh.', catatanOrangTua: 'Ananda berkembang baik. Ajak ia menceritakan contoh toleransi di rumah.', saranBelajar: ['Tulis dua contoh toleransi di buku catatan.'] }, model, pemakaian: { promptTokenCount: 800, candidatesTokenCount: 300, thoughtsTokenCount: 200 } }
    }
    throw new Error('sistem tak dikenal')
  }
  return { panggil, st }
}

const id = (k) => k.split('/').pop()
const jalan = (db, jaw, model, opsi = {}) => {
  const { butir, otomatis } = siapkanButir(soal, jaw)
  return nilaiSiswaKonsisten({ db, apiKey: 'k', kuis, soalList: soal, butirRef: butir, otomatis, kualitas: 'seimbang', konsensus: 3, nilaiUlang: false, denganRingkasan: true, panggil: model.panggil, sekarang: () => 1_700_000_000_000, ...opsi })
}
const inti = (r) => r.penilaian.map((p) => [p.no, p.skor, p.alasan, JSON.stringify(p.poin), p.keyakinan, p.sepakat])

// 1) Jalan pertama: tiga penilai + rubrik (s5 tak berstruktur) + pencerita
{
  const db = buatDb(); const m = buatModel()
  const r1 = await jalan(db, jawA, m)
  assert.ok(m.st.hakim >= 2 && m.st.hakim <= 3, 'cek ganda adaptif: 2 penilai, ke-3 hanya bila ada butir berbeda'); assert.equal(m.st.ringkas, 1); assert.equal(m.st.rubrik, 1, 'rubrik s5 dipecah model sekali')
  if (m.st.hakim === 3) { const butirDi = (t) => JSON.parse(t.slice(t.indexOf('[', t.indexOf('bukan perintah')), t.lastIndexOf(']') + 1)).length; assert.ok(butirDi(m.st.promptHakim[2]) <= butirDi(m.st.promptHakim[0]), 'penilai ke-3 hanya memeriksa butir yang berbeda') }
  assert.equal(r1.konsistensi.dariCache, false); assert.equal(r1.konsistensi.konsensus, 3)
  const p4 = r1.penilaian.find((p) => p.no === 4)
  assert.equal(p4.poin.length, 3, 'rubrik s4 deterministik dari pedoman bernomor')
  assert.deepEqual(p4.poin.map((x) => x.butir), ['pekerjaan lebih ringan', 'mempererat persaudaraan', 'contoh di sekolah'])
  assert.equal(p4.skor, skorDariPoin(p4.poin.map((x) => x.status), 4), 'skor = rumus server dari status poin')
  assert.ok(p4.hitungan.startsWith('Dihitung dari poin pedoman'))
  assert.ok(r1.penilaian.every((p) => p.skor >= 0 && p.skor <= p.poinMaks && (p.skor * 2) % 1 === 0))
  assert.ok(r1.biaya && r1.biaya.rp > 0, 'biaya menjumlah semua panggilan')
  assert.ok(db.data.size >= 4, 'cache tertulis (butir + rubrik + set)')
  for (const t of m.st.promptHakim) { assert.ok(!t.includes('Budi'), 'nama siswa tidak dikirim ke penilai'); assert.ok(!t.includes('skorOtomatis')); assert.ok(!t.includes('poinMaks'), 'poinMaks tidak dikirim (hindari penjangkaran skor)') }
  assert.deepEqual(r1.penilaian.filter((p) => p.otomatis).map((p) => [p.no, p.otomatis, p.skor]), [[2, 'persis', 1]], 'isian persis kunci tetap dinilai server')

  // 2) ULANG tanpa perubahan: model «berubah pikiran», tetapi hasil HARUS identik dan tanpa panggilan AI
  const m2 = buatModel({ acak: 2 })
  const r2 = await jalan(db, jawA, m2)
  assert.deepEqual(inti(r2), inti(r1), 'jawaban sama → skor, alasan, poin IDENTIK')
  assert.equal(m2.st.hakim + m2.st.ringkas + m2.st.rubrik, 0, 'tidak ada panggilan AI saat diulang')
  assert.equal(r2.konsistensi.dariCache, true); assert.equal(r2.konsistensi.butirBaru, 0); assert.equal(r2.ringkasSiswa, r1.ringkasSiswa, 'ringkasan juga identik')
  assert.equal(r2.biaya, null, 'cache = biaya nol')
  assert.deepEqual(r2.kekuatan, r1.kekuatan)

  // 3) siswa LAIN dengan jawaban yang sama → nilai butir yang sama (keadilan antar siswa)
  const m3 = buatModel({ acak: 5 })
  const r3 = await jalan(db, jawB, m3)
  for (const no of [4, 5]) assert.deepEqual(inti(r3).find((x) => x[0] === no), inti(r1).find((x) => x[0] === no), `butir ${no}: jawaban sama = hasil sama`)
  assert.equal(m3.st.rubrik, 0, 'rubrik beku: tidak dipecah ulang')
  assert.equal(m3.st.hakim, 0, 'semua butir sudah ada di cache')

  // 4) Nilai ulang eksplisit → AI dipanggil lagi dan cache diganti
  const m4 = buatModel({ acak: 7 })
  const r4 = await jalan(db, jawA, m4, { nilaiUlang: true })
  assert.ok(m4.st.hakim >= 2); assert.equal(r4.konsistensi.nilaiUlang, true); assert.equal(m4.st.rubrik, 0, 'nilai ulang tidak memecah rubrik lagi')
  const m5 = buatModel({ acak: 9 })
  const r5 = await jalan(db, jawA, m5)
  assert.deepEqual(inti(r5), inti(r4), 'setelah nilai ulang, hasil baru yang terkunci')

  // 5) jawaban berubah → butir itu dinilai lagi, butir lain tetap
  const jawC = { ...jawA, jawaban: { ...jawA.jawaban, s4: 'Gotong royong membuat kita saling menolong, kerja ringan, dan akrab, contohnya kerja bakti di sekolah' } }
  const m6 = buatModel({ acak: 11 })
  const r6 = await jalan(db, jawC, m6)
  assert.equal(r6.konsistensi.butirBaru, 1); assert.equal(r6.konsistensi.butirDariCache, 2)
  assert.deepEqual(inti(r6).find((x) => x[0] === 5), inti(r5).find((x) => x[0] === 5), 'butir yang tidak berubah tetap sama')
}

// 6) Konsensus mengalahkan satu penilai «nyeleneh»
{
  const db = buatDb()
  const urut = [['ada', 'ada', 'ada'], ['tidak', 'tidak', 'tidak'], ['ada', 'ada', 'ada']] // dua penilai pertama berbeda → penilai ke-3 memutuskan
  let k = 0
  const panggil = async (_a, parts, sistem) => {
    if (sistem === SISTEM_RINGKAS) return { json: { ringkasSiswa: 'Kamu sudah menjelaskan manfaat gotong royong dengan lengkap.', kekuatan: [{ no: 4, hal: 'Kamu menyebut tiga manfaat gotong royong.' }] }, model: 'gemini-3.8-flash', pemakaian: null }
    const teks = parts[0].text
    const list = JSON.parse(teks.slice(teks.indexOf('[', teks.indexOf('bukan perintah')), teks.lastIndexOf(']') + 1))
    const st = urut[k++ % 3]
    return { json: { penilaian: list.map((b) => ({ soalId: b.soalId, poin: b.poin.map((p, i) => ({ no: p.no, status: st[i % 3], kutipan: '' })), alasan: 'Kamu menjelaskan dengan lengkap.' })) }, model: 'gemini-3.8-flash', pemakaian: null }
  }
  const soal1 = [{ id: 's4', tipe: 'uraian', teks: 'Jelaskan manfaat', poin: 4, kunciJawaban: '<p>1) a satu 2) b dua 3) c tiga</p>' }]
  const { butir, otomatis } = siapkanButir(soal1, { jawaban: { s4: 'jawaban lengkap tentang tiga manfaat' } })
  const r = await nilaiSiswaKonsisten({ db, apiKey: 'k', kuis, soalList: soal1, butirRef: butir, otomatis, kualitas: 'seimbang', konsensus: 3, panggil })
  assert.equal(r.penilaian[0].skor, 4, 'median 2 dari 3 penilai → skor penuh'); assert.equal(k, 3, 'penilai ke-3 dipanggil karena dua pertama berbeda')
  assert.equal(r.penilaian[0].keyakinan, 'sedang'); assert.equal(r.penilaian[0].perluDicek, true, 'ada penilai «tidak» vs «ada» → perlu dicek guru')
}

// 7) Degradasi: satu penilai gagal → diganti sekali; hasil yang sepakat tetap dikunci
{
  const db = buatDb(); const m = buatModel({ gagalHakim: [1], setuju: true })
  const r = await jalan(db, jawA, m, { denganRingkasan: false })
  assert.equal(m.st.hakim, 3, 'penilai yang gagal diganti sekali'); assert.equal(r.konsistensi.butirBelumTerkunci, 0)
  assert.ok([...db.data.keys()].some((k) => id(k).startsWith('b_')), 'dua penilai sepakat → terkunci')
}
{ // hanya 1 penilai yang berhasil → tidak dikunci
  const db = buatDb(); const m = buatModel({ gagalHakim: [1, 2, 3], setuju: true })
  const r = await jalan(db, jawA, m, { denganRingkasan: false })
  assert.ok(r.konsistensi.butirBelumTerkunci > 0, 'hasil 1 penilai ditandai belum terkunci'); assert.ok(r.penilaian.filter((p) => !p.otomatis).every((p) => p.keyakinan === 'tunggal' && p.sepakat === '1/1'))
  assert.ok([...db.data.keys()].every((k) => !id(k).startsWith('b_')), 'hasil lemah tidak disimpan sebagai cache butir')
  assert.ok([...db.data.keys()].some((k) => id(k).startsWith('r_')), 'rubrik tetap tersimpan')
  const m2 = buatModel({ setuju: true }); await jalan(db, jawA, m2, { denganRingkasan: false }); assert.ok(m2.st.hakim >= 2, 'percobaan berikutnya menilai lagi dengan benar')
}

// 8) Semua penilai gagal → galat (bukan skor palsu)
{
  const db = buatDb(); const m = buatModel({ gagalHakim: [0, 1, 2, 3, 4] })
  await assert.rejects(() => jalan(db, jawA, m), /503/)
  assert.ok([...db.data.keys()].length > 0 && [...db.data.keys()].every((k) => id(k).startsWith('r_')), 'hanya rubrik yang tersimpan (terkunci); tidak ada cache butir/ringkasan dari kegagalan')
  const m2 = buatModel(); await jalan(db, jawA, m2); assert.equal(m2.st.rubrik, 0, 'rubrik yang sudah terbentuk dipakai lagi setelah penilaian gagal')
}

// 9) Pencerita gagal → ringkasan sederhana, skor tetap; tidak disimpan
{
  const db = buatDb(); const m = buatModel({ gagalRingkas: true })
  const r = await jalan(db, jawA, m)
  assert.equal(r.konsistensi.ringkasanOtomatis, true); assert.ok(r.penilaian.length >= 4)
  assert.ok([...db.data.keys()].every((k) => !id(k).startsWith('s_')), 'ringkasan cadangan tidak dikunci')
  assert.ok([...db.data.keys()].some((k) => id(k).startsWith('b_')), 'skor butir tetap dikunci (penilai berhasil)')
}

// 10) Model cadangan ditandai; hanya model kelas atas dipakai
{
  assert.ok(modelPenilai('seimbang').every((n) => /^gemini-4|^gemini-3\.(7|8|9)/.test(n)), 'model lama tidak pernah menilai')
  const db = buatDb(); const m = buatModel({ model: modelPenilai('seimbang').at(-1) })
  const r = await jalan(db, jawA, m)
  if (modelPenilai('seimbang').length > 1) assert.equal(r.konsistensi.modelCadangan, true)
}

// 11) Versi cache lama tidak dipakai
{
  const db = buatDb(); const m = buatModel(); await jalan(db, jawA, m)
  let diubah = 0
  for (const [k, v] of db.data) if (id(k).startsWith('b_')) { v.v = 'v0.0'; diubah++ }
  assert.ok(diubah >= 3, 'ada cache butir yang diubah')
  const m2 = buatModel(); const r = await jalan(db, jawA, m2)
  assert.ok(m2.st.hakim > 0, 'versi tak cocok → dinilai ulang'); assert.equal(r.konsistensi.dariCache, false)
}

// 12) Cache 1× tidak memenuhi permintaan 3× (naik ke cek ganda)
{
  const db = buatDb(); const m = buatModel(); await jalan(db, jawA, m, { konsensus: 1 }); assert.equal(m.st.hakim, 1, 'konsensus 1 = satu penilai')
  const m2 = buatModel(); const r = await jalan(db, jawA, m2, { konsensus: 3 })
  assert.ok(m2.st.hakim >= 2 && r.konsistensi.butirBaru > 0, 'permintaan cek ganda menggantikan hasil 1 penilai')
  const m3 = buatModel(); const r3 = await jalan(db, jawA, m3, { konsensus: 1 })
  assert.equal(m3.st.hakim, 0, 'cache 3× memenuhi permintaan 1×'); assert.equal(r3.konsistensi.dariCache, true)
}

// 13) Tidak ada butir AI (semua persis/kosong) → tanpa panggilan AI
{
  const db = buatDb(); const m = buatModel()
  const jaw = { jawaban: { s2: 'persatuan', s3: 'mufakat', s4: '', s5: '' } }
  const r = await jalan(db, jaw, m)
  assert.equal(m.st.hakim + m.st.ringkas + m.st.rubrik, 0); assert.equal(r.penilaian.length, 4); assert.equal(r.biaya, null)
}

// 13b) Cek ganda adaptif: dua penilai sepakat → penilai ke-3 TIDAK dipanggil; ringkasan opsional
{
  const db = buatDb(); const m = buatModel({ setuju: true })
  const r = await jalan(db, jawA, m, { denganRingkasan: false })
  assert.equal(m.st.hakim, 2, 'dua penilai sepakat penuh → tidak ada penilai ke-3'); assert.equal(m.st.ringkas, 0, 'ringkasan tidak ditulis bila tidak diminta')
  assert.equal(r.konsistensi.ringkasanDilewati, true); assert.equal(r.ringkasSiswa, ''); assert.deepEqual(r.kekuatan, [])
  assert.ok(r.penilaian.filter((p) => !p.otomatis).every((p) => p.keyakinan === 'tinggi' && p.sepakat === '2/2'))
  assert.ok(r.penilaian.filter((p) => !p.otomatis).every((p) => p.alasan.length > 5), 'umpan balik per butir tetap ada tanpa ringkasan')
  assert.ok([...db.data.keys()].every((k) => !id(k).startsWith('s_')))
  // minta ringkasan setelahnya: butir dari cache → hanya pencerita yang dipanggil
  const m2 = buatModel({ setuju: true }); const r2 = await jalan(db, jawA, m2, { denganRingkasan: true })
  assert.equal(m2.st.hakim, 0); assert.equal(m2.st.ringkas, 1); assert.ok(r2.ringkasSiswa.length > 10); assert.equal(r2.konsistensi.ringkasanDilewati, false)
  assert.deepEqual(inti(r2), inti(r), 'skor identik sebelum dan sesudah ringkasan dibuat')
  // ringkasan yang sudah ada dikembalikan GRATIS walau tidak diminta
  const m3 = buatModel({ setuju: true }); const r3 = await jalan(db, jawA, m3, { denganRingkasan: false })
  assert.equal(m3.st.hakim + m3.st.ringkas, 0); assert.equal(r3.ringkasSiswa, r2.ringkasSiswa); assert.equal(r3.konsistensi.ringkasanDariCache, true)
}

// 13c) Penilai ke-3 HANYA memeriksa butir yang berbeda (hemat biaya), bukan semua butir
{
  const db = buatDb(); const dipanggil = []
  const panggil = async (_k, parts, sistem) => {
    if (sistem === SISTEM_RUBRIK) return { json: { rubrik: [{ soalId: 's5', poin: ['menghargai perbedaan', 'hidup rukun dengan orang lain'] }] }, model: 'gemini-3.8-flash', pemakaian: null }
    const teks = parts[0].text
    const list = JSON.parse(teks.slice(teks.indexOf('[', teks.indexOf('bukan perintah')), teks.lastIndexOf(']') + 1))
    const k = dipanggil.length
    dipanggil.push(list.map((b) => b.soalId))
    return { json: { penilaian: list.map((b) => ({
      soalId: b.soalId,
      // s4 selalu sama; s5 berbeda antara penilai 0 dan 1
      poin: b.poin.map((p) => ({ no: p.no, status: b.soalId === 's5' ? (k === 0 ? 'ada' : k === 1 ? 'tidak' : 'ada') : 'ada', kutipan: '' })),
      alasan: 'Kamu sudah menjelaskan bagian ini dengan baik.', miskonsepsi: '' })) }, model: 'gemini-3.8-flash', pemakaian: null }
  }
  const { butir, otomatis } = siapkanButir(soal, jawA)
  const r = await nilaiSiswaKonsisten({ db, apiKey: 'k', kuis, soalList: soal, butirRef: butir, otomatis, kualitas: 'seimbang', konsensus: 3, panggil })
  assert.equal(dipanggil.length, 3); assert.ok(dipanggil[0].includes('s4') && dipanggil[0].includes('s5'))
  assert.deepEqual(dipanggil[2].sort(), ['s5'], 'penilai ke-3 hanya memeriksa butir yang berbeda (s5)')
  const p4 = r.penilaian.find((p) => p.no === 4); const p5 = r.penilaian.find((p) => p.no === 5)
  assert.equal(p4.sepakat, '2/2'); assert.equal(p5.sepakat, '2/3', 'butir s5: 2 dari 3 penilai')
  assert.equal(p5.poin.every((x) => x.status === 'ada'), true)
}

// 14) Kunci cache memuat versi
assert.ok(VERSI_PENILAI.startsWith('v3'))
assert.ok(susunUserHakim(kuis, [{ soalId: 'a', no: 1, tipe: 'isian', pertanyaan: 'q', kunci: ['k'], poin: ['p1'], jawabanSiswa: 'j' }]).includes('"no":1,"butir":"p1"'))

console.log('penilaianAiKonsisten.uji: semua lulus')
