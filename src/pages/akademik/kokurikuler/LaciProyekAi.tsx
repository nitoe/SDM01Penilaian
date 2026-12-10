import { useMemo, useRef, useState } from 'react'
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
import { Laci, Notice, btnGhost, btnPrimary, btnPrimarySm } from './ui'

/**
 * Laci impor proyek STEM dari berkas .json (hasil ekspor atau berkas siap impor).
 * Hanya unggah berkas — tanpa tempel kode JSON. AI in-app tetap hanya di formulir
 * lewat bolehGenerateAi (akun pemilik), bukan di laci ini.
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
  /** Dipertahankan agar pemanggil (TabStem) tidak perlu mengubah tanda tangan props. */
  kelas?: string
  periodeLabel?: string
  dpl: Dpl[]
  toast: { show: (m: string, err?: boolean) => void }
  onTerapkan: (d: ProyekImporan) => void
}) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [namaBerkas, setNamaBerkas] = useState('')
  const [hasil, setHasil] = useState<HasilImporProyek | null>(null)
  const [sibukBaca, setSibukBaca] = useState(false)

  const dimensi: DimensiFile[] = useMemo(
    () =>
      dpl
        .filter((d) => d.aktif)
        .map((d) => ({ nama: d.nama, subdimensi: daftarNamaSubdimensi(d.nama) }))
        .filter((d) => d.subdimensi.length > 0),
    [dpl],
  )

  async function bacaBerkas(f: File | undefined) {
    if (!f) return
    if (f.size > 1_000_000) {
      toast.show('Berkas terlalu besar untuk berkas proyek (maks. 1 MB).', true)
      return
    }
    setSibukBaca(true)
    setNamaBerkas(f.name)
    setHasil(null)
    try {
      const t = await f.text()
      setHasil(parseProyekImpor(t, dpl))
    } catch {
      setHasil({ data: null, galat: ['Gagal membaca berkas.'], peringatan: [] })
    } finally {
      setSibukBaca(false)
    }
  }

  function unduhTemplate() {
    unduhBlob(new Blob([templateProyek(dimensi)], { type: 'application/json' }), 'template-proyek-stem.json')
  }

  function resetPilih() {
    setNamaBerkas('')
    setHasil(null)
    if (inputRef.current) inputRef.current.value = ''
  }

  const ringkas = hasil?.data
  return (
    <Laci buka={buka} onTutup={onTutup} judul="Impor proyek STEM">
      <div className="space-y-4">
        <p className="text-[14px] leading-relaxed text-slate-600">
          Pilih berkas <span className="font-medium text-slate-800">.json</span> hasil ekspor proyek atau berkas siap
          impor. Hasil tidak langsung tersimpan: Anda meninjaunya dulu di formulir proyek, lalu tekan Simpan.
        </p>

        {dimensi.length < 2 && (
          <Notice tone="warn">
            Kelas ini baru punya {dimensi.length} dimensi aktif. Aktifkan minimal 2 dimensi di menu DPL agar dimensi
            dari berkas dapat dicocokkan dengan baik.
          </Notice>
        )}

        <section className="rounded-xl border border-border bg-white p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <label className={`${btnPrimary} cursor-pointer ${sibukBaca ? 'pointer-events-none opacity-60' : ''}`}>
              {sibukBaca ? 'Membaca berkas…' : 'Pilih berkas .json'}
              <input
                ref={inputRef}
                type="file"
                accept=".json,application/json,text/plain,.txt"
                className="sr-only"
                disabled={sibukBaca}
                onChange={(e) => {
                  void bacaBerkas(e.target.files?.[0])
                }}
              />
            </label>
            <button type="button" className={btnGhost} onClick={unduhTemplate}>
              Unduh template (.json)
            </button>
          </div>

          {namaBerkas && (
            <p className="text-[13px] text-slate-700">
              Berkas: <span className="font-medium">{namaBerkas}</span>
              {' · '}
              <button type="button" className="text-muh-700 underline-offset-2 hover:underline" onClick={resetPilih}>
                Pilih ulang
              </button>
            </p>
          )}

          {!namaBerkas && (
            <p className="text-[13px] leading-relaxed text-muted">
              Unduh template hanya sebagai acuan format. Berkas hasil «Ekspor proyek» dari kartu proyek juga dapat
              diimpor di sini.
            </p>
          )}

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
                className={`${btnPrimarySm} mt-3`}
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
