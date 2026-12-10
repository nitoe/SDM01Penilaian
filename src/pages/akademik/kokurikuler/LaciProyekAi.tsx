import { useMemo, useRef, useState } from 'react'
import { daftarNamaSubdimensi } from '../../../lib/alurDplSd'
import {
  MAKS_PERTEMUAN,
  buatPromptProyek,
  parseProyekImpor,
  templateProyek,
  type DimensiFile,
  type HasilImporProyek,
  type ProyekImporan,
} from '../../../lib/proyekStemTransfer'
import { unduhBlob } from '../../../lib/tpImport'
import type { Dpl } from '../../../types/kokurikuler'
import { Laci, Notice, btnGhost, btnGhostSm, btnPrimary, inputCls } from './ui'

const label = 'block text-[13px] font-medium text-slate-700'

function Langkah({ no, judul, children }: { no: number; judul: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border border-border bg-white p-4 sm:p-5">
      <h3 className="flex items-center gap-2.5 text-[15px] font-semibold text-slate-900">
        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-muh-600 text-[13px] font-semibold text-white">{no}</span>
        {judul}
      </h3>
      <div className="mt-3 space-y-3">{children}</div>
    </section>
  )
}

/**
 * Membuat proyek STEM dengan bantuan AI di luar aplikasi (ChatGPT, Gemini, Claude, dsb.):
 * guru mengisi konteks → aplikasi menyusun prompt yang memuat dimensi/subdimensi resmi kelas → hasil JSON dari AI
 * ditempel/diunggah → diperiksa → dibuka di formulir proyek untuk ditinjau sebelum disimpan.
 */
export default function LaciProyekAi({
  buka,
  onTutup,
  kelas,
  periodeLabel,
  dpl,
  toast,
  onTerapkan,
}: {
  buka: boolean
  onTutup: () => void
  kelas: string
  periodeLabel: string
  dpl: Dpl[]
  toast: { show: (m: string, err?: boolean) => void }
  onTerapkan: (d: ProyekImporan) => void
}) {
  const [ide, setIde] = useState('')
  const [jumlah, setJumlah] = useState('5')
  const [durasi, setDurasi] = useState('')
  const [produk, setProduk] = useState('')
  const [sarana, setSarana] = useState('')
  const [wajib, setWajib] = useState('')
  const [tMulai, setTMulai] = useState('')
  const [tSelesai, setTSelesai] = useState('')
  const [dimWajib, setDimWajib] = useState<string[]>([])
  const [hasilTeks, setHasilTeks] = useState('')
  const [hasil, setHasil] = useState<HasilImporProyek | null>(null)
  const kotakPrompt = useRef<HTMLTextAreaElement>(null)

  const dimensi: DimensiFile[] = useMemo(
    () =>
      dpl
        .filter((d) => d.aktif)
        .map((d) => ({ nama: d.nama, subdimensi: daftarNamaSubdimensi(d.nama) }))
        .filter((d) => d.subdimensi.length > 0),
    [dpl],
  )

  const nPertemuan = Math.max(1, Math.min(MAKS_PERTEMUAN, Math.round(Number(jumlah)) || 1))
  const siapPrompt = ide.trim().length >= 10 && dimensi.length >= 2

  const prompt = useMemo(
    () =>
      siapPrompt
        ? buatPromptProyek({
            kelas,
            periodeLabel,
            ide,
            jumlahPertemuan: nPertemuan,
            durasi,
            produkAkhir: produk,
            sarana,
            wajib,
            tanggalMulai: tMulai,
            tanggalSelesai: tSelesai,
            dimensiWajib: dimWajib,
            dimensi,
          })
        : '',
    [siapPrompt, kelas, periodeLabel, ide, nPertemuan, durasi, produk, sarana, wajib, tMulai, tSelesai, dimWajib, dimensi],
  )

  async function salinPrompt() {
    try {
      await navigator.clipboard.writeText(prompt)
      toast.show('Prompt disalin. Tempel ke ChatGPT, Gemini, atau Claude.')
    } catch {
      // Cadangan bila izin papan klip ditolak: pilih teks agar bisa disalin manual (Ctrl+C).
      kotakPrompt.current?.focus()
      kotakPrompt.current?.select()
      toast.show('Salin otomatis tidak diizinkan. Teks prompt sudah dipilih; tekan Ctrl+C.', true)
    }
  }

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
    <Laci buka={buka} onTutup={onTutup} judul="Buat proyek dengan bantuan AI / impor">
      <div className="space-y-4">
        <p className="text-[14px] leading-relaxed text-slate-600">
          Aplikasi menyusun prompt yang sudah memuat dimensi dan subdimensi resmi kelas {kelas}. Anda tinggal
          menempelkannya ke AI pilihan, lalu membawa hasilnya kembali ke sini. Hasil tidak langsung tersimpan: Anda
          meninjaunya dulu di formulir proyek.
        </p>

        {dimensi.length < 2 && (
          <Notice tone="warn">
            Kelas ini baru punya {dimensi.length} dimensi aktif. Aktifkan minimal 2 dimensi di menu DPL agar prompt dapat
            dibuat.
          </Notice>
        )}

        <Langkah no={1} judul="Ceritakan proyeknya">
          <label className={label}>
            Gambaran / ide proyek <span className="text-red-600">*</span>
            <textarea
              className={`${inputCls} mt-1`}
              rows={3}
              value={ide}
              onChange={(e) => setIde(e.target.value)}
              placeholder="mis. Siswa menyelidiki cara menjernihkan air keruh dan membuat alat penjernih dari bahan bekas."
            />
          </label>
          <div className="grid gap-3 sm:grid-cols-3">
            <label className={label}>
              Jumlah pertemuan
              <input
                className={`${inputCls} mt-1`}
                type="number"
                min={1}
                max={MAKS_PERTEMUAN}
                value={jumlah}
                onChange={(e) => setJumlah(e.target.value)}
              />
            </label>
            <label className={label}>
              Tanggal mulai (opsional)
              <input className={`${inputCls} mt-1`} type="date" value={tMulai} onChange={(e) => setTMulai(e.target.value)} />
            </label>
            <label className={label}>
              Tanggal selesai (opsional)
              <input className={`${inputCls} mt-1`} type="date" value={tSelesai} onChange={(e) => setTSelesai(e.target.value)} />
            </label>
          </div>
          <label className={label}>
            Durasi tiap pertemuan (opsional)
            <input className={`${inputCls} mt-1`} value={durasi} onChange={(e) => setDurasi(e.target.value)} placeholder="mis. 2 jam pelajaran (70 menit)" />
          </label>
          <label className={label}>
            Produk akhir yang diharapkan (opsional)
            <input className={`${inputCls} mt-1`} value={produk} onChange={(e) => setProduk(e.target.value)} placeholder="mis. prototipe alat dan laporan hasil uji" />
          </label>
          <label className={label}>
            Sarana, bahan, dan lokasi yang tersedia (opsional)
            <input className={`${inputCls} mt-1`} value={sarana} onChange={(e) => setSarana(e.target.value)} placeholder="mis. botol bekas, pasir, kerikil; kelas dan halaman sekolah" />
          </label>
          <label className={label}>
            Hal spesifik yang WAJIB ada (opsional)
            <textarea
              className={`${inputCls} mt-1`}
              rows={2}
              value={wajib}
              onChange={(e) => setWajib(e.target.value)}
              placeholder="mis. ada kunjungan ke taman, presentasi ke kelas lain, nilai kejujuran dalam melaporkan hasil uji"
            />
          </label>
          {dimensi.length > 0 && (
            <fieldset>
              <legend className={label}>Dimensi yang harus dipilih AI (opsional)</legend>
              <div className="mt-1.5 flex flex-wrap gap-2">
                {dimensi.map((d) => {
                  const pilih = dimWajib.includes(d.nama)
                  return (
                    <button
                      key={d.nama}
                      type="button"
                      aria-pressed={pilih}
                      onClick={() => setDimWajib((prev) => (pilih ? prev.filter((x) => x !== d.nama) : prev.length >= 4 ? prev : [...prev, d.nama]))}
                      className={`rounded-full border px-3.5 py-1.5 text-[14px] transition ${
                        pilih ? 'border-muh-300 bg-muh-50 font-semibold text-muh-800' : 'border-border bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {d.nama}
                    </button>
                  )
                })}
              </div>
              <p className="mt-1.5 text-[13px] text-muted">Kosongkan bila AI boleh memilih sendiri 2–4 dimensi dari dimensi aktif kelas ini.</p>
            </fieldset>
          )}
        </Langkah>

        <Langkah no={2} judul="Salin prompt dan tempel ke AI">
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className={btnPrimary} disabled={!siapPrompt} onClick={() => void salinPrompt()}>
              Salin prompt
            </button>
            {!siapPrompt && <span className="text-[13px] text-muted">Isi gambaran proyek (minimal 10 karakter) dulu.</span>}
          </div>
          {siapPrompt && (
            <details className="rounded-lg border border-border bg-slate-50/60 px-3 py-2">
              <summary className="cursor-pointer text-[14px] font-medium text-slate-800">Lihat isi prompt</summary>
              <textarea ref={kotakPrompt} readOnly className={`${inputCls} mt-2 font-mono text-[12px] leading-relaxed`} rows={14} value={prompt} />
            </details>
          )}
          <p className="text-[13px] leading-relaxed text-muted">
            Jawaban AI seharusnya berupa JSON saja. Bila AI menambahkan kalimat pengantar atau pagar kode, tidak masalah:
            aplikasi mengabaikannya. Bila hasilnya kurang tepat, minta AI memperbaiki (mis. "tambahkan aspek untuk
            subdimensi X") lalu tempel versi terbarunya.
          </p>
        </Langkah>

        <Langkah no={3} judul="Tempel hasil AI (atau berkas hasil ekspor)">
          <textarea
            className={`${inputCls} font-mono text-[12px] leading-relaxed`}
            rows={8}
            value={hasilTeks}
            onChange={(e) => {
              setHasilTeks(e.target.value)
              setHasil(null)
            }}
            placeholder='Tempel JSON dari AI di sini, mis. {"format":"sdm01-proyek-stem", …}'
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
                {ringkas.dplId.length} dimensi · {Object.values(ringkas.subdimensi).reduce((a, s) => a + s.length, 0)} subdimensi ·{' '}
                {ringkas.rubrik.length} aspek rubrik · {ringkas.langkah.length} langkah · {ringkas.jumlahPertemuan} pertemuan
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
        </Langkah>
      </div>
    </Laci>
  )
}
