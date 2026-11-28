/**
 * Cloud Function: latihan mandiri siswa dari bank soal (lms_paket_soal).
 *
 * Siswa TIDAK membaca bank langsung (rules memblokir). Semua lewat CF:
 *   - daftar   → meta paket siap (tanpa soal) untuk kelas siswa, non-TKA
 *   - generate → ambil sampel acak, simpan sesi server (dengan kunci), kirim soal tanpa kunci
 *   - selesai  → skor di server, catat lms_latihan_mandiri, hapus sesi
 *
 * Batasan produk (2026-11-29):
 *   - jumlah soal: 15 | 20 | 25
 *   - tipe: pg | pgk | bs | jodoh saja
 *   - bukan TKA, bukan Lomba (kelas LB)
 *   - hasil hanya skor total; tidak ada pembahasan ke klien
 *   - kuis tidak disimpan sebagai lms_kuis
 *
 * Deploy: firebase deploy --only functions:latihanMandiriLms
 * (dari repo SDM01Penilaian)
 */
import { onCall, HttpsError } from 'firebase-functions/v2/https'
import { getFirestore, FieldValue } from 'firebase-admin/firestore'
import { logger } from 'firebase-functions'

const REGION = 'asia-southeast2'
const TIPE_BOLEH = new Set(['pg', 'pgk', 'bs', 'jodoh'])
const JUMLAH_BOLEH = new Set([15, 20, 25])
const MAPEL_TKA = new Set(['TKA Matematika', 'TKA Bahasa Indonesia', 'TKA IPA'])
const SESI_TTL_MS = 2 * 60 * 60 * 1000 // 2 jam

function normalisasi(s) {
  return String(s ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')
}

function sebagaiAngka(s) {
  const t = String(s ?? '')
    .trim()
    .replace(/\s/g, '')
    .replace(',', '.')
  if (!/^-?\d+(\.\d+)?$/.test(t)) return null
  return Number(t)
}

/** Penilaian satu soal — salinan logika nilaiKuisLms (hanya tipe auto). */
function nilaiSatuSoal(soal, jawabanSiswa) {
  const poin = Number(soal.poin) || 1
  const tipe = soal.tipe

  if (tipe === 'pg') {
    const benar = jawabanSiswa === soal.kunci
    return { benar, skor: benar ? poin : 0 }
  }

  if (tipe === 'pgk') {
    const kunci = Array.isArray(soal.kunci) ? soal.kunci : []
    const jawab = Array.isArray(jawabanSiswa) ? jawabanSiswa : []
    const setK = new Set(kunci)
    const setJ = new Set(jawab)
    const benarSemua = kunci.length === jawab.length && kunci.every((k) => setJ.has(k))
    if (soal.nilaiParsial) {
      const benar = jawab.filter((j) => setK.has(j)).length
      const salah = jawab.filter((j) => !setK.has(j)).length
      const skor = Math.max(0, (benar - salah) / Math.max(kunci.length, 1)) * poin
      return { benar: benarSemua, skor: Math.round(skor * 100) / 100 }
    }
    return { benar: benarSemua, skor: benarSemua ? poin : 0 }
  }

  if (tipe === 'jodoh') {
    const pasangan = Array.isArray(soal.pasangan) ? soal.pasangan : []
    if (!jawabanSiswa || typeof jawabanSiswa !== 'object' || Array.isArray(jawabanSiswa)) {
      return { benar: false, skor: 0 }
    }
    const j = jawabanSiswa
    const benarN = pasangan.filter((p) => j[p.id] === p.id).length
    if (pasangan.length === 0) return { benar: false, skor: 0 }
    if (soal.nilaiParsial) {
      const skor = (benarN / pasangan.length) * poin
      return { benar: benarN === pasangan.length, skor: Math.round(skor * 100) / 100 }
    }
    const ok = benarN === pasangan.length
    return { benar: ok, skor: ok ? poin : 0 }
  }

  if (tipe === 'bs') {
    const pernyataan = Array.isArray(soal.pernyataan) ? soal.pernyataan : []
    if (!jawabanSiswa || typeof jawabanSiswa !== 'object' || Array.isArray(jawabanSiswa)) {
      return { benar: false, skor: 0 }
    }
    const j = jawabanSiswa
    const benarN = pernyataan.filter((p) => j[p.id] === p.benar).length
    if (pernyataan.length === 0) return { benar: false, skor: 0 }
    if (soal.nilaiParsial) {
      const skor = (benarN / pernyataan.length) * poin
      return { benar: benarN === pernyataan.length, skor: Math.round(skor * 100) / 100 }
    }
    const ok = benarN === pernyataan.length
    return { benar: ok, skor: ok ? poin : 0 }
  }

  // isian/uraian tidak diizinkan di latihan mandiri
  return { benar: false, skor: 0 }
}

/** Hapus kunci & pembahasan sebelum dikirim ke klien. */
function soalTanpaKunci(s) {
  if (!s || typeof s !== 'object') return s
  const o = { ...s }
  delete o.kunci
  delete o.pembahasan
  if (o.tipe === 'bs' && Array.isArray(o.pernyataan)) {
    o.pernyataan = o.pernyataan.map((p) => {
      if (!p || typeof p !== 'object') return p
      const { benar: _b, ...rest } = p
      return rest
    })
  }
  return o
}

function acakArray(arr) {
  const a = [...arr]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

function assertSiswa(request) {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'Harus login sebagai siswa.')
  }
  const token = request.auth.token || {}
  if (token.lmsSiswa !== true || typeof token.siswaId !== 'string' || !token.siswaId) {
    throw new HttpsError('permission-denied', 'Hanya siswa yang boleh memakai latihan mandiri.')
  }
  const kelas = typeof token.kelas === 'string' ? token.kelas.trim().toUpperCase() : ''
  if (!kelas) {
    throw new HttpsError('failed-precondition', 'Kelas siswa tidak ada di sesi.')
  }
  return {
    siswaId: String(token.siswaId),
    siswaNama: typeof token.nama === 'string' ? token.nama : '',
    kelas,
    uid: request.auth.uid,
  }
}

function metaPaketDariDok(id, data) {
  const jumlahPerTipe = data.jumlahPerTipe && typeof data.jumlahPerTipe === 'object'
    ? data.jumlahPerTipe
    : null
  // Hitung ulang dari soal bila denormalisasi kosong (paket lama)
  let perTipe = { pg: 0, pgk: 0, bs: 0, jodoh: 0 }
  if (jumlahPerTipe) {
    for (const t of TIPE_BOLEH) {
      perTipe[t] = Number(jumlahPerTipe[t]) || 0
    }
  } else if (Array.isArray(data.soal)) {
    for (const s of data.soal) {
      const t = s && s.tipe
      if (TIPE_BOLEH.has(t)) perTipe[t] = (perTipe[t] || 0) + 1
    }
  }
  const totalAuto = (perTipe.pg || 0) + (perTipe.pgk || 0) + (perTipe.bs || 0) + (perTipe.jodoh || 0)
  return {
    id,
    judul: String(data.judul || ''),
    mapel: String(data.mapel || ''),
    deskripsi: typeof data.deskripsi === 'string' ? data.deskripsi : '',
    jumlahSoal: Number(data.jumlahSoal) || (Array.isArray(data.soal) ? data.soal.length : 0),
    jumlahPerTipe: perTipe,
    totalAuto,
  }
}

async function aksiDaftar(db, siswa) {
  const snap = await db
    .collection('lms_paket_soal')
    .where('kelas', '==', siswa.kelas)
    .where('status', '==', 'siap')
    .get()

  const list = []
  for (const d of snap.docs) {
    const data = d.data() || {}
    const mapel = String(data.mapel || '').trim()
    if (!mapel || MAPEL_TKA.has(mapel)) continue
    // Abaikan bank Lomba
    if (String(data.kelas || '').toUpperCase() === 'LB' || data.lombaId) continue
    const meta = metaPaketDariDok(d.id, data)
    if (meta.totalAuto < 15) continue // minimal bisa 15 soal auto
    list.push(meta)
  }

  list.sort((a, b) => {
    const m = a.mapel.localeCompare(b.mapel, 'id')
    if (m !== 0) return m
    return a.judul.localeCompare(b.judul, 'id')
  })

  return { paket: list }
}

async function aksiGenerate(db, siswa, data) {
  const paketId = typeof data.paketId === 'string' ? data.paketId.trim() : ''
  const jumlah = Number(data.jumlah)
  let tipe = Array.isArray(data.tipe) ? data.tipe.map(String) : []

  if (!paketId || paketId.length > 80) {
    throw new HttpsError('invalid-argument', 'paketId tidak valid.')
  }
  if (!JUMLAH_BOLEH.has(jumlah)) {
    throw new HttpsError('invalid-argument', 'Jumlah soal harus 15, 20, atau 25.')
  }
  tipe = [...new Set(tipe.filter((t) => TIPE_BOLEH.has(t)))]
  if (tipe.length === 0) {
    throw new HttpsError('invalid-argument', 'Pilih minimal satu bentuk soal (pg, pgk, bs, jodoh).')
  }

  const paketSnap = await db.doc(`lms_paket_soal/${paketId}`).get()
  if (!paketSnap.exists) {
    throw new HttpsError('not-found', 'Paket bank soal tidak ditemukan.')
  }
  const paket = paketSnap.data() || {}
  if (paket.status !== 'siap') {
    throw new HttpsError('failed-precondition', 'Paket belum berstatus siap.')
  }
  const kelasPaket = String(paket.kelas || '').toUpperCase()
  if (kelasPaket !== siswa.kelas) {
    throw new HttpsError('permission-denied', 'Paket bukan untuk kelasmu.')
  }
  const mapel = String(paket.mapel || '').trim()
  if (!mapel || MAPEL_TKA.has(mapel)) {
    throw new HttpsError('failed-precondition', 'Latihan mandiri tidak tersedia untuk mapel TKA.')
  }
  if (kelasPaket === 'LB' || paket.lombaId) {
    throw new HttpsError('failed-precondition', 'Paket lomba tidak dipakai untuk latihan mandiri.')
  }

  const semuaSoal = Array.isArray(paket.soal) ? paket.soal : []
  const kandidat = semuaSoal.filter((s) => s && TIPE_BOLEH.has(s.tipe) && tipe.includes(s.tipe))
  if (kandidat.length < jumlah) {
    throw new HttpsError(
      'failed-precondition',
      `Soal tersedia hanya ${kandidat.length}, kurang dari ${jumlah}. Pilih jumlah/bentuk lain.`,
    )
  }

  const terpilih = acakArray(kandidat).slice(0, jumlah)
  // Salin dalam agar sesi stabil meski bank diubah
  const soalFull = terpilih.map((s) => JSON.parse(JSON.stringify(s)))
  const totalPoin = soalFull.reduce((acc, s) => acc + (Number(s.poin) || 1), 0)

  const sesiRef = db.collection('lms_latihan_sesi').doc()
  const expiresAt = new Date(Date.now() + SESI_TTL_MS)
  await sesiRef.set({
    siswaId: siswa.siswaId,
    siswaUid: siswa.uid,
    kelas: siswa.kelas,
    mapel,
    paketId,
    paketJudul: String(paket.judul || ''),
    jumlah,
    tipeDiminta: tipe,
    soal: soalFull,
    totalPoin,
    createdAt: FieldValue.serverTimestamp(),
    expiresAt,
  })

  const soalKlien = soalFull.map(soalTanpaKunci)

  logger.info('latihanMandiri generate', {
    sesiId: sesiRef.id,
    siswaId: siswa.siswaId,
    paketId,
    jumlah,
    tipe,
  })

  return {
    sesiId: sesiRef.id,
    mapel,
    paketJudul: String(paket.judul || ''),
    jumlah,
    totalPoin,
    soal: soalKlien,
  }
}

async function aksiSelesai(db, siswa, data) {
  const sesiId = typeof data.sesiId === 'string' ? data.sesiId.trim() : ''
  const jawaban = data.jawaban
  if (!sesiId || sesiId.length > 80) {
    throw new HttpsError('invalid-argument', 'sesiId tidak valid.')
  }
  if (!jawaban || typeof jawaban !== 'object' || Array.isArray(jawaban)) {
    throw new HttpsError('invalid-argument', 'jawaban wajib berupa objek.')
  }

  const sesiSnap = await db.doc(`lms_latihan_sesi/${sesiId}`).get()
  if (!sesiSnap.exists) {
    throw new HttpsError('not-found', 'Sesi latihan tidak ditemukan atau sudah berakhir.')
  }
  const sesi = sesiSnap.data() || {}
  if (String(sesi.siswaId) !== String(siswa.siswaId)) {
    throw new HttpsError('permission-denied', 'Sesi bukan milikmu.')
  }
  if (sesi.expiresAt && sesi.expiresAt.toDate && sesi.expiresAt.toDate().getTime() < Date.now()) {
    await sesiSnap.ref.delete().catch(() => {})
    throw new HttpsError('deadline-exceeded', 'Sesi latihan sudah kedaluwarsa. Buat latihan baru.')
  }

  const soalList = Array.isArray(sesi.soal) ? sesi.soal : []
  let totalSkor = 0
  let totalPoin = 0
  let benarN = 0
  for (const soal of soalList) {
    const hasil = nilaiSatuSoal(soal, jawaban[soal.id])
    totalSkor += hasil.skor
    totalPoin += Number(soal.poin) || 1
    if (hasil.benar) benarN += 1
  }
  const skorAkhir = Math.round(totalSkor * 100) / 100
  const persen =
    totalPoin > 0 ? Math.round((skorAkhir / totalPoin) * 1000) / 10 : 0

  const hasilRef = db.collection('lms_latihan_mandiri').doc()
  await hasilRef.set({
    siswaId: siswa.siswaId,
    siswaUid: siswa.uid,
    siswaNama: siswa.siswaNama,
    kelas: siswa.kelas,
    mapel: String(sesi.mapel || ''),
    paketId: String(sesi.paketId || ''),
    paketJudul: String(sesi.paketJudul || ''),
    jumlahSoal: soalList.length,
    tipeDiminta: Array.isArray(sesi.tipeDiminta) ? sesi.tipeDiminta : [],
    skorOtomatis: skorAkhir,
    totalPoin,
    persen,
    benar: benarN,
    salah: soalList.length - benarN,
    createdAt: FieldValue.serverTimestamp(),
  })

  // Hapus sesi agar kunci tidak tertinggal
  await sesiSnap.ref.delete().catch((e) => {
    logger.warn('gagal hapus sesi latihan', { sesiId, err: String(e) })
  })

  logger.info('latihanMandiri selesai', {
    hasilId: hasilRef.id,
    siswaId: siswa.siswaId,
    skor: skorAkhir,
    totalPoin,
    persen,
  })

  return {
    hasilId: hasilRef.id,
    skorOtomatis: skorAkhir,
    totalPoin,
    persen,
    benar: benarN,
    salah: soalList.length - benarN,
    jumlahSoal: soalList.length,
    mapel: String(sesi.mapel || ''),
    paketJudul: String(sesi.paketJudul || ''),
  }
}

export const latihanMandiriLms = onCall({ region: REGION, maxInstances: 10 }, async (request) => {
  const siswa = assertSiswa(request)
  const data = request.data || {}
  const aksi = typeof data.aksi === 'string' ? data.aksi.trim() : ''

  const db = getFirestore()

  if (aksi === 'daftar') {
    return aksiDaftar(db, siswa)
  }
  if (aksi === 'generate') {
    return aksiGenerate(db, siswa, data)
  }
  if (aksi === 'selesai') {
    return aksiSelesai(db, siswa, data)
  }

  throw new HttpsError('invalid-argument', 'aksi harus daftar | generate | selesai.')
})
