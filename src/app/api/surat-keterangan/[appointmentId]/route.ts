import { apiRequireRole } from "@/lib/rbac";
import { db } from "@/lib/db";

const esc = (value: unknown) =>
  String(value ?? "").replace(/[&<>"']/g, (c) => {
    const map: Record<string, string> = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };
    return map[c] ?? c;
  });

function formatIndoDate(date: Date) {
  return date.toLocaleDateString("id-ID", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Asia/Jakarta",
  });
}

function calculateAge(birthDate: Date) {
  const now = new Date();
  let age = now.getUTCFullYear() - birthDate.getUTCFullYear();
  const monthDiff = now.getUTCMonth() - birthDate.getUTCMonth();
  if (monthDiff < 0 || (monthDiff === 0 && now.getUTCDate() < birthDate.getUTCDate())) {
    age--;
  }
  return Math.max(0, age);
}

type CertificateType = "sakit" | "sehat" | "rujukan";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ appointmentId: string }> },
) {
  const auth = await apiRequireRole("DOCTOR");
  if (auth.response) return auth.response;
  const doctor = auth.user;

  const { appointmentId } = await params;
  const url = new URL(request.url);
  const rawType = (url.searchParams.get("type") || "sakit").toLowerCase();
  const type: CertificateType =
    rawType === "sehat" || rawType === "rujukan" ? rawType : "sakit";

  const appointment = await db.appointment.findFirst({
    where: {
      id: appointmentId,
      doctorId: doctor.id,
    },
    include: {
      patient: true,
      doctor: { select: { name: true, email: true } },
      medicalRecord: true,
    },
  });

  if (!appointment) {
    return new Response("Data pemeriksaan tidak ditemukan atau akses ditolak.", {
      status: 404,
      headers: { "Cache-Control": "private, no-store" },
    });
  }

  if (appointment.status !== "IN_PROGRESS" && appointment.status !== "COMPLETED") {
    return new Response(
      "Surat keterangan hanya dapat dicetak untuk kunjungan yang sedang diperiksa atau telah selesai.",
      { status: 400, headers: { "Cache-Control": "private, no-store" } },
    );
  }

  const clinicName = process.env.CLINIC_NAME || "Klinik Sehat";
  const clinicAddress = process.env.CLINIC_ADDRESS || "Jl. Contoh No. 1, Kota";
  const clinicPhone = process.env.CLINIC_PHONE || "021-0000000";
  const clinicEmail = process.env.CLINIC_EMAIL || "halo@kliniksehat.test";

  const patient = appointment.patient;
  const rec = appointment.medicalRecord;
  const examDate = appointment.appointmentDate;
  const age = calculateAge(patient.birthDate);
  const genderLabel = patient.gender === "MALE" ? "Laki-laki" : "Perempuan";
  const todayLabel = formatIndoDate(new Date());

  const dateCode = examDate.toISOString().slice(0, 10).replace(/-/g, "");
  const shortId = appointment.id.slice(-5).toUpperCase();
  const prefix = type === "sakit" ? "SKS" : type === "sehat" ? "SKH" : "SRJ";
  const letterNumber = `${prefix}/${dateCode}/${shortId}`;

  let title = "";
  let bodyHtml = "";

  if (type === "sakit") {
    title = "SURAT KETERANGAN SAKIT";
    const parsedDays = parseInt(url.searchParams.get("days") || "2", 10);
    const days = Number.isFinite(parsedDays) ? Math.min(30, Math.max(1, parsedDays)) : 2;
    const startParam = url.searchParams.get("startDate");
    let startDate = examDate;
    if (startParam && /^\d{4}-\d{2}-\d{2}$/.test(startParam)) {
      const parsedStart = new Date(`${startParam}T00:00:00.000Z`);
      if (!Number.isNaN(parsedStart.getTime()) && parsedStart.toISOString().slice(0, 10) === startParam) {
        startDate = parsedStart;
      }
    }
    const endDate = new Date(startDate);
    endDate.setUTCDate(endDate.getUTCDate() + (days - 1));

    bodyHtml = `
      <p>Yang bertanda tangan di bawah ini, Dokter pada <strong>${esc(clinicName)}</strong>, menerangkan dengan sesungguhnya bahwa:</p>
      <table class="info-table">
        <tr><td class="label">Nama Lengkap</td><td class="sep">:</td><td><strong>${esc(patient.name)}</strong></td></tr>
        <tr><td class="label">No. Rekam Medis</td><td class="sep">:</td><td>${esc(patient.medicalRecordNumber)}</td></tr>
        <tr><td class="label">Umur / Jenis Kelamin</td><td class="sep">:</td><td>${age} Tahun / ${esc(genderLabel)}</td></tr>
        <tr><td class="label">Alamat</td><td class="sep">:</td><td>${esc(patient.address || "-")}</td></tr>
      </table>
      <p>
        Berdasarkan hasil pemeriksaan medis yang telah dilakukan pada tanggal <strong>${esc(formatIndoDate(examDate))}</strong>,
        yang bersangkutan dinyatakan dalam keadaan <strong>SAKIT</strong> dan memerlukan istirahat selama
        <strong>${days} (${days}) hari</strong>, terhitung mulai tanggal
        <strong>${esc(formatIndoDate(startDate))}</strong> sampai dengan tanggal
        <strong>${esc(formatIndoDate(endDate))}</strong>.
      </p>
      ${
        rec?.assessment
          ? `<p>Catatan / Diagnosis: <em>${esc(rec.assessment)}</em></p>`
          : ""
      }
      <p>Demikian surat keterangan sakit ini dibuat dengan sebenarnya untuk dapat dipergunakan sebagaimana mestinya.</p>
    `;
  } else if (type === "sehat") {
    title = "SURAT KETERANGAN SEHAT";
    const purpose =
      (url.searchParams.get("purpose") || "").trim().slice(0, 200) ||
      "Keperluan Administrasi / Melamar Pekerjaan / Pendidikan";

    bodyHtml = `
      <p>Yang bertanda tangan di bawah ini, Dokter pada <strong>${esc(clinicName)}</strong>, menerangkan bahwa telah memeriksa kesehatan:</p>
      <table class="info-table">
        <tr><td class="label">Nama Lengkap</td><td class="sep">:</td><td><strong>${esc(patient.name)}</strong></td></tr>
        <tr><td class="label">No. Rekam Medis</td><td class="sep">:</td><td>${esc(patient.medicalRecordNumber)}</td></tr>
        <tr><td class="label">Umur / Jenis Kelamin</td><td class="sep">:</td><td>${age} Tahun / ${esc(genderLabel)}</td></tr>
        <tr><td class="label">Alamat</td><td class="sep">:</td><td>${esc(patient.address || "-")}</td></tr>
      </table>
      <div class="vitals-box">
        <strong>Hasil Pemeriksaan Fisik &amp; Tanda Vital:</strong>
        <table class="info-table" style="margin-top:8px;margin-bottom:0">
          <tr><td class="label">Tekanan Darah</td><td class="sep">:</td><td>${esc(rec?.bloodPressure || "-")} mmHg</td></tr>
          <tr><td class="label">Suhu Tubuh</td><td class="sep">:</td><td>${rec?.bodyTemperature != null ? `${esc(rec.bodyTemperature)} °C` : "-"}</td></tr>
          <tr><td class="label">Berat Badan</td><td class="sep">:</td><td>${rec?.bodyWeight != null ? `${esc(rec.bodyWeight)} kg` : "-"}</td></tr>
          <tr><td class="label">Denyut Nadi</td><td class="sep">:</td><td>${rec?.pulseRate != null ? `${esc(rec.pulseRate)} bpm` : "-"}</td></tr>
        </table>
      </div>
      <p>
        Berdasarkan hasil pemeriksaan fisik saat ini, yang bersangkutan dinyatakan dalam kondisi <strong>SEHAT JASMANI</strong>.
        Surat keterangan ini diterbitkan untuk keperluan: <strong>${esc(purpose)}</strong>.
      </p>
      <p>Demikian surat keterangan sehat ini dibuat agar dapat dipergunakan sebagaimana mestinya.</p>
    `;
  } else {
    title = "SURAT RUJUKAN MEDIS";
    const targetFacility =
      (url.searchParams.get("targetFacility") || "").trim().slice(0, 150) ||
      "RSUD / Rumah Sakit Rujukan Terdekat";
    const targetPoli =
      (url.searchParams.get("targetPoli") || "").trim().slice(0, 120) ||
      "Poli Spesialis Terkait";
    const reason =
      (url.searchParams.get("reason") || "").trim().slice(0, 500) ||
      rec?.assessment ||
      appointment.chiefComplaint ||
      "Memerlukan pemeriksaan dan penanganan dokter spesialis lebih lanjut.";

    bodyHtml = `
      <p>Kepada Yth.<br><strong>Dokter Jaga / ${esc(targetPoli)}</strong><br><strong>${esc(targetFacility)}</strong><br>Di Tempat</p>
      <p>Dengan hormat, bersama surat ini kami mohon pemeriksaan dan penanganan lebih lanjut terhadap pasien:</p>
      <table class="info-table">
        <tr><td class="label">Nama Lengkap</td><td class="sep">:</td><td><strong>${esc(patient.name)}</strong></td></tr>
        <tr><td class="label">No. Rekam Medis</td><td class="sep">:</td><td>${esc(patient.medicalRecordNumber)}</td></tr>
        <tr><td class="label">Umur / Jenis Kelamin</td><td class="sep">:</td><td>${age} Tahun / ${esc(genderLabel)}</td></tr>
        <tr><td class="label">Alamat</td><td class="sep">:</td><td>${esc(patient.address || "-")}</td></tr>
        <tr><td class="label">Keluhan Utama</td><td class="sep">:</td><td>${esc(appointment.chiefComplaint || rec?.subjective || "-")}</td></tr>
        <tr><td class="label">Tanda Vital</td><td class="sep">:</td><td>TD: ${esc(rec?.bloodPressure || "-")} mmHg · Suhu: ${rec?.bodyTemperature ?? "-"} °C · Nadi: ${rec?.pulseRate ?? "-"} bpm</td></tr>
        <tr><td class="label">Diagnosis / Alasan Rujukan</td><td class="sep">:</td><td><strong>${esc(reason)}</strong></td></tr>
        ${
          rec?.plan
            ? `<tr><td class="label">Tindakan Awal / Terapi</td><td class="sep">:</td><td>${esc(rec.plan)}</td></tr>`
            : ""
        }
      </table>
      <p>Atas perhatian dan kerja sama sejawat, kami ucapkan terima kasih.</p>
    `;
  }

  const html = `<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${esc(title)} - ${esc(patient.name)}</title>
  <style>
    * { box-sizing: border-box; }
    body {
      font-family: "Times New Roman", Times, serif;
      color: #111827;
      background: #f3f4f6;
      margin: 0;
      padding: 24px 16px;
      line-height: 1.6;
      font-size: 14px;
    }
    .toolbar {
      max-width: 780px;
      margin: 0 auto 16px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      background: #ffffff;
      border: 1px solid #e5e7eb;
      border-radius: 10px;
      padding: 10px 16px;
      font-family: system-ui, -apple-system, sans-serif;
    }
    .toolbar span { font-size: 13px; color: #374151; font-weight: 600; }
    .btn-print {
      background: #0f766e;
      color: #ffffff;
      border: none;
      border-radius: 8px;
      padding: 8px 16px;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
    }
    .btn-print:hover { background: #115e59; }
    .sheet {
      max-width: 780px;
      margin: 0 auto;
      background: #ffffff;
      padding: 40px 48px;
      border: 1px solid #e5e7eb;
      box-shadow: 0 4px 12px rgba(0, 0, 0, 0.05);
    }
    .letterhead {
      text-align: center;
      border-bottom: 3px double #111827;
      padding-bottom: 14px;
      margin-bottom: 24px;
    }
    .letterhead h1 {
      margin: 0;
      font-size: 22px;
      letter-spacing: 0.5px;
      text-transform: uppercase;
      color: #0f766e;
    }
    .letterhead p {
      margin: 3px 0 0;
      font-size: 12px;
      color: #374151;
    }
    .doc-title {
      text-align: center;
      margin-bottom: 24px;
    }
    .doc-title h2 {
      margin: 0;
      font-size: 17px;
      text-decoration: underline;
      letter-spacing: 0.5px;
    }
    .doc-title .doc-no {
      margin: 4px 0 0;
      font-size: 13px;
      color: #374151;
    }
    .info-table {
      width: 100%;
      border-collapse: collapse;
      margin: 14px 0 18px;
    }
    .info-table td {
      padding: 4px 6px;
      vertical-align: top;
    }
    .info-table td.label { width: 190px; }
    .info-table td.sep { width: 16px; text-align: center; }
    .vitals-box {
      border: 1px solid #d1d5db;
      background: #f9fafb;
      padding: 12px 16px;
      border-radius: 6px;
      margin: 14px 0 18px;
    }
    .signature-wrap {
      margin-top: 40px;
      display: flex;
      justify-content: flex-end;
    }
    .signature-box {
      width: 260px;
      text-align: center;
    }
    .signature-space {
      height: 72px;
    }
    @media print {
      body { background: #ffffff; padding: 0; }
      .toolbar { display: none !important; }
      .sheet { box-shadow: none; border: none; padding: 16px 24px; max-width: 100%; }
    }
  </style>
</head>
<body>
  <div class="toolbar">
    <span>Dokumen Siap Cetak · ${esc(title)}</span>
    <button type="button" id="print-btn" class="btn-print">Cetak / Simpan PDF</button>
  </div>
  <main class="sheet">
    <header class="letterhead">
      <h1>${esc(clinicName)}</h1>
      <p>${esc(clinicAddress)}</p>
      <p>Telp: ${esc(clinicPhone)} · Email: ${esc(clinicEmail)}</p>
    </header>

    <div class="doc-title">
      <h2>${esc(title)}</h2>
      <p class="doc-no">Nomor: ${esc(letterNumber)}</p>
    </div>

    <section>
      ${bodyHtml}
    </section>

    <footer class="signature-wrap">
      <div class="signature-box">
        <p style="margin:0">${esc(todayLabel)}</p>
        <p style="margin:2px 0 0">Dokter Pemeriksa,</p>
        <div class="signature-space"></div>
        <p style="margin:0;font-weight:bold;text-decoration:underline">${esc(appointment.doctor.name)}</p>
      </div>
    </footer>
  </main>
  <script>
    document.getElementById("print-btn")?.addEventListener("click", function () {
      window.print();
    });
  </script>
</body>
</html>`;

  return new Response(html, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy":
        "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'",
    },
  });
}
