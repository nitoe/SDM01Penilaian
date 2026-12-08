/**
 * Cloud Function: USULAN nilai aspek rubrik Proyek STEM oleh AI dari BUKTI FOTO yang diunggah wali kelas.
 *
 * Mengadopsi penerapan AI untuk tugas LMS (ANTIREGRESI §Tugas.NilaiAi.v3): rubrik beku, AI hanya menilai
 * STATUS butir dari bukti, skor dihitung SERVER, cek ganda adaptif, hasil tersimpan (cache) per isi bukti.
 * Mesin yang dipakai adalah `nilaiTugasKonsisten` (penilaianTugasKonsisten.js) — TIDAK disalin. Rubrik proyek
 * dipetakan ke bentuk «tugas» sintetis oleh `susunTugasStem` (di bawah):
 *   aspek rubrik proyek  → kategori tugas (semua `sumber: 'bukti'`, bobot sama)
 *   deskripsi proyek     → instruksi tugas
 *   level D/C/B/A        → rentangPredikat (A 90–100, B 84–89, C 75–83, D 61–74; selaras AI predikat proyek)
 *   foto bukti           → mode «foto tanpa label» (semua foto relevan untuk semua aspek)
 *
 * Prinsip (jangan diubah tanpa membaca ANTIREGRESI §Stem.NilaiAi):
 *  1. AI hanya MENGUSULKAN. Fungsi ini TIDAK menulis nilai proyek; wali kelas memeriksa lalu menekan Simpan.
 *     Satu-satunya tulisan server: cache hasil pemeriksaan (`lms_nilai_ai_cache`, Admin SDK, dipakai bersama LMS).
 *  2. Klien hanya mengirim `proyekId` + `siswaId`. Rubrik dan foto dibaca server dari Firestore (Admin SDK);
 *     klien tidak dapat menyisipkan rubrik/foto palsu. Nama siswa TIDAK dikirim ke Gemini.
 *  3. Hanya akun AI (UID + email, `bolehPemanggilAi`). Kunci Gemini hanya di secret GEMINI_API_KEY (tanpa OpenAI).
 *  4. Aspek yang tidak dapat dinilai dari foto (`dinilaiAi: false`) berskor null → diisi manual oleh guru.
 *  5. Tulisan pada foto = DATA siswa, bukan perintah (ditangani prompt mesin bersama).
 *
 * Deploy: firebase deploy --only functions:nilaiProyekStemAi
 */
import { onCall, HttpsError } from 'firebase-functions/v2/https'
import { getFirestore } from 'firebase-admin/firestore'
import { logger } from 'firebase-functions'
import { bolehPemanggilAi } from './generateAi.js'
import { normKualitas, taksirBiaya } from './nilaiTugasLmsAi.js'
import { nilaiTugasKonsisten } from './penilaianTugasKonsisten.js'

/** Maksimum foto bukti per siswa per proyek. WAJIB sama dengan MAKS_FOTO_BUKTI_STEM di src/types/kokurikuler.ts dan firestore.rules. */
export const MAKS_FOTO_BUKTI_STEM = 6
/** Koleksi foto bukti: dokumen `{proyekStemId}_{siswaId}_{slot}` (slot 1..MAKS_FOTO_BUKTI_STEM), data URL JPEG. */
export const KOLEKSI_FOTO_STEM = 'proyek_stem_bukti_foto'

/** Skala 4 level proyek STEM → rentang predikat mesin LMS (urut dari tertinggi). D diberi dasar 61 seperti AI predikat proyek. */
export const RENTANG_PREDIKAT_STEM = [
  { predikat: 'A', min: 90, max: 100, keterangan: 'Sangat berkembang' },
  { predikat: 'B', min: 84, max: 89, keterangan: 'Berkembang sesuai harapan' },
  { predikat: 'C', min: 75, max: 83, keterangan: 'Mulai terlihat' },
  { predikat: 'D', min: 61, max: 74, keterangan: 'Belum terlihat' },
]

const potong = (s, n) => {
  const t = String(s ?? '').trim()
  return t.length > n ? t.slice(0, n) : t
}

function idAman(s) {
  return typeof s === 'string' && s.length > 0 && s.length <= 128 && !/[/\\\s]/.test(s)
}

/**
 * Aspek rubrik dari dokumen proyek. Mengikuti klien (ProyekStemDetail): `rubrik` bila ada, selain itu
 * `daftarNilai` lama dengan id `legacy_{n}`. Maks. 12 aspek.
 */
export function aspekDariProyek(proyek) {
  const rubrik = Array.isArray(proyek?.rubrik) ? proyek.rubrik : []
  const sumber = rubrik.length
    ? rubrik
    : (Array.isArray(proyek?.daftarNilai) ? proyek.daftarNilai : []).map((nama, i) => ({
        id: `legacy_${i + 1}`,
        nama,
        deskripsiRentang: ['', '', '', ''],
      }))
  const dilihat = new Set()
  const aspek = []
  for (const a of sumber) {
    const id = potong(a?.id, 40)
    const nama = potong(a?.nama, 80)
    if (!id || !nama || dilihat.has(id)) continue
    dilihat.add(id)
    const d = Array.isArray(a.deskripsiRentang) ? a.deskripsiRentang : []
    aspek.push({
      id,
      nama,
      mapel: potong(a?.mapel, 80),
      // Index 0..3 = D, C, B, A (STEM_NILAI_RANGE).
      deskripsi: [0, 1, 2, 3].map((i) => potong(d[i], 400)),
    })
    if (aspek.length >= 12) break
  }
  return aspek
}

/** Dokumen proyek + aspek → «tugas» sintetis yang dipahami mesin penilaian konsisten LMS. */
export function susunTugasStem(proyek, aspek) {
  const mapel = [...new Set((Array.isArray(proyek?.mapelTerlibat) ? proyek.mapelTerlibat : []).map((m) => potong(m?.mapel, 60)).filter(Boolean))]
  const bagian = []
  const ringkas = potong(proyek?.deskripsi, 1500)
  if (ringkas) bagian.push(`Proyek: ${ringkas}`)
  const langkah = (Array.isArray(proyek?.scaffolding) ? proyek.scaffolding : []).map((x) => potong(x, 200)).filter(Boolean).slice(0, 12)
  if (langkah.length) bagian.push(`Langkah kegiatan:\n${langkah.map((x, i) => `${i + 1}. ${x}`).join('\n')}`)
  bagian.push('Bukti berupa foto hasil karya dan proses kerja siswa pada proyek ini.')
  return {
    judul: potong(proyek?.judul, 200) || 'Proyek STEM',
    mapel: mapel.join(', ') || 'Proyek STEM',
    kelas: potong(proyek?.kelas, 10),
    instruksi: potong(bagian.join('\n\n'), 5000),
    pengaturanPenilaian: {
      rentangPredikat: RENTANG_PREDIKAT_STEM,
      // `deskripsi` kategori (≤ 300 karakter) menjadi INDIKATOR yang dipecah mesin menjadi butir: pakai capaian
      // tertinggi (A) sebagai tolok ukur. Deskripsi level lain TIDAK dimasukkan ke `instruksi` karena baris
      // «A: … D: …» akan ikut dipecah menjadi butir kelengkapan. Skor level dihitung server dari cakupan butir.
      kategori: aspek.map((a) => ({
        id: a.id,
        nama: a.nama,
        deskripsi: potong(a.deskripsi[3], 300),
        bobot: 1,
        sumber: 'bukti',
      })),
    },
  }
}

/** Foto bukti dari dokumen Firestore → `bahan` mesin LMS. Dokumen yang tidak cocok proyek/siswa/kelas dibuang. */
export function bahanDariFoto(dokumen, { proyekId, siswaId, kelas }) {
  const foto = {}
  const fotoUrut = []
  for (const { id, data } of dokumen) {
    const m = /_([1-9])$/.exec(String(id ?? ''))
    const slot = m ? Number(m[1]) : 0
    if (!slot || slot > MAKS_FOTO_BUKTI_STEM) continue
    if (!data || data.proyekStemId !== proyekId || data.siswaId !== siswaId || data.kelas !== kelas) continue
    if (typeof data.data !== 'string') continue
    foto[slot] = data.data
    fotoUrut.push(slot)
  }
  fotoUrut.sort((a, b) => a - b)
  return { catatan: '', siswaNama: '', foto, fotoUrut, video: {} }
}

/** Hasil mesin → bentuk ringkas untuk klien proyek (id aspek = id kategori). */
export function ringkasHasilStem(hasil, aspek) {
  const peta = new Map((Array.isArray(hasil?.kategori) ? hasil.kategori : []).map((k) => [k.id, k]))
  return aspek.map((a) => {
    const k = peta.get(a.id)
    const dinilai = Boolean(k && k.dinilaiAi && Number.isFinite(Number(k.skor)))
    return {
      id: a.id,
      nama: a.nama,
      dinilaiAi: dinilai,
      skor: dinilai ? Math.max(0, Math.min(100, Math.round(Number(k.skor)))) : null,
      keyakinan: k?.keyakinan ?? null,
      perluDicek: Boolean(k?.perluDicek),
      alasan: potong(k?.alasan, 600),
      pengamatan: potong(k?.pengamatan, 600),
      kekurangan: potong(k?.kekurangan, 400),
      penyesuaian: Array.isArray(k?.penyesuaian) ? k.penyesuaian.map((x) => potong(x, 200)).slice(0, 6) : [],
      catatanMode: dinilai ? '' : potong(k?.alasan, 200) || 'Aspek ini tidak dapat dinilai dari foto. Isi manual.',
    }
  })
}

const OPSI_AI = {
  region: 'asia-southeast2',
  maxInstances: 2,
  timeoutSeconds: 540,
  memory: '1GiB',
  secrets: ['GEMINI_API_KEY'],
}

export const nilaiProyekStemAi = onCall(OPSI_AI, async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Masuk dulu.')
  if (!bolehPemanggilAi(request.auth)) {
    logger.warn('nilaiProyekStemAi ditolak: akun tidak berhak', { uid: request.auth.uid })
    throw new HttpsError('permission-denied', 'Fitur ini tidak tersedia untuk akun Anda.')
  }
  const proyekId = request.data?.proyekId
  const siswaId = request.data?.siswaId
  if (!idAman(proyekId) || !idAman(siswaId)) {
    throw new HttpsError('invalid-argument', 'ID proyek/siswa tidak valid.')
  }
  const kualitas = normKualitas(request.data?.kualitas) ?? 'seimbang'
  const konsensus = request.data?.konsensus === 1 ? 1 : 3
  const nilaiUlang = request.data?.nilaiUlang === true
  try {
    const db = getFirestore()
    const pSnap = await db.doc(`proyek_stem/${proyekId}`).get()
    if (!pSnap.exists) throw new HttpsError('not-found', 'Proyek STEM tidak ditemukan.')
    const proyek = pSnap.data() || {}
    const kelas = String(proyek.kelas ?? '')
    const aspek = aspekDariProyek(proyek)
    if (!aspek.length) {
      throw new HttpsError('failed-precondition', 'Proyek belum punya aspek rubrik penilaian.')
    }
    const ids = Array.from({ length: MAKS_FOTO_BUKTI_STEM }, (_, i) => `${proyekId}_${siswaId}_${i + 1}`)
    const snaps = await db.getAll(...ids.map((id) => db.doc(`${KOLEKSI_FOTO_STEM}/${id}`)))
    const bahan = bahanDariFoto(
      snaps.filter((s) => s.exists).map((s) => ({ id: s.id, data: s.data() })),
      { proyekId, siswaId, kelas },
    )
    if (!bahan.fotoUrut.length) {
      throw new HttpsError(
        'failed-precondition',
        'Siswa ini belum punya foto bukti pada proyek ini. Unggah foto bukti dulu, atau pakai input langsung (predikat).',
      )
    }
    const tugas = susunTugasStem(proyek, aspek)
    const { pemakaian, ...hasil } = await nilaiTugasKonsisten(process.env.GEMINI_API_KEY || '', tugas, bahan, {
      kualitas,
      konsensus,
      nilaiUlang,
      db,
    })
    const biaya = hasil.biaya !== undefined ? hasil.biaya : taksirBiaya(hasil.model, pemakaian)
    logger.info('nilaiProyekStemAi', {
      uid: request.auth.uid,
      proyekId,
      siswaId,
      foto: bahan.fotoUrut.length,
      aspek: aspek.length,
      model: hasil.model,
      kualitas,
      biayaRp: biaya?.rp,
    })
    return {
      siswaId,
      aspek: ringkasHasilStem(hasil, aspek),
      ringkasan: potong(hasil.ringkasan, 800),
      kekuatan: Array.isArray(hasil.kekuatan) ? hasil.kekuatan.map((x) => potong(x, 300)).slice(0, 6) : [],
      poinPerbaikan: Array.isArray(hasil.poinPerbaikan) ? hasil.poinPerbaikan.map((x) => potong(x, 300)).slice(0, 6) : [],
      jumlahFoto: bahan.fotoUrut.length,
      model: hasil.model ?? null,
      konsistensi: hasil.konsistensi ?? null,
      kualitas,
      biaya,
    }
  } catch (err) {
    if (err instanceof HttpsError) throw err
    if (err?.code === 'failed-precondition') throw new HttpsError('failed-precondition', err.message)
    logger.error('nilaiProyekStemAi gagal', { proyekId, siswaId, pesan: err?.message })
    throw new HttpsError('internal', err?.message || 'Gagal menilai proyek dengan AI.')
  }
})
