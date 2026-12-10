import { useMemo, useState } from 'react'
import { daftarNamaSubdimensi } from '../../../lib/alurDplSd'
import {
  parseProyekImpor,
  templateProyek,
  type DimensiFile,
  type HasilImporProyek,
  type ProyekImporan,
} from '../../../lib/proyekStemTransfer'
import { unduhBlob } from '../../../lib/tpImport'
import type { Dpl } from '../../../types/kokurikuler'
import { Laci, Notice, btnGhost, btnGhostSm, btnPrimary, inputCls } from './ui'

/**
 * Laci impor proyek STEM dari berkas/JSON (template resmi atau hasil ekspor).
 * Tidak memuat alur «buat dengan AI»: pemanfaatan AI in-app hanya untuk akun pemilik
 * (lihat bolehGenerateAi) di formulir proyek, bukan di laci ini.
 */
export default function LaciProyekAi({
  buka,
  onTutup,
  dpl,
  toast,
  onTerapkan,
}: {
  buka: boolean
  onTutup: () => void
  /** Disimpan agar pemanggil (TabStem) tidak perlu mengubah tanda tangan props. */
  kelas?: string
  periodeLabel?: string
  dpl: Dpl[]
  toast: { show: (m: string, err?: boolean) => void }
  onTerapkan: (d: ProyekImporan) => void
}) {
  const [hasilTeks, setHasilTeks] = useState('')
  const [hasil, setHasil] = useState<HasilImporProyek | null>(null)

  const dimensi: DimensiFile[] = useMemo(
    () =>
      dpl
        .filter((d) => d.aktif)
        .map((d) => ({ nama: d.nama, subdimensi: daftarNamaSubdimensi(d.nama) }))
        .filter((d) => d.subdimensi.length > 0),
    [dpl],
  )

  function periksa(teksMasuk = hasilTeks) {
    setHasil(parseProyekImpor(teksMasuk, dpl))
  }

  async function bacaBerkas(f: File | undefined) {
    if (!f) return
    if (f.size > 1_000_000) {
      toast.show('Berkas terlalu besar untuk berkas proyek (maks. 1 MB).', true)
      return
    }
    const t = await f.text()
    setHasilTeks(t)
    periksa(t)
  }

  function unduhTemplate() {
    unduhBlob(new Blob([templateProyek(dimensi)], { type: 'application/json' }), 'template-proyek-stem.json')
  }

  const ringkas = hasil?.data
  return (
    <Laci buka={buka} onTutup={onTutup} judul="Impor proyek STEM">
      <div className="space-y-4">
        <p className="text-[14px] leading-relaxed text-slate-600">
          Impor proyek dari berkas JSON (template resmi atau hasil ekspor dari kelas lain). Hasil tidak langsung
          tersimpan: Anda meninjaunya dulu di formulir proyek, lalu tekan Simpan.
        </p>

        {dimensi.length < 2 && (
          <Notice tone="warn">
            Kelas ini baru punya {dimensi.length} dimensi aktif. Aktifkan minimal 2 dimensi di menu DPL agar impor
            dimensi/subdimensi dari berkas dapat dicocokkan dengan baik.
          </Notice>
        )}

        <section className="rounded-xl border border-border bg-white p-4 sm:p-5 space-y-3">
          <h3 className="text-[15px] font-semibold text-slate-900">Tempel JSON atau pilih berkas</h3>
          <textarea
            className={`${inputCls} font-mono text-[12px] leading-relaxed`}
            rows={10}
            value={hasilTeks}
            onChange={(e) => {
              setHasilTeks(e.target.value)
              setHasil(null)
            }}
            placeholder='Tempel JSON di sini, mis. {"format":"sdm01-proyek-stem", …}'
          />
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className={btnPrimary} disabled={!hasilTeks.trim()} onClick={() => periksa()}>
              Periksa hasil
            </button>
            <label className={`${btnGhost} cursor-pointer`}>
              Pilih berkas .json
              <input
                type="file"
                accept=".json,.txt,application/json,text/plain"
                className="sr-only"
                onChange={(e) => {
                  void bacaBerkas(e.target.files?.[0])
                  e.target.value = ''
                }}
              />
            </label>
            <button type="button" className={btnGhostSm} onClick={unduhTemplate}>
              Unduh template (.json)
            </button>
          </div>
          <p className="text-[13px] leading-relaxed text-muted">
            Unduh template untuk melihat struktur yang diharapkan, isi manual, atau gunakan sebagai acuan format.
            Berkas hasil «Ekspor proyek» dari kartu proyek juga dapat diimpor di sini.
          </p>

          {hasil && hasil.galat.length > 0 && (
            <Notice tone="error">
              <p className="font-semibold">Belum bisa diimpor:</p>
              <ul className="mt-1 list-disc space-y-0.5 pl-5">
                {hasil.galat.map((g) => (
                  <li key={g}>{g}</li>
                ))}
              </ul>
            </Notice>
          )}
          {hasil && hasil.peringatan.length > 0 && (
            <Notice tone="warn">
              <p className="font-semibold">Perlu diperiksa ({hasil.peringatan.length}):</p>
              <ul className="mt-1 list-disc space-y-0.5 pl-5">
                {hasil.peringatan.map((g, i) => (
                  <li key={i}>{g}</li>
                ))}
              </ul>
            </Notice>
          )}
          {ringkas && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-4 text-[14px] leading-relaxed text-slate-800">
              <p className="text-[15px] font-semibold text-slate-900">{ringkas.judul}</p>
              <p className="mt-1">
                {ringkas.dplId.length} dimensi · {Object.values(ringkas.subdimensi).reduce((a, s) => a + s.length, 0)}{' '}
                subdimensi · {ringkas.rubrik.length} aspek rubrik · {ringkas.langkah.length} langkah ·{' '}
                {ringkas.jumlahPertemuan} pertemuan
              </p>
              <button
                type="button"
                className={`${btnPrimary} mt-3`}
                onClick={() => {
                  onTerapkan(ringkas)
                }}
              >
                Buka di formulir proyek →
              </button>
              <p className="mt-2 text-[13px] text-slate-600">Proyek belum tersimpan; Anda dapat menyunting semua isian lebih dulu.</p>
            </div>
          )}
        </section>
      </div>
    </Laci>
  )
}
