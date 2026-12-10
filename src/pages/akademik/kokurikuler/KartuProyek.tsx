import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { daftarNamaSubdimensi } from '../../../lib/alurDplSd'
import { subdimensiProyekUntukDpl } from '../../../lib/kokurikuler'
import type { Dpl, ProyekStem } from '../../../types/kokurikuler'
import { btnPrimary } from './ui'

/** Ringkasan penilaian satu proyek: berapa siswa yang semua aspeknya sudah bernilai. */
export interface ProgresProyek {
  total: number
  lengkap: number
  sebagian: number
}

const BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']

function urai(iso: string): { t: number; b: number; y: number } | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso)
  if (!m) return null
  const b = Number(m[2]) - 1
  if (b < 0 || b > 11) return null
  return { y: Number(m[1]), b, t: Number(m[3]) }
}

/** «2–6 Nov 2026», «28 Okt – 3 Nov 2026»; bila format tidak dikenali, tampilkan apa adanya. */
export function rentangTanggal(mulai?: string, selesai?: string): string {
  if (!mulai) return ''
  const a = urai(mulai)
  const z = selesai ? urai(selesai) : null
  if (!a) return selesai ? `${mulai} – ${selesai}` : mulai
  if (!z) return selesai ? `${mulai} – ${selesai}` : `${a.t} ${BULAN[a.b]} ${a.y}`
  if (a.y === z.y && a.b === z.b) return a.t === z.t ? `${a.t} ${BULAN[a.b]} ${a.y}` : `${a.t}–${z.t} ${BULAN[a.b]} ${a.y}`
  if (a.y === z.y) return `${a.t} ${BULAN[a.b]} – ${z.t} ${BULAN[z.b]} ${a.y}`
  return `${a.t} ${BULAN[a.b]} ${a.y} – ${z.t} ${BULAN[z.b]} ${z.y}`
}

/** Status dan teks tombol utama menurut progres penilaian. */
function statusPenilaian(prog: ProgresProyek | null | undefined, nAspek: number) {
  if (nAspek === 0) {
    return { label: 'Rubrik belum disusun', warna: 'bg-slate-100 text-slate-700', aksi: 'Isi nilai' }
  }
  if (!prog || prog.total === 0) return { label: '', warna: '', aksi: 'Isi nilai' }
  if (prog.lengkap >= prog.total) {
    return { label: 'Selesai dinilai', warna: 'bg-emerald-100 text-emerald-800', aksi: 'Lihat nilai' }
  }
  if (prog.lengkap === 0 && prog.sebagian === 0) {
    return { label: 'Belum dinilai', warna: 'bg-slate-100 text-slate-700', aksi: 'Mulai menilai' }
  }
  return { label: 'Sedang dinilai', warna: 'bg-amber-100 text-amber-800', aksi: 'Lanjutkan menilai' }
}

/** Menu «⋯» berisi aksi yang jarang dipakai (Edit, Hapus), agar tidak berdampingan dengan aksi utama. */
function MenuAksi({
  judul,
  bisaTulis,
  onEdit,
  onEkspor,
  onHapus,
  sibuk,
}: {
  judul: string
  bisaTulis: boolean
  onEdit: () => void
  onEkspor: () => void
  onHapus: () => void
  sibuk: boolean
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
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={buka}
        aria-label={`Aksi untuk proyek ${judul}`}
        onClick={() => setBuka((v) => !v)}
        className="flex h-9 w-9 items-center justify-center rounded-lg text-[20px] leading-none text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
      >
        <span aria-hidden="true">⋯</span>
      </button>
      {buka && (
        <div
          role="menu"
          className="absolute right-0 top-full z-20 mt-1 w-44 overflow-hidden rounded-xl border border-border bg-white py-1 shadow-lg"
        >
          {bisaTulis && (
            <button
              type="button"
              role="menuitem"
              className="block w-full px-4 py-2.5 text-left text-[14px] text-slate-700 hover:bg-slate-50"
              onClick={() => {
                setBuka(false)
                onEdit()
              }}
            >
              Edit proyek
            </button>
          )}
          <button
            type="button"
            role="menuitem"
            className="block w-full px-4 py-2.5 text-left text-[14px] text-slate-700 hover:bg-slate-50"
            onClick={() => {
              setBuka(false)
              onEkspor()
            }}
          >
            Ekspor proyek (.json)
          </button>
          {bisaTulis && (
            <button
              type="button"
              role="menuitem"
              disabled={sibuk}
              className="block w-full px-4 py-2.5 text-left text-[14px] text-red-700 hover:bg-red-50 disabled:opacity-60"
              onClick={() => {
                setBuka(false)
                onHapus()
              }}
            >
              Hapus proyek
            </button>
          )}
        </div>
      )}
    </div>
  )
}

export default function KartuProyek({
  p,
  dpl,
  kelas,
  progres,
  bisaTulis,
  sibuk,
  onEdit,
  onEkspor,
  onHapus,
}: {
  p: ProyekStem
  dpl: Dpl[]
  kelas: string
  /** `undefined` = belum dimuat; `null` = gagal dimuat (kartu tetap tampil tanpa progres). */
  progres: ProgresProyek | null | undefined
  bisaTulis: boolean
  sibuk: boolean
  onEdit: () => void
  onEkspor: () => void
  onHapus: () => void
}) {
  const nAspek = p.rubrik?.length ?? p.daftarNilai?.length ?? 0
  const nLangkah = p.scaffolding?.length ?? 0
  const tanggal = rentangTanggal(p.tanggalMulai, p.tanggalSelesai)
  const st = statusPenilaian(progres, nAspek)
  const tautanNilai = `/akademik/kokurikuler/proyek/${p.id}?kelas=${encodeURIComponent(kelas)}`
  const persenLengkap = progres && progres.total > 0 ? (progres.lengkap / progres.total) * 100 : 0
  const persenSebagian = progres && progres.total > 0 ? (progres.sebagian / progres.total) * 100 : 0

  return (
    <li className="rounded-2xl border border-border/80 bg-white shadow-sm transition-shadow hover:shadow-md">
      <div className="space-y-4 p-5 sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <Link to={tautanNilai} className="block text-[18px] font-semibold leading-snug text-slate-900 hover:text-muh-700">
              {p.judul}
            </Link>
            <p className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[14px] text-slate-600">
              {tanggal && <span>{tanggal}</span>}
              <span>{p.jumlahPertemuan || '—'} pertemuan</span>
              <span>{nAspek} aspek penilaian</span>
              {nLangkah > 0 && <span>{nLangkah} langkah</span>}
            </p>
            {st.label && (
              <span className={`mt-2.5 inline-block rounded-full px-3 py-1 text-[13px] font-medium sm:hidden ${st.warna}`}>
                {st.label}
              </span>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {st.label && (
              <span className={`hidden rounded-full px-3 py-1 text-[13px] font-medium sm:inline-block ${st.warna}`}>
                {st.label}
              </span>
            )}
            <MenuAksi judul={p.judul} bisaTulis={bisaTulis} onEdit={onEdit} onEkspor={onEkspor} onHapus={onHapus} sibuk={sibuk} />
          </div>
        </div>

        {p.deskripsi ? (
          <p className="line-clamp-2 text-[14px] leading-relaxed text-slate-600">{p.deskripsi}</p>
        ) : null}

        {p.dplId.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {p.dplId.map((id) => {
              const d = dpl.find((x) => x.id === id)
              if (!d) return null
              const sub = subdimensiProyekUntukDpl(p, d)
              const jumlah = sub.length > 0 ? sub.length : daftarNamaSubdimensi(d.nama).length
              return (
                <span
                  key={id}
                  title={sub.length > 0 ? sub.join(', ') : 'Seluruh subdimensi'}
                  className="rounded-full bg-muh-50 px-3 py-1 text-[13px] font-medium text-muh-800"
                >
                  {d.nama}
                  <span className="ml-1.5 font-normal text-muh-700">{jumlah} subdimensi</span>
                </span>
              )
            })}
          </div>
        )}

        <div className="flex flex-col gap-3 border-t border-border/70 pt-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0 flex-1">
            {progres && progres.total > 0 && nAspek > 0 ? (
              <>
                <div
                  className="flex h-2 w-full max-w-md overflow-hidden rounded-full bg-slate-100"
                  role="img"
                  aria-label={`${progres.lengkap} dari ${progres.total} siswa sudah lengkap dinilai`}
                >
                  <div className="h-full bg-emerald-500" style={{ width: `${persenLengkap}%` }} />
                  <div className="h-full bg-amber-300" style={{ width: `${persenSebagian}%` }} />
                </div>
                <p className="mt-1.5 text-[14px] text-slate-700">
                  <b className="tabular-nums">{progres.lengkap}</b> dari {progres.total} siswa lengkap
                  {progres.sebagian > 0 && (
                    <span className="text-slate-500"> · {progres.sebagian} baru terisi sebagian</span>
                  )}
                </p>
              </>
            ) : (
              <p className="text-[14px] text-slate-500">
                {nAspek === 0 ? 'Susun rubrik lewat Edit proyek sebelum menilai.' : progres === undefined ? 'Memuat progres…' : ''}
              </p>
            )}
          </div>
          <Link to={tautanNilai} className={`${btnPrimary} shrink-0 text-center`}>
            {st.aksi} <span aria-hidden="true">→</span>
          </Link>
        </div>
      </div>
    </li>
  )
}
