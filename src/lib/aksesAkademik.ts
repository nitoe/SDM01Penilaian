import type { Mapel } from '../types/akademik.ts'
import type { AppUser } from '../types/user.ts'
import { SEMUA_KELAS } from '../types/tahsin.ts'
import { mapelBerlakuDiTingkatan, tingkatanDariKelas } from './akademikRumus.ts'
import { ekuivalenMapel } from './tpImport.ts'
import { isAdminRole } from './roles.ts'

type AkunAkses = Pick<AppUser, 'role' | 'waliKelas' | 'penugasan' | 'email' | 'uid'>

/** Akun pemilik (boleh input semua mapel kelas wali, selaras rules). */
const EMAIL_PENGECUALIAN_INPUT = 'arif.azwar79@gmail.com'
const UID_PENGECUALIAN_INPUT = 'v4fQXsqCzYUtHrqcDM0u48sxIfn1'

/** true bila akun adalah pemilik yang dikecualikan dari pembatasan input mapel bidang. */
export function adalahPengecualianInputNilai(akun: Pick<AppUser, 'email' | 'uid'> | null | undefined): boolean {
  if (!akun) return false
  const email = (akun.email ?? '').trim().toLowerCase()
  if (email === EMAIL_PENGECUALIAN_INPUT) return true
  if ((akun.uid ?? '').trim() === UID_PENGECUALIAN_INPUT) return true
  return false
}

const TINGKAT = ['1', '2', '3', '4', '5', '6']

function unik<T>(items: T[], key: (item: T) => string): T[] {
  const seen = new Map<string, T>()
  for (const item of items) seen.set(key(item), item)
  return [...seen.values()]
}

/** Cocokkan nama penugasan ke master mapel (termasuk alias IPAS/PJOK). */
function temukanMapelMaster(mapel: Mapel[], namaPenugasan: string): Mapel | undefined {
  return mapel.find((m) => m.nama === namaPenugasan || ekuivalenMapel(m.nama, namaPenugasan))
}

function tingkatMapel(m: Mapel): string[] {
  return m.tingkatanBerlaku?.length ? [...m.tingkatanBerlaku] : [...TINGKAT]
}

/** Mapel × tingkatan yang boleh dibuka untuk Setup TP dan bobot. Guru kelas: semua mapel di tingkat kelas walinya. */
export function aksesMapelTingkatan(akun: AkunAkses, mapel: Mapel[]): { mapel: string; tingkatan: string }[] {
  const out: { mapel: string; tingkatan: string }[] = []
  if (isAdminRole(akun.role)) {
    for (const m of mapel) {
      for (const tingkatan of tingkatMapel(m)) out.push({ mapel: m.nama, tingkatan })
    }
  } else {
    const tingkatWali = new Set((akun.waliKelas ?? []).map((k) => tingkatanDariKelas(k)).filter(Boolean))
    for (const tingkatan of tingkatWali) {
      for (const m of mapel) {
        if (mapelBerlakuDiTingkatan(m, tingkatan)) out.push({ mapel: m.nama, tingkatan })
      }
    }
    for (const p of akun.penugasan ?? []) {
      const tingkatan = tingkatanDariKelas(p.kelas)
      if (!p.mapel || !tingkatan) continue
      const master = temukanMapelMaster(mapel, p.mapel)
      if (master && !mapelBerlakuDiTingkatan(master, tingkatan)) continue
      // Pakai nama resmi master agar URL/input/leger konsisten (IPAS/PJOK, bukan nama panjang)
      out.push({ mapel: master?.nama ?? p.mapel, tingkatan })
    }
  }
  return unik(out, (x) => `${x.mapel}|${x.tingkatan}`).sort(
    (a, b) => a.mapel.localeCompare(b.mapel, 'id') || a.tingkatan.localeCompare(b.tingkatan),
  )
}

/**
 * Mapel × kelas untuk baca/laporan (leger, rapor, setup TP, bobot).
 * Guru kelas (wali) mendapat setiap mapel di kelas yang diwalikan — untuk melihat
 * ringkasan, bukan untuk menulis nilai mapel yang diampu guru bidang.
 * Untuk **input nilai** (SLM/STS/SAS) pakai `aksesMapelKelasInput`.
 */
export function aksesMapelKelas(akun: AkunAkses, mapel: Mapel[]): { mapel: string; kelas: string }[] {
  const out: { mapel: string; kelas: string }[] = []
  const kelasAdmin = isAdminRole(akun.role) ? [...SEMUA_KELAS] : []
  const kelasWali = isAdminRole(akun.role) ? kelasAdmin : [...(akun.waliKelas ?? [])]
  for (const kelas of kelasWali) {
    const tingkatan = tingkatanDariKelas(kelas)
    for (const m of mapel) {
      if (mapelBerlakuDiTingkatan(m, tingkatan)) out.push({ mapel: m.nama, kelas })
    }
  }
  if (!isAdminRole(akun.role)) {
    for (const p of akun.penugasan ?? []) {
      if (!p.mapel || !p.kelas) continue
      const master = temukanMapelMaster(mapel, p.mapel)
      if (master && !mapelBerlakuDiTingkatan(master, tingkatanDariKelas(p.kelas))) continue
      // Nama resmi master → nilai baru tersimpan di bawah IPAS/PJOK; alias baca menangani data lama
      out.push({ mapel: master?.nama ?? p.mapel, kelas: p.kelas })
    }
  }
  return unik(out, (x) => `${x.mapel}|${x.kelas}`).sort(
    (a, b) => a.mapel.localeCompare(b.mapel, 'id') || a.kelas.localeCompare(b.kelas, 'id'),
  )
}

/**
 * Mapel × kelas dari PENUGASAN saja (guru bidang studi), tanpa kelas wali dan tanpa admin.
 * Dipakai Leger mode «Mapel diampu»: guru bidang hanya melihat mapel yang ia ampu, persis
 * pasangan `kelas::mapel` yang diizinkan `lihatMapelKelas` di firestore.rules.
 * Nama mapel memakai nama resmi master (IPAS/PJOK); alias baca menangani data lama.
 */
export function aksesMapelAmpu(akun: AkunAkses, mapel: Mapel[]): { mapel: string; kelas: string }[] {
  if (isAdminRole(akun.role)) return []
  const out: { mapel: string; kelas: string }[] = []
  for (const p of akun.penugasan ?? []) {
    if (!p.mapel || !p.kelas) continue
    const kelas = p.kelas
    const master = temukanMapelMaster(mapel, p.mapel)
    if (master && !mapelBerlakuDiTingkatan(master, tingkatanDariKelas(kelas))) continue
    out.push({ mapel: master?.nama ?? p.mapel, kelas })
  }
  return unik(out, (x) => `${x.mapel}|${x.kelas}`).sort(
    (a, b) => a.kelas.localeCompare(b.kelas, 'id') || a.mapel.localeCompare(b.mapel, 'id'),
  )
}

/**
 * Mapel × kelas untuk **input nilai** (SLM / STS / SAS).
 * - Admin / pengecualian (`arif.azwar79@gmail.com`): `aksesMapelKelas` penuh.
 * - **Wali kelas** (murni atau rangkap bidang): `aksesMapelKelas` = semua mapel di kelas
 *   wali + penugasan di luar kelas wali. Jangan memakai «hanya Ampu» bila penugasan
 *   non-kosong — itu menghilangkan kelas wali bagi guru rangkap (regresi 6A/6B).
 * - **Guru bidang murni** (tanpa wali): hanya `aksesMapelAmpu`.
 * - Tanpa wali dan tanpa penugasan: daftar kosong.
 */
export function aksesMapelKelasInput(akun: AkunAkses, mapel: Mapel[]): { mapel: string; kelas: string }[] {
  if (isAdminRole(akun.role)) return aksesMapelKelas(akun, mapel)
  // Pengecualian pemilik: boleh input semua mapel di kelas wali (seperti perilaku lama).
  if (adalahPengecualianInputNilai(akun)) return aksesMapelKelas(akun, mapel)

  const penugasan = (akun.penugasan ?? []).filter((p) => p.kelas && p.mapel)
  const wali = (akun.waliKelas ?? []).filter(Boolean)

  // Guru bidang murni (tanpa wali): hanya penugasan.
  if (wali.length === 0) {
    return penugasan.length > 0 ? aksesMapelAmpu(akun, mapel) : []
  }

  // Ada wali kelas (murni atau rangkap bidang di kelas lain):
  // - Semua mapel di kelas yang diwalikan (tanggung jawab guru kelas), ditambah
  // - Mapel penugasan di luar kelas wali (peran guru bidang).
  // Ini memperbaiki regresi wali+bidang (contoh: wali 6A + Bahasa Inggris 6B) yang
  // sebelumnya hanya melihat penugasan bidang karena penugasan non-kosong memicu mode ketat.
  // Pembatasan mapel bidang di kelas wali sendiri: isi penugasan agar memuat hanya mapel
  // yang diampu di kelas wali; pasangan yang diserahkan ke guru bidang dihapus dari penugasan.
  // Untuk kelas wali yang belum punya baris penugasan sama sekali, tetap semua mapel.
  return aksesMapelKelas(akun, mapel)
}

/**
 * Nama mapel yang HARUS dipakai saat menulis `nilai_tp` / `nilai_sts` / `nilai_sas` /
 * `asesmen_cakupan`. Rules memeriksa string persis `kelas::mapel` di
 * `penugasanKelasMapel`. UI boleh menampilkan nama master (IPAS / PJOK / nama panjang);
 * tulis harus memakai string yang ada di penugasan user agar tidak kena
 * `permission-denied`. Setelah 2026-12-16d, tulis nilai **hanya** lewat penugasan
 * (cabang waliKelas dihapus dari `tulisMapelKelas`); fallback nama UI tetap ada untuk
 * kompatibilitas tampilan, tetapi simpan akan ditolak rules bila string tidak ada di
 * `penugasanKelasMapel`.
 *
 * Urutan:
 * 1. Cocok persis di penugasan kelas itu.
 * 2. Cocok lewat alias (`ekuivalenMapel`) di penugasan kelas itu → pakai string penugasan.
 * 3. Fallback: nama UI (hanya berguna jika penugasan memakai string yang sama).
 */
export function mapelUntukTulis(akun: AkunAkses, mapelUI: string, kelas: string): string {
  const k = String(kelas || '').trim()
  const m = String(mapelUI || '').trim()
  if (!m || !k) return m
  const daftar = akun.penugasan ?? []
  const exact = daftar.find((p) => p.kelas === k && p.mapel === m)
  if (exact) return exact.mapel
  const eku = daftar.find((p) => p.kelas === k && ekuivalenMapel(p.mapel, m))
  if (eku) return eku.mapel
  return m
}
