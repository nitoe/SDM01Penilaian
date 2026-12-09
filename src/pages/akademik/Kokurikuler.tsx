import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { PageHeader } from '../../components/ui'
import { kelasSaya } from '../../lib/kelasSaya'
import { getSiswaList } from '../../lib/tahsinData'
import { usePeriodeAkademik } from '../../lib/usePeriodeAkademik'
import { isAdminRole } from '../../lib/roles'
import { getDplByKelas, getG7kaihByKelas, getProyekStemByKelas } from '../../lib/kokurikuler'
import { getKokurikulerKelas } from '../../lib/raporData'
import type { AppUser } from '../../types/user'
import DeskripsiRaporPanel from './DeskripsiRaporPanel'
import Tab7Kaih from './kokurikuler/Tab7Kaih'
import TabDpl from './kokurikuler/TabDpl'
import TabStem from './kokurikuler/TabStem'
import { Notice, inputCls, selectCls, useToast } from './kokurikuler/ui'

type BagianId = 'dpl' | 'stem' | '7kaih' | 'deskripsi'

/** Urutan menu. `id` juga menjadi segmen URL: /akademik/kokurikuler/:bagian */
const BAGIAN: { id: BagianId; label: string; judul: string; ket: string }[] = [
  {
    id: 'dpl',
    label: 'DPL',
    judul: 'Dimensi Profil Lulusan',
    ket: 'Dimensi yang diamati lewat proyek STEM di kelas ini.',
  },
  {
    id: 'stem',
    label: 'Proyek STEM',
    judul: 'Proyek STEM',
    ket: 'Rancang proyek kokurikuler, lalu isi nilai instrumen per siswa. Level DPL terisi otomatis dari rata-rata skor.',
  },
  {
    id: '7kaih',
    label: '7KAIH',
    judul: '7 Kebiasaan Anak Indonesia Hebat',
    ket: 'Observasi ringkas sekali per semester dengan 4 level, bukan jurnal harian.',
  },
  {
    id: 'deskripsi',
    label: 'Deskripsi Rapor',
    judul: 'Deskripsi Kokurikuler untuk Rapor',
    ket: 'Satu deskripsi per siswa yang tercetak di rapor semester.',
  },
]

const DEFAULT_BAGIAN: BagianId = 'stem'
const adalahBagian = (x: string | undefined): x is BagianId => BAGIAN.some((b) => b.id === x)

interface Ringkasan {
  dpl: string | null
  stem: string | null
  '7kaih': string | null
  deskripsi: string | null
}
const RINGKASAN_KOSONG: Ringkasan = { dpl: null, stem: null, '7kaih': null, deskripsi: null }

/**
 * Kokurikuler — Proyek STEM, DPL, 7KAIH, dan Deskripsi Rapor (deskripsi akhir yang tercetak di rapor).
 * Hanya wali kelas yang menulis; admin mode pantauan (baca saja).
 * Keterkaitan mapel/TP di STEM TIDAK menulis ke nilai_tp/SLM.
 *
 * Tata letak: menu samping lokal di kiri (kelas, periode, empat bagian dengan ringkasan progres) dan area
 * kerja lebar di kanan. Di layar sempit menu menjadi baris tab. Setiap bagian punya alamat sendiri.
 */
export default function Kokurikuler({ profile }: { profile: AppUser }) {
  const admin = isAdminRole(profile.role)
  const periodeAk = usePeriodeAkademik()
  const { wali } = kelasSaya(profile)
  const toast = useToast()
  const { bagian: bagianUrl } = useParams<{ bagian?: string }>()
  const [sp, setSp] = useSearchParams()

  const kelasBoleh = useMemo(() => (admin ? [] : wali), [admin, wali])
  // Admin: bisa pilih kelas lewat input teks — untuk pantauan, wali kosong → minta pilih.
  // Nilai awal diambil dari ?kelas= agar tautan kembali dari halaman nilai proyek tetap di kelas yang sama.
  const [kelas, setKelas] = useState(() => (sp.get('kelas') || '').trim())
  const bagian: BagianId = adalahBagian(bagianUrl) ? bagianUrl : DEFAULT_BAGIAN

  // Jumlah siswa yang berubah dan belum disimpan di bagian yang sedang terbuka (dilaporkan oleh bagian itu).
  const [belumTersimpan, setBelumTersimpan] = useState(0)
  const [versiRingkasan, setVersiRingkasan] = useState(0)
  const [ringkasan, setRingkasan] = useState<Ringkasan>(RINGKASAN_KOSONG)
  const perbaruiRingkasan = useCallback(() => setVersiRingkasan((v) => v + 1), [])

  useEffect(() => {
    if (kelasBoleh.length && !kelasBoleh.includes(kelas)) {
      setKelas(kelasBoleh[0] || '')
    } else if (!kelas && kelasBoleh[0]) {
      setKelas(kelasBoleh[0])
    }
  }, [kelas, kelasBoleh])

  // Jaga ?kelas= di alamat tetap sama dengan kelas terpilih (tanpa menambah riwayat peramban).
  useEffect(() => {
    if (kelas && sp.get('kelas') !== kelas) {
      const next = new URLSearchParams(sp)
      next.set('kelas', kelas)
      setSp(next, { replace: true })
    }
  }, [kelas, sp, setSp])

  const periode = useMemo(
    () =>
      periodeAk.ready
        ? { tahunAjaran: periodeAk.tahunAjaran, semester: periodeAk.semester }
        : null,
    [periodeAk.ready, periodeAk.tahunAjaran, periodeAk.semester],
  )

  const bisaTulis = !admin && wali.includes(kelas)
  const bisaBaca = admin || wali.includes(kelas)

  // Ringkasan progres untuk menu samping. Hanya membaca; kegagalan satu bacaan tidak mengganggu yang lain.
  useEffect(() => {
    if (!kelas || !periode || !bisaBaca) {
      setRingkasan(RINGKASAN_KOSONG)
      return
    }
    let batal = false
    void (async () => {
      const [dplR, proyekR, siswaR, g7R, deskR] = await Promise.allSettled([
        getDplByKelas(kelas),
        getProyekStemByKelas(kelas, periode),
        getSiswaList(kelas, { role: profile.role, kelasAmpu: [kelas] }),
        getG7kaihByKelas(kelas, periode),
        getKokurikulerKelas(kelas, periode),
      ])
      if (batal) return
      const hasil: Ringkasan = { ...RINGKASAN_KOSONG }
      if (dplR.status === 'fulfilled' && dplR.value.length > 0) {
        hasil.dpl = `${dplR.value.filter((d) => d.aktif).length} aktif`
      }
      if (proyekR.status === 'fulfilled') hasil.stem = `${proyekR.value.length} proyek`
      if (siswaR.status === 'fulfilled') {
        const ids = siswaR.value.map((s) => s.id)
        const n = ids.length
        if (g7R.status === 'fulfilled') {
          const terisi = ids.filter((id) =>
            Object.values(g7R.value[id]?.kebiasaan ?? {}).some((c) => c?.level != null),
          ).length
          hasil['7kaih'] = `${terisi}/${n}`
        }
        if (deskR.status === 'fulfilled') {
          const terisi = ids.filter((id) => (deskR.value[id] ?? '').trim()).length
          hasil.deskripsi = `${terisi}/${n}`
        }
      }
      setRingkasan(hasil)
    })()
    return () => {
      batal = true
    }
  }, [kelas, periode, bisaBaca, profile.role, versiRingkasan])

  if (!admin && wali.length === 0) {
    return (
      <div className="space-y-5">
        <PageHeader
          back={{ to: '/akademik', label: 'Akademik & Rapor' }}
          title="Kokurikuler"
          subtitle="Proyek STEM dan 7KAIH — khusus wali kelas."
        />
        <Notice tone="warn">
          Anda bukan wali kelas. Fitur ini hanya diisi wali kelas (admin dapat memantau setelah data
          diisi).
        </Notice>
      </div>
    )
  }

  const butuhPilihKelas = admin || kelasBoleh.length > 1
  const bagianAktif = BAGIAN.find((b) => b.id === bagian) ?? BAGIAN[1]

  const tautanBagian = (id: BagianId) =>
    `/akademik/kokurikuler/${id}${kelas ? `?kelas=${encodeURIComponent(kelas)}` : ''}`

  /** Pindah bagian/kelas: minta konfirmasi bila ada isian yang belum disimpan (isian akan hilang). */
  const bolehPergi = () =>
    belumTersimpan === 0 ||
    window.confirm(
      `Ada perubahan ${belumTersimpan} siswa yang belum disimpan. Tinggalkan tanpa menyimpan?`,
    )

  const menu = (varian: 'rail' | 'tab') => (
    <nav
      aria-label="Bagian kokurikuler"
      className={
        varian === 'rail'
          ? 'hidden flex-col gap-0.5 lg:flex'
          : '-mx-1 flex gap-1 overflow-x-auto px-1 pb-1 lg:hidden'
      }
    >
      {BAGIAN.map((b) => {
        const aktif = b.id === bagian
        const ring = ringkasan[b.id]
        return (
          <Link
            key={b.id}
            to={tautanBagian(b.id)}
            aria-current={aktif ? 'page' : undefined}
            onClick={(e) => {
              if (!aktif && !bolehPergi()) e.preventDefault()
            }}
            className={
              varian === 'rail'
                ? `flex items-center justify-between gap-2 rounded-lg px-3 py-2.5 text-[14px] transition ${
                    aktif
                      ? 'bg-muh-50 font-semibold text-muh-800'
                      : 'text-slate-700 hover:bg-slate-100'
                  }`
                : `shrink-0 whitespace-nowrap rounded-lg px-3.5 py-2 text-[14px] font-medium transition ${
                    aktif ? 'bg-muh-600 text-white' : 'bg-white text-slate-700 ring-1 ring-border'
                  }`
            }
          >
            <span>{b.label}</span>
            {ring && (
              <span
                className={`tabular-nums ${
                  varian === 'rail'
                    ? `text-[13px] ${aktif ? 'text-muh-700' : 'text-muted'}`
                    : `ml-1.5 text-[12px] ${aktif ? 'text-white/80' : 'text-muted'}`
                }`}
              >
                {ring}
              </span>
            )}
          </Link>
        )
      })}
    </nav>
  )

  return (
    <div className="lg:grid lg:grid-cols-[236px_minmax(0,1fr)] lg:gap-8">
      <aside className="space-y-4 lg:sticky lg:top-20 lg:self-start">
        <div>
          <Link
            to="/akademik"
            className="inline-flex items-center gap-1 text-[13px] font-medium text-muh-700 hover:underline"
          >
            ← {admin ? 'Pantauan Akademik' : 'Akademik & Rapor'}
          </Link>
          <h1 className="mt-1.5 text-[20px] font-semibold tracking-tight text-slate-900">Kokurikuler</h1>
          <p className="mt-0.5 hidden text-[13px] text-muted lg:block">
            {admin ? 'Mode pantauan' : 'Tidak mengubah nilai mapel'}
          </p>
        </div>

        <div className="space-y-2">
          {butuhPilihKelas ? (
            <label className="block text-[13px] font-medium text-slate-700">
              Kelas
              {admin ? (
                <input
                  className={`${inputCls} mt-1`}
                  value={kelas}
                  onChange={(e) => {
                    if (bolehPergi()) setKelas(e.target.value.trim())
                  }}
                  placeholder="mis. 4A"
                />
              ) : (
                <select
                  className={`${selectCls} mt-1 w-full`}
                  value={kelas}
                  onChange={(e) => {
                    if (bolehPergi()) setKelas(e.target.value)
                  }}
                >
                  {kelasBoleh.map((k) => (
                    <option key={k} value={k}>
                      Kelas {k}
                    </option>
                  ))}
                </select>
              )}
            </label>
          ) : (
            kelas && <p className="text-[14px] font-semibold text-slate-800">Kelas {kelas}</p>
          )}
          <p className="text-[13px] text-muted">
            {periode ? periodeAk.label : 'Pilih periode di header'}
          </p>
        </div>

        {menu('rail')}
        {menu('tab')}
      </aside>

      <div className="mt-5 min-w-0 space-y-4 lg:mt-0">
        {!periode && <Notice tone="warn">Pilih periode akademik di header terlebih dahulu.</Notice>}
        {!kelas && butuhPilihKelas && <Notice tone="warn">Pilih kelas terlebih dahulu.</Notice>}
        {kelas && !bisaBaca && (
          <Notice tone="error">Anda tidak berhak melihat data kelas {kelas}.</Notice>
        )}

        {kelas && bisaBaca && periode && (
          <>
            <header className="border-b border-border pb-3">
              <h2 className="text-[20px] font-semibold tracking-tight text-slate-900">
                {bagianAktif.judul}
              </h2>
              <p className="mt-1 max-w-3xl text-[14px] leading-relaxed text-slate-600">{bagianAktif.ket}</p>
            </header>

            {bagian === 'stem' && (
              <TabStem
                kelas={kelas}
                periode={periode}
                labelPeriode={periodeAk.label}
                bisaTulis={bisaTulis}
                profile={profile}
                toast={toast}
                onBerubah={perbaruiRingkasan}
              />
            )}
            {bagian === 'dpl' && (
              <TabDpl kelas={kelas} bisaTulis={bisaTulis} toast={toast} onBerubah={perbaruiRingkasan} />
            )}
            {bagian === '7kaih' && (
              <Tab7Kaih
                kelas={kelas}
                periode={periode}
                labelPeriode={periodeAk.label}
                bisaTulis={bisaTulis}
                profile={profile}
                toast={toast}
                onBerubah={perbaruiRingkasan}
                onBelumTersimpan={setBelumTersimpan}
              />
            )}
            {bagian === 'deskripsi' && (
              <DeskripsiRaporPanel
                kelas={kelas}
                periode={periode}
                labelPeriode={periodeAk.label}
                bisaTulis={bisaTulis}
                profile={profile}
                toast={toast}
                onBerubah={perbaruiRingkasan}
                onBelumTersimpan={setBelumTersimpan}
              />
            )}
          </>
        )}
      </div>
      {toast.node}
    </div>
  )
}
