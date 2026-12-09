import { useCallback, useEffect, useState } from 'react'
import { daftarNamaSubdimensi, getAlurDimensi, levelDeskripsiDariAlur, levelDeskripsiKosong } from '../../../lib/alurDplSd'
import { getDplByKelas, hapusDpl, pastikanDplBaku, simpanDpl, isiDeskripsiDplDariAlur } from '../../../lib/kokurikuler'
import { type Dpl, DPL_LEVEL_LABEL } from '../../../types/kokurikuler'
import { Bantuan, Notice, Spinner, btnGhost, btnGhostSm, btnPrimarySm, btnDangerGhostSm, inputCls, selectCls } from './ui'

const KUNCI_PENJELASAN_DPL_TUTUP = 'sdm01-dpl-penjelasan-tutup'

export default function TabDpl({
  kelas,
  bisaTulis,
  toast,
  onBerubah,
}: {
  kelas: string
  bisaTulis: boolean
  toast: { show: (m: string, err?: boolean) => void }
  /** Dipanggil setelah DPL berubah, agar ringkasan di menu samping diperbarui. */
  onBerubah?: () => void
}) {
  const [dpl, setDpl] = useState<Dpl[] | null>(null)
  const [galat, setGalat] = useState('')

  const muat = useCallback(async () => {
    setGalat('')
    try {
      const d = await pastikanDplBaku(kelas).catch(() => getDplByKelas(kelas))
      setDpl(d)
    } catch (e) {
      console.error(e)
      setGalat('Gagal memuat DPL. Pastikan firestore.rules (koleksi dpl) sudah di-deploy.')
      setDpl([])
    }
  }, [kelas])

  useEffect(() => {
    void muat()
  }, [muat])

  /** Muat ulang setelah perubahan, lalu kabari menu samping. */
  const muatLalu = useCallback(async () => {
    await muat()
    onBerubah?.()
  }, [muat, onBerubah])

  const aktif = (dpl || []).filter((d) => d.aktif).length
  const total = (dpl || []).length

  const [sibukAlur, setSibukAlur] = useState(false)

  // Penjelasan awal terbuka sampai guru menutupnya; pilihan diingat di peramban (gagal = diam).
  const [penjelasanBuka, setPenjelasanBuka] = useState(() => {
    try {
      return localStorage.getItem(KUNCI_PENJELASAN_DPL_TUTUP) !== '1'
    } catch {
      return true
    }
  })
  const ubahPenjelasan = useCallback((buka: boolean) => {
    setPenjelasanBuka(buka)
    try {
      localStorage.setItem(KUNCI_PENJELASAN_DPL_TUTUP, buka ? '0' : '1')
    } catch {
      /* penyimpanan peramban tidak tersedia */
    }
  }, [])

  async function isiDariAlur(paksa: boolean) {
    if (!bisaTulis) return
    if (
      paksa &&
      !confirm('Timpa semua deskripsi level dengan alur resmi BSKAP (SD/MI)? Isian manual akan hilang.')
    ) {
      return
    }
    setSibukAlur(true)
    try {
      const n = await isiDeskripsiDplDariAlur(kelas, { paksa })
      toast.show(
        n > 0 ? `Deskripsi ${n} dimensi diisi dari alur resmi.` : 'Semua deskripsi sudah terisi.',
      )
      await muatLalu()
    } catch {
      toast.show('Gagal mengisi dari alur.', true)
    } finally {
      setSibukAlur(false)
    }
  }

  return (
    <div className="space-y-4">
      <Bantuan judul="Apa itu DPL dan alur kompetensi?" buka={penjelasanBuka} onUbah={ubahPenjelasan}>
        <p>
          Dimensi Profil Lulusan (DPL) adalah ciri-ciri lulusan yang dikembangkan lewat kegiatan kokurikuler. Untuk
          setiap dimensi, BSKAP menyediakan <b>alur kompetensi</b>: beberapa subdimensi, masing-masing dengan tiga
          tahap capaian (Berkembang, Cakap, Mahir).
        </p>
        <p>Yang perlu Anda lakukan:</p>
        <ol className="list-decimal space-y-1 pl-5">
          <li>Di halaman ini, aktifkan dimensi yang dipakai kelas Anda. Hanya dimensi aktif yang tampil di Proyek STEM.</li>
          <li>Di Proyek STEM, pilih subdimensi yang ingin dikembangkan pada proyek itu (pilih 2 sampai 4 dimensi).</li>
          <li>
            Isi nilai proyek. Level DPL dan kalimat capaian di rapor dirangkai otomatis dari alur, jadi tidak perlu
            menulis deskripsi level sendiri.
          </li>
        </ol>
        <p className="text-muted">Sumber alur: Kepka BSKAP jenjang SD/MI (058/H/KR/2025).</p>
      </Bantuan>

      {galat && <Notice tone="error">{galat}</Notice>}
      {dpl === null && <Spinner />}
      {dpl && (
        <>
          <p className="text-[14px] text-slate-700">
            <b className="tabular-nums">{aktif}</b> aktif dari {total} dimensi · Kelas {kelas}
          </p>
          <PanelDpl dpl={dpl} bisaTulis={bisaTulis} onRefresh={muatLalu} toast={toast} />

          {bisaTulis && dpl.length > 0 && (
            <details className="rounded-xl border border-border bg-white px-4 py-3">
              <summary className="cursor-pointer text-[14px] font-medium text-slate-800">
                Pengaturan lanjutan untuk semua dimensi
              </summary>
              <div className="mt-3 space-y-2">
                <p className="text-[13px] leading-relaxed text-slate-600">
                  Deskripsi level tiap dimensi terisi otomatis dari alur. Tombol ini hanya diperlukan bila ada dimensi
                  yang deskripsi levelnya kosong atau ingin dikembalikan ke alur resmi.
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    className={btnGhost}
                    disabled={sibukAlur}
                    onClick={() => void isiDariAlur(false)}
                  >
                    Isi yang kosong dari alur
                  </button>
                  <button
                    type="button"
                    className={btnGhostSm}
                    disabled={sibukAlur}
                    onClick={() => void isiDariAlur(true)}
                  >
                    Timpa semua dari alur
                  </button>
                </div>
              </div>
            </details>
          )}
        </>
      )}
    </div>
  )
}

function PanelDpl({
  dpl,
  bisaTulis,
  onRefresh,
  toast,
}: {
  dpl: Dpl[]
  bisaTulis: boolean
  onRefresh: () => Promise<void>
  toast: { show: (m: string, err?: boolean) => void }
}) {
  const [aktifId, setAktifId] = useState('')
  const [sibuk, setSibuk] = useState(false)

  async function simpanSatu(
    d: Dpl,
    nama: string,
    aktif: boolean,
    levelDeskripsi: [string, string, string, string],
    subdimensiTarget: string[],
  ) {
    if (!nama.trim()) {
      toast.show('Nama dimensi wajib diisi.', true)
      return
    }
    setSibuk(true)
    try {
      await simpanDpl({
        id: d.id,
        kelas: d.kelas,
        nama,
        urutan: d.urutan,
        aktif,
        levelDeskripsi,
        subdimensiTarget,
      })
      toast.show('DPL tersimpan.')
      await onRefresh()
    } catch {
      toast.show('Gagal menyimpan DPL.', true)
    } finally {
      setSibuk(false)
    }
  }

  async function hapusSatu(id: string) {
    if (!confirm('Hapus DPL ini? Referensi di proyek yang sudah memakai akan tampil sebagai tidak ditemukan.'))
      return
    setSibuk(true)
    try {
      await hapusDpl(id)
      toast.show('DPL dihapus.')
      await onRefresh()
    } catch {
      toast.show('Gagal menghapus.', true)
    } finally {
      setSibuk(false)
    }
  }

  if (dpl.length === 0) return <p className="text-[14px] text-muted">Belum ada dimensi untuk kelas ini.</p>

  const d = dpl.find((x) => x.id === aktifId) ?? dpl[0]

  return (
    <div className="space-y-3">
      {/* Pilih dimensi: deretan chip di layar lebar, dropdown di layar sempit */}
      <div className="lg:hidden">
        <select
          className={`${selectCls} w-full`}
          value={d.id}
          aria-label="Pilih dimensi"
          onChange={(e) => setAktifId(e.target.value)}
        >
          {dpl.map((x) => (
            <option key={x.id} value={x.id}>
              {x.nama} · {x.aktif ? 'Aktif' : 'Nonaktif'}
            </option>
          ))}
        </select>
      </div>
      <nav aria-label="Daftar dimensi" className="hidden flex-wrap gap-2 lg:flex">
        {dpl.map((x) => {
          const dipilih = x.id === d.id
          return (
            <button
              key={x.id}
              type="button"
              onClick={() => setAktifId(x.id)}
              aria-current={dipilih ? 'true' : undefined}
              className={`flex items-center gap-2 rounded-full border px-3.5 py-2 text-[14px] transition ${
                dipilih
                  ? 'border-muh-300 bg-muh-50 font-semibold text-muh-800'
                  : 'border-border bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <span
                className={`h-2.5 w-2.5 shrink-0 rounded-full ${x.aktif ? 'bg-emerald-500' : 'bg-slate-300'}`}
                aria-hidden="true"
              />
              {x.nama}
              <span className="sr-only">{x.aktif ? 'Aktif' : 'Nonaktif'}</span>
            </button>
          )
        })}
      </nav>

      <DplDetail d={d} bisaTulis={bisaTulis} sibuk={sibuk} onSimpan={simpanSatu} onHapus={hapusSatu} />
      {!bisaTulis && <p className="text-[14px] text-muted">Mode pantauan — hanya wali kelas yang mengubah DPL.</p>}
    </div>
  )
}

/** Deskripsi level tersimpan sebagai kalimat yang digabung « · »; tampilkan sebagai butir. */
const butirLevel = (teks: string) =>
  teks
    .split(' · ')
    .map((x) => x.trim())
    .filter(Boolean)

function DplDetail({
  d,
  bisaTulis,
  sibuk,
  onSimpan,
  onHapus,
}: {
  d: Dpl
  bisaTulis: boolean
  sibuk: boolean
  onSimpan: (
    d: Dpl,
    nama: string,
    aktif: boolean,
    levelDeskripsi: [string, string, string, string],
    subdimensiTarget: string[],
  ) => Promise<void>
  onHapus: (id: string) => Promise<void>
}) {
  const alur = getAlurDimensi(d.nama)
  const [nama, setNama] = useState(d.nama)
  const [levels, setLevels] = useState<[string, string, string, string]>([...d.levelDeskripsi])

  useEffect(() => {
    setNama(d.nama)
    setLevels([...d.levelDeskripsi])
  }, [d])

  const kosong = levelDeskripsiKosong(d.levelDeskripsi)

  return (
    <section className="card-soft min-w-0 space-y-5 p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-[18px] font-semibold tracking-tight text-slate-900">{d.nama}</h3>
          <p className="mt-0.5 text-[14px] text-slate-600">
            {daftarNamaSubdimensi(d.nama).length} subdimensi dalam alur resmi
          </p>
        </div>
        <div className="flex items-center gap-3">
          <span className="max-w-[16rem] text-right text-[13px] leading-snug text-slate-600">
            {d.aktif ? 'Dipakai di kelas ini' : 'Tidak dipakai di kelas ini'}
            <span className="block text-muted">Hanya dimensi aktif yang bisa dipakai di Proyek STEM</span>
          </span>
          <button
            type="button"
            role="switch"
            aria-checked={d.aktif}
            aria-label={`Aktifkan dimensi ${d.nama}`}
            disabled={!bisaTulis || sibuk}
            onClick={() => void onSimpan(d, d.nama, !d.aktif, d.levelDeskripsi, d.subdimensiTarget)}
            className={`relative h-7 w-12 shrink-0 rounded-full transition disabled:opacity-60 ${
              d.aktif ? 'bg-emerald-500' : 'bg-slate-300'
            }`}
          >
            <span
              className={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-all ${
                d.aktif ? 'left-[22px]' : 'left-0.5'
              }`}
            />
          </button>
        </div>
      </div>

      {alur ? (
        <div>
          <h4 className="text-[15px] font-semibold text-slate-900">Alur kompetensi: {alur.judulResmi}</h4>
          <p className="mt-1 text-[14px] leading-relaxed text-slate-600">
            Tiga tahap capaian untuk setiap subdimensi. Subdimensi yang ingin dikembangkan dipilih saat merancang Proyek STEM,
            bukan di sini.
          </p>
          <div className="mt-3 hidden overflow-x-auto rounded-xl border border-border md:block">
            <table className="w-full min-w-[40rem] border-collapse text-left text-[14px] leading-relaxed">
              <thead>
                <tr className="bg-slate-50 text-[13px] text-slate-600">
                  <th className="w-[17%] px-3 py-2 font-semibold">Subdimensi</th>
                  <th className="w-[27.6%] px-3 py-2 font-semibold">Berkembang</th>
                  <th className="w-[27.6%] px-3 py-2 font-semibold">Cakap</th>
                  <th className="w-[27.6%] px-3 py-2 font-semibold">Mahir</th>
                </tr>
              </thead>
              <tbody>
                {alur.subdimensi.map((s) => (
                  <tr key={s.nama} className="border-t border-border align-top">
                    <th scope="row" className="px-3 py-3 font-semibold text-slate-900">
                      {s.nama}
                    </th>
                    <td className="px-3 py-3 text-slate-700">{s.berkembang}</td>
                    <td className="px-3 py-3 text-slate-700">{s.cakap}</td>
                    <td className="px-3 py-3 text-slate-700">{s.mahir}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="mt-3 space-y-3 md:hidden">
            {alur.subdimensi.map((s) => (
              <div key={s.nama} className="rounded-xl border border-border p-3 text-[14px] leading-relaxed">
                <p className="font-semibold text-slate-900">{s.nama}</p>
                <p className="mt-1.5">
                  <span className="font-medium text-slate-500">Berkembang:</span> {s.berkembang}
                </p>
                <p className="mt-1.5">
                  <span className="font-medium text-slate-500">Cakap:</span> {s.cakap}
                </p>
                <p className="mt-1.5">
                  <span className="font-medium text-slate-500">Mahir:</span> {s.mahir}
                </p>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <Notice tone="warn">
          Nama «{d.nama}» tidak ada dalam alur resmi BSKAP, sehingga tidak ada tabel alur. Deskripsi level di
          Pengaturan lanjutan menjadi satu-satunya acuan untuk dimensi ini.
        </Notice>
      )}

      <details className="rounded-xl border border-border bg-slate-50/60 px-4 py-3">
        <summary className="cursor-pointer text-[14px] font-medium text-slate-800">Pengaturan lanjutan</summary>
        <div className="mt-3 space-y-5">
          <p className="text-[13px] leading-relaxed text-slate-600">
            Tidak perlu dibuka untuk penggunaan biasa. Deskripsi capaian di rapor dirangkai dari alur sesuai subdimensi
            proyek, bukan dari deskripsi level di bawah.
          </p>

          <div className="space-y-3">
            <p className="text-[14px] font-semibold text-slate-800">Deskripsi per level (acuan kelas)</p>
            {DPL_LEVEL_LABEL.map((label, i) => (
              <div key={label}>
                <p className="text-[13px] font-medium text-slate-600">
                  Level {i + 1} · {label}
                </p>
                {alur ? (
                  butirLevel(d.levelDeskripsi[i]).length > 0 ? (
                    <ul className="mt-1 list-disc space-y-1 pl-5 text-[14px] leading-relaxed text-slate-700">
                      {butirLevel(d.levelDeskripsi[i]).map((b, k) => (
                        <li key={k}>{b}</li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-1 text-[14px] text-muted">Belum terisi.</p>
                  )
                ) : (
                  <textarea
                    className={`${inputCls} mt-1`}
                    rows={Math.min(10, Math.max(3, Math.ceil(levels[i].length / 80)))}
                    value={levels[i]}
                    disabled={!bisaTulis}
                    onChange={(e) => {
                      const next = [...levels] as [string, string, string, string]
                      next[i] = e.target.value
                      setLevels(next)
                    }}
                    placeholder="Kalimat deskripsi capaian untuk level ini…"
                  />
                )}
              </div>
            ))}
            {bisaTulis && (
              <div className="flex flex-wrap gap-2">
                {alur ? (
                  <button
                    type="button"
                    className={btnGhostSm}
                    disabled={sibuk}
                    onClick={() => {
                      const isi = levelDeskripsiDariAlur(d.nama, d.tingkatan, null)
                      if (!isi) return
                      if (!kosong && !confirm('Timpa deskripsi level dengan alur resmi?')) return
                      void onSimpan(d, d.nama, d.aktif, isi, d.subdimensiTarget)
                    }}
                  >
                    {kosong ? 'Isi deskripsi dari alur' : 'Isi ulang dari alur'}
                  </button>
                ) : (
                  <button
                    type="button"
                    className={btnPrimarySm}
                    disabled={sibuk}
                    onClick={() => void onSimpan(d, d.nama, d.aktif, levels, d.subdimensiTarget)}
                  >
                    Simpan deskripsi level
                  </button>
                )}
              </div>
            )}
          </div>

          {bisaTulis && (
            <div className="space-y-2 border-t border-border pt-4">
              <label className="block text-[13px] font-medium text-slate-600">
                Nama dimensi
                <input className={`${inputCls} mt-1`} value={nama} onChange={(e) => setNama(e.target.value)} />
              </label>
              {alur && (
                <p className="text-[13px] text-muted">Mengganti nama dapat memutus kaitan ke alur resmi.</p>
              )}
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className={btnGhostSm}
                  disabled={sibuk || !nama.trim() || nama === d.nama}
                  onClick={() => void onSimpan(d, nama, d.aktif, d.levelDeskripsi, d.subdimensiTarget)}
                >
                  Simpan nama
                </button>
                <button
                  type="button"
                  className={btnDangerGhostSm}
                  disabled={sibuk}
                  onClick={() => void onHapus(d.id)}
                >
                  Hapus dimensi
                </button>
              </div>
            </div>
          )}
        </div>
      </details>
    </section>
  )
}
