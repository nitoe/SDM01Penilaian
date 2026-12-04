#!/usr/bin/env node
/**
 * Migrasi bobot SLM/SAS pada Tujuan Pembelajaran (koleksi `tp_kktp`) ke default baru SLM 75% / SAS 25%.
 *
 * Latar: default lama 60/40 tersimpan EKSPLISIT di tiap dokumen TP, sehingga mengganti default di kode
 * tidak mengubah TP yang sudah ada. Skrip ini menghitung dulu, lalu (hanya dengan --apply) menuliskannya.
 *
 * AMAN secara bawaan:
 *   - Tanpa --apply : DRY-RUN — hanya membaca dan melaporkan sebaran bobot (per pasangan SLM/SAS, per mapel, per kelas).
 *   - Dengan --apply: SEBELUM menulis, nilai lama semua TP yang akan berubah disimpan ke berkas cadangan JSON.
 *   - Hanya field `bobotSlm` dan `bobotSas` yang disentuh (field lain, termasuk updatedAt, tidak diubah).
 *   - Project dikunci ke sdm01kukusan-2e735; kunci service account milik project lain ditolak.
 *   - Dapat dipulihkan: --pulihkan=<berkas cadangan> mengembalikan nilai lama (dry-run kecuali --apply).
 *
 * Pemakaian (dari folder repo; firebase-admin dimuat dari functions/ → `cd functions && npm install` sekali):
 *   node scripts/migrasi-bobot-tp.mjs --key=./kunci.json                 # hitung saja
 *   node scripts/migrasi-bobot-tp.mjs --key=./kunci.json --apply         # migrasi semua TP ke 75/25
 *   node scripts/migrasi-bobot-tp.mjs --key=./kunci.json --pulihkan=migrasi-bobot-tp-cadangan-XXXX.json --apply
 *
 * Opsi:
 *   --target=75/25      bobot tujuan (SAS maksimal 40, jumlah 100); bawaan 75/25
 *   --kelas=5A          batasi ke satu kelas (opsional)
 *
 * JANGAN commit file kunci service account. (.gitignore sudah menolaknya.)
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'

export const PROJECT = 'sdm01kukusan-2e735'
export const KOLEKSI = 'tp_kktp'
const PAGE = 400
const SAS_MAKS = 40

const ada = (v) => typeof v === 'number' && Number.isFinite(v)

/** Bobot SLM/SAS efektif dari dokumen TP lama (aturan sama dengan bobotSlmSasEfektif di akademikRumus.ts, default lama 60/40 untuk yang kosong). */
export function bobotTersimpan(d) {
  if (ada(d?.bobotSlm) && ada(d?.bobotSas)) return { slm: d.bobotSlm, sas: d.bobotSas, tersimpan: true }
  if (ada(d?.bobotSas)) return { slm: 100 - d.bobotSas, sas: d.bobotSas, tersimpan: true }
  if (ada(d?.bobotSlm)) return { slm: d.bobotSlm, sas: 100 - d.bobotSlm, tersimpan: true }
  return { slm: null, sas: null, tersimpan: false }
}

export function parseTarget(teks) {
  const m = /^(\d{1,3})\/(\d{1,3})$/.exec(String(teks ?? '75/25').trim())
  if (!m) throw new Error(`--target harus berbentuk SLM/SAS, contoh 75/25 (diberi: ${teks})`)
  const slm = Number(m[1])
  const sas = Number(m[2])
  if (slm + sas !== 100) throw new Error('--target: SLM + SAS harus 100.')
  if (sas > SAS_MAKS || sas < 0) throw new Error(`--target: SAS harus 0–${SAS_MAKS}.`)
  return { slm, sas }
}

/**
 * Analisis daftar dokumen TP: sebaran pasangan bobot, jumlah yang perlu diubah, dan daftar perubahan.
 * docs: [{ id, data }]. Murni (tanpa Firestore) agar bisa diuji.
 */
export function analisisBobotTp(docs, target = { slm: 75, sas: 25 }, { kelas } = {}) {
  const hasil = {
    total: 0,
    sudahTarget: 0,
    perluUbah: 0,
    tanpaBobot: 0,
    sebaran: {},
    perMapelKelas: {},
    perubahan: [],
  }
  const kelasU = kelas ? String(kelas).toUpperCase() : ''
  for (const { id, data } of docs) {
    if (kelasU && String(data?.kelas || '').toUpperCase() !== kelasU) continue
    hasil.total++
    const b = bobotTersimpan(data)
    const kunci = b.tersimpan ? `${b.slm}/${b.sas}` : '(tidak tersimpan)'
    hasil.sebaran[kunci] = (hasil.sebaran[kunci] || 0) + 1
    if (!b.tersimpan) hasil.tanpaBobot++
    const mk = `${data?.mapel ?? '?'} | ${data?.kelas ?? '?'}`
    const ringkas = (hasil.perMapelKelas[mk] ||= { total: 0, perluUbah: 0 })
    ringkas.total++
    const sudah = ada(data?.bobotSlm) && ada(data?.bobotSas) && data.bobotSlm === target.slm && data.bobotSas === target.sas
    if (sudah) {
      hasil.sudahTarget++
    } else {
      hasil.perluUbah++
      ringkas.perluUbah++
      hasil.perubahan.push({
        id,
        mapel: data?.mapel ?? null,
        kelas: data?.kelas ?? null,
        nomorTp: data?.nomorTp ?? null,
        sebelum: { bobotSlm: data?.bobotSlm ?? null, bobotSas: data?.bobotSas ?? null },
        sesudah: { bobotSlm: target.slm, bobotSas: target.sas },
      })
    }
  }
  return hasil
}

function arg(nama) {
  const a = process.argv.find((x) => x === `--${nama}` || x.startsWith(`--${nama}=`))
  if (!a) return undefined
  return a.includes('=') ? a.slice(a.indexOf('=') + 1) : true
}

function cetakLaporan(h, target) {
  console.log(`\nTP dibaca        : ${h.total}`)
  console.log(`Sudah ${target.slm}/${target.sas}      : ${h.sudahTarget}`)
  console.log(`PERLU DIUBAH     : ${h.perluUbah}${h.tanpaBobot ? `  (termasuk ${h.tanpaBobot} TP tanpa bobot tersimpan)` : ''}`)
  console.log('\nSebaran bobot SLM/SAS saat ini:')
  for (const [k, n] of Object.entries(h.sebaran).sort((a, b) => b[1] - a[1])) console.log(`  ${k.padEnd(20)} ${n}`)
  console.log('\nPer mapel | kelas (perlu diubah / total):')
  for (const [k, v] of Object.entries(h.perMapelKelas).sort()) console.log(`  ${k.padEnd(34)} ${v.perluUbah} / ${v.total}`)
}

async function bukaFirestore(berkasKunci) {
  const key = JSON.parse(readFileSync(berkasKunci, 'utf8'))
  if (key.project_id !== PROJECT) {
    throw new Error(`Kunci milik project "${key.project_id}", seharusnya "${PROJECT}". Dibatalkan.`)
  }
  const require = createRequire(new URL('../functions/package.json', import.meta.url))
  const { initializeApp, cert } = require('firebase-admin/app')
  const { getFirestore } = require('firebase-admin/firestore')
  return getFirestore(initializeApp({ credential: cert(key) }))
}

async function tulisBatch(db, daftar) {
  let n = 0
  for (let i = 0; i < daftar.length; i += PAGE) {
    const batch = db.batch()
    for (const p of daftar.slice(i, i + PAGE)) {
      batch.update(db.collection(KOLEKSI).doc(p.id), { bobotSlm: p.bobotSlm, bobotSas: p.bobotSas })
      n++
    }
    await batch.commit()
  }
  return n
}

async function main() {
  const berkasKunci = arg('key')
  if (!berkasKunci || berkasKunci === true) throw new Error('Wajib: --key=<berkas kunci service account>')
  const apply = arg('apply') === true
  const pulihkan = arg('pulihkan')
  const db = await bukaFirestore(berkasKunci)

  if (pulihkan && pulihkan !== true) {
    const cad = JSON.parse(readFileSync(pulihkan, 'utf8'))
    const daftar = (cad.perubahan || []).map((p) => ({ id: p.id, bobotSlm: p.sebelum.bobotSlm, bobotSas: p.sebelum.bobotSas }))
    // Dokumen yang dulu TIDAK menyimpan bobot (null) dilewati agar tidak menulis null; laporkan jumlahnya.
    const bisa = daftar.filter((p) => ada(p.bobotSlm) && ada(p.bobotSas))
    console.log(`Cadangan: ${daftar.length} TP; dapat dipulihkan: ${bisa.length}; dilewati (dulu tanpa bobot tersimpan): ${daftar.length - bisa.length}`)
    if (!apply) return console.log('Ini dry-run. Tambahkan --apply untuk memulihkan.')
    console.log(`Dipulihkan: ${await tulisBatch(db, bisa)} TP.`)
    return
  }

  const target = parseTarget(arg('target'))
  const snap = await db.collection(KOLEKSI).get()
  const docs = snap.docs.map((d) => ({ id: d.id, data: d.data() }))
  const h = analisisBobotTp(docs, target, { kelas: arg('kelas') === true ? undefined : arg('kelas') })
  cetakLaporan(h, target)
  if (!apply) return console.log('\nIni dry-run (tidak ada yang ditulis). Tambahkan --apply untuk menerapkan.')
  if (!h.perluUbah) return console.log('\nTidak ada yang perlu diubah.')

  const cadangan = `migrasi-bobot-tp-cadangan-${new Date().toISOString().replace(/[:.]/g, '-')}.json`
  writeFileSync(cadangan, JSON.stringify({ proyek: PROJECT, koleksi: KOLEKSI, target, dibuat: new Date().toISOString(), perubahan: h.perubahan }, null, 2))
  console.log(`\nCadangan nilai lama: ${cadangan}`)
  const n = await tulisBatch(db, h.perubahan.map((p) => ({ id: p.id, ...p.sesudah })))
  console.log(`Selesai: ${n} TP diubah ke ${target.slm}/${target.sas}.`)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => { console.error('GAGAL:', e.message); process.exit(1) })
}
