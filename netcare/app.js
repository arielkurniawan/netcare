// GANTI dengan nomor WhatsApp admin, format 628xxxxxxxxxx
const WA_ADMIN = "628962377080";

// ====================
// STATE MANAGEMENT
// ====================

const state = {
  loggedIn: false,
  role: null, // 'user' atau 'admin'
  profile: null,
  customerId: null,
  adminEditId: null,
  tab: "home",
  route: "login",
  complaint: { type: "Internet lambat", description: "" },
  ticket: null,
  paid: false,
  waHistory: [], // { time, phone, message }
  bellReminder: "H-1", // H-1 / H-3 / Hari-H
};

// Data diambil dari database MySQL lewat api.php
let customersDB = [];
let pakets = [];

// Salinan data terakhir di server, supaya yang dikirim hanya yang berubah
let lama = { customers: new Map(), pakets: "", ticket: "" };
let antrean = Promise.resolve();

async function api(aksi, body) {
  const res = await fetch(
    "api.php?aksi=" + aksi,
    body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : { cache: "no-store" }
  );
  const data = await res.json();
  if (!res.ok) throw Object.assign(new Error(data.error), { status: res.status });
  return data;
}

function pakaiData(d) {
  customersDB = d.customers;
  pakets = d.pakets;
  state.loggedIn = true;
  state.role = d.role;
  state.customerId = d.customerId || null;
  state.profile = customerByState() || null;
  state.ticket = d.ticket;
  state.waHistory = d.waHistory.map((w) => ({ ...w, tersimpan: true }));
  lama = {
    customers: new Map(customersDB.map((c) => [c.id, JSON.stringify(c)])),
    pakets: JSON.stringify(pakets),
    ticket: state.ticket?.id || "",
  };
  // Samakan tagihan yang belum lunas dengan harga paket
  customersDB.forEach((c) => { if (!c.paid && hargaPaket(c.package)) c.bill = hargaPaket(c.package); });
}

function simpan() {
  if (!state.loggedIn) return;
  const customers = customersDB.filter((c) => lama.customers.get(c.id) !== JSON.stringify(c));
  const paketBaru = JSON.stringify(pakets);
  const waBaru = state.waHistory.filter((w) => !w.tersimpan).reverse();
  const ticket = state.ticket && state.ticket.id !== lama.ticket ? state.ticket : null;
  const paketBerubah = state.role === "admin" && paketBaru !== lama.pakets;
  if (!customers.length && !paketBerubah && !waBaru.length && !ticket) return;

  const body = JSON.parse(JSON.stringify({ customers, pakets: paketBerubah ? pakets : null, waBaru, ticket }));
  customers.forEach((c) => lama.customers.set(c.id, JSON.stringify(c)));
  lama.pakets = paketBaru;
  if (ticket) lama.ticket = ticket.id;
  waBaru.forEach((w) => (w.tersimpan = true));

  antrean = antrean
    .then(() => api("simpan", body))
    .catch(() => toast("Gagal menyimpan. Periksa koneksi lalu muat ulang halaman."));
}

async function muatData() {
  await antrean;
  pakaiData(await api("data"));
}

const waLink = (phone, message) =>
  "https://wa.me/" + String(phone).replace(/\D/g, "").replace(/^0/, "62") + "?text=" + encodeURIComponent(message);

const rupiah = (n) =>
  new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(n);

const $ = (sel) => document.querySelector(sel);
const app = $("#app");
const tabbar = $("#tabbar");

// ====================
// TOAST
// ====================

function toast(message) {
  const el = $("#toast");
  el.textContent = message;
  el.classList.add("show");
  clearTimeout(toast._t);
  toast._t = setTimeout(() => el.classList.remove("show"), 2600);
}

// ====================
// WHATSAPP SIMULATION
// ====================

function sendWhatsApp(phone, message, tag = "", buka = true) {
  const entry = {
    time: new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" }),
    phone: phone,
    message: message,
    tag: tag,
  };
  state.waHistory.unshift(entry);
  if (state.waHistory.length > 30) state.waHistory.pop();
  simpan();
  if (buka) window.open(waLink(phone, message), "_blank", "noopener");
  toast(buka ? "📱 WhatsApp dibuka. Tekan Kirim di WhatsApp." : "📱 Pesan disiapkan di Log WA.");
  // Render ulang jika sedang di halaman yang menampilkan riwayat WA
  if (state.route === "admin-wa" || state.route === "admin-customers") render();
}

const webLink = () => (typeof location !== "undefined" && location.protocol.startsWith("http") ? `\nBuka: ${location.origin}` : "");
const rincian = (c) =>
  `Nama          : ${c.name}\nNo. pelanggan : ${c.id}\nPaket         : ${c.package}\nPeriode       : ${c.period}\nTotal tagihan : *${rupiah(c.bill)}*\nJatuh tempo   : *${c.dueLabel}*`;

function waWelcomeMessage(c) {
  return `*NETCARE - PENDAFTARAN BERHASIL*\n\nHalo *${c.name}*, selamat bergabung! Akun NetCare Anda sudah aktif.\n\n*Data Akun*\nID login : *${c.id}*\nPassword : *${c.password}*\nEmail    : ${c.email}\n\n*${c.paid ? "Paket Anda" : "Tagihan Anda"}*\n${c.paid ? `${c.package} (lunas)` : rincian(c)}\n\nJaga kerahasiaan password Anda.${webLink()}\n\nTerima kasih,\n_NetCare - Internet Lancar, Layanan Mudah_`;
}

function waBillMessage(c) {
  return `*NETCARE - TAGIHAN INTERNET*\n\nHalo *${c.name}*, berikut tagihan Anda yang *belum lunas*:\n\n${rincian(c)}\n\nPembayaran dapat melalui Transfer Bank, E-Wallet, atau QRIS (lihat menu Tagihan). Abaikan pesan ini jika sudah membayar.${webLink()}\n\nTerima kasih,\n_NetCare_`;
}

function waPaidMessage(c) {
  return `*NETCARE - PEMBAYARAN DITERIMA*\n\nHalo *${c.name}*, pembayaran Anda sudah kami terima.\n\nPaket   : ${c.package}\nPeriode : ${c.period}\nJumlah  : *${rupiah(c.bill)}*\nStatus  : *LUNAS*\n\nTerima kasih,\n_NetCare_`;
}

// Paket WiFi
const opsiPaket = (dipilih) => pakets.map((p) => `<option value="${p.name}" ${p.name === dipilih ? "selected" : ""}>${p.name} - ${rupiah(p.price)}</option>`).join("");
const tanggal = (bulanKe, opsi) => new Date(new Date().getFullYear(), new Date().getMonth() + bulanKe, 20).toLocaleDateString("id-ID", opsi);

const hargaPaket = (nama) => pakets.find((p) => p.name === nama)?.price || 0;
const BULAN = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
const keISO = (label) => {
  const [d, m, y] = String(label).split(" ");
  const i = BULAN.indexOf(m === "Agt" ? "Agu" : m);
  return i < 0 ? "" : `${y}-${String(i + 1).padStart(2, "0")}-${d.padStart(2, "0")}`;
};
const dariISO = (iso) => {
  const t = new Date(iso + "T00:00:00");
  return {
    dueLabel: `${t.getDate()} ${BULAN[t.getMonth()]} ${t.getFullYear()}`,
    period: t.toLocaleDateString("id-ID", { month: "long", year: "numeric" }),
  };
};
const isoDefault = () => {
  const t = new Date();
  const b = new Date(t.getFullYear(), t.getMonth() + 1, 20);
  return `${b.getFullYear()}-${String(b.getMonth() + 1).padStart(2, "0")}-20`;
};
let editPaket = null;
function screenAdminPaket(error) {
  const p = pakets[editPaket];
  const [, nama = p?.name || "", speed = ""] = p?.name.match(/^Paket (.*) (\d+) Mbps$/) || [];
  return `${header("Paket WiFi", "admin-home")}
    <div class="admin-content">
      ${pakets.map((p, i) => `<article class="customer-card"><p class="customer-name">${p.name}</p><p class="customer-meta">${rupiah(p.price)} / bulan</p><button class="btn-small" data-ubah="${i}">Edit</button> <button class="btn-small" data-hapus="${i}">Hapus</button></article>`).join("")}
      <form id="paket-form">
        <h3 class="section-title">${p ? "Edit paket" : "Buat paket baru"}</h3>
        <label class="field"><span>Nama paket</span><input name="name" placeholder="Family" value="${nama}" required maxlength="30" /></label>
        <label class="field"><span>Kecepatan (Mbps)</span><input name="speed" type="number" min="1" value="${speed}" required /></label>
        <label class="field"><span>Harga per bulan (Rp)</span><input name="price" type="number" min="1000" value="${p?.price || ""}" required /></label>
        ${error ? `<p class="error">${error}</p>` : ""}
        <button class="btn btn-primary" type="submit">${p ? "Simpan Perubahan" : "Tambah Paket"}</button>
        ${p ? `<button class="btn btn-ghost" type="button" id="batal-paket">Batal</button>` : ""}
      </form>
    </div>`;
}

let terkirim = [];
function screenAdminKirim() {
  const belum = customersDB.filter((c) => !c.paid && c.status === "aktif");
  const sisa = belum.filter((c) => !terkirim.includes(c.id));
  return `${header("Kirim Tagihan", "admin-home")}
    <div class="admin-content">
      <p class="hint">${belum.length} pelanggan belum lunas, ${sisa.length} belum dibuka. Setiap klik membuka WhatsApp untuk satu pelanggan, lalu tekan Kirim.</p>
      ${sisa.length ? `<button class="btn btn-primary" type="button" id="kirim-next">Kirim ke ${sisa[0].name}</button>` : `<p>Semua tagihan sudah dibuka.</p>`}
    </div>`;
}

// ====================
// QR CODE
// ====================

function generateQRCode(text, elementId) {
  setTimeout(() => {
    const container = document.getElementById(elementId);
    if (container && typeof QRCode !== "undefined") {
      container.innerHTML = "";
      new QRCode(container, {
        text: text,
        width: 220,
        height: 220,
        colorDark: "#1565e0",
        colorLight: "#ffffff",
        correctLevel: QRCode.CorrectLevel.H,
      });
    } else if (container) {
      container.innerHTML = `<div class="qr-fallback">QR ${text}</div>`;
    }
  }, 80);
}

// ====================
// ROUTING
// ====================

function setRoute(route, tab = state.tab, extra = {}) {
  state.route = route;
  state.tab = tab;
  if (route === "admin-edit") state.adminEditId = extra.customerId;
  render(extra);
}

function header(title, backTo) {
  return `
    <header class="page-head">
      ${backTo ? `<button class="back" type="button" data-go="${backTo}" aria-label="Kembali">‹</button>` : ""}
      <h2>${title}</h2>
    </header>`;
}

function tabs(active) {
  const showTabbar = state.loggedIn && state.role === "user";
  tabbar.hidden = !showTabbar;
  if (showTabbar) {
    tabbar.querySelectorAll("button").forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.tab === active);
    });
  }
}

// ====================
// TABBAR NAVIGATION
// ====================

function bindTabbar() {
  tabbar.querySelectorAll("button").forEach((btn) => {
    btn.addEventListener("click", () => {
      const tab = btn.dataset.tab;
      // Rute berdasarkan tab, menjaga konteks
      switch (tab) {
        case "home":
          setRoute("home", "home");
          break;
        case "bill":
          setRoute("user-bill", "bill");
          break;
        case "complaint":
          // Jika ada ticket, langsung ke status; jika tidak, ke form
          setRoute(state.ticket ? "user-status" : "user-complaint", "complaint");
          break;
        case "account":
          setRoute("account", "account");
          break;
      }
    });
  });
}

// ====================
// LOGIN
// ====================

const waAdmin = () => waLink(WA_ADMIN, "Halo Admin NetCare, saya ingin meminta ID dan password akun saya.");

function screenLogin(error = "") {
  tabs(null);
  return `
    <section class="login-wrap">
      <p class="brand">NetCare</p>
      <p class="tag">Internet Lancar, Layanan Mudah.</p>
      <form class="login-card" id="login-form" novalidate>
        <label class="field ${error ? "is-error" : ""}">
          <span>Nama atau ID pelanggan</span>
          <input name="identity" autocomplete="username" placeholder="contoh: Muhammad Rizky atau CUST-001" required />
        </label>
        <label class="field ${error ? "is-error" : ""}">
          <span>Password</span>
          <input name="password" type="password" autocomplete="current-password" placeholder="Masukkan password" required />
        </label>
        ${error ? `<p class="error">${error}</p>` : ""}
        <button class="btn btn-primary" type="submit">Masuk</button>
        <div class="login-hint"><p>Pelanggan: pakai ID dan password yang dikirim lewat WhatsApp.</p></div>
      </form>
      ${WA_ADMIN ? `<div class="qr-login"><a href="${waAdmin()}" target="_blank" rel="noopener">Buka WhatsApp</a></div>` : ""}
    </section>`;
}

// ====================
// USER SCREENS
// ====================

function customerByState() {
  return customersDB.find((c) => c.id === state.customerId);
}

function screenUserHome() {
  tabs("home");
  const customer = customerByState();
  if (!customer) {
    state.loggedIn = false;
    return screenLogin();
  }

  const billCard = customer.paid
    ? `<article class="card">
        <p class="label">Tagihan ${customer.period}</p>
        <p class="value ok">Lunas</p>
        <p class="sub">${rupiah(customer.bill)} · dibayar via aplikasi</p>
      </article>`
    : `<article class="card">
        <p class="label">Tagihan bulan ini</p>
        <p class="value">${rupiah(customer.bill)}</p>
        <p class="sub">Jatuh tempo ${customer.dueLabel}</p>
        <div style="height:14px"></div>
        <button class="btn btn-primary" type="button" data-go="user-bill">Bayar Tagihan</button>
      </article>`;

  return `
    <header class="hero">
      <p class="hello">Selamat datang</p>
      <h2>Halo, ${customer.name}</h2>
    </header>
    <div class="content">
      <article class="card">
        <p class="label">Status WiFi</p>
        <p class="value ok">Terhubung</p>
        <p class="sub">${customer.package}</p>
      </article>
      ${billCard}
      <article class="card">
        <p class="label">Pengaduan terakhir</p>
        <p class="sub">${state.ticket ? state.ticket.id + " · " + state.ticket.status : "Belum ada pengaduan. Laporkan jika WiFi bermasalah."}</p>
        <div style="height:12px"></div>
        <button class="btn btn-ghost" type="button" data-go="${state.ticket ? "user-status" : "user-complaint"}">
          ${state.ticket ? "Lihat status pengaduan" : "Buat pengaduan"}
        </button>
      </article>
      <article class="card">
        <p class="label">Notifikasi WhatsApp</p>
        <p class="sub">${customer.whatsappActive ? `Aktif · reminder tagihan terkirim ke ${customer.whatsapp}` : "Nonaktif"}</p>
      </article>
    </div>`;
}

function screenUserBill() {
  tabs("bill");
  const customer = customerByState();
  if (!customer) return screenLogin();

  if (customer.paid) {
    return `
      ${header("Tagihan")}
      <div class="content">
        <div class="empty card">
          <p class="value ok" style="font-size:40px">✓</p>
          <h3>Tidak ada tagihan</h3>
          <p>Tagihan ${customer.period} sudah lunas.</p>
        </div>
      </div>`;
  }

  return `
    ${header("Tagihan", "home")}
    <div class="content">
      <article class="card">
        <div class="rows">
          <div class="row"><span>Periode</span><strong>${customer.period}</strong></div>
          <div class="row"><span>Paket</span><strong>${customer.package}</strong></div>
          <div class="row"><span>Jatuh tempo</span><strong>${customer.dueLabel}</strong></div>
          <div class="row"><span>Total</span><strong>${rupiah(customer.bill)}</strong></div>
        </div>
      </article>
      <article class="card">
        <p class="label" style="margin-bottom:12px">Metode pembayaran</p>
        <label class="choice"><input type="radio" name="method" value="bank" checked/> Transfer Bank</label>
        <label class="choice"><input type="radio" name="method" value="ewallet" /> E-wallet</label>
        <label class="choice"><input type="radio" name="method" value="qr" /> Scan QR Code</label>
      </article>
      <div id="qr-container" style="display:none; text-align:center; padding:16px; background:#f9fafb; border:1px dashed var(--blue); border-radius:14px; margin:0 0 14px">
        <p class="label">Scan QR untuk membayar ${rupiah(customer.bill)}</p>
        <div id="qrcode-payment" style="display:inline-block; margin:8px 0"></div>
        <p class="hint">Gunakan m-banking / e-wallet untuk memindai</p>
      </div>
      <button class="btn btn-primary" type="button" id="btn-confirm-payment">Lanjutkan Pembayaran</button>
      <p class="hint">Pembayaran dicatat setelah Anda menekan Lanjutkan. Anda masih bisa kembali.</p>
    </div>`;
}

function screenUserReceipt() {
  tabs("bill");
  const customer = customerByState();
  const method = state.lastMethod || "bank";
  const methodLabel = method === "qr" ? "Scan QR Code" : method === "ewallet" ? "E-wallet" : "Transfer Bank";
  return `
    ${header("Bukti Pembayaran", "home")}
    <div class="content">
      <div class="banner">
        <h3>Pembayaran berhasil</h3>
        <p>Terima kasih, tagihan Anda lunas</p>
      </div>
      <article class="card">
        <div class="rows">
          <div class="row"><span>No. transaksi</span><strong>NC-PAY-0001</strong></div>
          <div class="row"><span>Tanggal</span><strong>${new Date().toLocaleDateString("id-ID")}</strong></div>
          <div class="row"><span>Metode</span><strong>${methodLabel}</strong></div>
          <div class="row"><span>Total</span><strong>${rupiah(customer.bill)}</strong></div>
          <div class="row"><span>Pelanggan</span><strong>${customer.name}</strong></div>
        </div>
      </article>
      <button class="btn btn-primary" type="button" id="download">Unduh Bukti</button>
      <button class="btn btn-ghost" type="button" data-go="home">Kembali ke Beranda</button>
    </div>`;
}

function screenUserComplaint(errors = {}) {
  tabs("complaint");
  const { type, description } = state.complaint;
  return `
    ${header("Pengaduan Gangguan", "home")}
    <form class="content" id="complaint-form" novalidate>
      <label class="field ${errors.type ? "is-error" : ""}">
        <span>Jenis gangguan</span>
        <select name="type">
          ${["Internet lambat", "Tidak ada koneksi", "Putus-putus", "Lainnya"]
            .map((item) => `<option ${item === type ? "selected" : ""}>${item}</option>`)
            .join("")}
        </select>
        ${errors.type ? `<p class="error">${errors.type}</p>` : ""}
      </label>
      <label class="field ${errors.description ? "is-error" : ""}">
        <span>Deskripsi</span>
        <textarea name="description" placeholder="Ceritakan gangguan yang dialami">${description}</textarea>
        ${errors.description ? `<p class="error">${errors.description}</p>` : `<p class="hint">Minimal 10 karakter agar teknisi bisa menindaklanjuti.</p>`}
      </label>
      <button class="btn btn-primary" type="submit">Kirim Pengaduan</button>
    </form>`;
}

function screenUserStatus() {
  tabs("complaint");
  const customer = customerByState();
  if (!state.ticket) {
    return `
      ${header("Status Pengaduan")}
      <div class="content">
        <div class="empty card">
          <h3>Belum ada tiket</h3>
          <p>Kirim pengaduan untuk mendapat nomor tiket dan memantau penanganannya.</p>
          <div style="height:14px"></div>
          <button class="btn btn-primary" type="button" data-go="user-complaint">Buat pengaduan</button>
        </div>
      </div>`;
  }
  return `
    ${header("Status Pengaduan", "home")}
    <div class="content">
      <article class="card">
        <p class="label">Nomor tiket</p>
        <p class="value" style="font-size:26px">${state.ticket.id}</p>
        <p class="sub">${state.ticket.type}</p>
      </article>
      <article class="card timeline">
        <div class="step done">
          <div class="rail"><span class="dot"></span><i></i></div>
          <div><strong>Diterima</strong><em>${new Date(state.ticket.created?.replace(" ", "T") || Date.now()).toLocaleDateString("id-ID")}</em></div>
        </div>
        <div class="step now">
          <div class="rail"><span class="dot"></span><i></i></div>
          <div><strong>Diproses</strong><em>Sedang ditangani</em></div>
        </div>
        <div class="step wait">
          <div class="rail"><span class="dot"></span><i></i></div>
          <div><strong>Teknisi menuju lokasi</strong><em>Menunggu</em></div>
        </div>
        <div class="step wait">
          <div class="rail"><span class="dot"></span></div>
          <div><strong>Selesai</strong><em>Menunggu</em></div>
        </div>
      </article>
      <button class="btn btn-ghost" type="button" data-go="home">Kembali ke Beranda</button>
    </div>`;
}

function screenUserAccount() {
  tabs("account");
  const customer = customerByState();
  if (!customer) return screenLogin();

  return `
    ${header("Akun")}
    <div class="content">
      <article class="card">
        <p class="label">Profil Pelanggan</p>
        <p class="value" style="font-size:22px">${customer.name}</p>
        <p class="sub">${customer.email}</p>
        <p class="sub">${customer.phone}</p>
        <p class="sub">${customer.address}</p>
      </article>
      <article class="card">
        <div class="rows">
          <div class="row"><span>Paket</span><strong>${customer.package}</strong></div>
          <div class="row"><span>No. pelanggan</span><strong>${customer.id}</strong></div>
          <div class="row"><span>Status</span><strong class="${customer.status === "aktif" ? "ok" : "warn"}">${customer.status === "aktif" ? "Aktif" : "Nonaktif"}</strong></div>
        </div>
      </article>
      <article class="card">
        <p class="label">Notifikasi WhatsApp</p>
        <label class="choice">
          <input type="checkbox" id="wa-toggle" ${customer.whatsappActive ? "checked" : ""} />
          Terima reminder tagihan via WhatsApp
        </label>
        <p class="sub">Nomor: ${customer.whatsapp}</p>
      </article>
      <button class="btn btn-ghost" type="button" id="logout">Keluar</button>
    </div>`;
}

// ====================
// ADMIN SCREENS
// ====================

function screenAdminDashboard() {
  const active = customersDB.filter((c) => c.status === "aktif").length;
  const unpaid = customersDB.filter((c) => !c.paid);
  const totalUnpaid = unpaid.reduce((s, c) => s + c.bill, 0);
  const paidCount = customersDB.filter((c) => c.paid).length;

  return `
    <header class="admin-header">
      <div class="admin-header-row">
        <div>
          <h2>Admin NetCare</h2>
          <p>Kelola pelanggan &amp; pembayaran</p>
        </div>
        <button class="btn-admin-bell" type="button" id="admin-bell" title="Reminder WhatsApp otomatis">
          🔔
        </button>
      </div>
    </header>
    <div class="admin-content">
      <div class="stats-grid">
        <article class="stat-card">
          <p class="stat-label">Pelanggan Aktif</p>
          <p class="stat-value">${active}</p>
        </article>
        <article class="stat-card">
          <p class="stat-label">Belum Lunas</p>
          <p class="stat-value">${unpaid.length}</p>
          <p class="stat-sub">${rupiah(totalUnpaid)}</p>
        </article>
        <article class="stat-card">
          <p class="stat-label">Lunas</p>
          <p class="stat-value">${paidCount}</p>
        </article>
      </div>

      <div class="admin-menu">
        <button class="btn btn-primary" type="button" data-go="admin-customers">👥 Data Pelanggan</button>
        <button class="btn btn-ghost" type="button" data-go="admin-unpaid">⏳ Pelanggan Belum Lunas</button>
        <button class="btn btn-ghost" type="button" data-go="admin-paid">✅ Pelanggan Lunas</button>
        <button class="btn btn-ghost" type="button" data-go="admin-paket">📶 Buat Paket WiFi</button>
        <button class="btn btn-ghost" type="button" data-go="admin-kirim">📨 Kirim Tagihan Belum Lunas</button>
        <button class="btn btn-ghost" type="button" data-go="admin-wa">📱 Log Notifikasi WA</button>
        <button class="btn btn-ghost" type="button" id="logout-admin">Keluar</button>
      </div>
    </div>`;
}

function screenAdminCustomers(filter) {
  const unpaid = filter === "paid" ? [] : customersDB.filter((c) => !c.paid && (filter || c.status === "aktif"));
  const paid = filter === "unpaid" ? [] : customersDB.filter((c) => c.paid);
  const nonaktif = filter ? [] : customersDB.filter((c) => c.status === "nonaktif");

  const card = (c, badge) => `
    <article class="customer-card ${!c.paid ? "has-debt" : ""}" data-cid="${c.id}">
      <div class="customer-header">
        <div>
          <p class="customer-name">${c.name} <span class="customer-id">${c.id}</span></p>
          <p class="customer-meta">${c.email} · ${c.whatsapp}</p>
        </div>
        <div class="badges">
          <span class="status-badge status-${c.status}">${c.status === "aktif" ? "Aktif" : "Nonaktif"}</span>
          ${badge}
        </div>
      </div>
      <div class="customer-info">
        <p><span class="ci-label">Login</span> ${c.id} / <strong>${c.password}</strong></p>
        <p><a class="wa-link" href="${waLink(c.whatsapp, waWelcomeMessage(c))}" target="_blank" rel="noopener">📨 Kirim akun via WA</a></p>
        <p><span class="ci-label">Paket</span> ${c.package}</p>
        <p><span class="ci-label">Jatuh tempo</span> ${c.dueLabel}</p>
        ${!c.paid ? `<p class="debt"><span class="ci-label">Tagihan</span> ${rupiah(c.bill)} — BELUM LUNAS</p>` : `<p class="paid"><span class="ci-label">Status</span> Lunas</p>`}
      </div>
      <div class="customer-actions">
        <button class="btn-small" data-action="edit" data-id="${c.id}">✏️ Edit</button>
        <button class="btn-small" data-action="toggle-status" data-id="${c.id}">${c.status === "aktif" ? "🚫 Nonaktif" : "✅ Aktif"}</button>
        <a class="btn-small btn-wa-link" href="https://wa.me/${c.whatsapp}" target="_blank" rel="noopener" title="Buka percakapan WhatsApp di HP">💬 Chat WA</a>
        ${!c.paid ? `<button class="btn-small btn-wa-bell" data-action="send-reminder" data-id="${c.id}" title="Kirim pengingat tagihan via WA">🔔 Kirim WA</button>` : ""}
        ${!c.paid ? `<button class="btn-small btn-pay" data-action="receive-payment" data-id="${c.id}">💵 Terima Bayar</button>` : ""}
        ${!c.paid ? `<button class="btn-small btn-qr" data-action="show-qr" data-id="${c.id}">📷 QR</button>` : ""}
      </div>
    </article>`;

  return `
    ${header(filter === "paid" ? "Pelanggan Lunas" : filter === "unpaid" ? "Belum Lunas" : "Data Pelanggan", "admin-home")}
    <div class="admin-content">
      <button class="btn btn-primary" type="button" id="add-customer" style="margin-bottom:14px">＋ Pelanggan Baru</button>

      ${unpaid.length ? `
        <h3 class="section-title warn">Belum Lunas (${unpaid.length})</h3>
        <div class="customers-list">
          ${unpaid.map((c) => card(c, `<span class="status-badge status-unpaid">Belum Lunas</span>`)).join("")}
        </div>` : ""}

      ${paid.length ? `
        <h3 class="section-title">Lunas (${paid.length})</h3>
        <div class="customers-list">
          ${paid.map((c) => card(c, `<span class="status-badge status-paid">Lunas</span>`)).join("")}
        </div>` : ""}

      ${nonaktif.length ? `
        <h3 class="section-title muted">Nonaktif (${nonaktif.length})</h3>
        <div class="customers-list">
          ${nonaktif.map((c) => card(c, `<span class="status-badge status-nonaktif">Nonaktif</span>`)).join("")}
        </div>` : ""}
    </div>`;
}

function screenAdminWaLog() {
  return `
    ${header("Log Notifikasi WA", "admin-home")}
    <div class="admin-content">
      <div class="wa-summary">
        <p>Jenis pesan: <span class="pill">Daftar Baru</span> <span class="pill">Penagihan</span></p>
        <p class="hint">Reminder otomatis dikirim saat jatuh tempo sesuai pengaturan di dashboard (🔔). Pesan di bawah ini simulasi log pengiriman.</p>
        <p class="hint">Klik pada nomor WhatsApp untuk membuka percakapan di HP.</p>
      </div>
      ${state.waHistory.length
        ? `<div class="wa-list">
            ${state.waHistory
              .map(
                (w) => `
                <article class="wa-item">
                  <div class="wa-head">
                    <span class="pill">${w.tag || "Umum"}</span>
                    <a href="${waLink(w.phone, w.message)}" target="_blank" rel="noopener" class="wa-link">📱 Kirim ke ${w.phone}</a>
                  </div>
                  <p class="wa-msg" style="white-space:pre-wrap">${w.message}</p>
                </article>`
              )
              .join("")}
          </div>`
        : `<div class="empty card"><h3>Belum ada notifikasi</h3><p>Pesan WA yang terkirim akan muncul di sini.</p></div>`}
    </div>`;
}

function screenAdminEditCustomer(error = "") {
  const customer = customersDB.find((c) => c.id === state.adminEditId);
  if (!customer) return screenAdminCustomers();

  return `
    ${header("Edit Data Pelanggan", "admin-customers")}
    <form class="admin-content" id="edit-customer-form" novalidate>
      <input type="hidden" name="id" value="${customer.id}" />
      <p class="hint">Melakukan perbaikan input (salah nominal, salah nomor, dll) dan/atau menandai pembayaran.</p>

      <label class="field">
        <span>Nama</span>
        <input name="name" value="${customer.name}" required />
      </label>
      <label class="field">
        <span>Email</span>
        <input name="email" type="email" value="${customer.email}" required />
      </label>
      <label class="field">
        <span>No. Telepon</span>
        <input name="phone" value="${customer.phone}" required />
      </label>
      <label class="field">
        <span>Alamat</span>
        <input name="address" value="${customer.address}" required />
      </label>
      <label class="field">
        <span>Paket</span>
        <select name="package">
          ${opsiPaket(customer.package)}
        </select>
      </label>
      <label class="field">
        <span>Jatuh tempo tagihan</span>
        <input name="due" type="date" value="${keISO(customer.dueLabel)}" required />
      </label>
      <label class="field">
        <span>Tagihan (mengikuti paket)</span>
        <input data-tagihan readonly />
      </label>
      <label class="field">
        <span>No. WhatsApp</span>
        <input name="whatsapp" value="${customer.whatsapp}" required />
      </label>

      <div class="field">
        <span>Simpan &amp; aksi pembayaran</span>
        <label class="choice"><input type="radio" name="pay-action" value="keep" checked /> Simpan saja (status bayar tidak berubah)</label>
        ${!customer.paid ? `<label class="choice"><input type="radio" name="pay-action" value="mark-paid" /> Tandai lunas (admin terima pembayaran)</label>` : ""}
        ${customer.paid ? `<label class="choice"><input type="radio" name="pay-action" value="mark-unpaid" /> Reset ke belum lunas (jika input pembayaran keliru)</label>` : ""}
      </div>

      ${error ? `<p class="error">${error}</p>` : ""}
      <button class="btn btn-primary" type="submit">Simpan Perubahan</button>
      <button class="btn btn-ghost" type="button" data-go="admin-customers">Batal</button>
    </form>`;
}

function screenAdminNewCustomer(error = "") {
  const newId = "CUST-" + String(customersDB.length + 1).padStart(3, "0");
  return `
    ${header("Pelanggan Baru", "admin-customers")}
    <form class="admin-content" id="new-customer-form" novalidate>
      <label class="field ${error ? "is-error" : ""}">
        <span>Nama</span>
        <input name="name" placeholder="Nama lengkap" required />
      </label>
      <label class="field">
        <span>Email</span>
        <input name="email" type="email" placeholder="email@example.com" required />
      </label>
      <label class="field">
        <span>No. Telepon</span>
        <input name="phone" placeholder="62812345678" required />
      </label>
      <label class="field">
        <span>Alamat</span>
        <input name="address" placeholder="Alamat lengkap" required />
      </label>
      <label class="field">
        <span>Paket</span>
        <select name="package">
          ${opsiPaket()}
        </select>
      </label>
      <label class="field">
        <span>Jatuh tempo tagihan</span>
        <input name="due" type="date" value="${isoDefault()}" required />
      </label>
      <label class="field">
        <span>Tagihan (mengikuti paket)</span>
        <input data-tagihan readonly />
      </label>
      <label class="field">
        <span>No. WhatsApp (untuk notifikasi daftar &amp; tagihan)</span>
        <input name="whatsapp" placeholder="628123456789" required />
      </label>
      <label class="field">
        <span>Password pelanggan</span>
        <input name="password" type="text" placeholder="password untuk login" required />
      </label>

      ${error ? `<p class="error">${error}</p>` : ""}
      <p class="hint">ID pelanggan baru: <strong>${newId}</strong>. Setelah tersimpan, WA <em>notifikasi daftar baru</em> akan terkirim otomatis ke nomor pelanggan.</p>
      <button class="btn btn-primary" type="submit">Buat Pelanggan + Kirim WA Daftar</button>
      <button class="btn btn-ghost" type="button" data-go="admin-customers">Batal</button>
    </form>`;
}

function screenAdminQr(customerId) {
  const c = customersDB.find((x) => x.id === customerId);
  if (!c) return screenAdminCustomers();
  const qrPayload = `NETCARE|${c.paymentCode}|${c.bill}|${c.period}`;
  return `
    ${header("Kode QR Pembayaran", "admin-customers")}
    <div class="admin-content">
      <article class="card qr-card">
        <p class="label">${c.name} · ${c.period}</p>
        <p class="value">${rupiah(c.bill)}</p>
        <p class="sub">Jatuh tempo ${c.dueLabel}</p>
        <div id="qrcode-admin" style="display:inline-block; margin:12px 0"></div>
        <p class="hint">Kode: <strong>${c.paymentCode}</strong></p>
      </article>
      <button class="btn btn-ghost" type="button" data-go="admin-customers">Kembali</button>
    </div>`;
}

// ====================
// RENDER
// ====================

function render(extra = {}) {
  const views = {
    login: () => screenLogin(extra.error),
    home: screenUserHome,
    "user-bill": screenUserBill,
    "user-receipt": screenUserReceipt,
    "user-complaint": () => screenUserComplaint(extra.errors || {}),
    "user-status": screenUserStatus,
    account: screenUserAccount,
    "admin-home": screenAdminDashboard,
    "admin-customers": () => screenAdminCustomers(),
    "admin-paid": () => screenAdminCustomers("paid"),
    "admin-unpaid": () => screenAdminCustomers("unpaid"),
    "admin-wa": screenAdminWaLog,
    "admin-paket": () => screenAdminPaket(extra.error),
    "admin-kirim": screenAdminKirim,
    "admin-edit": () => screenAdminEditCustomer(extra.error),
    "admin-new": () => screenAdminNewCustomer(extra.error),
    "admin-qr": () => screenAdminQr(extra.customerId),
  };
  simpan();
  app.innerHTML = (views[state.route] || screenLogin)();
  bind();

  // QR render after DOM
  if (state.route === "user-bill") {
    // QR hanya muncul saat metode qr dipilih
  }
  if (state.route === "admin-qr") {
    const c = customersDB.find((x) => x.id === extra.customerId);
    if (c) generateQRCode(`NETCARE|${c.paymentCode}|${c.bill}|${c.period}`, "qrcode-admin");
  }
}

// ====================
// BIND
// ====================

function bind() {
  const generation = ++bind.generation;
  const alive = () => generation === bind.generation;

  app.querySelectorAll("[data-go]").forEach((el) => {
    el.addEventListener("click", () => {
      const go = el.dataset.go;
      const tab = ["home", "bill", "complaint", "account"].includes(go) ? go : state.tab;
      setRoute(go, tab);
    });
  });

  // LOGIN
  const loginForm = $("#login-form");
  if (loginForm) {
    loginForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      const data = new FormData(loginForm);
      const identity = String(data.get("identity") || "").trim();
      const password = String(data.get("password") || "");

      try {
        await antrean;
        pakaiData(await api("login", { identity, password }));
      } catch (e) {
        render({ error: e.status ? e.message : "Server tidak bisa dihubungi. Buka web lewat http://localhost, bukan klik file." });
        return;
      }
      if (state.role === "admin") {
        setRoute("admin-home");
        toast("Selamat datang, Admin!");
      } else {
        setRoute("home", "home");
        toast(`Halo, ${customerByState().name}!`);
      }
    });
  }

  // USER: metode pembayaran + QR
  app.querySelectorAll('input[name="method"]').forEach((input) => {
    input.addEventListener("change", function () {
      state.lastMethod = this.value;
      const qrContainer = document.getElementById("qr-container");
      if (!qrContainer) return;
      if (this.value === "qr") {
        qrContainer.style.display = "block";
        const c = customerByState();
        generateQRCode(`NETCARE|${c.paymentCode}|${c.bill}|${c.period}`, "qrcode-payment");
      } else {
        qrContainer.style.display = "none";
      }
    });
  });

  // USER: bayar
  const confirmPay = $("#btn-confirm-payment");
  if (confirmPay) {
    confirmPay.addEventListener("click", () => {
      const c = customerByState();
      if (!c) return;
      c.paid = true;
      c.paidMethod = state.lastMethod || "bank";
      state.paid = true;
      sendWhatsApp(c.whatsapp, waPaidMessage(c), "Pembayaran");
      setRoute("user-receipt", "bill");
    });
  }

  // USER: unduh bukti
  const download = $("#download");
  if (download) {
    download.addEventListener("click", () => {
      const c = customerByState();
      const text = [
        "NetCare — Bukti Pembayaran",
        `No. transaksi: NC-PAY-0001`,
        `Tanggal: ${new Date().toLocaleDateString("id-ID")}`,
        `Metode: ${state.lastMethod === "ewallet" ? "E-wallet" : state.lastMethod === "qr" ? "Scan QR Code" : "Transfer Bank"}`,
        `Total: ${rupiah(c.bill)}`,
        `Pelanggan: ${c.name} (${c.id})`,
      ].join("\n");
      const blob = new Blob([text], { type: "text/plain" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "bukti-netcare-NC-PAY-0001.txt";
      a.click();
      URL.revokeObjectURL(url);
      toast("Bukti pembayaran diunduh.");
    });
  }

  // USER: pengaduan
  const complaintForm = $("#complaint-form");
  if (complaintForm) {
    complaintForm.addEventListener("submit", (event) => {
      event.preventDefault();
      const data = new FormData(complaintForm);
      const type = String(data.get("type") || "");
      const description = String(data.get("description") || "").trim();
      state.complaint = { type, description };

      const errors = {};
      if (!type) errors.type = "Pilih jenis gangguan.";
      if (description.length < 10) errors.description = "Deskripsi gangguan wajib diisi.";
      if (Object.keys(errors).length) {
        render({ errors });
        return;
      }

      state.ticket = {
        id: "NC-" + Date.now().toString().slice(-6),
        type,
        description,
        status: "Diproses",
      };
      toast("Pengaduan terkirim! Nomor tiket: " + state.ticket.id);
      setRoute("user-status", "complaint");
    });
  }

  // USER: toggle WA
  const waToggle = $("#wa-toggle");
  if (waToggle) {
    waToggle.addEventListener("change", function () {
      const c = customerByState();
      c.whatsappActive = this.checked;
      toast(c.whatsappActive ? "Reminder WA diaktifkan." : "Reminder WA dinonaktifkan.");
      setRoute("account", "account");
    });
  }

  // USER: logout
  const logoutBtn = $("#logout");
  if (logoutBtn) {
    logoutBtn.addEventListener("click", () => {
      state.loggedIn = false;
      state.role = null;
      state.customerId = null;
      state.ticket = null;
      antrean = antrean.then(() => api("logout", {})).catch(() => {});
      setRoute("login");
      toast("Anda telah keluar.");
    });
  }

  // ADMIN: logout
  const logoutAdminBtn = $("#logout-admin");
  if (logoutAdminBtn) {
    logoutAdminBtn.addEventListener("click", () => {
      state.loggedIn = false;
      state.role = null;
      state.customerId = null;
      antrean = antrean.then(() => api("logout", {})).catch(() => {});
      setRoute("login");
      toast("Anda telah keluar.");
    });
  }

  // ADMIN: tombol bell → simulasi kirim reminder otomatis
  const bell = $("#admin-bell");
  if (bell) {
    bell.addEventListener("click", () => {
      let sent = 0;
      customersDB.forEach((c) => {
        if (!c.paid && c.status === "aktif" && c.whatsappActive) {
          sendWhatsApp(c.whatsapp, waBillMessage(c), "Reminder Jatuh Tempo", false);
          sent++;
        }
      });
      if (sent === 0) toast("Tidak ada pelanggan belum lunas yang perlu diingatkan.");
      else toast(`${sent} pesan disiapkan. Buka Log WA untuk mengirim satu per satu.`);
      render();
    });
  }

  $("#paket-form")?.addEventListener("submit", (event) => {
    event.preventDefault();
    const d = new FormData(event.target);
    const nama = String(d.get("name")).replace(/[<>"&]/g, "").trim();
    const speed = parseInt(d.get("speed"), 10);
    const price = parseInt(d.get("price"), 10);
    const name = `Paket ${nama} ${speed} Mbps`;
    const lama = pakets[editPaket];
    if (!nama || !(speed > 0) || !(price > 0) || pakets.some((p) => p !== lama && p.name === name)) return render({ error: "Data tidak valid atau paket sudah ada." });
    if (lama) {
      customersDB.filter((c) => c.package === lama.name).forEach((c) => {
        c.package = name;
        if (!c.paid) c.bill = price;
      });
      pakets[editPaket] = { name, price };
    } else pakets.push({ name, price });
    editPaket = null;
    render();
    toast(lama ? "Paket diperbarui." : "Paket ditambahkan.");
  });
  app.querySelectorAll("[data-ubah]").forEach((btn) =>
    btn.addEventListener("click", () => {
      editPaket = Number(btn.dataset.ubah);
      render();
      $("#paket-form").scrollIntoView();
    })
  );
  $("#batal-paket")?.addEventListener("click", () => { editPaket = null; render(); });
  app.querySelectorAll('select[name="package"]').forEach((sel) => {
    const isi = () => { sel.form.querySelector("[data-tagihan]").value = rupiah(hargaPaket(sel.value)); };
    sel.addEventListener("change", isi);
    isi();
  });
  app.querySelectorAll("[data-hapus]").forEach((btn) =>
    btn.addEventListener("click", () => {
      const p = pakets[btn.dataset.hapus];
      if (pakets.length < 2 || customersDB.some((c) => c.package === p.name)) return toast("Paket masih dipakai atau tinggal satu.");
      pakets.splice(btn.dataset.hapus, 1);
      editPaket = null;
      render();
    })
  );
  $("#kirim-next")?.addEventListener("click", () => {
    const c = customersDB.find((x) => !x.paid && x.status === "aktif" && !terkirim.includes(x.id));
    if (!c) return;
    terkirim.push(c.id);
    sendWhatsApp(c.whatsapp, waBillMessage(c), "Penagihan");
    render();
  });

  // ADMIN: tambah pelanggan
  const addCustomerBtn = $("#add-customer");
  if (addCustomerBtn) {
    addCustomerBtn.addEventListener("click", () => setRoute("admin-new"));
  }

  // ADMIN: form pelanggan baru
  const newForm = $("#new-customer-form");
  if (newForm) {
    newForm.addEventListener("submit", (event) => {
      event.preventDefault();
      const d = new FormData(newForm);
      const billVal = hargaPaket(d.get("package"));
      const tempo = dariISO(d.get("due") || isoDefault());
      const password = String(d.get("password") || "").trim();
      const email = String(d.get("email") || "").trim();
      const whatsapp = String(d.get("whatsapp") || "").trim();

      const errors = {};
      if (!d.get("name")) errors.name = "Nama wajib diisi.";
      if (!email) errors.email = "Email wajib diisi.";
      if (!whatsapp || whatsapp.length < 8) errors.whatsapp = "Nomor WhatsApp minimal 8 digit.";
      if (!billVal || billVal <= 0) errors.bill = "Tagihan harus angka > 0.";
      if (!password || password.length < 4) errors.password = "Password minimal 4 karakter.";
      if (Object.keys(errors).length) {
        render({ error: Object.values(errors)[0] });
        return;
      }

      const newId = "CUST-" + String(customersDB.length + 1).padStart(3, "0");
      const newCustomer = {
        id: newId,
        name: String(d.get("name")).replace(/[<>"&]/g, ""),
        email,
        phone: d.get("phone"),
        password,
        address: d.get("address"),
        package: d.get("package"),
        period: tempo.period,
        dueLabel: tempo.dueLabel,
        bill: billVal,
        status: "aktif",
        paid: false,
        whatsapp,
        whatsappActive: true,
        paymentCode: "NETCARE-" + String(customersDB.length + 1).padStart(3, "0"),
      };
      customersDB.push(newCustomer);

      // 1) WA notifikasi daftar baru
      sendWhatsApp(newCustomer.whatsapp, waWelcomeMessage(newCustomer), "Daftar Baru");
      // 2) WA notifikasi penagihan (tagihan pertama)
      sendWhatsApp(newCustomer.whatsapp, waBillMessage(newCustomer), "Penagihan", false);

      
      setRoute("admin-customers");
    });
  }

  // ADMIN: form edit pelanggan
  const editForm = $("#edit-customer-form");
  if (editForm) {
    editForm.addEventListener("submit", (event) => {
      event.preventDefault();
      const d = new FormData(editForm);
      const billVal = hargaPaket(d.get("package"));
      if (!d.get("due")) return render({ error: "Jatuh tempo wajib diisi." });
      if (!billVal || billVal <= 0) {
        render({ error: "Tagihan harus angka > 0. Periksa input pembayaran." });
        return;
      }
      const customer = customersDB.find((c) => c.id === d.get("id"));
      if (!customer) return;

      customer.name = String(d.get("name")).replace(/[<>"&]/g, "");
      customer.email = d.get("email");
      customer.phone = d.get("phone");
      customer.address = d.get("address");
      customer.package = d.get("package");
      Object.assign(customer, dariISO(d.get("due")));
      if (!customer.paid || customer.bill !== billVal) customer.bill = billVal;
      customer.whatsapp = d.get("whatsapp");

      const action = d.get("pay-action") || "keep";
      if (action === "mark-paid" && !customer.paid) {
        customer.paid = true;
        sendWhatsApp(customer.whatsapp, waPaidMessage(customer), "Pembayaran");
      } else if (action === "mark-unpaid" && customer.paid) {
        customer.paid = false;
        sendWhatsApp(customer.whatsapp, waBillMessage(customer), "Penagihan");
      }
      toast("Data pelanggan diperbarui.");
      setRoute("admin-customers");
    });
  }

  // ADMIN: aksi kartu pelanggan
  app.querySelectorAll("[data-action]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const action = btn.dataset.action;
      const id = btn.dataset.id;

      if (action === "edit") {
        setRoute("admin-edit", "bill", { customerId: id });
      } else if (action === "toggle-status") {
        const c = customersDB.find((x) => x.id === id);
        if (!c) return;
        c.status = c.status === "aktif" ? "nonaktif" : "aktif";
        toast(`${c.name} → ${c.status === "aktif" ? "Aktif" : "Nonaktif"}`);
        setRoute("admin-customers");
      } else if (action === "receive-payment") {
        const c = customersDB.find((x) => x.id === id);
        if (!c || c.paid) return;
        c.paid = true;
        sendWhatsApp(c.whatsapp, waPaidMessage(c), "Pembayaran");
        toast(`Pembayaran ${c.name} dicatat lunas.`);
        setRoute("admin-customers");
      } else if (action === "show-qr") {
        setRoute("admin-qr", "bill", { customerId: id });
      } else if (action === "send-reminder") {
        const c = customersDB.find((x) => x.id === id);
        if (!c) return;
        sendWhatsApp(c.whatsapp, waBillMessage(c), "Reminder Jatuh Tempo");
        
      }
    });
  });
}

// ====================
// INIT
// ====================

bind.generation = 0;
bindTabbar();

// Saat web dibuka lagi, lanjutkan sesi login sebelumnya
muatData()
  .then(() => (state.role === "admin" ? setRoute("admin-home") : setRoute("home", "home")))
  .catch((e) => render(e.status === 401 ? {} : { error: e.status ? e.message : "Server tidak bisa dihubungi. Buka web lewat http://localhost, bukan klik file." }));

// Perbarui data saat kembali ke tab ini (kecuali sedang mengisi formulir)
window.addEventListener("focus", () => {
  const form = ["login", "admin-edit", "admin-new", "admin-paket", "user-complaint", "user-bill", "user-receipt", "admin-qr"];
  if (!state.loggedIn || form.includes(state.route)) return;
  muatData().then(() => render()).catch(() => {});
});
