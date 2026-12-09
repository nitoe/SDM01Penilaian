import { useCallback, useEffect, useState } from 'react'
import { daftarNamaSubdimensi, getAlurDimensi, levelDeskripsiDariAlur, levelDeskripsiKosong } from '../../../lib/alurDplSd'
import { getDplByKelas, hapusDpl, pastikanDplBaku, simpanDpl, isiDeskripsiDplDariAlur } from '../../../lib/kokurikuler'
import { type Dpl, DPL_LEVEL_LABEL } from '../../../types/kokurikuler'
import { Bantuan, BilahAksi, Notice, Spinner, btnGhost, btnGhostSm, btnPrimarySm, btnDangerGhostSm, inputCls } from './ui'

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
      <BilahAksi>
        <p className="text-[14px] text-slate-700">
          {dpl === null ? (
            'Memuat…'
          ) : (
            <>
              <b className="tabular-nums">{aktif}</b> aktif dari {total} dimensi · Kelas {kelas}
            </>
          )}
        </p>
        {bisaTulis && dpl && dpl.length > 0 && (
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
        )}
      </BilahAksi>

      <Bantuan>
        <p>
          DPL yang diamati lewat proyek STEM. Aktifkan dimensi yang dipakai kelas ini. Subdimensi yang diamati dipilih
          pada tiap proyek STEM, dan deskripsi capaian di rapor dirangkai dari subdimensi itu.
        </p>
        <p>Sumber alur: Kepka BSKAP jenjang SD/MI (058/H/KR/2025).</p>
      </Bantuan>

      {galat && <Notice tone="error">{galat}</Notice>}
      {dpl === null && <Spinner />}
      {dpl && (
        <div className="rounded-2xl border border-border/80 bg-white p-4 shadow-sm sm:p-5">
          <PanelDpl dpl={dpl} bisaTulis={bisaTulis} onRefresh={muatLalu} toast={toast} />
        </div>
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
  const [openId, setOpenId] = useState<string | null>(null)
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

  return (
    <ul className="space-y-2">
      {dpl.map((d) => (
        <li key={d.id} className="rounded-xl border border-border bg-white">
          <button
            type="button"
            className="flex w-full items-center justify-between gap-2 px-4 py-3 text-left"
            onClick={() => setOpenId(openId === d.id ? null : d.id)}
          >
            <span className="min-w-0">
              <span className="block text-[15px] font-medium text-slate-900">{d.nama}</span>
              <span className="mt-0.5 block text-[13px] text-slate-500">
                {daftarNamaSubdimensi(d.nama).length} subdimensi dalam alur
              </span>
            </span>
            <span
              className={`shrink-0 rounded-full px-2 py-0.5 text-[12px] font-bold ${
                d.aktif ? 'bg-emerald-50 text-emerald-800' : 'bg-slate-100 text-slate-500'
              }`}
            >
              {d.aktif ? 'Aktif' : 'Nonaktif'}
            </span>
          </button>
          {openId === d.id && (
            <DplEditor
              d={d}
              bisaTulis={bisaTulis}
              sibuk={sibuk}
              onSimpan={simpanSatu}
              onHapus={hapusSatu}
            />
          )}
        </li>
      ))}
      {!bisaTulis && (
        <li className="text-[14px] text-muted">Mode pantauan — hanya wali kelas yang mengubah DPL.</li>
      )}
    </ul>
  )
}

function DplEditor({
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
  const [aktif, setAktif] = useState(d.aktif)
  const [levels, setLevels] = useState<[string, string, string, string]>([...d.levelDeskripsi])

  useEffect(() => {
    setNama(d.nama)
    setAktif(d.aktif)
    setLevels([...d.levelDeskripsi])
  }, [d])

  const kosong = levelDeskripsiKosong(levels)

  return (
    <div className="space-y-3 border-t border-border px-3 py-3">
      <label className="block text-[13px] font-medium text-slate-600">
        Nama dimensi
        <input
          className={`${inputCls} mt-1`}
          value={nama}
          disabled={!bisaTulis}
          onChange={(e) => setNama(e.target.value)}
        />
      </label>
      <label className="flex items-center gap-2 text-[14px] font-medium text-slate-700">
        <input
          type="checkbox"
          checked={aktif}
          disabled={!bisaTulis}
          onChange={(e) => setAktif(e.target.checked)}
        />
        Aktif — muncul sebagai pilihan di Proyek STEM
      </label>

      {alur && (
        <details className="rounded-lg border border-border/80 bg-white px-3 py-2" open>
          <summary className="cursor-pointer text-[14px] font-medium text-slate-700">
            Alur kompetensi — {alur.judulResmi}
          </summary>
          <p className="mt-1.5 text-[14px] leading-relaxed text-slate-500">
            Subdimensi yang diamati dipilih pada tiap proyek STEM, bukan di sini.
          </p>
          <div className="mt-2 max-h-64 space-y-3 overflow-y-auto text-[14px] leading-relaxed text-slate-600">
            {alur.subdimensi.map((s) => (
              <div key={s.nama}>
                <p className="font-semibold text-slate-800">{s.nama}</p>
                <p>
                  <span className="text-slate-500">Berkembang:</span> {s.berkembang}
                </p>
                <p>
                  <span className="text-slate-500">Cakap:</span> {s.cakap}
                </p>
                <p>
                  <span className="text-slate-500">Mahir:</span> {s.mahir}
                </p>
              </div>
            ))}
          </div>
        </details>
      )}

      <p className="text-[14px] leading-relaxed text-slate-500">
        Deskripsi level di bawah hanya referensi kelas. Deskripsi capaian di rapor dirangkai dari alur
        menurut subdimensi yang dipilih pada proyek, bukan dari isian ini.
      </p>
      {DPL_LEVEL_LABEL.map((label, i) => (
        <label key={label} className="block text-[13px] font-medium text-slate-600">
          {label}
          <textarea
            className={`${inputCls} mt-1 min-h-[44px]`}
            value={levels[i]}
            disabled={!bisaTulis}
            onChange={(e) => {
              const next = [...levels] as [string, string, string, string]
              next[i] = e.target.value
              setLevels(next)
            }}
            placeholder="Kalimat deskripsi capaian untuk level ini…"
          />
        </label>
      ))}

      {bisaTulis && (
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className={btnPrimarySm}
            disabled={sibuk}
            onClick={() => void onSimpan(d, nama, aktif, levels, d.subdimensiTarget)}
          >
            Simpan
          </button>
          {alur && (
            <button
              type="button"
              className={btnGhostSm}
              disabled={sibuk}
              onClick={() => {
                const isi = levelDeskripsiDariAlur(nama || d.nama, d.tingkatan, null)
                if (!isi) return
                if (!kosong && !confirm('Timpa deskripsi level dengan alur resmi?')) return
                setLevels(isi)
              }}
            >
              {kosong ? 'Isi deskripsi dari alur' : 'Timpa deskripsi dari alur'}
            </button>
          )}
          <button
            type="button"
            className={btnDangerGhostSm}
            disabled={sibuk}
            onClick={() => void onHapus(d.id)}
          >
            Hapus
          </button>
        </div>
      )}
    </div>
  )
}