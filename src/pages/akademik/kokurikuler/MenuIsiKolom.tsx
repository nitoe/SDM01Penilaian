import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { DPL_LEVEL_LABEL, type LevelDpl } from '../../../types/kokurikuler'

/**
 * Menu «Isi semua» di kepala kolom tabel 7KAIH (pengganti <select> bawaan peramban yang sempit dan
 * tampil sebagai daftar biru generik). Hanya tampilan: pemilihan diteruskan lewat `onPilih`, logika
 * penimpaan kolom tetap di `Tab7Kaih.aturKolom`. ANTIREGRESI §Kokurikuler.MenuIsiKolom.
 *
 * Menu digambar lewat portal dengan posisi `fixed` karena pembungkus tabel (`overflow-x-auto`)
 * akan memotong menu bila dibuat `absolute` di dalam sel kepala.
 */

/** Warna per level; HARUS sejalan dengan WARNA_LEVEL_7KAIH di Tab7Kaih (hue sama, lebih pekat). */
const SWATCH: Record<number, string> = {
  1: 'border-rose-200 bg-rose-100 text-rose-800',
  2: 'border-amber-200 bg-amber-100 text-amber-900',
  3: 'border-emerald-200 bg-emerald-100 text-emerald-900',
  4: 'border-sky-200 bg-sky-100 text-sky-900',
}

const LEBAR = 288

export default function MenuIsiKolom({
  label,
  onPilih,
}: {
  /** Nama kebiasaan, mis. «Bangun Pagi». */
  label: string
  onPilih: (v: LevelDpl | null) => void
}) {
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null)
  const tombol = useRef<HTMLButtonElement>(null)
  const kotak = useRef<HTMLDivElement>(null)
  const buka = pos !== null

  function tutup(kembaliFokus = false) {
    setPos(null)
    if (kembaliFokus) tombol.current?.focus()
  }

  function toggle() {
    if (buka) return tutup()
    const r = tombol.current?.getBoundingClientRect()
    if (!r) return
    const left = Math.max(8, Math.min(window.innerWidth - LEBAR - 8, r.left + r.width / 2 - LEBAR / 2))
    setPos({ top: r.bottom + 6, left })
  }

  useEffect(() => {
    if (!buka) return
    const luar = (e: MouseEvent) => {
      const t = e.target as Node
      if (kotak.current?.contains(t) || tombol.current?.contains(t)) return
      setPos(null)
    }
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPos(null)
        tombol.current?.focus()
      }
    }
    const lepas = () => setPos(null)
    document.addEventListener('mousedown', luar)
    document.addEventListener('keydown', esc)
    window.addEventListener('resize', lepas)
    window.addEventListener('scroll', lepas, true)
    // Fokus ke butir pertama agar bisa dipakai dengan papan ketik.
    kotak.current?.querySelector<HTMLButtonElement>('button')?.focus()
    return () => {
      document.removeEventListener('mousedown', luar)
      document.removeEventListener('keydown', esc)
      window.removeEventListener('resize', lepas)
      window.removeEventListener('scroll', lepas, true)
    }
  }, [buka])

  function pilih(v: LevelDpl | null) {
    onPilih(v)
    tutup(true)
  }

  return (
    <>
      <button
        ref={tombol}
        type="button"
        aria-haspopup="menu"
        aria-expanded={buka}
        aria-label={`Atur seluruh kolom ${label}`}
        title="Atur seluruh kolom (menimpa isian yang ada)"
        onClick={toggle}
        className={`mx-auto flex w-full max-w-[6rem] items-center justify-center gap-1 whitespace-nowrap rounded-lg border px-1 py-1 text-[13px] font-medium transition ${
          buka
            ? 'border-muh-300 bg-muh-50 text-muh-700'
            : 'border-border bg-white text-slate-700 hover:bg-slate-50'
        }`}
      >
        Isi semua
        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" className="h-3 w-3 shrink-0" aria-hidden>
          <path d="M4 6l4 4 4-4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {pos &&
        createPortal(
          <div
            ref={kotak}
            role="menu"
            aria-label={`Isi seluruh kolom ${label}`}
            style={{ position: 'fixed', top: pos.top, left: pos.left, width: LEBAR }}
            className="z-50 rounded-xl border border-border bg-white p-1.5 text-left shadow-md"
          >
            <div className="px-2.5 pb-1.5 pt-1">
              <p className="text-[13px] font-semibold text-slate-900">Isi seluruh kolom «{label}»</p>
              <p className="text-[12px] text-muted">Menimpa isian yang sudah ada di kolom ini.</p>
            </div>
            {DPL_LEVEL_LABEL.map((lab, i) => (
              <button
                key={lab}
                type="button"
                role="menuitem"
                onClick={() => pilih((i + 1) as LevelDpl)}
                className="flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left text-[14px] text-slate-800 transition hover:bg-slate-50 focus:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-muh-500/30"
              >
                <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md border text-[14px] font-semibold ${SWATCH[i + 1]}`}>
                  {i + 1}
                </span>
                <span className="leading-snug">{lab}</span>
              </button>
            ))}
            <div className="my-1 border-t border-border" />
            <button
              type="button"
              role="menuitem"
              onClick={() => pilih(null)}
              className="flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left text-[14px] text-slate-700 transition hover:bg-slate-50 focus:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-muh-500/30"
            >
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-border bg-white text-[14px] text-slate-500">
                —
              </span>
              <span className="leading-snug">Kosongkan kolom</span>
            </button>
          </div>,
          document.body,
        )}
    </>
  )
}
