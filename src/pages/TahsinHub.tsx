import { HubPanel, HubRow, PageHeader } from '../components/ui'
import type { IconName } from '../components/Icon'
import type { Tone } from '../components/ui'

type Item = {
  to: string
  title: string
  desc: string
  icon: IconName
  tone: Tone
  ready: boolean
}

const harian: Item[] = [
  {
    to: '/tahsin/input-setoran',
    title: 'Input Setoran',
    desc: 'Catat bacaan Iqro / Al-Qur\'an per pertemuan',
    icon: 'pencil',
    tone: 'green',
    ready: true,
  },
  {
    to: '/tahsin/menulis',
    title: 'Catat Menulis',
    desc: 'Penilaian menulis huruf dan ayat',
    icon: 'clipboard',
    tone: 'green',
    ready: true,
  },
  {
    to: '/tahsin/riwayat',
    title: 'Riwayat Siswa',
    desc: 'Progres membaca, hafalan, menulis, dan ringkasan',
    icon: 'bars',
    tone: 'green',
    ready: true,
  },
  {
    to: '/data-siswa',
    title: 'Data Siswa',
    desc: 'Daftar siswa kelas yang diampu',
    icon: 'users',
    tone: 'green',
    ready: true,
  },
]

const targetLaporan: Item[] = [
  {
    to: '/tahsin/target',
    title: 'Target Hafalan',
    desc: 'Tetapkan dan pantau target hafalan siswa',
    icon: 'target',
    tone: 'green',
    ready: true,
  },
  {
    to: '/tahsin/laporan',
    title: 'Laporan Tahsin',
    desc: 'Cetak laporan perkembangan bacaan',
    icon: 'printer',
    tone: 'green',
    ready: true,
  },
  {
    to: '/tahsin/ekspor',
    title: 'Ekspor Nilai',
    desc: 'Unduh semua setoran & menulis (Excel) per kelas',
    icon: 'download',
    tone: 'green',
    ready: true,
  },
  {
    to: '/akademik/ekskul',
    title: 'Ekstrakurikuler',
    desc: 'Ajukan sebagai pengampu, input predikat, atau lihat rekap kelas',
    icon: 'bars',
    tone: 'green',
    ready: true,
  },
]

function PanelItems({ items }: { items: Item[] }) {
  return (
    <div className="space-y-2">
      {items.map((item) => (
        <HubRow
          key={item.to}
          to={item.to}
          title={item.title}
          desc={item.desc}
          icon={item.icon}
          tone={item.tone}
          ready={item.ready}
        />
      ))}
    </div>
  )
}

export default function TahsinHub({ admin = false }: { admin?: boolean }) {
  // Administrator hanya memantau: menu tulis (setoran dan penilaian menulis) milik guru (ANTIREGRESI §17).
  // Data siswa guru juga tidak ditampilkan di mode admin (admin punya /admin/siswa).
  const menuGuruSaja = ['/tahsin/input-setoran', '/tahsin/menulis', '/data-siswa']
  const harianTampil = admin ? harian.filter((i) => !menuGuruSaja.includes(i.to)) : harian
  // Ekskul tetap tampil untuk admin (mode pantauan) dan guru Tahsin.
  const targetTampil = admin ? targetLaporan.filter((i) => i.ready) : targetLaporan
  return (
    <div className="space-y-5">
      <PageHeader
        title={admin ? 'Pantauan Tahsin & Tahfizh' : 'Tahsin & Tahfizh'}
        subtitle={
          admin
            ? 'Mode lihat. Setoran dan target hafalan dicatat oleh guru Tahsin-Tahfizh; administrator tidak mengubahnya.'
            : 'Catat setoran pertemuan dan pantau perkembangan bacaan siswa. Ekstrakurikuler (ajukan pengampu) juga lewat menu ini.'
        }
      />

      <div className="grid gap-4 lg:grid-cols-2">
        <HubPanel title={admin ? 'Riwayat' : 'Kerja harian'}>
          <PanelItems items={harianTampil} />
        </HubPanel>
        <HubPanel title={admin ? 'Target' : 'Target & laporan'}>
          <PanelItems items={targetTampil} />
        </HubPanel>
      </div>
    </div>
  )
}
