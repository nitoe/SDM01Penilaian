/**
 * Perbaiki teks hasil dikte Web Speech (Fase 1 — bukan transkripsi audio).
 * Input: teks draf + konteks soal opsional → teks yang dirapikan.
 * Hanya UID+email AI (bolehPemanggilAi). Token sangat kecil (teks pendek).
 *
 * Deploy: firebase deploy --only functions:perbaikiDikteLmsAi
 */
import { onCall, HttpsError } from 'firebase-functions/v2/https'
import { logger } from 'firebase-functions'
import { bolehPemanggilAi, mintaModel } from './generateAi.js'

function potong(s, n) {
  const t = String(s ?? '').trim()
  return t.length > n ? t.slice(0, n) : t
}

function teksPolos(html) {
  return String(html ?? '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * @param {string} apiKey
 * @param {{ teks: string, pertanyaan?: string, mapel?: string, tipe?: string }} data
 */
export async function perbaikiDikteDenganAi(apiKey, data) {
  const teks = potong(data?.teks, 4000)
  if (!teks) {
    const e = new Error('Teks dikte kosong.')
    e.code = 'invalid-argument'
    throw e
  }

  const pertanyaan = potong(teksPolos(data?.pertanyaan), 500)
  const mapel = potong(data?.mapel, 80)
  const tipe = data?.tipe === 'uraian' ? 'uraian' : 'isian'

  const sistem = [
    'Anda memperbaiki teks hasil pengenalan suara (dictation) Bahasa Indonesia untuk jawaban siswa SD.',
    'Tugas: rapikan ejaan, spasi, tanda baca, dan istilah yang salah dikenali mic — TANPA mengubah makna jawaban siswa.',
    'JANGAN menambah fakta, jangan melengkapi jawaban yang kurang, jangan menjawab soal.',
    'JANGAN menerjemahkan ke bahasa lain. Pertahankan gaya bahasa siswa (boleh tidak formal).',
    'Jika teks sudah baik, kembalikan hampir sama (hanya rapikan spasi/tanda baca).',
    'Balas HANYA JSON: {"teks":"..."} dengan satu string hasil perbaikan.',
  ].join(' ')

  const user = [
    mapel ? `Mapel: ${mapel}` : '',
    `Jenis soal: ${tipe}`,
    pertanyaan ? `Pertanyaan (konteks, jangan dijawab):\n${pertanyaan}` : '',
    `Teks dikte yang perlu diperbaiki:\n${teks}`,
  ]
    .filter(Boolean)
    .join('\n\n')

  const json = await mintaModel('gemini', apiKey, sistem, user)
  const keluar = potong(json?.teks, 4000)
  if (!keluar) throw new Error('AI tidak mengembalikan teks perbaikan.')
  return { teks: keluar }
}

export const perbaikiDikteLmsAi = onCall(
  {
    region: 'asia-southeast2',
    maxInstances: 5,
    timeoutSeconds: 60,
    secrets: ['GEMINI_API_KEY'],
  },
  async (request) => {
    if (!bolehPemanggilAi(request.auth)) {
      throw new HttpsError(
        'permission-denied',
        'Perbaiki dikte AI hanya tersedia untuk akun yang diizinkan.',
      )
    }

    const teks = request.data?.teks
    if (typeof teks !== 'string' || !teks.trim()) {
      throw new HttpsError('invalid-argument', 'teks wajib diisi.')
    }
    if (teks.length > 4000) {
      throw new HttpsError('invalid-argument', 'teks terlalu panjang (maks 4000 karakter).')
    }

    try {
      const apiKey = process.env.GEMINI_API_KEY || ''
      if (!apiKey) {
        throw new HttpsError('failed-precondition', 'GEMINI_API_KEY belum dikonfigurasi.')
      }
      const hasil = await perbaikiDikteDenganAi(apiKey, {
        teks,
        pertanyaan: request.data?.pertanyaan,
        mapel: request.data?.mapel,
        tipe: request.data?.tipe,
      })
      logger.info('perbaikiDikteLmsAi', {
        uid: request.auth.uid,
        inLen: teks.trim().length,
        outLen: hasil.teks.length,
      })
      return hasil
    } catch (err) {
      if (err instanceof HttpsError) throw err
      if (err?.code === 'invalid-argument') {
        throw new HttpsError('invalid-argument', err.message)
      }
      logger.error('perbaikiDikteLmsAi gagal', { pesan: err?.message })
      throw new HttpsError('internal', err?.message || 'Gagal memperbaiki teks dikte.')
    }
  },
)
