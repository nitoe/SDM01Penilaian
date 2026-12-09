import type { ReactNode } from 'react'
import { DPL_LEVEL_LABEL, levelDplDariNilaiStem } from '../../../types/kokurikuler'

/**
 * Elemen tampilan untuk tabel «Isi nilai» proyek STEM (ProyekStemDetail).
 * Hanya tampilan: tidak ada logika nilai, penyimpanan, atau akses data di sini.
 * Warna mengikuti skala 4 level di DESIGN.md: merah, ambar, sky, hijau (D, C, B, A = level 1–4).
 * ANTIREGRESI §Kokurikuler.TabelNilai.
 */

type Level = 1 | 2 | 3 | 4

/** Kelas warna per level; indeks 0 dipakai bila nilai kosong. */
const WARNA: Record<Level, { isian: string; lencana: string; segmen: string }> = {
  1: {
    isian: 'border-red-200 bg-red-50 text-red-800',
    lencana: 'bg-red-100 text-red-800',
    segmen: 'bg-red-500',
  },
  2: {
    isian: 'border-amber-200 bg-amber-50 text-amber-900',
    lencana: 'bg-amber-100 text-amber-900',
    segmen: 'bg-amber-500',
  },
  3: {
    isian: 'border-sky-200 bg-sky-50 text-sky-900',
    lencana: 'bg-sky-100 text-sky-900',
    segmen: 'bg-sky-500',
  },
  4: {
    isian: 'border-emerald-200 bg-emerald-50 text-emerald-900',
    lencana: 'bg-emerald-100 text-emerald-900',
    segmen: 'bg-emerald-600',
  },
}

const ISIAN_KOSONG = 'border-border bg-white text-slate-800'

/** Warna isian/sel skor menurut nilainya (netral bila kosong). */
export function kelasWarnaSkor(n: number | null | undefined): string {
  const lv = levelDplDariNilaiStem(n ?? null)
  return lv ? WARNA[lv].isian : ISIAN_KOSONG
}

/** Angka berformat Indonesia (koma desimal), maksimal 2 desimal. */
export function formatAngka(n: number | null | undefined, maksDesimal = 2): string {
  if (n == null || Number.isNaN(n)) return '—'
  return n.toLocaleString('id-ID', { maximumFractionDigits: maksDesimal })
}

/** Kotak kecil berisi predikat (D, C, B, A) berwarna menurut level. */
export function LencanaPredikat({ predikat, nilai }: { predikat: string | null; nilai: number | null }) {
  const lv = levelDplDariNilaiStem(nilai)
  if (!predikat || !lv) return null
  return (
    <span
      className={`inline-flex h-6 min-w-[1.5rem] items-center justify-center rounded-md px-1.5 text-[13px] font-semibold ${WARNA[lv].lencana}`}
      title={`Predikat ${predikat}`}
    >
      {predikat}
    </span>
  )
}

/** Empat segmen terisi sampai level DPL, dengan nama level di bawahnya. */
export function MeterDpl({ level }: { level: Level | null }) {
  if (level == null) {
    return <span className="text-[13px] text-muted">Belum diisi</span>
  }
  const nama = DPL_LEVEL_LABEL[level - 1]
  return (
    <div className="flex flex-col items-center gap-1" role="img" aria-label={`Level ${level} dari 4: ${nama}`}>
      <div className="flex gap-1" aria-hidden>
        {[1, 2, 3, 4].map((i) => (
          <span
            key={i}
            className={`h-1.5 w-5 rounded-full ${i <= level ? WARNA[level].segmen : 'bg-slate-200'}`}
          />
        ))}
      </div>
      <span className="text-[13px] font-medium leading-tight text-slate-800">
        {level}. {nama}
      </span>
    </div>
  )
}

/** Bilah progres tipis: hijau bila semua lengkap, biru merek bila baru sebagian. */
export function BilahProgres({ lengkap, total }: { lengkap: number; total: number }) {
  const persen = total > 0 ? Math.round((lengkap / total) * 100) : 0
  const selesai = total > 0 && lengkap >= total
  return (
    <div
      className="h-1.5 w-full max-w-[14rem] overflow-hidden rounded-full bg-slate-200"
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={total}
      aria-valuenow={lengkap}
      aria-label={`${lengkap} dari ${total} siswa lengkap`}
    >
      <div
        className={`h-full rounded-full transition-[width] ${selesai ? 'bg-emerald-600' : 'bg-muh-500'}`}
        style={{ width: `${persen}%` }}
      />
    </div>
  )
}

/** Tampilan tombol papan ketik pada petunjuk singkat. */
export function Tombol({ children }: { children: ReactNode }) {
  return (
    <kbd className="rounded-md border border-border bg-slate-50 px-1.5 py-0.5 text-[12px] font-medium leading-none text-slate-700">
      {children}
    </kbd>
  )
}

export function IkonInfo({ className = 'h-3.5 w-3.5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" className={className} aria-hidden>
      <circle cx="8" cy="8" r="6.25" />
      <path d="M8 7.25v3.5M8 5.1v.1" strokeLinecap="round" />
    </svg>
  )
}

export function IkonCentang({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" className={className} aria-hidden>
      <path d="M3.5 8.5l3 3 6-6.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}
