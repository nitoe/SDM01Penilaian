import { useEffect, useRef, useState, type ReactNode } from 'react'
import * as S from '../shared'

/**
 * UI lokal halaman Kokurikuler.
 *
 * Mengapa file ini ada: `shared.tsx` dipakai banyak halaman Akademik, jadi ukuran hurufnya tidak
 * diubah di sana. Kokurikuler memakai varian yang sedikit lebih besar (isian 14px, tombol kecil 13px,
 * Notice 13px) agar nyaman dibaca. Tidak ada logika di sini, hanya tampilan.
 */

export { Spinner, useToast } from '../shared'

const naik = (cls: string, dari: string, ke: string) => cls.replace(dari, ke)

export const inputCls = naik(S.inputCls, 'text-[13px]', 'text-[14px]')
export const selectCls = naik(S.selectCls, 'text-[13px]', 'text-[14px]')
export const btnPrimary = naik(S.btnPrimary, 'text-[13px]', 'text-[14px]')
export const btnGhost = naik(S.btnGhost, 'text-[13px]', 'text-[14px]')
export const btnPrimarySm = naik(S.btnPrimarySm, 'text-[12px]', 'text-[13px]')
export const btnGhostSm = naik(S.btnGhostSm, 'text-[12px]', 'text-[13px]')
export const btnDangerGhostSm = naik(S.btnDangerGhostSm, 'text-[12px]', 'text-[13px]')

export function Notice({
  children,
  tone = 'info',
}: {
  children: ReactNode
  tone?: 'info' | 'ok' | 'warn' | 'error'
}) {
  const cls = {
    info: 'border-muh-200 bg-muh-50 text-muh-900',
    ok: 'border-emerald-200 bg-emerald-50 text-emerald-900',
    warn: 'border-amber-200 bg-amber-50 text-amber-900',
    error: 'border-red-200 bg-red-50 text-red-900',
  }[tone]
  return (
    <div
      role={tone === 'error' ? 'alert' : undefined}
      className={`rounded-lg border px-4 py-3 text-[13px] leading-relaxed ${cls}`}
    >
      {children}
    </div>
  )
}

/**
 * Petunjuk yang bisa dilipat. Keterangan panjang dipindah ke sini agar area kerja tidak didominasi
 * paragraf; guru yang sudah paham cukup melewatinya.
 */
export function Bantuan({
  judul = 'Petunjuk',
  buka = false,
  onUbah,
  children,
}: {
  judul?: string
  /** Terbuka saat pertama tampil (untuk penjelasan yang perlu dibaca guru yang baru mengenal fiturnya). */
  buka?: boolean
  /** Dipanggil saat guru membuka/menutup lipatan. */
  onUbah?: (buka: boolean) => void
  children: ReactNode
}) {
  return (
    <details open={buka} onToggle={(e) => onUbah?.(e.currentTarget.open)} className="rounded-lg border border-border bg-white px-4 py-2.5 text-[13px] leading-relaxed text-slate-600">
      <summary className="cursor-pointer select-none text-[13px] font-medium text-muh-700 hover:text-muh-800">
        {judul}
      </summary>
      <div className="mt-2 space-y-2">{children}</div>
    </details>
  )
}

/**
 * Bilah aksi di atas area kerja. Di layar lebar (lg) bilah ini menempel, sehingga tombol Simpan selalu
 * terjangkau tanpa menggulir ke bawah daftar siswa; offset `top-16` mengikuti tinggi header aplikasi.
 * Di HP bilah tidak menempel (terlalu tinggi bila tombolnya membungkus), jadi bagian yang panjang
 * menyediakan tombol Simpan tambahan di bawah.
 */
export function BilahAksi({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-white/95 px-3 py-2.5 shadow-sm backdrop-blur lg:sticky lg:top-16 lg:z-10">
      {children}
    </div>
  )
}

/** Laci dari kanan untuk panel pendamping. Esc dan klik latar menutup. */
export function Laci({
  buka,
  onTutup,
  judul,
  children,
}: {
  buka: boolean
  onTutup: () => void
  judul: string
  children: ReactNode
}) {
  useEffect(() => {
    if (!buka) return
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onTutup()
    }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [buka, onTutup])

  if (!buka) return null
  return (
    <div className="fixed inset-0 z-40 flex justify-end" role="dialog" aria-modal="true" aria-label={judul}>
      <button
        type="button"
        aria-label="Tutup"
        className="absolute inset-0 cursor-default bg-slate-900/30"
        onClick={onTutup}
      />
      <div className="relative flex h-full w-full max-w-[860px] flex-col bg-surface-2 shadow-xl">
        <div className="flex items-center justify-between gap-3 border-b border-border bg-white px-5 py-3">
          <h2 className="text-[15px] font-semibold text-slate-900">{judul}</h2>
          <button type="button" className={btnGhostSm} onClick={onTutup}>
            Tutup
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-5">{children}</div>
      </div>
    </div>
  )
}

/** Menu tarik-turun kecil (tutup dengan Esc atau klik di luar), untuk sekumpulan aksi berkas. */
export function MenuPilihan({
  label,
  items,
}: {
  label: string
  items: { label: string; onClick: () => void; disabled?: boolean }[]
}) {
  const [buka, setBuka] = useState(false)
  const kotak = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!buka) return
    const luar = (e: MouseEvent) => {
      if (kotak.current && !kotak.current.contains(e.target as Node)) setBuka(false)
    }
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setBuka(false)
    }
    document.addEventListener('mousedown', luar)
    document.addEventListener('keydown', esc)
    return () => {
      document.removeEventListener('mousedown', luar)
      document.removeEventListener('keydown', esc)
    }
  }, [buka])

  return (
    <div ref={kotak} className="relative">
      <button type="button" aria-haspopup="menu" aria-expanded={buka} className={btnGhostSm} onClick={() => setBuka((v) => !v)}>
        {label} <span aria-hidden="true">▾</span>
      </button>
      {buka && (
        <div role="menu" className="absolute right-0 top-full z-20 mt-1 w-56 overflow-hidden rounded-xl border border-border bg-white py-1 shadow-lg">
          {items.map((it) => (
            <button
              key={it.label}
              type="button"
              role="menuitem"
              disabled={it.disabled}
              className="block w-full px-4 py-2.5 text-left text-[14px] text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              onClick={() => {
                setBuka(false)
                it.onClick()
              }}
            >
              {it.label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
