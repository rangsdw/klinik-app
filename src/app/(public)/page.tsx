import Link from "next/link";
import {
  CalendarCheck2,
  CalendarDays,
  Clock,
  ClipboardPlus,
  FileHeart,
  Mail,
  MapPin,
  Phone,
  Pill,
  ReceiptText,
  Stethoscope,
  UsersRound,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { clinicConfig } from "@/config/clinic";
import { getCurrentUser } from "@/lib/rbac";
import { homeFor } from "@/lib/roles";
import { getPublicDoctorSchedules } from "@/features/appointments/queries";
import { DAY_DISPLAY_ORDER, DAY_LABEL } from "@/features/appointments/schemas";

const SERVICES = [
  {
    icon: Stethoscope,
    title: "Pemeriksaan dokter",
    text: "Konsultasi tatap muka dengan dokter umum sesuai jadwal praktik.",
  },
  {
    icon: CalendarCheck2,
    title: "Antrean online",
    text: "Booking kuota per sesi dari rumah tanpa menunggu lama di loket.",
  },
  {
    icon: FileHeart,
    title: "Rekam medis elektronik",
    text: "Catatan keluhan, diagnosis, dan surat keterangan tersimpan aman.",
  },
  {
    icon: Pill,
    title: "Farmasi terpadu",
    text: "E-resep dikirim langsung dari ruang periksa ke petugas farmasi.",
  },
  {
    icon: ReceiptText,
    title: "Kasir dan kuitansi",
    text: "Tagihan periksa dan obat dibuat otomatis beserta kuitansi cetak.",
  },
  {
    icon: UsersRound,
    title: "Akun keluarga",
    text: "Satu akun dapat mengelola janji berobat hingga sepuluh anggota.",
  },
];

const STEPS = [
  { title: "Daftar", text: "Buat satu akun untuk Anda dan anggota keluarga." },
  { title: "Buat janji", text: "Pilih dokter serta sesi praktik yang tersedia." },
  { title: "Pantau antrean", text: "Cek nomor giliran langsung dari halaman pasien." },
  { title: "Berobat", text: "Check-in di pendaftaran, periksa, ambil obat, dan bayar." },
];

export default async function HomePage() {
  const [user, schedules] = await Promise.all([
    getCurrentUser(),
    getPublicDoctorSchedules(),
  ]);

  const dashboardHref = user ? homeFor(user.role, user.staffType) : null;
  const orderedSchedules = [...schedules].sort((a, b) => {
    const orderDiff =
      DAY_DISPLAY_ORDER.indexOf(a.dayOfWeek as (typeof DAY_DISPLAY_ORDER)[number]) -
      DAY_DISPLAY_ORDER.indexOf(b.dayOfWeek as (typeof DAY_DISPLAY_ORDER)[number]);
    return orderDiff !== 0 ? orderDiff : a.startTime.localeCompare(b.startTime);
  });

  const contact = [
    { icon: Clock, label: "Jam buka", value: clinicConfig.hours },
    { icon: MapPin, label: "Alamat", value: clinicConfig.address },
    {
      icon: Phone,
      label: "Telepon",
      value: clinicConfig.phone,
      href: clinicConfig.phone ? `tel:${clinicConfig.phone.replace(/[^\d+]/g, "")}` : undefined,
    },
    {
      icon: Mail,
      label: "Email",
      value: clinicConfig.email,
      href: clinicConfig.email ? `mailto:${clinicConfig.email}` : undefined,
    },
  ].filter((c) => c.value);

  return (
    <>
      {/* HERO: Full-bleed klinik + scrim pine-teal */}
      <section className="bg-hero-deep relative flex flex-col justify-center overflow-x-clip lg:h-[calc(100svh-72px)] lg:max-h-[780px] lg:min-h-[580px]">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/images/landing/hero-clinic.jpg"
          alt="Dokter dan keluarga pasien di lobi Klinik Sehat"
          width={1920}
          height={1080}
          fetchPriority="high"
          className="pointer-events-none absolute inset-0 h-full w-full object-cover object-[74%_20%]"
        />
        <div aria-hidden="true" className="hero-scrim pointer-events-none absolute inset-0" />

        <div className="relative z-10 mx-auto flex w-full max-w-[1360px] flex-1 flex-col justify-center px-4 py-16 sm:px-8 sm:py-20">
          <div className="max-w-xl space-y-5">
            <h1 className="text-hero-ink text-[2.25rem] leading-[1.06] font-bold tracking-[-0.025em] sm:text-5xl lg:text-[3.5rem]">
              Berobat tenang, tanpa lama menunggu
            </h1>
            <p className="text-hero-ink-soft max-w-[42ch] text-base leading-relaxed sm:text-lg">
              Daftar online, pilih jadwal dokter, dan pantau antrean langsung dari rumah.
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-1">
              {dashboardHref ? (
                <Button
                  asChild
                  size="lg"
                  className="bg-surface text-primary-900 hover:bg-primary-50 h-12 px-6"
                >
                  <Link href={dashboardHref}>Ke Dashboard</Link>
                </Button>
              ) : (
                <>
                  <Button
                    asChild
                    size="lg"
                    className="bg-surface text-primary-900 hover:bg-primary-50 h-12 px-6"
                  >
                    <Link href="/daftar">Daftar sekarang</Link>
                  </Button>
                  <Link
                    href="/masuk"
                    className="border-hero-glass-edge bg-hero-glass text-hero-ink hover:bg-primary-800 inline-flex h-12 items-center justify-center rounded-lg border px-5 text-sm font-semibold whitespace-nowrap backdrop-blur-sm transition-colors"
                  >
                    Masuk
                  </Link>
                </>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* TENTANG KLINIK: layout asimetris 5/7 dengan foto tim klinis dan backdrop sage lembut */}
      <section
        id="tentang"
        aria-labelledby="tentang-judul"
        className="bg-surface scroll-mt-24 py-20 lg:py-28"
      >
        <div className="mx-auto grid max-w-[1360px] items-center gap-12 px-4 sm:px-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-16">
          <div className="space-y-6">
            <h2
              id="tentang-judul"
              className="text-ink-strong text-3xl leading-[1.1] font-bold tracking-tight sm:text-4xl lg:text-[2.75rem]"
            >
              Tim medis terpadu di {clinicConfig.name}
            </h2>
            <p className="text-ink-soft max-w-[52ch] text-base leading-relaxed sm:text-lg">
              Setiap kunjungan terhubung dari loket pendaftaran, ruang periksa dokter, farmasi,
              hingga kasir tanpa berkas kertas yang tercecer.
            </p>
            <dl className="border-line grid grid-cols-2 gap-6 border-t pt-6">
              <div>
                <dt className="text-ink-strong text-sm font-semibold">Rekam medis digital</dt>
                <dd className="text-ink-muted mt-1 text-sm leading-relaxed">
                  Riwayat kunjungan tersimpan rapi per pasien.
                </dd>
              </div>
              <div>
                <dt className="text-ink-strong text-sm font-semibold">Satu akun keluarga</dt>
                <dd className="text-ink-muted mt-1 text-sm leading-relaxed">
                  Kelola janji berobat orang tua maupun anak.
                </dd>
              </div>
            </dl>
          </div>

          <div className="relative lg:pl-6">
            <div
              aria-hidden="true"
              className="bg-about-wash absolute -right-4 -bottom-5 left-10 top-6 hidden rounded-[2.25rem] sm:block"
            />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/images/landing/about-team.jpg"
              alt="Dokter dan perawat berdiskusi mengenai catatan medis pasien di ruang klinik"
              width={1200}
              height={900}
              loading="lazy"
              className="outline-ink-strong/10 relative z-10 aspect-[4/3] w-full rounded-2xl object-cover outline -outline-offset-1"
            />
          </div>
        </div>
      </section>

      {/* LAYANAN: grid 2x3 horizontal-icon terinspirasi referensi tanpa koin warna */}
      <section
        id="layanan"
        aria-labelledby="layanan-judul"
        className="border-line border-t scroll-mt-24 py-20 lg:py-28"
      >
        <div className="mx-auto max-w-[1360px] px-4 sm:px-8">
          <div className="max-w-2xl space-y-3">
            <h2
              id="layanan-judul"
              className="text-ink-strong text-3xl leading-[1.1] font-bold tracking-tight sm:text-4xl lg:text-[2.75rem]"
            >
              Layanan utama untuk kesehatan Anda
            </h2>
            <p className="text-ink-soft text-base leading-relaxed sm:text-lg">
              Seluruh proses pelayanan rawat jalan tersambung dalam satu sistem klinik.
            </p>
          </div>

          <ul className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {SERVICES.map((s) => (
              <li
                key={s.title}
                className="border-line bg-surface hover:border-primary-300 flex items-start gap-4 rounded-2xl border p-6 transition-colors sm:p-7"
              >
                <s.icon aria-hidden="true" className="text-primary-700 mt-0.5 size-6 shrink-0" />
                <div className="min-w-0 space-y-1.5">
                  <h3 className="text-ink-strong text-lg font-semibold">{s.title}</h3>
                  <p className="text-ink-soft text-sm leading-relaxed">{s.text}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* CARA KERJA: ledger bernomor 4 langkah */}
      <section
        id="cara-kerja"
        aria-labelledby="cara-kerja-judul"
        className="bg-primary-50 scroll-mt-24 py-20 lg:py-28"
      >
        <div className="mx-auto max-w-[1360px] px-4 sm:px-8">
          <h2
            id="cara-kerja-judul"
            className="text-primary-900 max-w-2xl text-3xl leading-[1.1] font-bold tracking-tight sm:text-4xl lg:text-[2.75rem]"
          >
            Empat langkah dari rumah sampai ruang periksa
          </h2>
          <ol className="mt-12 grid gap-x-8 gap-y-10 sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map((s, i) => (
              <li key={s.title} className="border-primary-700 border-t-2 pt-6">
                <span
                  className="tabular text-primary-700 block text-4xl font-bold sm:text-5xl"
                  aria-hidden="true"
                >
                  {i + 1}
                </span>
                <h3 className="text-ink-strong mt-4 text-xl font-semibold">{s.title}</h3>
                <p className="text-ink-soft mt-2 text-base leading-relaxed">{s.text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* JADWAL DOKTER: data aktif langsung dari database */}
      <section
        id="jadwal"
        aria-labelledby="jadwal-judul"
        className="bg-surface scroll-mt-24 py-20 lg:py-28"
      >
        <div className="mx-auto max-w-[1360px] px-4 sm:px-8">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
            <div className="space-y-2">
              <h2
                id="jadwal-judul"
                className="text-ink-strong text-3xl leading-[1.1] font-bold tracking-tight sm:text-4xl lg:text-[2.75rem]"
              >
                Jadwal dokter
              </h2>
              <p className="text-ink-soft text-base">
                Pilih hari dan sesi praktik sesuai ketersediaan dokter.
              </p>
            </div>
            <Button asChild variant="outline">
              <Link href={dashboardHref ?? "/daftar"}>
                <ClipboardPlus aria-hidden="true" />
                Buat janji
              </Link>
            </Button>
          </div>

          <div className="border-line mt-10 border-y">
            <table className="w-full text-left">
              <caption className="sr-only">Jadwal praktik dokter</caption>
              <thead>
                <tr className="border-line border-b">
                  <th scope="col" className="text-ink-soft py-4 pr-4 text-sm font-semibold">
                    Dokter
                  </th>
                  <th
                    scope="col"
                    className="text-ink-soft hidden px-4 py-4 text-sm font-semibold sm:table-cell"
                  >
                    Hari
                  </th>
                  <th
                    scope="col"
                    className="text-ink-soft hidden px-4 py-4 text-sm font-semibold sm:table-cell"
                  >
                    Jam praktik
                  </th>
                </tr>
              </thead>
              <tbody className="divide-line divide-y">
                {orderedSchedules.length === 0 ? (
                  <tr>
                    <td colSpan={3} className="px-4 py-14 text-center">
                      <CalendarDays aria-hidden="true" className="text-primary-700 mx-auto size-8" />
                      <p className="text-ink-strong mt-3 font-semibold">Jadwal sedang disiapkan</p>
                      <p className="text-ink-muted mt-1 text-sm">
                        Jadwal praktik tampil di sini begitu klinik mengisinya.
                      </p>
                    </td>
                  </tr>
                ) : (
                  orderedSchedules.map((s) => (
                    <tr key={s.id}>
                      <td className="text-ink-strong py-4 pr-4 font-semibold">
                        <div>{s.doctorName}</div>
                        <div className="tabular text-ink-muted mt-0.5 text-sm font-normal sm:hidden">
                          {DAY_LABEL[s.dayOfWeek]}, {s.startTime} s.d. {s.endTime} WIB
                        </div>
                      </td>
                      <td className="text-ink hidden px-4 py-4 sm:table-cell">
                        {DAY_LABEL[s.dayOfWeek]}
                      </td>
                      <td className="tabular text-ink hidden px-4 py-4 sm:table-cell">
                        {s.startTime} s.d. {s.endTime} WIB
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* KONTAK: penutup praktis jam operasional & lokasi klinik */}
      <section
        id="kontak"
        aria-labelledby="kontak-judul"
        className="border-line border-t scroll-mt-24 py-20 lg:py-28"
      >
        <div className="mx-auto grid max-w-[1360px] gap-12 px-4 sm:px-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-16">
          <div className="space-y-6">
            <h2
              id="kontak-judul"
              className="text-ink-strong text-3xl leading-[1.1] font-bold tracking-tight sm:text-4xl lg:text-[2.75rem]"
            >
              Datang ke {clinicConfig.name}
            </h2>
            <p className="text-ink-soft max-w-[44ch] text-base leading-relaxed">
              Siapkan akun Anda terlebih dahulu agar check-in di pendaftaran berlangsung singkat.
            </p>
            {dashboardHref ? null : (
              <Button asChild size="lg">
                <Link href="/daftar">Daftar sekarang</Link>
              </Button>
            )}
          </div>
          <dl className="grid gap-x-10 gap-y-8 sm:grid-cols-2">
            {contact.map((c) => (
              <div key={c.label} className="border-line border-t pt-5">
                <dt className="text-ink-muted flex items-center gap-2 text-sm font-medium">
                  <c.icon aria-hidden="true" className="text-primary-700 size-4" />
                  {c.label}
                </dt>
                <dd className="text-ink-strong mt-2 text-lg font-semibold sm:text-xl">
                  {c.href ? (
                    <a
                      href={c.href}
                      className="hover:text-primary-800 underline-offset-4 hover:underline"
                    >
                      {c.value}
                    </a>
                  ) : (
                    c.value
                  )}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      </section>
    </>
  );
}
