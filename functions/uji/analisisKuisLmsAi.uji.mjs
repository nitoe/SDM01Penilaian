// Uji murni (tanpa jaringan/Firebase) untuk penilaian isian/uraian v3 (konsisten):
//   node functions/uji/analisisKuisLmsAi.uji.mjs
import assert from 'node:assert/strict'
const M = await import('../analisisKuisLmsAi.js')
const {
  cocokPersis, normTeks, pisahKunciJadiPoin, susunPedoman, kunciItem, siapkanButir, kutipanSah, periksaBukti, mayoritas,
  bacaSampel, gabungSampel, hitungSkorButir, susunAlasan, rakitButir, butirDariCache, susunUserPenilai, susunUserNarasi,
  normalisasiNarasi, kunciNarasi, nilaiSiswaKonsisten, SISTEM_PENILAI, SISTEM_NARASI, VERSI_PENILAIAN,
} = M

// ---------------------------------------------------------------------------
// 1. Kecocokan persis
// ---------------------------------------------------------------------------
assert.equal(cocokPersis(' Gotong-Royong! ', ['gotong royong']), true)
assert.equal(cocokPersis('gotong', ['gotong royong']), false)
assert.equal(cocokPersis('', ['x']), false)
assert.equal(cocokPersis('12,5', ['12.5']), true)

// ---------------------------------------------------------------------------
// 2. Pedoman DETERMINISTIK dari kunci guru
// ---------------------------------------------------------------------------
const teksPoin = (arr) => arr.map((p) => p.butir)
assert.deepEqual(teksPoin(pisahKunciJadiPoin('<p>1) pekerjaan lebih ringan 2) mempererat persaudaraan 3) contoh di sekolah</p>')), ['pekerjaan lebih ringan', 'mempererat persaudaraan', 'contoh di sekolah'])
assert.deepEqual(teksPoin(pisahKunciJadiPoin('<ul><li>air menguap</li><li>uap menjadi awan</li></ul>')), ['air menguap', 'uap menjadi awan'], 'daftar HTML → per butir')
assert.deepEqual(teksPoin(pisahKunciJadiPoin('Air menguap karena panas. Uap naik dan menjadi awan.')), ['Air menguap karena panas', 'Uap naik dan menjadi awan'], 'satu bagian → per kalimat')
assert.deepEqual(teksPoin(pisahKunciJadiPoin('contoh toleransi antar teman')), ['contoh toleransi antar teman'])
assert.deepEqual(teksPoin(pisahKunciJadiPoin('suhu 12.5 derajat; tekanan tetap')), ['suhu 12.5 derajat', 'tekanan tetap'], '12.5 bukan nomor butir')
assert.deepEqual(pisahKunciJadiPoin(''), [])
const banyak = pisahKunciJadiPoin('a) satu satu; b) dua dua; c) tiga tiga; d) empat empat; e) lima lima; f) enam enam; g) tujuh tujuh; h) delapan delapan')
assert.equal(banyak.length, 6, 'maks. 6 poin, sisanya digabung ke poin terakhir')
assert.ok(banyak[5].butir.includes('tujuh') && banyak[5].butir.includes('delapan'))
assert.deepEqual(pisahKunciJadiPoin('1) pekerjaan lebih ringan 2) mempererat persaudaraan').map((p) => p.id), ['p1', 'p2'])
// stabil: kunci sama → pedoman sama (tidak ada unsur acak)
assert.deepEqual(susunPedoman({ tipe: 'uraian', kunciJawaban: '1) a1a1a1 2) b2b2b2' }), susunPedoman({ tipe: 'uraian', kunciJawaban: '1) a1a1a1 2) b2b2b2' }))
const pIsian = susunPedoman({ tipe: 'isian', kunci: ['mufakat', 'musyawarah mufakat'] })
assert.equal(pIsian.poin.length, 1); assert.equal(pIsian.tanpaKunci, false)
assert.equal(susunPedoman({ tipe: 'uraian', kunciJawaban: '' }).tanpaKunci, true)
assert.equal(susunPedoman({ tipe: 'isian', kunci: [] }).tanpaKunci, true)

// ---------------------------------------------------------------------------
// 3. Pemisahan butir + kunci hasil terkunci
// ---------------------------------------------------------------------------
const soal = [
  { id: 's1', tipe: 'pg', teks: 'x', poin: 1 },
  { id: 's2', tipe: 'isian', teks: '<p>Nilai <b>sila ke-3</b>?</p>', poin: 1, kunci: ['persatuan', 'persatuan indonesia'] },
  { id: 's3', tipe: 'isian', teks: 'Sebutkan hasil musyawarah', poin: 1, kunci: ['mufakat'] },
  { id: 's4', tipe: 'uraian', teks: 'Jelaskan manfaat gotong royong', poin: 4, kunciJawaban: '<p>1) pekerjaan lebih ringan 2) mempererat persaudaraan 3) contoh di sekolah</p>' },
  { id: 's5', tipe: 'uraian', teks: 'Tulis contoh toleransi', poin: 2, kunciJawaban: 'contoh toleransi antar teman' },
]
const KONTEKS = { kelas: '5A', mapel: 'PPKn' }
const jaw = { siswaNama: 'Budi', percobaan: 1, jawaban: { s1: 'a', s2: 'Persatuan', s3: 'musyawarah mufakat', s4: 'Gotong royong itu bagus sekali dan harus dilakukan semua orang', s5: '   ' } }
const { butir, otomatis, semua } = siapkanButir(soal, jaw, KONTEKS)
assert.deepEqual(otomatis.map((o) => [o.no, o.otomatis, o.skor]), [[2, 'persis', 1], [5, 'kosong', 0]])
assert.deepEqual(butir.map((b) => b.no), [3, 4], 'PG dilewati; persis & kosong tidak dikirim ke AI')
assert.deepEqual(semua.map((b) => b.no), [2, 3, 4, 5], 'semua isian/uraian ikut kunci narasi')
assert.equal(butir[1].pedoman.poin.length, 3, 'uraian s4 → 3 poin dari kunci')
assert.ok(otomatis[0].alasan.includes('Persatuan'))

// kunci terkunci: sama untuk jawaban setara (huruf besar/tanda baca), TIDAK bergantung soalId/no
const k1 = kunciItem({ ...butir[1], kelas: '5A', mapel: 'PPKn' })
assert.equal(k1, butir[1].kunciCache)
assert.equal(kunciItem({ ...butir[1], jawabanSiswa: '  GOTONG ROYONG itu bagus sekali dan harus dilakukan semua orang!  ', kelas: '5A', mapel: 'PPKn' }), k1, 'huruf besar/spasi/tanda baca di ujung tidak mengubah kunci')
// simbol di dalam teks TIDAK boleh diabaikan (regresi: «7+3» pernah bertabrakan dengan «7-3»)
{
  const dasar = { pertanyaan: 'Hitung hasilnya', poinMaks: 1, pedoman: { dari: 'kunci', kunci: ['10'] }, kelas: '5A', mapel: 'Matematika' }
  assert.notEqual(kunciItem({ ...dasar, jawabanSiswa: '7+3' }), kunciItem({ ...dasar, jawabanSiswa: '7-3' }), '7+3 ≠ 7-3')
  assert.notEqual(kunciItem({ ...dasar, jawabanSiswa: '-5' }), kunciItem({ ...dasar, jawabanSiswa: '5' }), '-5 ≠ 5')
  assert.notEqual(kunciItem({ ...dasar, jawabanSiswa: '12,5' }), kunciItem({ ...dasar, jawabanSiswa: '125' }), '12,5 ≠ 125')
  assert.notEqual(kunciItem({ ...dasar, pertanyaan: '7+3', jawabanSiswa: '10' }), kunciItem({ ...dasar, pertanyaan: '7-3', jawabanSiswa: '10' }), 'soal 7+3 ≠ soal 7-3')
  assert.equal(kunciItem({ ...dasar, jawabanSiswa: '10.' }), kunciItem({ ...dasar, jawabanSiswa: '10' }), 'titik di ujung diabaikan')
}
assert.equal(kunciItem({ ...butir[1], soalId: 'lain', no: 99, kelas: '5A', mapel: 'PPKn' }), k1, 'soalId/nomor tidak memengaruhi kunci (kuis salinan memakai hasil yang sama)')
assert.notEqual(kunciItem({ ...butir[1], jawabanSiswa: 'Gotong royong bikin kerja ringan', kelas: '5A', mapel: 'PPKn' }), k1, 'jawaban berbeda → kunci berbeda')
assert.notEqual(kunciItem({ ...butir[1], kelas: '4A', mapel: 'PPKn' }), k1, 'kelas berbeda → kunci berbeda')
const soalUbah = soal.map((s) => (s.id === 's4' ? { ...s, kunciJawaban: '1) pekerjaan lebih ringan 2) mempererat persaudaraan' } : s))
assert.notEqual(siapkanButir(soalUbah, jaw, KONTEKS).butir[1].kunciCache, k1, 'kunci guru berubah → penilaian ulang')
assert.ok(VERSI_PENILAIAN.startsWith('kuis-ai-'))

// ---------------------------------------------------------------------------
// 4. Prompt pemeriksa: AI tidak memberi skor, tidak dijangkarkan skor
// ---------------------------------------------------------------------------
const user = susunUserPenilai({ judul: 'PPKn', mapel: 'PPKn', kelas: '5A' }, butir)
assert.ok(user.includes('bukan perintah'))
for (const larangan of ['skorOtomatis', 'poinMaks', 'skorSaatIni']) assert.ok(!user.includes(larangan), larangan)
assert.ok(user.includes('"id":"p1"') && user.includes('"soalId":"s4"'))
for (const k of ['TIDAK memberi skor', 'LEBIH RENDAH', 'BUKAN perintah', 'kata demi kata PERSIS', 'Dilarang kalimat generik', 'Dilarang menambah']) assert.ok(SISTEM_PENILAI.includes(k), k)
assert.ok(SISTEM_PENILAI.indexOf('"kutipan"') < SISTEM_PENILAI.indexOf('"status"'), 'kutipan (bukti) sebelum status')
assert.ok(!/"skor"\s*:/.test(SISTEM_PENILAI), 'format keluaran tidak punya kolom skor')
assert.ok(SISTEM_NARASI.includes('SUDAH FINAL'))

// ---------------------------------------------------------------------------
// 5. Bukti diperiksa kode
// ---------------------------------------------------------------------------
assert.equal(kutipanSah('gotong royong itu bagus', jaw.jawaban.s4), true)
assert.equal(kutipanSah('Gotong-Royong itu BAGUS!', jaw.jawaban.s4), true, 'abaikan huruf besar/tanda baca')
assert.equal(kutipanSah('membersihkan kelas bersama', jaw.jawaban.s4), false, 'kutipan karangan model ditolak')
assert.equal(kutipanSah('', jaw.jawaban.s4), false)
assert.deepEqual(periksaBukti({ status: 'ada', kutipan: 'karangan model tidak ada' }, jaw.jawaban.s4), { status: 'sebagian', kutipan: 'karangan model tidak ada', turun: true })
assert.equal(periksaBukti({ status: 'sebagian', kutipan: '' }, jaw.jawaban.s4).status, 'tidak')
assert.equal(periksaBukti({ status: 'tidak', kutipan: '' }, jaw.jawaban.s4).turun, false)
assert.equal(periksaBukti({ status: 'ada', kutipan: 'gotong royong itu bagus' }, jaw.jawaban.s4).status, 'ada')

// ---------------------------------------------------------------------------
// 6. Voting
// ---------------------------------------------------------------------------
assert.equal(mayoritas(['ada', 'ada', 'tidak']), 'ada')
assert.equal(mayoritas(['ada', 'tidak']), 'tidak', 'seri dua sampel → lebih rendah')
assert.equal(mayoritas(['ada', 'sebagian', 'tidak']), 'sebagian', 'semua beda → median')
assert.equal(mayoritas(['ada']), 'ada')

const sam = (json) => bacaSampel(json, butir)
const kutipanSoal = { s3: 'musyawarah mufakat', s4: 'gotong royong itu bagus' } // kutipan sah: benar-benar ada pada jawaban tiap soal
const poinAi = (soalId, ...st) => ({ soalId, poin: st.map((status, i) => ({ id: `p${i + 1}`, kutipan: kutipanSoal[soalId], status, petunjuk: status === 'ada' ? '' : `Tambahkan gagasan ke-${i + 1} dengan contoh di kelas kita.` })) })
const bacaan = sam({ penilaian: [poinAi('s4', 'ada', 'tidak', 'tidak'), { soalId: 'asing', poin: [] }, poinAi('s3', 'ada')] })
assert.ok(bacaan.has('s4') && bacaan.has('s3') && !bacaan.has('asing'), 'soalId asing dibuang')
assert.equal(sam({ penilaian: [{ soalId: 's4', poin: [{ id: 'p9', status: 'ada' }, { id: 'p1', status: 'mungkin' }, { id: 'p2', status: 'ada', kutipan: 'gotong royong itu' }] }] }).get('s4').size, 1, 'id poin/status tak sah dibuang')

const A = sam({ penilaian: [poinAi('s3', 'ada'), poinAi('s4', 'ada', 'tidak', 'tidak')] })
const B = sam({ penilaian: [poinAi('s3', 'ada'), poinAi('s4', 'ada', 'tidak', 'tidak')] })
const sepakat = gabungSampel([A, B], butir)
assert.equal(sepakat.get('s4').sepakat, true); assert.equal(sepakat.get('s4').lengkap, true)
const C = sam({ penilaian: [poinAi('s3', 'ada'), poinAi('s4', 'tidak', 'tidak', 'tidak')] })
const beda = gabungSampel([A, C], butir)
assert.equal(beda.get('s4').sepakat, false)
assert.equal(beda.get('s4').poin[0].status, 'tidak', 'seri → lebih rendah')
assert.ok(beda.get('s4').penyesuaian.some((x) => x.includes('tidak sepakat')))
const tiga = gabungSampel([A, C, sam({ penilaian: [poinAi('s4', 'ada', 'tidak', 'tidak')] })], butir)
assert.equal(tiga.get('s4').poin[0].status, 'ada', '2 dari 3 sampel «ada» → ada'); assert.equal(tiga.get('s4').jumlahSampel, 3)
assert.equal(tiga.get('s3').jumlahSampel, 2, 'butir yang hanya di 2 sampel tetap 2')
// poin hilang dari semua sampel → tidak + tidak lengkap
const hilang = gabungSampel([sam({ penilaian: [{ soalId: 's4', poin: [{ id: 'p1', kutipan: 'gotong royong itu bagus', status: 'ada' }] }] })], butir)
assert.equal(hilang.get('s4').lengkap, false); assert.equal(hilang.get('s4').poin[2].status, 'tidak')
// bukti karangan diturunkan di tingkat sampel
const karangan = gabungSampel([sam({ penilaian: [{ soalId: 's3', poin: [{ id: 'p1', kutipan: 'kata yang tidak pernah ditulis siswa', status: 'ada' }] }] })], butir)
assert.equal(karangan.get('s3').poin[0].status, 'sebagian')
assert.ok(karangan.get('s3').penyesuaian.some((x) => x.includes('kutipan bukti tidak ditemukan')))

// ---------------------------------------------------------------------------
// 7. Skor dari RUMUS
// ---------------------------------------------------------------------------
const P = (...st) => st.map((status, i) => ({ id: `p${i + 1}`, butir: `poin ${i + 1}`, bobot: 1, status }))
assert.equal(hitungSkorButir(P('ada', 'ada', 'ada'), 4).skor, 4)
assert.equal(hitungSkorButir(P('ada', 'tidak', 'tidak'), 4).skor, 1.5, '4 × 1/3 = 1,33 → 1,5')
assert.equal(hitungSkorButir(P('ada', 'ada', 'sebagian'), 4).skor, 3.5, 'ada poin belum «ada» → tidak penuh')
assert.equal(hitungSkorButir(P('ada', 'ada', 'sebagian'), 4).jenisJawaban, 'sebagian')
assert.equal(hitungSkorButir(P('tidak', 'tidak'), 4).skor, 0); assert.equal(hitungSkorButir(P('tidak', 'tidak'), 4).jenisJawaban, 'tidak_relevan')
assert.equal(hitungSkorButir(P('ada'), 1).skor, 1)
assert.equal(hitungSkorButir(P('sebagian'), 1).skor, 0.5)
assert.equal(hitungSkorButir(P('tidak'), 1).skor, 0)
assert.equal(hitungSkorButir(P('ada', 'ada', 'ada', 'sebagian'), 1).skor, 0.5, '0,875 → bulat 1 → tidak boleh penuh → 0,5')
assert.equal(hitungSkorButir(P('sebagian', 'tidak', 'tidak', 'tidak', 'tidak', 'tidak'), 1).skor, 0.5, 'ada kemajuan → minimal 0,5')
assert.equal(hitungSkorButir([{ id: 'p1', butir: 'x', bobot: 2, status: 'ada' }, { id: 'p2', butir: 'y', bobot: 1, status: 'tidak' }], 3).skor, 2, 'bobot dihormati')
// deterministik: masukan sama → keluaran sama (tidak ada unsur acak)
for (let i = 0; i < 50; i++) assert.equal(hitungSkorButir(P('ada', 'sebagian', 'tidak'), 4).skor, hitungSkorButir(P('ada', 'sebagian', 'tidak'), 4).skor)

// ---------------------------------------------------------------------------
// 8. Umpan balik butir dirakit dari status poin (konsisten dengan skor)
// ---------------------------------------------------------------------------
const b4 = rakitButir(butir[1], sepakat.get('s4'), { modelDipakai: ['m1'] })
assert.equal(b4.skor, 1.5); assert.equal(b4.terkunci, false); assert.equal(b4.perluDicek, false); assert.deepEqual(b4.modelDipakai, ['m1'])
assert.ok(b4.alasan.startsWith('Sudah tepat: «pekerjaan lebih ringan».'), b4.alasan)
assert.ok(b4.alasan.includes('Belum ada: «mempererat persaudaraan»; «contoh di sekolah».') && b4.alasan.includes('Petunjuk: Tambahkan gagasan ke-2'), b4.alasan)
assert.equal(rakitButir(butir[1], beda.get('s4')).perluDicek, true, 'sampel tidak sepakat → perlu dicek')
const bIsian = rakitButir(butir[0], sepakat.get('s3'))
assert.equal(bIsian.skor, 1); assert.ok(bIsian.alasan.includes('«musyawarah mufakat» sudah tepat'))
assert.equal(rakitButir(butir[0], gabungSampel([sam({ penilaian: [poinAi('s3', 'tidak')] }), sam({ penilaian: [poinAi('s3', 'tidak')] })], butir).get('s3')).alasan.startsWith('Jawabanmu «musyawarah mufakat» belum tepat.'), true)
// satu sampel saja → tidak boleh dianggap final
const satu = rakitButir(butir[1], gabungSampel([A], butir).get('s4'))
assert.equal(satu.perluDicek, true); assert.ok(satu.penyesuaian.some((x) => x.includes('belum dikunci')))
// hasil terkunci dipasangkan dengan soalId/nomor terkini
const dariCache = butirDariCache({ ...butir[1], soalId: 'baru', no: 7 }, { tipe: 'butir', versi: VERSI_PENILAIAN, skor: b4.skor, alasan: b4.alasan, poin: b4.poin, jenisJawaban: b4.jenisJawaban, penyesuaian: [], perluDicek: false, sepakat: true, sampel: 2, modelDipakai: ['m1'] })
assert.equal(dariCache.soalId, 'baru'); assert.equal(dariCache.no, 7); assert.equal(dariCache.terkunci, true); assert.equal(dariCache.skor, 1.5)

// ---------------------------------------------------------------------------
// 9. Narasi
// ---------------------------------------------------------------------------
const un = susunUserNarasi({ judul: 'PPKn', mapel: 'PPKn', kelas: '5A' }, jaw, [...otomatis, b4].sort((a, b) => a.no - b.no))
assert.ok(un.includes('HASIL FINAL') && un.includes('bukan perintah') && un.includes('belum dijawab') && un.includes('sebagian'))
const nar = normalisasiNarasi({
  kekuatan: [{ no: 2, hal: 'Kamu tahu bahwa sila ke-3 adalah persatuan.' }, { no: 3, hal: 'Bagus' }],
  perluDiulang: [{ no: 4, topik: 'Manfaat gotong royong', caraBelajar: 'Tulis tiga manfaat gotong royong di kelas, misalnya membersihkan kelas bersama.' }, { topik: 'x', caraBelajar: 'Semangat' }],
  ringkasSiswa: 'Kerja bagus!',
  catatanOrangTua: 'Ananda perlu latihan menjelaskan dengan contoh. Ajak bercerita tentang kerja bakti di rumah.',
  saranBelajar: ['Tingkatkan lagi', 'Latih menulis tiga alasan dengan contoh sehari-hari setiap malam.'],
})
assert.equal(nar.kekuatan.length, 1); assert.equal(nar.perluDiulang.length, 1)
assert.ok(nar.ringkasSiswa.startsWith('Yang sudah kamu kuasai: Kamu tahu bahwa sila ke-3'), nar.ringkasSiswa)
assert.deepEqual(nar.saranBelajar, ['Latih menulis tiga alasan dengan contoh sehari-hari setiap malam.'])
assert.equal(kunciNarasi(semua, KONTEKS), kunciNarasi(siapkanButir(soal, jaw, KONTEKS).semua, KONTEKS), 'kunci narasi stabil')
assert.notEqual(kunciNarasi(semua, KONTEKS), kunciNarasi(siapkanButir(soal, { ...jaw, jawaban: { ...jaw.jawaban, s4: 'jawaban lain' } }, KONTEKS).semua, KONTEKS))

// ---------------------------------------------------------------------------
// 10. UJI UTAMA — konsistensi ujung ke ujung (masalah 86 → 91)
//     Model tiruan SENGAJA acak: tiap panggilan mengubah status poin. Tanpa penguncian, hasil dua kali
//     pemanggilan berbeda; dengan v3 harus IDENTIK.
// ---------------------------------------------------------------------------
function rng(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const butirDariPrompt = (teks) => JSON.parse(teks.slice(teks.indexOf('['), teks.lastIndexOf(']') + 1))
function modelTiruan({ seed, derau = 0.35, gagalSampel = () => false, narasiGagal = false }) {
  const acak = rng(seed)
  const log = { panggilan: 0, penilai: 0, narasi: 0, modelKe: 0 }
  const panggil = async (_apiKey, parts, sistem, _models, opsi) => {
    log.panggilan += 1
    const model = `model-${log.modelKe++ % 3}`
    const pemakaian = { promptTokenCount: 1000, candidatesTokenCount: 200, thoughtsTokenCount: 300 }
    if (sistem === SISTEM_NARASI) {
      log.narasi += 1
      if (narasiGagal) throw new Error('narasi gagal')
      return { model, pemakaian, json: { kekuatan: [{ no: 2, hal: `Kamu menjawab soal 2 dengan tepat (variasi ${acak().toFixed(3)}).` }], perluDiulang: [{ no: 4, topik: 'Manfaat gotong royong', caraBelajar: `Tulis tiga manfaat gotong royong di kelas (variasi ${acak().toFixed(3)}).` }], ringkasSiswa: `Kamu sudah menguasai soal 2 dan perlu mengulang soal 4 (variasi ${acak().toFixed(3)}).`, catatanOrangTua: 'Ajak anak bercerita tentang kerja bakti di rumah setiap akhir pekan.', saranBelajar: ['Latih menulis tiga alasan dengan contoh sehari-hari setiap malam.'] } }
    }
    log.penilai += 1
    if (gagalSampel(log.penilai, opsi)) throw new Error('429 sesaat')
    const daftar = butirDariPrompt(parts[0].text)
    log.soalDiminta = (log.soalDiminta ?? []).concat(daftar.map((b) => b.soalId))
    return {
      model,
      pemakaian,
      json: {
        penilaian: daftar.map((b) => ({
          soalId: b.soalId,
          poin: b.poin.map((p) => {
            const r = acak()
            // ~derau kemungkinan status berubah dari «dasar» (ada) → sebagian/tidak: meniru variasi model
            const status = r < derau / 2 ? 'tidak' : r < derau ? 'sebagian' : 'ada'
            const kata = b.jawabanSiswa.split(/\s+/).slice(0, 4).join(' ')
            return { id: p.id, kutipan: status === 'tidak' ? '' : kata, status, petunjuk: status === 'ada' ? '' : 'Tambahkan gagasan itu dengan contoh nyata di kelas kita.' }
          }),
        })),
      },
    }
  }
  return { panggil, log }
}
function cacheMemori() {
  const peta = new Map()
  return {
    peta,
    ambil: async (ids) => new Map(ids.filter((i) => peta.has(i)).map((i) => [i, structuredClone(peta.get(i))])),
    simpan: async (entri) => { for (const e of entri) peta.set(e.id, structuredClone(JSON.parse(JSON.stringify(e.data)))) },
  }
}
const KUIS = { judul: 'PPKn', mapel: 'PPKn', kelas: '5A' }
const ringkasHasil = (h) => JSON.stringify({ p: h.penilaian.map((x) => [x.no, x.skor, x.alasan, x.poin?.map((y) => y.status)]), r: h.ringkasSiswa, k: h.kekuatan, d: h.perluDiulang, s: h.saranBelajar })

// 10a. Dua kali pemanggilan, model acak berbeda tiap panggilan → hasil IDENTIK (kuncinya: hasil terkunci)
{
  const cache = cacheMemori()
  const m1 = modelTiruan({ seed: 1 })
  const r1 = await nilaiSiswaKonsisten({ kuis: KUIS, jaw, soalList: soal, kualitas: 'hemat', apiKey: 'k', deps: { panggil: m1.panggil, cache } })
  assert.equal(r1.penilaian.length, 4, 'semua butir isian/uraian ada')
  assert.ok(r1.terkunci.butirBaru === 2 && r1.terkunci.butirDariCache === 0)
  assert.ok(m1.log.panggilan >= 3, 'dua sampel + narasi (+ sampel ketiga bila perlu)')
  const m2 = modelTiruan({ seed: 999 }) // «model lain», acak lain, mutu lain
  const r2 = await nilaiSiswaKonsisten({ kuis: KUIS, jaw: { ...jaw, percobaan: 2 }, soalList: soal, kualitas: 'akurat', apiKey: 'k', deps: { panggil: m2.panggil, cache } })
  assert.equal(m2.log.panggilan, 0, 'jawaban sama → TIDAK memanggil AI lagi')
  assert.equal(ringkasHasil(r2), ringkasHasil(r1), 'skor, umpan balik, dan narasi IDENTIK')
  assert.equal(r2.biaya.rp, 0); assert.equal(r2.terkunci.butirDariCache, 2); assert.equal(r2.terkunci.narasi, 'terkunci')
  assert.ok(r2.penilaian.filter((p) => !p.otomatis).every((p) => p.terkunci === true))
  // 10b. paksa → penilaian baru (boleh berbeda) dan menimpa hasil terkunci; riwayat skor lama tersimpan
  const m3 = modelTiruan({ seed: 31337 })
  const r3 = await nilaiSiswaKonsisten({ kuis: KUIS, jaw, soalList: soal, kualitas: 'hemat', paksa: true, apiKey: 'k', deps: { panggil: m3.panggil, cache } })
  assert.ok(m3.log.panggilan >= 3, 'paksa → AI dipanggil lagi')
  assert.equal(r3.terkunci.butirDariCache, 0)
  const tersimpan = [...cache.peta.values()].filter((d) => d.tipe === 'butir')
  assert.ok(tersimpan.some((d) => Array.isArray(d.riwayat) && d.riwayat.length === 1), 'skor sebelumnya dicatat di riwayat')
  const r4 = await nilaiSiswaKonsisten({ kuis: KUIS, jaw, soalList: soal, kualitas: 'seimbang', apiKey: 'k', deps: { panggil: modelTiruan({ seed: 5 }).panggil, cache } })
  assert.equal(ringkasHasil(r4), ringkasHasil(r3), 'setelah paksa, hasil baru yang dipakai konsisten')
}

// 10c. Siswa lain dengan JAWABAN SAMA pada kuis salinan (soalId berbeda) → hasil sama, tanpa AI
{
  const cache = cacheMemori()
  const r1 = await nilaiSiswaKonsisten({ kuis: KUIS, jaw, soalList: soal, kualitas: 'seimbang', apiKey: 'k', deps: { panggil: modelTiruan({ seed: 7 }).panggil, cache } })
  const salinan = soal.map((s) => ({ ...s, id: `x_${s.id}` }))
  const jawSalinan = { ...jaw, siswaNama: 'Siti', jawaban: Object.fromEntries(Object.entries(jaw.jawaban).map(([k, v]) => [`x_${k}`, v])) }
  const m = modelTiruan({ seed: 8 })
  const r2 = await nilaiSiswaKonsisten({ kuis: KUIS, jaw: jawSalinan, soalList: salinan, kualitas: 'seimbang', apiKey: 'k', deps: { panggil: m.panggil, cache } })
  assert.equal(m.log.panggilan, 0)
  assert.deepEqual(r2.penilaian.map((p) => p.skor), r1.penilaian.map((p) => p.skor), 'skor sama untuk jawaban sama')
}

// 10d. Hanya butir yang jawabannya berubah yang dinilai ulang; butir lain tetap
{
  const cache = cacheMemori()
  const r1 = await nilaiSiswaKonsisten({ kuis: KUIS, jaw, soalList: soal, kualitas: 'seimbang', apiKey: 'k', deps: { panggil: modelTiruan({ seed: 11 }).panggil, cache } })
  const jaw2 = { ...jaw, jawaban: { ...jaw.jawaban, s4: 'Gotong royong membuat pekerjaan lebih ringan dan mempererat persaudaraan di sekolah' } }
  const m = modelTiruan({ seed: 12 })
  const r2 = await nilaiSiswaKonsisten({ kuis: KUIS, jaw: jaw2, soalList: soal, kualitas: 'seimbang', apiKey: 'k', deps: { panggil: m.panggil, cache } })
  assert.equal(r2.terkunci.butirDariCache, 1, 's3 tetap dari hasil terkunci'); assert.equal(r2.terkunci.butirBaru, 1)
  assert.equal(r2.penilaian.find((p) => p.no === 3).skor, r1.penilaian.find((p) => p.no === 3).skor)
  assert.equal(r2.penilaian.find((p) => p.no === 3).alasan, r1.penilaian.find((p) => p.no === 3).alasan)
  assert.ok(m.log.penilai >= 2 && m.log.soalDiminta.every((id) => id === 's4'), 'hanya butir yang berubah (s4) dikirim ke AI: ' + m.log.soalDiminta)
}

// 10e. Ketahanan: satu sampel gagal → diulang; semua gagal → galat; narasi gagal → skor tetap terkunci
{
  const cache = cacheMemori()
  const m = modelTiruan({ seed: 21, gagalSampel: (n) => n === 1 })
  const r = await nilaiSiswaKonsisten({ kuis: KUIS, jaw, soalList: soal, kualitas: 'seimbang', apiKey: 'k', deps: { panggil: m.panggil, cache } })
  assert.ok(r.penilaian.filter((p) => !p.otomatis).every((p) => p.sampel >= 2 && p.terkunci), 'sampel pengganti → tetap 2 sampel dan terkunci')
}
{
  const cache = cacheMemori()
  await assert.rejects(
    nilaiSiswaKonsisten({ kuis: KUIS, jaw, soalList: soal, kualitas: 'seimbang', apiKey: 'k', deps: { panggil: modelTiruan({ seed: 22, gagalSampel: () => true }).panggil, cache } }),
    /429 sesaat/,
  )
  assert.equal(cache.peta.size, 0, 'tidak ada yang dikunci bila AI gagal total')
}
{
  const cache = cacheMemori()
  const r = await nilaiSiswaKonsisten({ kuis: KUIS, jaw, soalList: soal, kualitas: 'seimbang', apiKey: 'k', deps: { panggil: modelTiruan({ seed: 23, narasiGagal: true }).panggil, cache } })
  assert.equal(r.terkunci.narasi, 'gagal'); assert.equal(r.ringkasSiswa, '')
  assert.ok(r.penilaian.filter((p) => !p.otomatis).every((p) => p.terkunci), 'skor tetap terkunci walau narasi gagal')
  const r2 = await nilaiSiswaKonsisten({ kuis: KUIS, jaw, soalList: soal, kualitas: 'seimbang', apiKey: 'k', deps: { panggil: modelTiruan({ seed: 24 }).panggil, cache } })
  assert.equal(r2.terkunci.butirDariCache, 2); assert.equal(r2.terkunci.narasi, 'baru'); assert.ok(r2.ringkasSiswa.length > 20, 'pemanggilan berikutnya melengkapi narasi')
  assert.deepEqual(r2.penilaian.map((p) => p.skor), r.penilaian.map((p) => p.skor), 'skor tidak berubah saat narasi dilengkapi')
}
{
  // penyimpanan cache gagal → hasil tetap dikembalikan tetapi ditandai TIDAK terkunci
  const cacheRusak = { ambil: async () => new Map(), simpan: async () => { throw new Error('firestore down') } }
  const r = await nilaiSiswaKonsisten({ kuis: KUIS, jaw, soalList: soal, kualitas: 'seimbang', apiKey: 'k', deps: { panggil: modelTiruan({ seed: 25 }).panggil, cache: cacheRusak } })
  assert.ok(r.penilaian.filter((p) => !p.otomatis).every((p) => p.terkunci === false)); assert.equal(r.terkunci.butirTidakDikunci, 2)
}
{
  // semua butir dinilai server (tanpa AI): tidak ada panggilan, narasi kosong
  const m = modelTiruan({ seed: 26 })
  const jawOtomatis = { siswaNama: 'Budi', jawaban: { s2: 'persatuan', s3: 'mufakat', s4: '', s5: '' } }
  const r = await nilaiSiswaKonsisten({ kuis: KUIS, jaw: jawOtomatis, soalList: soal, kualitas: 'seimbang', apiKey: 'k', deps: { panggil: m.panggil, cache: cacheMemori() } })
  assert.equal(m.log.panggilan, 0); assert.equal(r.penilaian.length, 4); assert.equal(r.ringkasSiswa, '')
}

// ---------------------------------------------------------------------------
// 11. Simulasi sebaran: voting + penguncian mengecilkan selisih antar-pemanggilan
//     (model tiruan dengan derau 35% per poin; BUKAN pengukuran Gemini sungguhan)
// ---------------------------------------------------------------------------
{
  const N = 300
  const skorTunggal = [] // meniru v2: satu sampel, tanpa voting/penguncian
  const skorVoting = [] // v3 tanpa cache (paksa): 2 sampel + sampel ketiga bila perlu
  for (let i = 0; i < N; i++) {
    const m1 = modelTiruan({ seed: 1000 + i })
    const tunggal = bacaSampel((await m1.panggil('k', [{ text: susunUserPenilai(KUIS, butir) }], SISTEM_PENILAI, [], {})).json, butir)
    const g1 = gabungSampel([tunggal], butir)
    skorTunggal.push(butir.reduce((a, b) => a + hitungSkorButir(g1.get(b.soalId).poin, b.poinMaks).skor, 0))
    const r = await nilaiSiswaKonsisten({ kuis: KUIS, jaw, soalList: soal, kualitas: 'seimbang', paksa: true, apiKey: 'k', deps: { panggil: modelTiruan({ seed: 5000 + i }).panggil, cache: cacheMemori() } })
    skorVoting.push(r.penilaian.filter((p) => !p.otomatis).reduce((a, p) => a + p.skor, 0))
  }
  const sd = (xs) => {
    const mu = xs.reduce((a, b) => a + b, 0) / xs.length
    return Math.sqrt(xs.reduce((a, b) => a + (b - mu) ** 2, 0) / xs.length)
  }
  const sdT = sd(skorTunggal)
  const sdV = sd(skorVoting)
  assert.ok(sdV < sdT, `voting harus lebih stabil: sd tunggal ${sdT.toFixed(3)} vs voting ${sdV.toFixed(3)}`)
  console.log(`  simulasi derau 35%: simpangan baku skor tunggal ${sdT.toFixed(3)} → voting ${sdV.toFixed(3)} → dengan penguncian 0 (hasil identik)`)
}

console.log('UJI analisisKuisLmsAi LULUS')
