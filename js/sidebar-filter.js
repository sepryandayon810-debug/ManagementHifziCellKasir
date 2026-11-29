// js/sidebar-filter.js - Role-Based Menu Filter
function applyRoleRulesUI(role) {
  const r = String(role || "kasir").toLowerCase();
  const roleEl = document.getElementById("userRole");
  if (roleEl) roleEl.textContent = r.toUpperCase();
  if (r === "developer" || r === "owner") return;
  if (r === "admin") {
    hideMenuItem('[data-menu="penggajian"]');
    hideMenuItem('[data-menu="reset"]');
    hideMenuItem('[data-menu="setting"]');
    hideMenuItem('[data-menu="log-aktivitas"]');
    hideMenuItem('[data-menu="backup"]');
    return;
  }
  if (r === "kasir") {
    hideMenuItem('[data-menu="pembelian"]');
    hideMenuItem('[data-menu="laporan"]');
    hideMenuItem('[data-menu="laporan-stok"]');
    hideMenuItem('[data-menu="laporan-terlaris"]');
    hideMenuItem('[data-menu="telegram"]');
    hideMenuItem('[data-menu="pelanggan"]');
    hideMenuItem('[data-menu="setting"]');
    hideMenuItem('[data-menu="penggajian"]');
    hideMenuItem('[data-menu="backup"]');
    hideMenuItem('[data-menu="reset"]');
    hideMenuItem('[data-menu="log-aktivitas"]');
    const labaEl = document.getElementById("totalLaba");
    if (labaEl) { const card = labaEl.closest(".stat-card"); if (card) card.style.display = "none"; }
    const modalEl = document.getElementById("modalAwal");
    if (modalEl) { const card = modalEl.closest(".stat-card"); if (card) card.style.display = "none"; }
  }
}

function applyMenuVisibility() {
  // 1. Terapkan role tersimpan SEGERA (0 ms, tanpa nunggu jaringan)
  try {
    const cachedRole = localStorage.getItem("webpos_user_role");
    const effectiveCached = (cachedRole && typeof window.getEffectiveUserRole === "function") ? window.getEffectiveUserRole(cachedRole) : cachedRole;
    if (effectiveCached) applyRoleRulesUI(effectiveCached);
  } catch (e) {}

  if (typeof auth === "undefined" || typeof db === "undefined") return;
  auth.onAuthStateChanged(user => {
    if (!user) return;
    db.collection("users").doc(user.uid).get().then(doc => {
      if (!doc.exists) return;
      const uData = doc.data() || {};
      const realRole = (uData.role || "kasir").toLowerCase();
      const isSim = (realRole === "developer" && typeof window.isDevRoleSimActive === "function" && window.isDevRoleSimActive());
      const role = (typeof window.getEffectiveUserRole === "function") ? window.getEffectiveUserRole(realRole) : realRole;
      try {
        localStorage.setItem("webpos_user_role", realRole);
        if (!isSim && uData.permissions && typeof uData.permissions === "object") {
          localStorage.setItem("webpos_user_permissions", JSON.stringify(uData.permissions));
        }
      } catch (e) {}
      
      window.currentUserRole = role;
      if (typeof window.RoleGuard !== "undefined" && typeof window.RoleGuard.apply === "function") {
        const roleEl = document.getElementById("userRole");
        if (roleEl) roleEl.textContent = role.toUpperCase();
        window.RoleGuard.apply(role);
      } else {
        applyRoleRulesUI(role);
      }
    }).catch(err => console.error("Role filter error:", err));
  });
}

function hideMenuItem(selector) {
  document.querySelectorAll(selector).forEach(el => {
    const parentNav = el.closest(".nav-item") || el.closest("li") || el;
    parentNav.style.display = "none";
  });
  if (String(selector || "").indexOf("setting") !== -1) {
    document.querySelectorAll('.mobile-bar a[href*="page-setting.html"], .mobile-nav-item[href*="setting"]').forEach(m => {
      m.style.display = "none";
    });
  }
}

// ==============================================================
// 🎨 GLOBAL THEME ENGINE: 15 WARNA + 15 CORAK + 15 GAYA TULISAN
// ==============================================================
(function initGlobalThemeStyles() {
  const savedStyle = localStorage.getItem("webpos_theme_style") || "standard";
  const savedColor = localStorage.getItem("webpos_theme_color") || "indigo";
  const savedFont  = localStorage.getItem("webpos_theme_font") || "jakarta";
  
  document.documentElement.setAttribute("data-theme-style", savedStyle);
  document.documentElement.setAttribute("data-theme-color", savedColor);
  document.documentElement.setAttribute("data-theme-font", savedFont);

  // 1. Muat HANYA 1 Google Font yang aktif (hemat 15x trafik di tiap pindah halaman! Semua 15 font hanya dimuat di page-setting.html)
  if (!document.getElementById("webposGoogleFonts")) {
    const isSettingPage = /page-setting\.html/i.test(window.location.pathname || "");
    const fontMap = {
      poppins: "Poppins:wght@400;500;600;700",
      inter: "Inter:wght@400;500;600;700",
      outfit: "Outfit:wght@400;500;600;700",
      dmsans: "DM+Sans:wght@400;500;700",
      roboto: "Roboto:wght@400;500;700",
      space: "Space+Grotesk:wght@500;700",
      mono: "Courier+Prime:wght@400;700",
      manrope: "Manrope:wght@500;700;800",
      nunito: "Nunito:wght@500;600;700;800",
      quicksand: "Quicksand:wght@500;600;700",
      montserrat: "Montserrat:wght@500;600;700",
      rubik: "Rubik:wght@500;600;700",
      playfair: "Playfair+Display:wght@600;700;800",
      hand: "Patrick+Hand"
    };
    const allFontsHref = "https://fonts.googleapis.com/css2?family=Courier+Prime:wght@400;700&family=DM+Sans:wght@400;500;700&family=Inter:wght@400;500;600;700&family=Manrope:wght@500;700;800&family=Montserrat:wght@500;600;700&family=Nunito:wght@500;600;700;800&family=Outfit:wght@400;500;600;700&family=Patrick+Hand&family=Playfair+Display:wght@600;700;800&family=Plus+Jakarta+Sans:wght@400;500;600;700;800&family=Poppins:wght@400;500;600;700&family=Quicksand:wght@500;600;700&family=Roboto:wght@400;500;700&family=Rubik:wght@500;600;700&family=Space+Grotesk:wght@500;700&display=swap";
    const targetHref = isSettingPage ? allFontsHref : (fontMap[savedFont] ? "https://fonts.googleapis.com/css2?family=" + fontMap[savedFont] + "&display=swap" : "");
    if (targetHref) {
      const fontLink = document.createElement("link");
      fontLink.id = "webposGoogleFonts";
      fontLink.rel = "stylesheet";
      fontLink.href = targetHref;
      document.head.appendChild(fontLink);
    }
  }
  
  const css = `
    /* ===== 15 PILIHAN GAYA TULISAN (FONT) GLOBAL ===== */
    :root { --font-family: 'Plus Jakarta Sans', sans-serif; }
    [data-theme-font="jakarta"]    { --font-family: 'Plus Jakarta Sans', sans-serif; }
    [data-theme-font="poppins"]    { --font-family: 'Poppins', sans-serif; }
    [data-theme-font="inter"]      { --font-family: 'Inter', sans-serif; }
    [data-theme-font="outfit"]     { --font-family: 'Outfit', sans-serif; }
    [data-theme-font="dmsans"]     { --font-family: 'DM Sans', sans-serif; }
    [data-theme-font="roboto"]     { --font-family: 'Roboto', sans-serif; }
    [data-theme-font="space"]      { --font-family: 'Space Grotesk', sans-serif; }
    [data-theme-font="mono"]       { --font-family: 'Courier Prime', monospace; }
    [data-theme-font="manrope"]    { --font-family: 'Manrope', sans-serif; }
    [data-theme-font="nunito"]     { --font-family: 'Nunito', sans-serif; }
    [data-theme-font="quicksand"]  { --font-family: 'Quicksand', sans-serif; }
    [data-theme-font="montserrat"] { --font-family: 'Montserrat', sans-serif; }
    [data-theme-font="rubik"]      { --font-family: 'Rubik', sans-serif; }
    [data-theme-font="playfair"]   { --font-family: 'Playfair Display', serif; }
    [data-theme-font="hand"]       { --font-family: 'Patrick Hand', cursive; }

    /* Terapkan font ke semua teks (tetap aman untuk ikon FontAwesome) */
    body, input, select, textarea, button, .logo-text, .nav-link span, .card, .btn, .stat-value, .produk-name, .table {
      font-family: var(--font-family) !important;
    }
    i, .fas, .fab, .far, .fa {
      font-family: "Font Awesome 6 Free", "Font Awesome 6 Brands", sans-serif !important;
    }

    /* ===== 6 TEMA DASAR TAMBAHAN GLOBAL (SELAIN LIGHT & DARK) ===== */
    [data-theme="midnight"] {
      --bg-base: #070d1f; --bg-body: #070d1f; --bg-primary: #070d1f;
      --bg-surface: #0f1a36; --bg-card: #0f1a36; --bg-secondary: #162447;
      --bg-subtle: #162447; --bg-input: #162447;
      --border: #253864; --border-color: #253864;
      --text-main: #eef4ff; --text-primary: #eef4ff;
      --text-muted: #93acd4; --text-secondary: #93acd4; --text-sub: #b4c8e8;
    }
    [data-theme="emerald"] {
      --bg-base: #041712; --bg-body: #041712; --bg-primary: #041712;
      --bg-surface: #08241c; --bg-card: #08241c; --bg-secondary: #0f362b;
      --bg-subtle: #0f362b; --bg-input: #0f362b;
      --border: #1a4d3e; --border-color: #1a4d3e;
      --text-main: #ecfdf5; --text-primary: #ecfdf5;
      --text-muted: #86c7b4; --text-secondary: #86c7b4; --text-sub: #a7dfd0;
    }
    [data-theme="oled"] {
      --bg-base: #000000; --bg-body: #000000; --bg-primary: #000000;
      --bg-surface: #0a0a0c; --bg-card: #0a0a0c; --bg-secondary: #141418;
      --bg-subtle: #141418; --bg-input: #141418;
      --border: #26262e; --border-color: #26262e;
      --text-main: #f8fafc; --text-primary: #f8fafc;
      --text-muted: #94a3b8; --text-secondary: #94a3b8; --text-sub: #cbd5e1;
    }
    [data-theme="sepia"] {
      --bg-base: #f6efe2; --bg-body: #f6efe2; --bg-primary: #f6efe2;
      --bg-surface: #fffbf2; --bg-card: #fffbf2; --bg-secondary: #ede2ce;
      --bg-subtle: #ede2ce; --bg-input: #fffdf8;
      --border: #dfd0b6; --border-color: #dfd0b6;
      --text-main: #3b2d1f; --text-primary: #3b2d1f;
      --text-muted: #7c6751; --text-secondary: #7c6751; --text-sub: #5c4936;
    }
    [data-theme="ocean"] {
      --bg-base: #eef7fd; --bg-body: #eef7fd; --bg-primary: #eef7fd;
      --bg-surface: #ffffff; --bg-card: #ffffff; --bg-secondary: #dff0fb;
      --bg-subtle: #dff0fb; --bg-input: #f8fcff;
      --border: #c2e0f4; --border-color: #c2e0f4;
      --text-main: #0c2a44; --text-primary: #0c2a44;
      --text-muted: #4b7496; --text-secondary: #4b7496; --text-sub: #2d5575;
    }
    [data-theme="sakura"] {
      --bg-base: #fdf2f6; --bg-body: #fdf2f6; --bg-primary: #fdf2f6;
      --bg-surface: #ffffff; --bg-card: #ffffff; --bg-secondary: #fbe4ed;
      --bg-subtle: #fbe4ed; --bg-input: #fff9fb;
      --border: #f3c8d9; --border-color: #f3c8d9;
      --text-main: #3d1628; --text-primary: #3d1628;
      --text-muted: #8f5670; --text-secondary: #8f5670; --text-sub: #6b364e;
    }

    /* ===== 15 WARNA BRAND POPULER ===== */
    [data-theme-color="dana"]       { --primary: #118eea; --primary-hover: #0b75c4; --primary-light: #e8f4fd; }
    [data-theme-color="gojek"]      { --primary: #00aa13; --primary-hover: #00880f; --primary-light: #e6f7e7; }
    [data-theme-color="shopee"]     { --primary: #ee4d2d; --primary-hover: #d23f21; --primary-light: #fdedea; }
    [data-theme-color="grab"]       { --primary: #00b14f; --primary-hover: #008f40; --primary-light: #e6f7ee; }
    [data-theme-color="bca"]        { --primary: #003893; --primary-hover: #002b70; --primary-light: #e6edf7; }
    [data-theme-color="mandiri"]    { --primary: #003d79; --primary-hover: #002d59; --primary-light: #e6ecf2; }
    [data-theme-color="telkomsel"]  { --primary: #ed0226; --primary-hover: #c4021f; --primary-light: #fde6e9; }
    [data-theme-color="ovo"]        { --primary: #4c3494; --primary-hover: #3d2977; --primary-light: #edeaf4; }
    [data-theme-color="tokopedia"]  { --primary: #03ac0e; --primary-hover: #028a0b; --primary-light: #e6f7e7; }
    [data-theme-color="linkaja"]    { --primary: #e31837; --primary-hover: #ba132c; --primary-light: #fce8eb; }
    [data-theme-color="jago"]       { --primary: #f37021; --primary-hover: #d25b12; --primary-light: #fef1e9; }
    [data-theme-color="maxim"]      { --primary: #eab308; --primary-hover: #ca8a04; --primary-light: #fefce8; }
    [data-theme-color="spotify"]    { --primary: #1db954; --primary-hover: #169c46; --primary-light: #e8f8ee; }
    [data-theme-color="tiktok"]     { --primary: #fe2c55; --primary-hover: #d91c42; --primary-light: #feeaf0; }
    [data-theme-color="indigo"]     { --primary: #4f46e5; --primary-hover: #4338ca; --primary-light: #eef2ff; }

    /* ===== 15 CORAK GAYA DESAIN ===== */
    [data-theme-style="polka"], [data-theme-style="polka"] body, [data-theme-style="polka"] .main-content, [data-theme-style="polka"] .sidebar {
      background-color: var(--bg-base) !important;
      background-image: radial-gradient(circle, var(--primary) 2px, transparent 2px) !important;
      background-size: 18px 18px !important;
    }
    [data-theme-style="grid"], [data-theme-style="grid"] body, [data-theme-style="grid"] .main-content, [data-theme-style="grid"] .sidebar {
      background-image: linear-gradient(to right, color-mix(in srgb, var(--primary) 15%, transparent) 1px, transparent 1px),
                        linear-gradient(to bottom, color-mix(in srgb, var(--primary) 15%, transparent) 1px, transparent 1px) !important;
      background-size: 22px 22px !important;
    }
    [data-theme-style="aura"], [data-theme-style="aura"] body, [data-theme-style="aura"] .main-content, [data-theme-style="aura"] .sidebar {
      background-image: radial-gradient(at 0% 0%, color-mix(in srgb, var(--primary) 18%, transparent) 0px, transparent 55%),
                        radial-gradient(at 100% 100%, rgba(236, 72, 153, 0.18) 0px, transparent 55%) !important;
      background-attachment: fixed !important;
    }
    [data-theme-style="glass"] .sidebar, [data-theme-style="glass"] .main-header, [data-theme-style="glass"] .card {
      background: color-mix(in srgb, var(--bg-surface) 80%, transparent) !important;
      backdrop-filter: blur(12px) !important;
      -webkit-backdrop-filter: blur(12px) !important;
      border-color: rgba(255, 255, 255, 0.35) !important;
      box-shadow: 0 8px 30px rgba(0,0,0,0.06) !important;
    }
    [data-theme-style="warm"] { --bg-base: #fbf8f3; --bg-surface: #ffffff; --bg-subtle: #f4eee2; --border: #e4d8c5; }
    [data-theme-style="warm"] body, [data-theme-style="warm"] .sidebar { background: #fbf8f3 !important; }
    [data-theme-style="bold"] .sidebar, [data-theme-style="bold"] .card, [data-theme-style="bold"] .btn {
      border: 2px solid #0f172a !important; box-shadow: 3px 3px 0px #0f172a !important;
    }
    [data-theme-style="carbon"], [data-theme-style="carbon"] body, [data-theme-style="carbon"] .main-content, [data-theme-style="carbon"] .sidebar {
      background: radial-gradient(black 15%, transparent 16%) 0 0, radial-gradient(black 15%, transparent 16%) 8px 8px,
                  radial-gradient(rgba(255,255,255,.1) 15%, transparent 20%) 0 1px, radial-gradient(rgba(255,255,255,.1) 15%, transparent 20%) 8px 9px !important;
      background-color: #1e293b !important; background-size: 16px 16px !important;
    }
   
   /* ===== GLOBAL 3D TACTILE ENGINE (MENYELURUH 27 HALAMAN) ===== */
    /* 1. Semua Kartu, Panel, Kotak KPI, Tab Bar, Tabel & Modal (Tembus !important Kasir & Produk) */
    body :is(
      .card, .stat-card, .summary-card, .produk-card, .product-card, .kategori-card,
      .kas-card, .kas-card-box, .topup-card, .tarik-card, .history-card, .data-card,
      .status-card, .result-card, .warning-card, .reset-card, .clickable-card,
      .summary-box-card, .summary-produk-card, .summary-stok-card, .summary-modal-card,
      .modal-summary-card, .reseller-group-card, .hybrid-kpi-card, .hybrid-bank-box,
      .hybrid-override-box, .static-balance-card, .arsip-kpi-box, .arsip-approval-panel,
      .kas-stat, .stat-item, .denom-item, .nt-summary-box, .nt-logic-card, .selisih-box,
      .kas-total-box, .beli-total-box, .token-box-preview, .detail-panel, .info-box,
      .alert-box, .okh-card, .custom-dialog-card, .modal-content, .struk-modal,
      .barcode-modal, .theme-style-card, .theme-color-card, .theme-font-card,
      .base-theme-card, .lang-card, .kas-item, .system-data-item,
      .tab-bar, .report-tabs, .category-tabs, .filter-tabs, .receipt-type-tabs,
      .table-viewer-tabs, .tab-nav, .table-container, .hybrid-table-wrap
    ) {
      border-bottom: 3px solid color-mix(in srgb, var(--border) 78%, #64748b) !important;
      box-shadow:
        0 8px 18px -5px rgba(15, 23, 42, 0.11),
        0 3px 6px -2px rgba(15, 23, 42, 0.06),
        inset 0 1.5px 0 rgba(255, 255, 255, 0.85) !important;
      transition: transform 0.18s cubic-bezier(0.16, 1, 0.3, 1), box-shadow 0.18s cubic-bezier(0.16, 1, 0.3, 1);
    }
    :where([data-theme="dark"]) body :is(
      .card, .stat-card, .summary-card, .produk-card, .product-card, .kategori-card,
      .kas-card, .kas-card-box, .topup-card, .tarik-card, .history-card, .data-card,
      .status-card, .result-card, .warning-card, .reset-card, .clickable-card,
      .summary-box-card, .summary-produk-card, .summary-stok-card, .summary-modal-card,
      .modal-summary-card, .reseller-group-card, .hybrid-kpi-card, .hybrid-bank-box,
      .hybrid-override-box, .static-balance-card, .arsip-kpi-box, .arsip-approval-panel,
      .kas-stat, .stat-item, .denom-item, .nt-summary-box, .nt-logic-card, .selisih-box,
      .kas-total-box, .beli-total-box, .token-box-preview, .detail-panel, .info-box,
      .alert-box, .okh-card, .custom-dialog-card, .modal-content, .struk-modal,
      .barcode-modal, .theme-style-card, .theme-color-card, .theme-font-card,
      .base-theme-card, .lang-card, .kas-item, .system-data-item,
      .tab-bar, .report-tabs, .category-tabs, .filter-tabs, .receipt-type-tabs,
      .table-viewer-tabs, .tab-nav, .table-container, .hybrid-table-wrap
    ) {
      border-bottom: 3px solid rgba(0, 0, 0, 0.52) !important;
      box-shadow:
        0 10px 22px -6px rgba(0, 0, 0, 0.55),
        0 3px 8px -2px rgba(0, 0, 0, 0.35),
        inset 0 1px 0 rgba(255, 255, 255, 0.09) !important;
    }

    /* Jaga mode List tetap datar & rapi (tidak bertumpuk antar baris) */
    body .products-grid.list-view .product-card,
    body .produk-list .produk-card {
      border-bottom: 1px solid var(--border) !important;
      box-shadow: none !important;
    }

    /* 2. Efek Hover Timbul pada Kartu Interaktif & KPI */
    body :is(
      .stat-card, .summary-card, .produk-card, .product-card, .kategori-card,
      .kas-card, .topup-card, .tarik-card, .clickable-card, .hybrid-kpi-card,
      .static-balance-card, .reset-card, .arsip-kpi-box, .summary-box-card,
      .summary-produk-card, .summary-stok-card, .kas-stat, .theme-style-card,
      .theme-color-card, .theme-font-card, .base-theme-card, .lang-card
    ):hover {
      transform: translateY(-2.5px);
      box-shadow:
        0 14px 26px -6px rgba(15, 23, 42, 0.16),
        0 6px 12px -3px rgba(15, 23, 42, 0.08),
        inset 0 1.5px 0 rgba(255, 255, 255, 0.92) !important;
    }
    :where([data-theme="dark"]) body :is(
      .stat-card, .summary-card, .produk-card, .product-card, .kategori-card,
      .kas-card, .topup-card, .tarik-card, .clickable-card, .hybrid-kpi-card,
      .static-balance-card, .reset-card, .arsip-kpi-box, .summary-box-card,
      .summary-produk-card, .summary-stok-card, .kas-stat, .theme-style-card,
      .theme-color-card, .theme-font-card, .base-theme-card, .lang-card
    ):hover {
      box-shadow:
        0 14px 28px -6px rgba(0, 0, 0, 0.68),
        0 6px 12px -3px rgba(0, 0, 0, 0.45),
        inset 0 1px 0 rgba(255, 255, 255, 0.14) !important;
    }

    /* 3. Semua Ikon Tile 3D Glossy */
    body :is(
      .stat-icon, .hybrid-kpi-icon, .static-balance-icon, .reset-icon, .logo-icon,
      .kas-stat-icon, .summary-card-icon, .csb-icon, .warning-icon, .action-icon,
      .qa-icon, .kas-item-icon, .kategori-icon, .cat-grid-icon, .dialog-icon-wrap,
      .tool-btn-icon-wrap, .closing-banner-icon, .shift-toggle-icon
    ) {
      box-shadow:
        0 7px 14px -3px rgba(15, 23, 42, 0.28),
        inset 0 2px 1.5px rgba(255, 255, 255, 0.42),
        inset 0 -3px 5px rgba(0, 0, 0, 0.22) !important;
    }

    /* 4. Semua Tombol Utama, Tab Aktif & Menu Sidebar Aktif (3D Taktil) */
    body :is(
      .btn-primary, .btn-success, .btn-danger, .btn-warning, .btn-theme-primary,
      .btn-submit, .btn-pay, .btn-sheet, .btn-transfer, .btn-restore, .btn-approve,
      .btn-reject, .btn-create-debt, .btn-manage-cust, .dialog-btn-primary,
      .tab-btn.active, .report-tab.active, .category-tab.active, .filter-tab.active,
      .tab-item.active, .receipt-type-tab.active, .viewer-tab-btn.active,
      .mode-tab-btn.active, .mode-btn.active, .period-pill.active, .category-pill.active,
      .quick-filter-btn.active, .filter-btn.active, .nt-filter-btn.active,
      .payment-type-btn.active, .saldo-src-btn.active, .shift-scope-btn.active,
      .reseller-mode-btn.active, .sidebar .nav-link.active
    ) {
      border-bottom: 3px solid rgba(0, 0, 0, 0.28) !important;
      box-shadow:
        0 6px 14px -3px rgba(15, 23, 42, 0.25),
        inset 0 1.5px 0 rgba(255, 255, 255, 0.34),
        inset 0 -2px 0 rgba(0, 0, 0, 0.2) !important;
      transition: transform 0.12s ease, box-shadow 0.15s ease, filter 0.15s ease;
    }

    /* 5. Semua Tombol Sekunder, Tab Non-Aktif (termasuk Hybrid), Numpad & Quick Action */
    body :is(
      .tab-btn:not(.active), .report-tab:not(.active), .category-tab:not(.active),
      .filter-tab:not(.active), .tab-item:not(.active), .receipt-type-tab:not(.active),
      .viewer-tab-btn:not(.active), .mode-tab-btn:not(.active)
    ) {
      background: var(--bg-subtle, #f1f5f9) !important;
      border: 1px solid var(--border, #e2e8f0) !important;
    }
    body :is(
      .btn-secondary, .btn-outline, .btn-icon-box, .btn-action, .dialog-btn-secondary,
      .tab-btn:not(.active), .report-tab:not(.active), .category-tab:not(.active),
      .filter-tab:not(.active), .tab-item:not(.active), .receipt-type-tab:not(.active),
      .viewer-tab-btn:not(.active), .mode-tab-btn:not(.active), .period-pill:not(.active),
      .category-pill:not(.active), .quick-filter-btn:not(.active), .filter-btn:not(.active),
      .nt-filter-btn:not(.active), .payment-type-btn:not(.active), .saldo-src-btn:not(.active),
      .tool-btn, .bank-card-btn, .quick-action-btn, .kas-action-btn, .shift-ctrl-btn,
      .csb-action-btn, .cat-grid-btn, .kas-date-btn, .kas-btn, .struk-btn, .share-btn,
      .numpad-btn, .qty-btn, .page-btn
    ),
    body .header-actions .btn-icon-box,
    body .kas-action-bar .kas-btn {
      border-bottom: 2.5px solid color-mix(in srgb, var(--border) 72%, #94a3b8) !important;
      box-shadow:
        0 4px 10px -2px rgba(15, 23, 42, 0.11),
        inset 0 1.5px 0 rgba(255, 255, 255, 0.85) !important;
      transition: transform 0.12s ease, box-shadow 0.15s ease, background-color 0.15s ease;
    }
    :where([data-theme="dark"]) body :is(
      .btn-secondary, .btn-outline, .btn-icon-box, .btn-action, .dialog-btn-secondary,
      .tab-btn:not(.active), .report-tab:not(.active), .category-tab:not(.active),
      .filter-tab:not(.active), .tab-item:not(.active), .receipt-type-tab:not(.active),
      .viewer-tab-btn:not(.active), .mode-tab-btn:not(.active), .period-pill:not(.active),
      .category-pill:not(.active), .quick-filter-btn:not(.active), .filter-btn:not(.active),
      .nt-filter-btn:not(.active), .payment-type-btn:not(.active), .saldo-src-btn:not(.active),
      .tool-btn, .bank-card-btn, .quick-action-btn, .kas-action-btn, .shift-ctrl-btn,
      .csb-action-btn, .cat-grid-btn, .kas-date-btn, .kas-btn, .struk-btn, .share-btn,
      .numpad-btn, .qty-btn, .page-btn
    ),
    :where([data-theme="dark"]) body .header-actions .btn-icon-box,
    :where([data-theme="dark"]) body .kas-action-bar .kas-btn {
      border-bottom: 2.5px solid rgba(0, 0, 0, 0.52) !important;
      box-shadow:
        0 4px 10px -2px rgba(0, 0, 0, 0.45),
        inset 0 1px 0 rgba(255, 255, 255, 0.09) !important;
    }

    /* 6. Input Form 3D Inset Halus */
    body :is(.form-input, .form-select, .form-control, .search-input) {
      box-shadow: inset 0 2px 4px rgba(15, 23, 42, 0.06), 0 1px 0 rgba(255, 255, 255, 0.75);
    }
    :where([data-theme="dark"]) body :is(.form-input, .form-select, .form-control, .search-input) {
      box-shadow: inset 0 2px 5px rgba(0, 0, 0, 0.38), 0 1px 0 rgba(255, 255, 255, 0.04);
    }

    /* 7. Animasi Tekan Taktil 3D (Push-Down) */
    body :is(
      .btn, .dialog-btn, .tab-btn, .report-tab, .category-tab, .filter-tab, .tab-item,
      .receipt-type-tab, .viewer-tab-btn, .mode-tab-btn, .period-pill, .category-pill,
      .quick-filter-btn, .filter-btn, .nt-filter-btn, .payment-type-btn, .saldo-src-btn,
      .tool-btn, .bank-card-btn, .quick-action-btn, .kas-action-btn, .shift-ctrl-btn,
      .csb-action-btn, .cat-grid-btn, .numpad-btn, .qty-btn, .produk-card, .product-card,
      .kategori-card
    ):active {
      transform: translateY(2px) scale(0.985);
      box-shadow: 0 2px 4px -1px rgba(15, 23, 42, 0.16) !important;
    }

    /* 8. Header, Sidebar & Navigasi Bawah Mobile 3D Elevation */
    body .main-header {
      box-shadow: 0 4px 14px -4px rgba(15, 23, 42, 0.09);
    }
    body .sidebar {
      box-shadow: 4px 0 20px -6px rgba(15, 23, 42, 0.1);
    }
    body :is(.mobile-nav, .mobile-bar) {
      box-shadow: 0 -6px 20px -4px rgba(15, 23, 42, 0.14);
    }
    
    /* ===== 5 GAYA GRAFIS 3D & MODERN PREMIUM (UNIVERSAL) ===== */
    /* 1. Clay 3D Soft */
    [data-theme-style="clay3d"] :is(.card, .stat-card, .summary-card, .produk-card, .product-card, .kategori-card, .kas-card, .kas-card-box, .topup-card, .tarik-card, .history-card, .data-card, .status-card, .result-card, .warning-card, .reset-card, .clickable-card, .summary-box-card, .summary-produk-card, .summary-stok-card, .reseller-group-card, .hybrid-kpi-card, .hybrid-bank-box, .static-balance-card, .arsip-kpi-box, .kas-stat, .okh-card, .modal-content, .custom-dialog-card) {
      border-radius: 20px !important;
      border: 1px solid rgba(255,255,255,0.45) !important;
      box-shadow: 0 12px 26px -6px rgba(15,23,42,0.16), inset 0 2px 2px rgba(255,255,255,0.58), inset 0 -4px 8px rgba(15,23,42,0.08) !important;
    }
    [data-theme-style="clay3d"] :is(.btn-primary, .btn-success, .btn-theme-primary, .tab-btn.active, .report-tab.active, .category-tab.active, .filter-tab.active, .tab-item.active) {
      border-radius: 14px !important;
      box-shadow: 0 8px 18px -4px color-mix(in srgb, var(--primary) 48%, transparent), inset 0 2px 3px rgba(255,255,255,0.4), inset 0 -3px 6px rgba(0,0,0,0.18) !important;
    }

    /* 2. 3D Emboss Timbul (Taktil saat ditekan) */
    [data-theme-style="neo3d"] :is(.card, .stat-card, .summary-card, .produk-card, .product-card, .kategori-card, .kas-card, .kas-card-box, .topup-card, .tarik-card, .history-card, .data-card, .status-card, .result-card, .warning-card, .reset-card, .clickable-card, .summary-box-card, .summary-produk-card, .summary-stok-card, .reseller-group-card, .hybrid-kpi-card, .hybrid-bank-box, .static-balance-card, .arsip-kpi-box, .kas-stat, .okh-card, .modal-content, .custom-dialog-card) {
      border: 1.5px solid var(--border) !important;
      border-bottom: 4.5px solid color-mix(in srgb, var(--primary) 42%, var(--border)) !important;
      box-shadow: 0 10px 20px rgba(15,23,42,0.11) !important;
      transition: transform 0.16s ease, box-shadow 0.16s ease !important;
    }
    [data-theme-style="neo3d"] :is(.btn, .tab-btn, .report-tab, .category-tab, .filter-tab, .tab-item, .quick-action-btn, .tool-btn, .bank-card-btn) {
      border-bottom: 4px solid rgba(0,0,0,0.26) !important;
      transition: transform 0.12s ease !important;
    }
    [data-theme-style="neo3d"] :is(.btn, .tab-btn, .kategori-card, .produk-card, .product-card):active {
      transform: translateY(2.5px) !important;
    }

    /* 3. Aurora Glow 3D */
    [data-theme-style="aurora3d"] body, [data-theme-style="aurora3d"] .main-content {
      background-image:
        radial-gradient(at 10% 10%, color-mix(in srgb, var(--primary) 24%, transparent) 0px, transparent 50%),
        radial-gradient(at 90% 15%, rgba(16, 185, 129, 0.2) 0px, transparent 48%),
        radial-gradient(at 50% 95%, rgba(139, 92, 246, 0.2) 0px, transparent 52%) !important;
      background-attachment: fixed !important;
    }
    [data-theme-style="aurora3d"] :is(.card, .stat-card, .summary-card, .produk-card, .product-card, .kategori-card, .kas-card, .topup-card, .tarik-card, .history-card, .data-card, .status-card, .result-card, .reset-card, .summary-box-card, .hybrid-kpi-card, .hybrid-bank-box, .static-balance-card, .arsip-kpi-box, .kas-stat, .okh-card) {
      background: color-mix(in srgb, var(--bg-surface) 88%, transparent) !important;
      box-shadow: 0 10px 28px -8px color-mix(in srgb, var(--primary) 24%, rgba(15,23,42,0.14)) !important;
      border: 1px solid color-mix(in srgb, var(--primary) 28%, var(--border)) !important;
      border-bottom: 3px solid color-mix(in srgb, var(--primary) 38%, var(--border)) !important;
    }

    /* 4. Neon Cyber */
    [data-theme-style="cyber3d"] :is(.card, .stat-card, .summary-card, .produk-card, .product-card, .kategori-card, .kas-card, .topup-card, .tarik-card, .history-card, .data-card, .status-card, .result-card, .reset-card, .summary-box-card, .hybrid-kpi-card, .hybrid-bank-box, .static-balance-card, .arsip-kpi-box, .kas-stat, .sidebar, .main-header) {
      border: 1px solid color-mix(in srgb, var(--primary) 55%, transparent) !important;
      box-shadow: 0 0 16px color-mix(in srgb, var(--primary) 26%, transparent) !important;
    }
    [data-theme-style="cyber3d"] :is(.btn-primary, .btn-theme-primary, .tab-btn.active, .report-tab.active, .category-tab.active, .filter-tab.active, .tab-item.active) {
      box-shadow: 0 0 16px color-mix(in srgb, var(--primary) 62%, transparent) !important;
    }

    /* 5. Gold Executive */
    [data-theme-style="luxury"] :is(.card, .stat-card, .summary-card, .produk-card, .product-card, .kategori-card, .kas-card, .topup-card, .tarik-card, .history-card, .data-card, .status-card, .result-card, .reset-card, .summary-box-card, .hybrid-kpi-card, .hybrid-bank-box, .static-balance-card, .arsip-kpi-box, .kas-stat, .main-header) {
      border: 1px solid rgba(217, 169, 66, 0.45) !important;
      border-bottom: 3px solid rgba(180, 130, 35, 0.55) !important;
      box-shadow: 0 10px 24px -8px rgba(180, 130, 35, 0.22), inset 0 1px 0 rgba(253, 224, 71, 0.28) !important;
    }
    [data-theme-style="luxury"] :is(.btn-primary, .btn-theme-primary, .tab-btn.active, .report-tab.active, .category-tab.active, .filter-tab.active, .tab-item.active) {
      background: linear-gradient(135deg, #d97706, #eab308, #b45309) !important;
      color: #ffffff !important;
      border-color: #facc15 !important;
    }
    
    /* ===== AKTIFKAN 7 CORAK DESAIN LAINNYA ===== */
    [data-theme-style="batik"] body, [data-theme-style="batik"] .main-content, [data-theme-style="batik"] .sidebar {
      background-image: linear-gradient(135deg, color-mix(in srgb, var(--primary) 9%, transparent) 25%, transparent 25%),
                        linear-gradient(225deg, color-mix(in srgb, var(--primary) 9%, transparent) 25%, transparent 25%),
                        linear-gradient(45deg, color-mix(in srgb, var(--primary) 9%, transparent) 25%, transparent 25%),
                        linear-gradient(315deg, color-mix(in srgb, var(--primary) 9%, transparent) 25%, transparent 25%) !important;
      background-position: 14px 0, 14px 0, 0 0, 0 0 !important;
      background-size: 28px 28px !important;
    }
    [data-theme-style="stars"] body, [data-theme-style="stars"] .main-content, [data-theme-style="stars"] .sidebar {
      background-image: radial-gradient(color-mix(in srgb, var(--primary) 45%, #facc15) 1.5px, transparent 1.5px),
                        radial-gradient(rgba(250, 204, 21, 0.45) 1px, transparent 1px) !important;
      background-size: 32px 32px, 19px 19px !important;
      background-position: 0 0, 9px 11px !important;
    }
    [data-theme-style="wood"] body, [data-theme-style="wood"] .main-content, [data-theme-style="wood"] .sidebar {
      background-image: repeating-linear-gradient(90deg, rgba(146,64,14,0.06) 0px, rgba(146,64,14,0.06) 2px, transparent 2px, transparent 14px),
                        repeating-linear-gradient(0deg, rgba(180,83,9,0.04) 0px, rgba(180,83,9,0.04) 1px, transparent 1px, transparent 28px) !important;
    }
    [data-theme-style="zigzag"] body, [data-theme-style="zigzag"] .main-content, [data-theme-style="zigzag"] .sidebar {
      background-image: linear-gradient(135deg, color-mix(in srgb, var(--primary) 10%, transparent) 25%, transparent 25%),
                        linear-gradient(225deg, color-mix(in srgb, var(--primary) 10%, transparent) 25%, transparent 25%) !important;
      background-size: 22px 22px !important;
    }
    [data-theme-style="circuit"] body, [data-theme-style="circuit"] .main-content, [data-theme-style="circuit"] .sidebar {
      background-image: linear-gradient(to right, rgba(6,182,212,0.12) 1px, transparent 1px),
                        linear-gradient(to bottom, rgba(6,182,212,0.12) 1px, transparent 1px),
                        radial-gradient(circle, rgba(6,182,212,0.32) 2px, transparent 2px) !important;
      background-size: 26px 26px !important;
    }
    [data-theme-style="comic"] .card, [data-theme-style="comic"] .stat-card, [data-theme-style="comic"] .btn {
      border: 2px solid var(--text-main) !important;
      box-shadow: 4px 4px 0px color-mix(in srgb, var(--primary) 75%, #0f172a) !important;
    }
    [data-theme-style="compact"] .card, [data-theme-style="compact"] .stat-card, [data-theme-style="compact"] .btn, [data-theme-style="compact"] .form-input {
      border-radius: 6px !important;
    }
   [data-theme-style="standard"], [data-theme-style="standard"] body, [data-theme-style="standard"] .main-content, [data-theme-style="standard"] .sidebar {
      background-image: none !important;
    }

    /* ===== ANIMASI TRANSISI SMOOTH: SIDEBAR & BOTTOM NAV MOBILE ===== */
    .sidebar .nav-link, .sidebar .nav-dropdown-toggle, .mobile-nav-item, .mobile-bar-item {
      transition: background-color 0.24s cubic-bezier(0.22, 1, 0.36, 1),
                  color 0.24s cubic-bezier(0.22, 1, 0.36, 1),
                  transform 0.24s cubic-bezier(0.22, 1, 0.36, 1),
                  box-shadow 0.24s cubic-bezier(0.22, 1, 0.36, 1) !important;
    }
    .mobile-nav-item, .mobile-bar-item {
      border-radius: 10px;
    }
    .sidebar .nav-link:not(.active):hover, .sidebar .nav-dropdown-toggle:hover {
      transform: translateX(4px);
    }
    [dir="rtl"] .sidebar .nav-link:not(.active):hover, [dir="rtl"] .sidebar .nav-dropdown-toggle:hover {
      transform: translateX(-4px);
    }
    .sidebar .nav-link:active, .sidebar .nav-dropdown-toggle:active, .mobile-nav-item:active, .mobile-bar-item:active {
      transform: scale(0.96);
    }
    .sidebar .nav-link i:not(.fa-chevron-down):not(.fa-angle-down),
    .sidebar .nav-dropdown-toggle i:not(.fa-chevron-down):not(.fa-angle-down),
    .mobile-nav-item i, .mobile-bar-item i {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      transition: transform 0.28s cubic-bezier(0.34, 1.56, 0.64, 1),
                  color 0.2s ease,
                  filter 0.2s ease !important;
      will-change: transform;
    }
    .sidebar .nav-link:hover i:not(.fa-chevron-down):not(.fa-angle-down),
    .sidebar .nav-dropdown-toggle:hover i:not(.fa-chevron-down):not(.fa-angle-down) {
      transform: scale(1.15) !important;
      filter: brightness(1.08);
    }
    .mobile-nav-item:hover i, .mobile-bar-item:hover i {
      transform: translateY(-2px) scale(1.15) !important;
      filter: brightness(1.08);
    }
    .sidebar .nav-link.active i:not(.fa-chevron-down):not(.fa-angle-down) {
      transform: scale(1.08);
    }
    .mobile-nav-item.active i, .mobile-bar-item.active i {
      transform: translateY(-1px) scale(1.1);
    }
    .sidebar .nav-dropdown-toggle .fa-chevron-down, .sidebar .nav-dropdown-toggle .fa-angle-down {
      transition: transform 0.24s cubic-bezier(0.22, 1, 0.36, 1) !important;
    }
    .sidebar .nav-submenu {
      transition: opacity 0.24s ease, transform 0.24s cubic-bezier(0.22, 1, 0.36, 1);
    }

    /* State Aktif Elegan: Sidebar & Bottom Nav selaras dengan latar lembut */
    .sidebar .nav-link.active {
      background-color: var(--primary-light, #eef2ff) !important;
      color: var(--primary, #4f46e5) !important;
      font-weight: 600 !important;
      box-shadow: inset 3px 0 0 var(--primary, #4f46e5);
    }
    [dir="rtl"] .sidebar .nav-link.active {
      box-shadow: inset -3px 0 0 var(--primary, #4f46e5);
    }
    .mobile-nav-item.active, .mobile-bar-item.active {
      background-color: var(--primary-light, #eef2ff) !important;
      color: var(--primary, #4f46e5) !important;
      font-weight: 600 !important;
      box-shadow: inset 0 2.5px 0 var(--primary, #4f46e5);
    }

    /* ===== 23 WARNA KHAS IKON (SIDEBAR & BOTTOM NAV SELARAS) ===== */
    .sidebar [data-menu="dashboard"] i:not(.fa-chevron-down), .sidebar .nav-link i.fa-home, .sidebar .nav-link i.fa-chart-pie, .mobile-nav-item[href*="index"] i, .mobile-bar-item[href*="index"] i, .mobile-nav-item i.fa-home, .mobile-bar-item i.fa-home, .mobile-nav-item i.fa-chart-pie, .mobile-bar-item i.fa-chart-pie { color: #3b82f6 !important; }
    .sidebar [data-menu="kasir"] i:not(.fa-chevron-down), .sidebar .nav-link i.fa-cash-register, .mobile-nav-item[href*="kasir"] i, .mobile-bar-item[href*="kasir"] i, .mobile-nav-item i.fa-cash-register, .mobile-bar-item i.fa-cash-register { color: #6366f1 !important; }
    .sidebar [data-menu="produk"] i:not(.fa-chevron-down), .sidebar .nav-link i.fa-box, .mobile-nav-item[href*="produk"] i, .mobile-bar-item[href*="produk"] i, .mobile-nav-item i.fa-box, .mobile-bar-item i.fa-box { color: #10b981 !important; }
    .sidebar [data-menu="riwayat"] i:not(.fa-chevron-down), .sidebar .nav-link i.fa-history, .mobile-nav-item[href*="riwayat"] i, .mobile-bar-item[href*="riwayat"] i, .mobile-nav-item i.fa-history, .mobile-bar-item i.fa-history { color: #06b6d4 !important; }
    .sidebar [data-menu="kas"] i:not(.fa-chevron-down):not(.fa-angle-down), .sidebar .nav-dropdown-toggle i.fa-wallet, .mobile-nav-item i.fa-wallet, .mobile-bar-item i.fa-wallet { color: #16a34a !important; }
    .sidebar [data-menu="modal-harian"] i, .sidebar .nav-submenu i.fa-coins { color: #0d9488 !important; }
    .sidebar [data-menu="kas-masuk"] i, .sidebar .nav-submenu i.fa-arrow-down { color: #22c55e !important; }
    .sidebar [data-menu="kas-keluar"] i, .sidebar .nav-submenu i.fa-arrow-up { color: #ef4444 !important; }
    .sidebar [data-menu="closing-shift"] i, .sidebar .nav-submenu i.fa-door-closed { color: #f59e0b !important; }
    .sidebar [data-menu="pembelian"] i:not(.fa-chevron-down), .sidebar .nav-link i.fa-shopping-cart, .mobile-nav-item[href*="pembelian"] i, .mobile-bar-item[href*="pembelian"] i { color: #f97316 !important; }
    .sidebar [data-menu="hutang"] i:not(.fa-chevron-down), .sidebar .nav-link i.fa-hand-holding-usd, .mobile-nav-item[href*="hutang"] i, .mobile-bar-item[href*="hutang"] i { color: #f43f5e !important; }
    .sidebar [data-menu="laporan"] i:not(.fa-chevron-down), .sidebar .nav-link i.fa-chart-line, .mobile-nav-item[href*="laporan"] i, .mobile-bar-item[href*="laporan"] i { color: #8b5cf6 !important; }
    .sidebar [data-menu="laporan-stok"] i:not(.fa-chevron-down), .sidebar .nav-link i.fa-boxes { color: #d97706 !important; }
    .sidebar [data-menu="laporan-terlaris"] i:not(.fa-chevron-down), .sidebar .nav-link i.fa-crown { color: #eab308 !important; }
    .sidebar [data-menu="telegram"] i:not(.fa-chevron-down), .sidebar .nav-link i.fa-telegram, .sidebar .nav-link i.fa-paper-plane { color: #229ed9 !important; }
    .sidebar [data-menu="pelanggan"] i:not(.fa-chevron-down), .sidebar .nav-link i.fa-users, .mobile-nav-item[href*="pelanggan"] i, .mobile-bar-item[href*="pelanggan"] i { color: #ec4899 !important; }
    .sidebar [data-menu="penggajian"] i:not(.fa-chevron-down), .sidebar .nav-link i.fa-money-check-alt, .sidebar .nav-link i.fa-money-check-dollar { color: #059669 !important; }
    .sidebar [data-menu="pengguna"] i:not(.fa-chevron-down), .sidebar .nav-link i.fa-user-cog, .sidebar .nav-link i.fa-user-gear { color: #4f46e5 !important; }
    .sidebar [data-menu="setting"] i:not(.fa-chevron-down), .sidebar .nav-link i.fa-sliders-h, .sidebar .nav-link i.fa-sliders, .mobile-nav-item[href*="setting"] i, .mobile-bar-item[href*="setting"] i, .mobile-nav-item i.fa-sliders-h, .mobile-bar-item i.fa-sliders-h, .mobile-nav-item i.fa-cog, .mobile-bar-item i.fa-cog, .mobile-nav-item i.fa-gear, .mobile-bar-item i.fa-gear { color: #64748b !important; }
    .sidebar [data-menu="backup"] i:not(.fa-chevron-down), .sidebar .nav-link i.fa-cloud-upload-alt, .sidebar .nav-link i.fa-cloud-arrow-up { color: #0ea5e9 !important; }
    .sidebar [data-menu="log-aktivitas"] i:not(.fa-chevron-down), .sidebar .nav-link i.fa-clipboard-list { color: #0284c7 !important; }
    .sidebar [data-menu="printer"] i:not(.fa-chevron-down), .sidebar .nav-link i.fa-print { color: #7c3aed !important; }
    .sidebar [data-menu="reset"] i:not(.fa-chevron-down), .sidebar .nav-link i.fa-trash-alt, .sidebar .nav-link i.fa-trash-can { color: #ef4444 !important; }
    /* ===== WARNA TOMBOL HEADER: DARK MODE & LOGOUT (BERLAKU SEMUA MENU & HALAMAN) ===== */
    /* 1. Tombol Dark Mode (Aksen Emas / Amber Bulan Bersinar) */
    .header-actions #btnTheme, .header-actions #themeToggle, .main-header #btnTheme, #btnTheme, #themeToggle, .btn-theme {
      background: rgba(245, 158, 11, 0.12) !important;
      border: 1px solid rgba(245, 158, 11, 0.32) !important;
      color: #f59e0b !important;
      border-radius: 8px !important;
      transition: all 0.22s cubic-bezier(0.34, 1.56, 0.64, 1) !important;
    }
    .header-actions #btnTheme i, .header-actions #themeToggle i, .main-header #btnTheme i, #btnTheme i, #themeToggle i, .btn-theme i, i.fa-moon, i.fa-sun {
      color: #f59e0b !important;
      transition: transform 0.25s ease !important;
    }
    .header-actions #btnTheme:hover, .header-actions #themeToggle:hover, #btnTheme:hover, #themeToggle:hover {
      background: rgba(245, 158, 11, 0.24) !important;
      border-color: #f59e0b !important;
      transform: scale(1.08) !important;
      box-shadow: 0 2px 8px rgba(245, 158, 11, 0.25) !important;
    }
    .header-actions #btnTheme:hover i, #btnTheme:hover i {
      transform: rotate(18deg) scale(1.15) !important;
    }
    [data-theme="dark"] .header-actions #btnTheme, [data-theme="dark"] #btnTheme {
      background: rgba(251, 191, 36, 0.18) !important;
      border-color: rgba(251, 191, 36, 0.45) !important;
      color: #fbbf24 !important;
    }
    [data-theme="dark"] .header-actions #btnTheme i, [data-theme="dark"] #btnTheme i {
      color: #fbbf24 !important;
    }

    /* 2. Tombol Logout (Aksen Merah Crimson / Coral Berani) */
    .header-actions #btnLogout, .main-header #btnLogout, #btnLogout, .btn-logout {
      background: rgba(239, 68, 68, 0.1) !important;
      border: 1px solid rgba(239, 68, 68, 0.3) !important;
      color: #ef4444 !important;
      border-radius: 8px !important;
      transition: all 0.22s cubic-bezier(0.34, 1.56, 0.64, 1) !important;
    }
    .header-actions #btnLogout i, .main-header #btnLogout i, #btnLogout i, .btn-logout i, i.fa-sign-out-alt, i.fa-right-from-bracket {
      color: #ef4444 !important;
      transition: transform 0.25s ease !important;
    }
    .header-actions #btnLogout:hover, #btnLogout:hover {
      background: #ef4444 !important;
      border-color: #dc2626 !important;
      color: #ffffff !important;
      transform: scale(1.08) !important;
      box-shadow: 0 4px 12px rgba(239, 68, 68, 0.35) !important;
    }
    .header-actions #btnLogout:hover i, #btnLogout:hover i {
      color: #ffffff !important;
      transform: translateX(2px) scale(1.12) !important;
    }
    [data-theme="dark"] .header-actions #btnLogout, [data-theme="dark"] #btnLogout {
      background: rgba(239, 68, 68, 0.18) !important;
      border-color: rgba(239, 68, 68, 0.45) !important;
      color: #f87171 !important;
    }
    [data-theme="dark"] .header-actions #btnLogout i, [data-theme="dark"] #btnLogout i {
      color: #f87171 !important;
    }
  `;

  let styleEl = document.getElementById("webposGlobalThemeStyle");
  if (!styleEl) {
    styleEl = document.createElement("style");
    styleEl.id = "webposGlobalThemeStyle";
    document.head.appendChild(styleEl);
  }
  styleEl.textContent = css;
  // Pastikan global 3D style selalu berada paling akhir di <head> agar tidak tertimpa <style> lokal halaman
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", function () {
      if (styleEl && styleEl.parentNode) document.head.appendChild(styleEl);
    });
  } else if (styleEl && styleEl.parentNode) {
    document.head.appendChild(styleEl);
  }
})();

// ==============================================================
// 🌐 KAMUS MULTI-BAHASA LENGKAP (6 BAHASA)
// ==============================================================
const WEBPOS_DICTIONARY = {
  id: {
    dashboard: "Dashboard",
    kasir: "Kasir",
    produk: "Produk",
    riwayat: "Riwayat Transaksi",
    kas: "Kas Management",
    ringkasan_kas: "Ringkasan Kas",
    modal_harian: "Modal Harian",
    kas_masuk: "Kas Masuk",
    kas_keluar: "Kas Keluar",
    kas_shift: "Kas & Shift",
    closing: "Closing Shift",
    topup: "Top Up",
    tarik: "Tarik Tunai",
    pembelian: "Pembelian / Restock",
    hutang: "Hutang & Piutang",
    laporan: "Laporan Penjualan",
    laporan_stok: "Laporan Stok",
    terlaris: "Barang Terlaris",
    telegram: "Saldo Telegram",
    pelanggan: "Data Pelanggan",
    penggajian: "Data Penggajian",
    pengguna: "Pengguna",
    setting: "Pengaturan",
    backup: "Backup & Sync",
    log: "Log Aktivitas",
    printer: "Printer & Struk",
    reset: "Reset Data",
    logout: "Keluar",
    sec_utama: "Utama",
    sec_transaksi: "Transaksi",
    sec_laporan: "Laporan",
    sec_integrasi: "Integrasi",
    sec_penggajian: "Penggajian",
    sec_sistem: "Sistem",
    hdr_pembelian: "Pembelian / Restock",
    hdr_kasir: "Kasir",
    hdr_setting: "Pengaturan Sistem",
    cari: "Cari menu..."
  },
  en: {
    dashboard: "Dashboard",
    kasir: "Cashier",
    produk: "Products",
    riwayat: "Transaction History",
    kas: "Cash Management",
    ringkasan_kas: "Cash Summary",
    modal_harian: "Daily Capital",
    kas_masuk: "Cash In",
    kas_keluar: "Cash Out",
    kas_shift: "Cash & Shift",
    closing: "Shift Closing",
    topup: "Top Up",
    tarik: "Cash Withdrawal",
    pembelian: "Purchase / Restock",
    hutang: "Debt & Credit",
    laporan: "Sales Report",
    laporan_stok: "Stock Report",
    terlaris: "Best Sellers",
    telegram: "Telegram Balance",
    pelanggan: "Customer Data",
    penggajian: "Payroll Data",
    pengguna: "User Accounts",
    setting: "Settings",
    backup: "Backup & Sync",
    log: "Activity Log",
    printer: "Printer & Receipt",
    reset: "Reset Data",
    logout: "Log Out",
    sec_utama: "Main",
    sec_transaksi: "Transactions",
    sec_laporan: "Reports",
    sec_integrasi: "Integrations",
    sec_penggajian: "Payroll",
    sec_sistem: "System",
    hdr_pembelian: "Purchase / Restock",
    hdr_kasir: "Cashier POS",
    hdr_setting: "System Settings",
    cari: "Search menu..."
  },
  ms: {
    dashboard: "Papan Pemuka",
    kasir: "Juruwang (POS)",
    produk: "Produk",
    riwayat: "Sejarah Transaksi",
    kas: "Pengurusan Tunai",
    ringkasan_kas: "Ringkasan Tunai",
    modal_harian: "Modal Harian",
    kas_masuk: "Tunai Masuk",
    kas_keluar: "Tunai Keluar",
    kas_shift: "Tunai & Syif",
    closing: "Tutup Syif",
    topup: "Tambah Nilai",
    tarik: "Pengeluaran Tunai",
    pembelian: "Belian / Stok",
    hutang: "Hutang & Piutang",
    laporan: "Laporan Jualan",
    laporan_stok: "Laporan Stok",
    terlaris: "Barang Laris",
    telegram: "Baki Telegram",
    pelanggan: "Data Pelanggan",
    penggajian: "Data Gaji",
    pengguna: "Akaun Pengguna",
    setting: "Tetapan Sistem",
    backup: "Sandaran & Segerak",
    log: "Log Aktiviti",
    printer: "Pencetak & Resit",
    reset: "Set Semula Data",
    logout: "Log Keluar",
    sec_utama: "Utama",
    sec_transaksi: "Transaksi",
    sec_laporan: "Laporan",
    sec_integrasi: "Integrasi",
    sec_penggajian: "Penggajian",
    sec_sistem: "Sistem",
    hdr_pembelian: "Belian / Stok",
    hdr_kasir: "Juruwang",
    hdr_setting: "Tetapan Sistem",
    cari: "Cari menu..."
  },
  jv: {
    dashboard: "Kaca Ngarep",
    kasir: "Kasir (POS)",
    produk: "Dagangan",
    riwayat: "Catetan Transaksi",
    kas: "Atur Dhuwit Kas",
    ringkasan_kas: "Ringkesan Kas",
    modal_harian: "Modhal Saben Dina",
    kas_masuk: "Kas Mlebu",
    kas_keluar: "Kas Metu",
    kas_shift: "Kas & Giliran",
    closing: "Tutup Giliran",
    topup: "Nambah Saldo",
    tarik: "Tarik Dhuwit",
    pembelian: "Kulakan / Blanja",
    hutang: "Utang & Piutang",
    laporan: "Laporan Payu",
    laporan_stok: "Laporan Stok",
    terlaris: "Paling Payu",
    telegram: "Saldo Telegram",
    pelanggan: "Data Pelanggan",
    penggajian: "Data Bayaran",
    pengguna: "Akun Penganggo",
    setting: "Setelan Sistem",
    backup: "Cadangan Data",
    log: "Catetan Tumindak",
    printer: "Printer & Struk",
    reset: "Busek Kabeh Data",
    logout: "Metu Sistem",
    sec_utama: "Utama",
    sec_transaksi: "Transaksi",
    sec_laporan: "Laporan",
    sec_integrasi: "Sambungan",
    sec_penggajian: "Bayaran",
    sec_sistem: "Sistem",
    hdr_pembelian: "Kulakan / Blanja",
    hdr_kasir: "Kasir",
    hdr_setting: "Setelan Sistem",
    cari: "Golek menu..."
  },
  su: {
    dashboard: "Tepas Utama",
    kasir: "Kasir (POS)",
    produk: "Barang Dagangan",
    riwayat: "Runtuyan Transaksi",
    kas: "Ngatur Duit Kas",
    ringkasan_kas: "Ringkesan Kas",
    modal_harian: "Modal Sadidinten",
    kas_masuk: "Kas Lebet",
    kas_keluar: "Kas Kaluar",
    kas_shift: "Kas & Giliran",
    closing: "Tutup Giliran",
    topup: "Eusi Saldo",
    tarik: "Tarik Tunai",
    pembelian: "Balanja / Kulakan",
    hutang: "Hutang & Sambetan",
    laporan: "Laporan Pajalan",
    laporan_stok: "Laporan Stok",
    terlaris: "Pangpayuna",
    telegram: "Saldo Telegram",
    pelanggan: "Data Palanggan",
    penggajian: "Data Gajihan",
    pengguna: "Akun Panganggo",
    setting: "Setelan Sistem",
    backup: "Nyimpen Cadangan",
    log: "Catetan Kagiatan",
    printer: "Printer & Struk",
    reset: "Mupus Sadaya Data",
    logout: "Kaluar Akun",
    sec_utama: "Utama",
    sec_transaksi: "Transaksi",
    sec_laporan: "Laporan",
    sec_integrasi: "Integrasi",
    sec_penggajian: "Gajihan",
    sec_sistem: "Sistem",
    hdr_pembelian: "Balanja / Kulakan",
    hdr_kasir: "Kasir",
    hdr_setting: "Setelan Sistem",
    cari: "Milari menu..."
  },
  ar: {
    dashboard: "لوحة التحكم",
    kasir: "نقطة البيع (الكاشير)",
    produk: "المنتجات",
    riwayat: "سجل المعاملات",
    kas: "إدارة الصندوق",
    ringkasan_kas: "ملخص النقدية",
    modal_harian: "رأس المال اليومي",
    kas_masuk: "واردات الصندوق",
    kas_keluar: "مصروفات الصندوق",
    kas_shift: "الصندوق والمناوبة",
    closing: "إغلاق المناوبة",
    topup: "شحن رصيد",
    tarik: "سحب نقدي",
    pembelian: "المشتريات / التوريد",
    hutang: "الديون والمستحقات",
    laporan: "تقارير المبيعات",
    laporan_stok: "تقرير المخزون",
    terlaris: "الأكثر مبيعاً",
    telegram: "رصيد تيليجرام",
    pelanggan: "بيانات العملاء",
    penggajian: "سجل الرواتب",
    pengguna: "حسابات المستخدمين",
    setting: "إعدادات النظام",
    backup: "النسخ الاحتياطي",
    log: "سجل العمليات",
    printer: "الطابعة والإيصالات",
    reset: "إعادة ضبط",
    logout: "تسجيل خروج",
    sec_utama: "الرئيسية",
    sec_transaksi: "المعاملات",
    sec_laporan: "التقارير",
    sec_integrasi: "الربط",
    sec_penggajian: "الرواتب",
    sec_sistem: "النظام",
    hdr_pembelian: "المشتريات / التوريد",
    hdr_kasir: "نقطة البيع",
    hdr_setting: "إعدادات النظام",
    cari: "بحث في القائمة..."
  }
};

// =========================================================
// ENGINE TERJEMAHAN GLOBAL (PAKSA RUBAH SEMUA KOMPONEN)
// =========================================================
function applyGlobalTranslations() {
  const lang = localStorage.getItem("webpos_language") || "id";
  const dict = WEBPOS_DICTIONARY[lang] || WEBPOS_DICTIONARY["id"];
  if (!dict) return;

  // Atur atribut lang & direction (RTL untuk Bahasa Arab)
  document.documentElement.setAttribute("lang", lang);
  if (lang === "ar") {
    document.documentElement.setAttribute("dir", "rtl");
  } else {
    document.documentElement.removeAttribute("dir");
  }

  // Helper aman memperbarui teks tanpa merusak icon FontAwesome <i>
  function setSafeText(el, text) {
    if (!el || !text) return;
    const span = el.querySelector("span");
    if (span) {
      span.textContent = text;
      return;
    }
    for (let node of el.childNodes) {
      if (node.nodeType === Node.TEXT_NODE && node.nodeValue.trim()) {
        node.nodeValue = " " + text;
        return;
      }
    }
    el.appendChild(document.createTextNode(" " + text));
  }

  // 1. Terjemahkan Menu Sidebar Navigasi
  const menuMap = {
    "dashboard": dict.dashboard,
    "kasir": dict.kasir,
    "produk": dict.produk,
    "riwayat": dict.riwayat,
    "pembelian": dict.pembelian,
    "hutang": dict.hutang,
    "laporan": dict.laporan,
    "laporan-stok": dict.laporan_stok,
    "laporan-terlaris": dict.terlaris,
    "telegram": dict.telegram,
    "pelanggan": dict.pelanggan,
    "penggajian": dict.penggajian,
    "pengguna": dict.pengguna,
    "setting": dict.setting,
    "backup": dict.backup,
    "log-aktivitas": dict.log,
    "printer": dict.printer,
    "reset": dict.reset
  };

  Object.entries(menuMap).forEach(([menuKey, translatedText]) => {
    const el = document.querySelector(`.nav-link[data-menu="${menuKey}"] span`);
    if (el && translatedText) el.textContent = translatedText;
  });

  // 2. Terjemahkan Judul Section Sidebar
  const sectionTitles = document.querySelectorAll(".nav-section-title");
  if (sectionTitles.length >= 6) {
    if (dict.sec_utama) sectionTitles[0].textContent = dict.sec_utama;
    if (dict.sec_transaksi) sectionTitles[1].textContent = dict.sec_transaksi;
    if (dict.sec_laporan) sectionTitles[2].textContent = dict.sec_laporan;
    if (dict.sec_integrasi) sectionTitles[3].textContent = dict.sec_integrasi;
    if (dict.sec_penggajian) sectionTitles[4].textContent = dict.sec_penggajian;
    if (dict.sec_sistem) sectionTitles[5].textContent = dict.sec_sistem;
  }

  // 3. Terjemahkan Dropdown Kas Management & Submenunya
  const kasToggle = document.querySelector('.nav-dropdown-toggle[data-menu="kas"] span, .nav-dropdown-toggle[onclick*="dropdownKas"] span');
  if (kasToggle && dict.kas) kasToggle.textContent = dict.kas;

  const sublinks = document.querySelectorAll(".nav-submenu a.nav-link span");
  sublinks.forEach(span => {
    const text = span.textContent.trim().toLowerCase();
    if (text.includes("ringkasan") && dict.ringkasan_kas) span.textContent = dict.ringkasan_kas;
    else if (text.includes("modal") && dict.modal_harian) span.textContent = dict.modal_harian;
    else if (text.includes("masuk") && dict.kas_masuk) span.textContent = dict.kas_masuk;
    else if (text.includes("keluar") && dict.kas_keluar) span.textContent = dict.kas_keluar;
    else if (text.includes("shift") && !text.includes("closing") && dict.kas_shift) span.textContent = dict.kas_shift;
    else if (text.includes("closing") && dict.closing) span.textContent = dict.closing;
    else if (text.includes("top up") && dict.topup) span.textContent = dict.topup;
    else if (text.includes("tarik") && dict.tarik) span.textContent = dict.tarik;
  });

  // 4. Terjemahkan Header Judul Halaman Utama
  const headerTitle = document.querySelector(".header-title");
  if (headerTitle) {
    const curHdr = headerTitle.textContent.trim().toLowerCase();
    if (curHdr.includes("pembelian") || curHdr.includes("purchase") || curHdr.includes("kulakan") || curHdr.includes("balanja")) {
      headerTitle.textContent = dict.hdr_pembelian || dict.pembelian;
    } else if (curHdr.includes("kasir") || curHdr.includes("cashier") || curHdr.includes("juruwang")) {
      headerTitle.textContent = dict.hdr_kasir || dict.kasir;
    } else if (curHdr.includes("pengaturan") || curHdr.includes("setting") || curHdr.includes("tetapan") || curHdr.includes("setelan")) {
      headerTitle.textContent = dict.hdr_setting || dict.setting;
    } else if (curHdr.includes("dashboard") || curHdr.includes("pemuka") || curHdr.includes("ngarep")) {
      headerTitle.textContent = dict.dashboard;
    } else if (curHdr.includes("riwayat") || curHdr.includes("history") || curHdr.includes("sejarah") || curHdr.includes("catetan")) {
      headerTitle.textContent = dict.riwayat;
    }
  }

  // 5. Kamus Khusus untuk Komponen Halaman (Tab, Dashboard Card & Form)
  const compDict = {
    en: {
      toko: "Store", akun: "Account", printer: "Printer", tampilan: "Appearance", bahasa: "Language", lanjutan: "Advanced",
      kas_laci: "CASH IN DRAWER", penjualan_hari_ini: "TODAY'S SALES", tutup: "Closed", buka: "Open",
      ops_kasir: "Cashier Operations", buka_shift: "Open Work Shift", tutup_shift: "Close Work Shift",
      modal_toko: "TOTAL STORE CAPITAL", total_tx: "TOTAL TRANSACTIONS", kasir_tugas: "DUTY CASHIER", laba_bersih: "TOTAL NET PROFIT",
      hitung_kas: "Drawer Cash Physical Calculation", filter_hari_ini: "Today",
      modal_staf: "Total Staff Capital", uang_masuk: "Other Cash In", kas_keluar: "Store Cash Out",
      jual_produk: "Product Sales", topup_admin: "Top Up + Admin (Cash)", tarik_tunai: "Cash Withdrawal (Out)",
      jual_nontunai: "Non-Cash Sales", tarik_nontunai: "Non-Cash Withdrawal",
      toko_title: "Store & Receipt Identity", nama_toko: "Store / Business Name", alamat_toko: "Full Address",
      telp_toko: "WhatsApp / Phone No.", footer_struk: "Receipt Footer Note", btn_simpan_toko: "Save Store Information",
      profil_title: "Your Account Profile", nama_lengkap: "Full Name", btn_ubah_nama: "Update Name", btn_ganti_pass: "Change Password",
      btn_scan_bt: "Scan Bluetooth Printer", btn_bersihkan_semua: "Clear All", btn_test_print: "Test Print", btn_putuskan: "Disconnect",
      bahasa_title: "System Language (All Pages)", bahasa_desc: "Choose display language for menus, buttons, receipts, and system navigation.",
      zona_bahaya: "Danger Zone", btn_reset_halaman: "Go to Data Reset Page"
    },
    ms: {
      toko: "Kedai", akun: "Akaun", printer: "Pencetak", tampilan: "Rupa", bahasa: "Bahasa", lanjutan: "Lanjutan",
      kas_laci: "TUNAI DI LACI", penjualan_hari_ini: "JUALAN HARI INI", tutup: "Tutup", buka: "Buka",
      ops_kasir: "Operasi Juruwang", buka_shift: "Buka Syif Kerja", tutup_shift: "Tutup Syif Kerja",
      modal_toko: "JUMLAH MODAL KEDAI", total_tx: "JUMLAH TRANSAKSI", kasir_tugas: "JURUWANG BERTUGAS", laba_bersih: "JUMLAH UNTUNG BERSIH",
      hitung_kas: "Kiraan Tunai Fizikal Laci", filter_hari_ini: "Hari Ini",
      modal_staf: "Jumlah Modal Semua Staf", uang_masuk: "Wang Masuk Lain", kas_keluar: "Tunai Keluar Kedai",
      jual_produk: "Jualan Produk", topup_admin: "Tambah Nilai + Admin (Tunai)", tarik_tunai: "Pengeluaran Tunai (Keluar)",
      jual_nontunai: "Jualan Bukan Tunai", tarik_nontunai: "Pengeluaran Bukan Tunai",
      toko_title: "Identiti & Resit Kedai", nama_toko: "Nama Perniagaan / Kedai", alamat_toko: "Alamat Penuh",
      telp_toko: "No. WhatsApp / Telefon", footer_struk: "Nota Kaki Resit", btn_simpan_toko: "Simpan Maklumat Kedai",
      profil_title: "Profil Akaun Anda", nama_lengkap: "Nama Penuh", btn_ubah_nama: "Kemas Kini Nama", btn_ganti_pass: "Tukar Kata Laluan",
      btn_scan_bt: "Imbas Pencetak Bluetooth", btn_bersihkan_semua: "Bersihkan Semua", btn_test_print: "Uji Cetak", btn_putuskan: "Putuskan",
      bahasa_title: "Bahasa Sistem (Semua Halaman)", bahasa_desc: "Pilih bahasa paparan untuk menu, butang, resit, dan navigasi WebPOS.",
      zona_bahaya: "Zon Bahaya", btn_reset_halaman: "Pergi ke Halaman Set Semula Data"
    },
    jv: {
      toko: "Toko", akun: "Akun", printer: "Printer", tampilan: "Rupa", bahasa: "Basa", lanjutan: "Liyane",
      kas_laci: "DHUWIT NENG LACI", penjualan_hari_ini: "PAYU DINA IKI", tutup: "Tutup", buka: "Bukak",
      ops_kasir: "Operasional Kasir", buka_shift: "Bukak Giliran Kerja", tutup_shift: "Tutup Giliran Kerja",
      modal_toko: "GUNGGUNG MODHAL TOKO", total_tx: "GUNGGUNG TRANSAKSI", kasir_tugas: "KASIR BERTUGAS", laba_bersih: "BATHI BERSIH",
      hitung_kas: "Itungan Dhuwit Fisik Laci", filter_hari_ini: "Dina Iki",
      modal_staf: "Gunggung Modhal Staf", uang_masuk: "Dhuwit Mlebu Liyane", kas_keluar: "Dhuwit Kas Metu",
      jual_produk: "Payu Dagangan", topup_admin: "Isi Saldo + Admin", tarik_tunai: "Tarik Dhuwit Tunai",
      jual_nontunai: "Payu Non-Tunai", tarik_nontunai: "Tarik Non-Tunai",
      toko_title: "Identitas & Struk Toko", nama_toko: "Jeneng Usaha / Toko", alamat_toko: "Alamat Jangkep",
      telp_toko: "No. WhatsApp / Telpon", footer_struk: "Catetan Buntut Struk", btn_simpan_toko: "Simpen Info Toko",
      profil_title: "Profil Akun Sampeyan", nama_lengkap: "Jeneng Jangkep", btn_ubah_nama: "Anyari Jeneng", btn_ganti_pass: "Ganti Password",
      btn_scan_bt: "Pindai Printer Bluetooth", btn_bersihkan_semua: "Busek Kabeh", btn_test_print: "Tes Print", btn_putuskan: "Pedhotake",
      bahasa_title: "Basa Sistem (Kabeh Kaca)", bahasa_desc: "Pilih basa tampilan kanggo menu, tombol, struk, lan sakabehe navigasi WebPOS.",
      zona_bahaya: "Tlatah Mbebayani", btn_reset_halaman: "Mlebu Kaca Busek Data"
    },
    su: {
      toko: "Toko", akun: "Akun", printer: "Printer", tampilan: "Rupa", bahasa: "Basa", lanjutan: "Lanjutan",
      kas_laci: "DUIT DINA LACI", penjualan_hari_ini: "PAJALAN DINTEN IEU", tutup: "Tutup", buka: "Buka",
      ops_kasir: "Operasional Kasir", buka_shift: "Buka Giliran Gawé", tutup_shift: "Tutup Giliran Gawé",
      modal_toko: "JUMLAH MODAL TOKO", total_tx: "JUMLAH TRANSAKSI", kasir_tugas: "KASIR TUGAS", laba_bersih: "BATI BERSIH",
      hitung_kas: "Itungan Duit Fisik Laci", filter_hari_ini: "Dinten Ieu",
      modal_staf: "Jumlah Modal Sadaya Staf", uang_masuk: "Duit Lebet Sanesna", kas_keluar: "Duit Kas Kaluar",
      jual_produk: "Pajalan Dagangan", topup_admin: "Eusi Saldo + Admin", tarik_tunai: "Tarik Duit Tunai",
      jual_nontunai: "Pajalan Non-Tunai", tarik_nontunai: "Tarik Non-Tunai",
      toko_title: "Idéntitas & Struk Toko", nama_toko: "Nami Usaha / Toko", alamat_toko: "Alamat Lengkep",
      telp_toko: "No. WhatsApp / Telepon", footer_struk: "Catetan Handap Struk", btn_simpan_toko: "Simpen Inpormasi Toko",
      profil_title: "Profil Akun Anjeun", nama_lengkap: "Nami Lengkep", btn_ubah_nama: "Robi Nami", btn_ganti_pass: "Gentos Sandi",
      btn_scan_bt: "Parios Printer Bluetooth", btn_bersihkan_semua: "Beresihan Sadayana", btn_test_print: "Cobi Citak", btn_putuskan: "Pegatkeun",
      bahasa_title: "Basa Sistem (Sadaya Kaca)", bahasa_desc: "Pilih basa tampilan kanggo menu, tombol, struk, sareng sadaya navigasi WebPOS.",
      zona_bahaya: "Zona Bahaya", btn_reset_halaman: "Kaca Mupus Sadaya Data"
    },
    ar: {
      toko: "المتجر", akun: "الحساب", printer: "الطابعة", tampilan: "المظهر", bahasa: "اللغة", lanjutan: "متقدم",
      kas_laci: "نقدية الدرج", penjualan_hari_ini: "مبيعات اليوم", tutup: "مغلق", buka: "مفتوح",
      ops_kasir: "عمليات الكاشير", buka_shift: "فتح المناوبة", tutup_shift: "إغلاق المناوبة",
      modal_toko: "إجمالي رأس المال", total_tx: "إجمالي المعاملات", kasir_tugas: "الكاشير المناوب", laba_bersih: "صافي الأرباح",
      hitung_kas: "جرد نقدية الدرج الفعلية", filter_hari_ini: "اليوم",
      modal_staf: "رأس مال الموظفين", uang_masuk: "إيرادات أخرى", kas_keluar: "مصروفات المتجر",
      jual_produk: "مبيعات المنتجات", topup_admin: "شحن رصيد + عمولة", tarik_tunai: "سحب نقدي (خارج)",
      jual_nontunai: "مبيعات غير نقدية", tarik_nontunai: "سحب غير نقدي",
      toko_title: "بيانات المتجر والإيصال", nama_toko: "اسم المتجر / النشاط", alamat_toko: "العنوان بالكامل",
      telp_toko: "رقم الهاتف / واتساب", footer_struk: "ملاحظة تذييل الإيصال", btn_simpan_toko: "حفظ بيانات المتجر",
      profil_title: "الملف الشخصي", nama_lengkap: "الاسم الكامل", btn_ubah_nama: "تحديث الاسم", btn_ganti_pass: "تغيير كلمة المرور",
      btn_scan_bt: "البحث عن طابعة بلوتوث", btn_bersihkan_semua: "مسح الكل", btn_test_print: "طباعة تجريبية", btn_putuskan: "قطع الاتصال",
      bahasa_title: "لغة النظام (لكل الصفحات)", bahasa_desc: "اختر لغة العرض للقوائم والأزرار والإيصالات ونظام الملاحة.",
      zona_bahaya: "منطقة الخطر", btn_reset_halaman: "الانتقال إلى صفحة إعادة الضبط"
    },
    id: {
      toko: "Toko", akun: "Akun", printer: "Printer", tampilan: "Tampilan", bahasa: "Bahasa", lanjutan: "Lanjutan",
      kas_laci: "KAS DI LACI", penjualan_hari_ini: "PENJUALAN HARI INI", tutup: "Tutup", buka: "Buka",
      ops_kasir: "Operasional Kasir", buka_shift: "Buka Shift Kerja", tutup_shift: "Tutup Shift Kerja",
      modal_toko: "TOTAL MODAL TOKO", total_tx: "TOTAL TRANSAKSI", kasir_tugas: "KASIR BERTUGAS", laba_bersih: "TOTAL LABA BERSIH",
      hitung_kas: "Perhitungan Kas Fisik Laci", filter_hari_ini: "Hari Ini",
      modal_staf: "Total Modal Seluruh Staf", uang_masuk: "Uang Masuk Lain", kas_keluar: "Kas Keluar Toko",
      jual_produk: "Penjualan Produk", topup_admin: "Top Up + Admin (Fisik)", tarik_tunai: "Tarik Tunai (Fisik Keluar)",
      jual_nontunai: "Penjualan Non-Tunai", tarik_nontunai: "Tarik Non-Tunai",
      toko_title: "Identitas & Struk Toko", nama_toko: "Nama Usaha / Toko", alamat_toko: "Alamat Lengkap",
      telp_toko: "No. WhatsApp / Telepon", footer_struk: "Catatan Footer Struk", btn_simpan_toko: "Simpan Informasi Toko",
      profil_title: "Profil Akun Anda", nama_lengkap: "Nama Lengkap", btn_ubah_nama: "Perbarui Nama", btn_ganti_pass: "Ganti Password",
      btn_scan_bt: "Pindai (Scan) Printer Bluetooth", btn_bersihkan_semua: "Bersihkan Semua", btn_test_print: "Test Print", btn_putuskan: "Putuskan",
      bahasa_title: "Bahasa Sistem (Berlaku Semua Halaman)", bahasa_desc: "Pilih bahasa tampilan untuk menu, tombol, struk, dan seluruh navigasi sistem WebPOS.",
      zona_bahaya: "Zona Berbahaya", btn_reset_halaman: "Masuk ke Halaman Reset Data"
    }
  };

  const curT = compDict[lang] || compDict["id"];

  // A. Terjemahkan Tab Setting (Toko, Akun, Printer, Tampilan, Bahasa, Lanjutan)
  const tabToko = document.querySelector('.tab-btn[data-tab="tab-toko"]');
  if (tabToko) setSafeText(tabToko, curT.toko);
  const tabAkun = document.querySelector('.tab-btn[data-tab="tab-akun"]');
  if (tabAkun) setSafeText(tabAkun, curT.akun);
  const tabPrinter = document.querySelector('.tab-btn[data-tab="tab-printer"]');
  if (tabPrinter) setSafeText(tabPrinter, curT.printer);
  const tabTampilan = document.querySelector('.tab-btn[data-tab="tab-tampilan"]');
  if (tabTampilan) setSafeText(tabTampilan, curT.tampilan);
  const tabBahasa = document.querySelector('.tab-btn[data-tab="tab-bahasa"]');
  if (tabBahasa) setSafeText(tabBahasa, curT.bahasa);
  const tabLanjutan = document.querySelector('.tab-btn[data-tab="tab-lanjutan"]');
  if (tabLanjutan) setSafeText(tabLanjutan, curT.lanjutan);

  // B. Terjemahkan Card Title & Judul Modul di Halaman Setting & Dashboard
  document.querySelectorAll(".card-title").forEach(ct => {
    const txt = ct.textContent.trim().toLowerCase();
    if (txt.includes("identitas & struk") || txt.includes("store & receipt") || txt.includes("identiti & resit")) setSafeText(ct, curT.toko_title);
    else if (txt.includes("profil akun") || txt.includes("account profile") || txt.includes("profil akaun")) setSafeText(ct, curT.profil_title);
    else if (txt.includes("bahasa sistem") || txt.includes("system language")) setSafeText(ct, curT.bahasa_title);
    else if (txt.includes("zona berbahaya") || txt.includes("danger zone") || txt.includes("zon bahaya")) setSafeText(ct, curT.zona_bahaya);
  });

  // C. Terjemahkan Deskripsi di Tab Bahasa
  const descEl = document.querySelector('#tab-bahasa .card-body p');
  if (descEl) descEl.textContent = curT.bahasa_desc;

  // D. Terjemahkan Form Label di Pengaturan
  document.querySelectorAll(".form-label").forEach(lbl => {
    const t = lbl.textContent.trim().toLowerCase();
    if (t.includes("nama usaha") || t.includes("store / business name") || t.includes("nama perniagaan")) lbl.textContent = curT.nama_toko;
    else if (t.includes("alamat lengkap") || t.includes("full address") || t.includes("alamat penuh")) lbl.textContent = curT.alamat_toko;
    else if (t.includes("whatsapp") || t.includes("telepon") || t.includes("telefon") || t.includes("phone")) lbl.textContent = curT.telp_toko;
    else if (t.includes("footer") || t.includes("kaki resit")) lbl.textContent = curT.footer_struk;
    else if (t.includes("nama lengkap") || t.includes("full name") || t.includes("nama penuh")) lbl.textContent = curT.nama_lengkap;
  });

  // E. Terjemahkan Tombol-Tombol Aksi di Pengaturan
  const btnSaveStore = document.getElementById("btnSaveStore");
  if (btnSaveStore) setSafeText(btnSaveStore, curT.btn_simpan_toko);

  const btnSaveProfile = document.getElementById("btnSaveProfile");
  if (btnSaveProfile) setSafeText(btnSaveProfile, curT.btn_ubah_nama);

  const btnOpenPasswordModal = document.getElementById("btnOpenPasswordModal");
  if (btnOpenPasswordModal) setSafeText(btnOpenPasswordModal, curT.btn_ganti_pass);

  const btnScanBluetooth = document.getElementById("btnScanBluetooth");
  if (btnScanBluetooth) setSafeText(btnScanBluetooth, curT.btn_scan_bt);

  const btnTestPrint = document.getElementById("btnTestPrint");
  if (btnTestPrint) setSafeText(btnTestPrint, curT.btn_test_print);

  const btnDisconnectPrinter = document.getElementById("btnDisconnectPrinter");
  if (btnDisconnectPrinter) setSafeText(btnDisconnectPrinter, curT.btn_putuskan);

  // F. Terjemahkan Elemen di Dashboard (index.html)
  // 1. Header KAS DI LACI & PENJUALAN HARI INI
  document.querySelectorAll(".main-header div, .main-header span").forEach(el => {
    const t = el.textContent.trim().toUpperCase();
    if (t === "KAS DI LACI" || t === "CASH IN DRAWER" || t === "TUNAI DI LACI") el.textContent = curT.kas_laci;
    else if (t === "PENJUALAN HARI INI" || t === "TODAY'S SALES" || t === "JUALAN HARI INI") el.textContent = curT.penjualan_hari_ini;
  });

  // 2. Status Buka / Tutup di Header
  document.querySelectorAll(".main-header button, .main-header .badge, #shiftStatusBadge").forEach(el => {
    const t = el.textContent.trim().toLowerCase();
    if (t === "tutup" || t === "closed") setSafeText(el, curT.tutup);
    else if (t === "buka" || t === "open") setSafeText(el, curT.buka);
  });

  // 3. Card Operasional Kasir & Statistik Dashboard
  document.querySelectorAll(".main-content div, .main-content span, .main-content h2, .main-content h3").forEach(el => {
    if (el.children.length === 0) {
      const t = el.textContent.trim();
      if (t === "Operasional Kasir" || t === "Cashier Operations" || t === "Operasi Juruwang") el.textContent = curT.ops_kasir;
      else if (t === "Buka Shift Kerja" || t === "Open Work Shift" || t === "Buka Syif Kerja") el.textContent = curT.buka_shift;
      else if (t === "Tutup Shift Kerja" || t === "Close Work Shift" || t === "Tutup Syif Kerja") el.textContent = curT.tutup_shift;
      else if (t === "TOTAL MODAL TOKO" || t === "TOTAL STORE CAPITAL" || t === "JUMLAH MODAL KEDAI") el.textContent = curT.modal_toko;
      else if (t === "TOTAL TRANSAKSI" || t === "TOTAL TRANSACTIONS" || t === "JUMLAH TRANSAKSI") el.textContent = curT.total_tx;
      else if (t === "KASIR BERTUGAS" || t === "DUTY CASHIER" || t === "JURUWANG BERTUGAS") el.textContent = curT.kasir_tugas;
      else if (t === "TOTAL LABA BERSIH" || t === "TOTAL NET PROFIT" || t === "JUMLAH UNTUNG BERSIH") el.textContent = curT.laba_bersih;
      else if (t === "Perhitungan Kas Fisik Laci" || t === "Drawer Cash Physical Calculation" || t === "Kiraan Tunai Fizikal Laci") el.textContent = curT.hitung_kas;
      else if (t === "Total Modal Seluruh Staf" || t === "Total Staff Capital") el.textContent = curT.modal_staf;
      else if (t === "Uang Masuk Lain" || t === "Other Cash In") el.textContent = curT.uang_masuk;
      else if (t === "Kas Keluar Toko" || t === "Store Cash Out") el.textContent = curT.kas_keluar;
      else if (t === "Penjualan Produk" || t === "Product Sales") el.textContent = curT.jual_produk;
      else if (t === "Top Up + Admin (Fisik)" || t === "Top Up + Admin (Cash)") el.textContent = curT.topup_admin;
      else if (t === "Tarik Tunai (Fisik Keluar)" || t === "Cash Withdrawal (Out)") el.textContent = curT.tarik_tunai;
      else if (t === "Penjualan Non-Tunai" || t === "Non-Cash Sales") el.textContent = curT.jual_nontunai;
      else if (t === "Tarik Non-Tunai" || t === "Non-Cash Withdrawal") el.textContent = curT.tarik_nontunai;
    }
  });

  // 6. Terjemahkan Input Placeholder
  const searchInput = document.getElementById("menuSearch");
  if (searchInput && dict.cari) searchInput.placeholder = dict.cari;

  // 7. Terjemahkan Tombol Logout
  const btnLogout = document.getElementById("btnLogout");
  if (btnLogout && dict.logout) btnLogout.setAttribute("title", dict.logout);

  // 8. Terjemahkan Bottom Nav Mobile
  document.querySelectorAll(".mobile-nav-item, .mobile-bar-item").forEach(item => {
    const span = item.querySelector("span");
    const href = item.getAttribute("href") || "";
    if (!span) return;
    if (href.includes("index") && dict.dashboard) span.textContent = dict.dashboard;
    else if (href.includes("kasir") && dict.kasir) span.textContent = dict.kasir;
    else if (href.includes("produk") && dict.produk) span.textContent = dict.produk;
    else if (href.includes("riwayat")) span.textContent = (lang === "en" ? "History" : (lang === "ms" ? "Sejarah" : (lang === "ar" ? "السجل" : "Riwayat")));
    else if (href.includes("setting") && dict.setting) span.textContent = dict.setting;
  });
}

// Hubungkan ke window agar bisa dipanggil langsung dari setting
window.applyGlobalTranslations = applyGlobalTranslations;

// Jalankan otomatis saat halaman selesai dimuat (DOM ready)
if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", () => {
    applyGlobalTranslations();
    applyMenuVisibility();
  });
} else {
  applyGlobalTranslations();
  applyMenuVisibility();
}

// Jalankan ulang saat tab kembali aktif atau saat ganti bahasa di tab lain
window.addEventListener("pageshow", applyGlobalTranslations);
window.addEventListener("storage", (e) => {
  if (e.key === "webpos_language") applyGlobalTranslations();
});

// ==============================================================
// 🎨 GLOBAL 3D GLOSSY SVG ICON ENGINE (OTOMATIS SEMUA 27 HALAMAN)
// ==============================================================
(function initWebposGlobal3DIcons() {
  if (window.__webposGlobal3DIconsInit) return;
  window.__webposGlobal3DIconsInit = true;

  const ICONS = {
    flask: '<svg class="w3d-svg" viewBox="0 0 48 48" fill="none"><defs><linearGradient id="__ID__a" x1="12" y1="6" x2="36" y2="42" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#C4B5FD"/><stop offset="55%" stop-color="#7C3AED"/><stop offset="100%" stop-color="#4C1D95"/></linearGradient><linearGradient id="__ID__b" x1="12" y1="24" x2="36" y2="42" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#38BDF8"/><stop offset="100%" stop-color="#06B6D4"/></linearGradient></defs><rect x="16" y="5" width="16" height="5" rx="2.5" fill="#A78BFA" stroke="#FFFFFF" stroke-width="1.4"/><path d="M19 10V18.5L9.5 34.5C7.8 37.4 9.9 41 13.3 41H34.7C38.1 41 40.2 37.4 38.5 34.5L29 18.5V10H19Z" fill="url(#__ID__a)" stroke="#FFFFFF" stroke-width="1.6" stroke-linejoin="round"/><path d="M14.2 28.5H33.8L37 34.2C38 36 36.7 38.2 34.6 38.2H13.4C11.3 38.2 10 36 11 34.2L14.2 28.5Z" fill="url(#__ID__b)"/><circle cx="21" cy="33" r="2.2" fill="#FEF08A"/><circle cx="28" cy="34.5" r="1.6" fill="#FFFFFF"/><circle cx="25" cy="24" r="1.6" fill="#E0F2FE"/></svg>',
    wallet: '<svg class="w3d-svg" viewBox="0 0 48 48" fill="none"><defs><linearGradient id="__ID__a" x1="6" y1="10" x2="42" y2="42" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#34D399"/><stop offset="55%" stop-color="#10B981"/><stop offset="100%" stop-color="#047857"/></linearGradient></defs><rect x="7" y="9" width="30" height="12" rx="4.5" fill="#065F46"/><rect x="5" y="13" width="36" height="27" rx="7" fill="url(#__ID__a)" stroke="#FFFFFF" stroke-width="1.5"/><rect x="29" y="22.5" width="14" height="9" rx="4.5" fill="#FACC15" stroke="#FFFFFF" stroke-width="1.4"/><circle cx="34" cy="27" r="2" fill="#FFFFFF"/></svg>',
    piggy: '<svg class="w3d-svg" viewBox="0 0 48 48" fill="none"><defs><linearGradient id="__ID__a" x1="6" y1="10" x2="42" y2="40" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#F9A8D4"/><stop offset="55%" stop-color="#EC4899"/><stop offset="100%" stop-color="#BE185D"/></linearGradient></defs><circle cx="24" cy="10" r="5" fill="#FACC15" stroke="#FFFFFF" stroke-width="1.4"/><ellipse cx="24" cy="26" rx="16" ry="12.5" fill="url(#__ID__a)" stroke="#FFFFFF" stroke-width="1.5"/><rect x="37" y="22.5" width="6" height="7" rx="3" fill="#F472B6" stroke="#FFFFFF" stroke-width="1.3"/><rect x="13" y="35" width="5" height="6" rx="2.5" fill="#BE185D"/><rect x="29" y="35" width="5" height="6" rx="2.5" fill="#BE185D"/><rect x="19" y="18.5" width="10" height="2.6" rx="1.3" fill="#831843"/><circle cx="32" cy="23.5" r="1.8" fill="#FFFFFF"/></svg>',
    coins: '<svg class="w3d-svg" viewBox="0 0 48 48" fill="none"><defs><linearGradient id="__ID__a" x1="8" y1="6" x2="36" y2="34" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#FEF08A"/><stop offset="55%" stop-color="#F59E0B"/><stop offset="100%" stop-color="#B45309"/></linearGradient><linearGradient id="__ID__b" x1="16" y1="16" x2="42" y2="43" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#FDE047"/><stop offset="55%" stop-color="#EAB308"/><stop offset="100%" stop-color="#A16207"/></linearGradient></defs><circle cx="20" cy="20" r="14" fill="url(#__ID__a)" stroke="#FFFFFF" stroke-width="1.5"/><circle cx="29" cy="29" r="13.5" fill="url(#__ID__b)" stroke="#FFFFFF" stroke-width="1.6"/><path d="M29 22.8V35.2M25.5 26.2C25.5 24.6 27 23.8 29 23.8C31 23.8 32.5 24.6 32.5 26.2C32.5 27.9 31 28.4 29 28.8C27 29.2 25.5 29.8 25.5 31.4C25.5 33 27 33.9 29 33.9C31 33.9 32.5 33 32.5 31.4" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round"/></svg>',
    chart: '<svg class="w3d-svg" viewBox="0 0 48 48" fill="none"><defs><linearGradient id="__ID__a" x1="6" y1="6" x2="42" y2="42" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#818CF8"/><stop offset="55%" stop-color="#4F46E5"/><stop offset="100%" stop-color="#312E81"/></linearGradient></defs><rect x="6" y="7" width="36" height="34" rx="8" fill="url(#__ID__a)" stroke="#FFFFFF" stroke-width="1.5"/><path d="M12 31L20 22L26 26L36 15" stroke="#FFFFFF" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/><path d="M30 15H36V21" stroke="#FACC15" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    box: '<svg class="w3d-svg" viewBox="0 0 48 48" fill="none"><path d="M24 5L42 14.5L24 24L6 14.5L24 5Z" fill="#6EE7B7" stroke="#FFFFFF" stroke-width="1.3"/><path d="M6 14.5L24 24V43L6 33.5V14.5Z" fill="#10B981" stroke="#FFFFFF" stroke-width="1.3"/><path d="M42 14.5L24 24V43L42 33.5V14.5Z" fill="#047857" stroke="#FFFFFF" stroke-width="1.3"/><path d="M15 9.8L33 19.3V26.5L28 24V21.7L10 12.2L15 9.8Z" fill="#FEF08A"/></svg>',
    cart: '<svg class="w3d-svg" viewBox="0 0 48 48" fill="none"><defs><linearGradient id="__ID__a" x1="6" y1="12" x2="43" y2="40" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#60A5FA"/><stop offset="55%" stop-color="#2563EB"/><stop offset="100%" stop-color="#1E40AF"/></linearGradient></defs><rect x="17" y="7" width="16" height="13" rx="3.5" fill="#FACC15" stroke="#FFFFFF" stroke-width="1.4"/><path d="M6 12H11.5L15.2 30.5C15.6 32.4 17.2 33.8 19.2 33.8H36.8C38.6 33.8 40.2 32.5 40.6 30.7L43 19.5H13" fill="url(#__ID__a)" stroke="#FFFFFF" stroke-width="1.5" stroke-linejoin="round"/><circle cx="19" cy="40" r="3.6" fill="#1E40AF" stroke="#FFFFFF" stroke-width="1.5"/><circle cx="35.5" cy="40" r="3.6" fill="#1E40AF" stroke="#FFFFFF" stroke-width="1.5"/></svg>',
    bank: '<svg class="w3d-svg" viewBox="0 0 48 48" fill="none"><defs><linearGradient id="__ID__a" x1="6" y1="6" x2="42" y2="20" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#A5B4FC"/><stop offset="100%" stop-color="#4338CA"/></linearGradient><linearGradient id="__ID__b" x1="8" y1="18" x2="40" y2="42" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#818CF8"/><stop offset="100%" stop-color="#312E81"/></linearGradient></defs><path d="M24 6L42 16.5C43 17.1 42.6 18.5 41.5 18.5H6.5C5.4 18.5 5 17.1 6 16.5L24 6Z" fill="url(#__ID__a)" stroke="#FFFFFF" stroke-width="1.4"/><rect x="9" y="19" width="30" height="17" rx="2.5" fill="url(#__ID__b)"/><rect x="13" y="21.5" width="4" height="12" rx="1.6" fill="#FFFFFF"/><rect x="22" y="21.5" width="4" height="12" rx="1.6" fill="#FFFFFF"/><rect x="31" y="21.5" width="4" height="12" rx="1.6" fill="#FFFFFF"/><rect x="6" y="36" width="36" height="5.5" rx="2.7" fill="url(#__ID__a)" stroke="#FFFFFF" stroke-width="1.4"/></svg>',
    receipt: '<svg class="w3d-svg" viewBox="0 0 48 48" fill="none"><defs><linearGradient id="__ID__a" x1="8" y1="5" x2="40" y2="43" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#38BDF8"/><stop offset="55%" stop-color="#0284C7"/><stop offset="100%" stop-color="#0369A1"/></linearGradient></defs><path d="M10 8C10 6.3 11.3 5 13 5H35C36.7 5 38 6.3 38 8V42.5L33.5 39L29 42.5L24 39L19 42.5L14.5 39L10 42.5V8Z" fill="url(#__ID__a)" stroke="#FFFFFF" stroke-width="1.4" stroke-linejoin="round"/><rect x="16" y="13" width="16" height="3" rx="1.5" fill="#FFFFFF"/><rect x="16" y="20" width="12" height="2.8" rx="1.4" fill="#BAE6FD"/><rect x="16" y="27" width="16" height="2.8" rx="1.4" fill="#FEF08A"/></svg>',
    debt: '<svg class="w3d-svg" viewBox="0 0 48 48" fill="none"><defs><linearGradient id="__ID__a" x1="6" y1="6" x2="36" y2="42" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#FDA4AF"/><stop offset="55%" stop-color="#F43F5E"/><stop offset="100%" stop-color="#BE123C"/></linearGradient></defs><rect x="7" y="7" width="28" height="34" rx="6" fill="url(#__ID__a)" stroke="#FFFFFF" stroke-width="1.4"/><rect x="13" y="16" width="16" height="2.8" rx="1.4" fill="#FFFFFF"/><rect x="13" y="23" width="12" height="2.6" rx="1.3" fill="#FFE4E6"/><circle cx="34" cy="33" r="9.5" fill="#FACC15" stroke="#FFFFFF" stroke-width="1.8"/><path d="M34 28.5V37.5M31.5 31.2C31.5 30 32.6 29.3 34 29.3C35.4 29.3 36.5 30 36.5 31.2C36.5 32.4 35.4 32.8 34 33.1C32.6 33.4 31.5 33.8 31.5 35C31.5 36.2 32.6 36.8 34 36.8C35.4 36.8 36.5 36.2 36.5 35" stroke="#FFFFFF" stroke-width="1.7" stroke-linecap="round"/></svg>',
    users: '<svg class="w3d-svg" viewBox="0 0 48 48" fill="none"><defs><linearGradient id="__ID__a" x1="6" y1="6" x2="42" y2="42" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#F472B6"/><stop offset="55%" stop-color="#EC4899"/><stop offset="100%" stop-color="#9D174D"/></linearGradient></defs><circle cx="24" cy="16" r="8.5" fill="url(#__ID__a)" stroke="#FFFFFF" stroke-width="1.5"/><path d="M9 38.5C9 31 15 26.5 24 26.5C33 26.5 39 31 39 38.5C39 40.5 37.3 42 35.2 42H12.8C10.7 42 9 40.5 9 38.5Z" fill="url(#__ID__a)" stroke="#FFFFFF" stroke-width="1.5"/></svg>',
    printer: '<svg class="w3d-svg" viewBox="0 0 48 48" fill="none"><defs><linearGradient id="__ID__a" x1="6" y1="14" x2="42" y2="38" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#A78BFA"/><stop offset="55%" stop-color="#7C3AED"/><stop offset="100%" stop-color="#4C1D95"/></linearGradient></defs><rect x="13" y="6" width="22" height="11" rx="2.5" fill="#E0E7FF" stroke="#FFFFFF" stroke-width="1.4"/><rect x="6" y="15" width="36" height="20" rx="6" fill="url(#__ID__a)" stroke="#FFFFFF" stroke-width="1.5"/><rect x="13" y="28" width="22" height="14" rx="2.5" fill="#FFFFFF" stroke="#C4B5FD" stroke-width="1.4"/><circle cx="35" cy="21" r="2.2" fill="#34D399"/></svg>',
    cloud: '<svg class="w3d-svg" viewBox="0 0 48 48" fill="none"><defs><linearGradient id="__ID__a" x1="6" y1="10" x2="42" y2="38" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#7DD3FC"/><stop offset="55%" stop-color="#0EA5E9"/><stop offset="100%" stop-color="#0369A1"/></linearGradient></defs><path d="M14 38H35C39.4 38 43 34.4 43 30C43 26 40 22.7 36.1 22.1C34.8 15.2 28.8 10 21.5 10C13.5 10 7 16.5 7 24.5C7 25 7 25.5 7.1 26C4.7 27.4 3 30 3 33C3 35.8 5.2 38 8 38H14Z" fill="url(#__ID__a)" stroke="#FFFFFF" stroke-width="1.5"/><path d="M24 31V19M19 24L24 19L29 24" stroke="#FEF08A" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    shield: '<svg class="w3d-svg" viewBox="0 0 48 48" fill="none"><defs><linearGradient id="__ID__a" x1="8" y1="5" x2="40" y2="43" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#60A5FA"/><stop offset="55%" stop-color="#2563EB"/><stop offset="100%" stop-color="#1E3A8A"/></linearGradient></defs><path d="M24 5L40 11.5V23.5C40 33 33.2 40.5 24 43.5C14.8 40.5 8 33 8 23.5V11.5L24 5Z" fill="url(#__ID__a)" stroke="#FFFFFF" stroke-width="1.5" stroke-linejoin="round"/><path d="M17.5 24.5L22 29L31.5 19" stroke="#FEF08A" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    bolt: '<svg class="w3d-svg" viewBox="0 0 48 48" fill="none"><defs><linearGradient id="__ID__a" x1="12" y1="5" x2="36" y2="43" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#FEF08A"/><stop offset="55%" stop-color="#F59E0B"/><stop offset="100%" stop-color="#D97706"/></linearGradient></defs><path d="M27 5L10 27H23L20 43L38 20H25L27 5Z" fill="url(#__ID__a)" stroke="#FFFFFF" stroke-width="1.5" stroke-linejoin="round"/></svg>',
    store: '<svg class="w3d-svg" viewBox="0 0 48 48" fill="none"><defs><linearGradient id="__ID__a" x1="6" y1="8" x2="42" y2="42" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#818CF8"/><stop offset="55%" stop-color="#4F46E5"/><stop offset="100%" stop-color="#312E81"/></linearGradient></defs><path d="M7 18L11 8H37L41 18H7Z" fill="#F59E0B" stroke="#FFFFFF" stroke-width="1.4" stroke-linejoin="round"/><rect x="9" y="18" width="30" height="23" rx="4" fill="url(#__ID__a)" stroke="#FFFFFF" stroke-width="1.5"/><rect x="19" y="27" width="10" height="14" rx="2" fill="#FEF08A"/></svg>',
    palette: '<svg class="w3d-svg" viewBox="0 0 48 48" fill="none"><defs><linearGradient id="__ID__a" x1="6" y1="6" x2="42" y2="42" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#F472B6"/><stop offset="50%" stop-color="#8B5CF6"/><stop offset="100%" stop-color="#3B82F6"/></linearGradient></defs><circle cx="24" cy="24" r="19" fill="url(#__ID__a)" stroke="#FFFFFF" stroke-width="1.5"/><circle cx="17" cy="18" r="3" fill="#FEF08A"/><circle cx="26" cy="14" r="3" fill="#34D399"/><circle cx="33" cy="21" r="3" fill="#FB7185"/><circle cx="28" cy="31" r="4" fill="#FFFFFF"/></svg>',
    globe: '<svg class="w3d-svg" viewBox="0 0 48 48" fill="none"><defs><linearGradient id="__ID__a" x1="6" y1="6" x2="42" y2="42" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#38BDF8"/><stop offset="55%" stop-color="#0284C7"/><stop offset="100%" stop-color="#1E3A8A"/></linearGradient></defs><circle cx="24" cy="24" r="19" fill="url(#__ID__a)" stroke="#FFFFFF" stroke-width="1.5"/><ellipse cx="24" cy="24" rx="9" ry="18.5" stroke="#FFFFFF" stroke-opacity="0.85" stroke-width="1.8"/><path d="M6 24H42M9 15H39M9 33H39" stroke="#FFFFFF" stroke-opacity="0.75" stroke-width="1.6"/></svg>',
    gear: '<svg class="w3d-svg" viewBox="0 0 48 48" fill="none"><defs><linearGradient id="__ID__a" x1="6" y1="6" x2="42" y2="42" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#94A3B8"/><stop offset="55%" stop-color="#475569"/><stop offset="100%" stop-color="#1E293B"/></linearGradient></defs><circle cx="24" cy="24" r="17" fill="url(#__ID__a)" stroke="#FFFFFF" stroke-width="1.6"/><circle cx="24" cy="24" r="7" fill="#FACC15" stroke="#FFFFFF" stroke-width="1.6"/></svg>',
    clock: '<svg class="w3d-svg" viewBox="0 0 48 48" fill="none"><defs><linearGradient id="__ID__a" x1="6" y1="6" x2="42" y2="42" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#67E8F9"/><stop offset="55%" stop-color="#06B6D4"/><stop offset="100%" stop-color="#0E7490"/></linearGradient></defs><circle cx="24" cy="24" r="19" fill="url(#__ID__a)" stroke="#FFFFFF" stroke-width="1.5"/><path d="M24 13V24L32 28" stroke="#FFFFFF" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    list: '<svg class="w3d-svg" viewBox="0 0 48 48" fill="none"><defs><linearGradient id="__ID__a" x1="6" y1="6" x2="42" y2="42" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#A5B4FC"/><stop offset="55%" stop-color="#6366F1"/><stop offset="100%" stop-color="#3730A3"/></linearGradient></defs><rect x="7" y="7" width="34" height="34" rx="8" fill="url(#__ID__a)" stroke="#FFFFFF" stroke-width="1.5"/><circle cx="15" cy="17" r="2.2" fill="#FEF08A"/><rect x="20" y="15.4" width="14" height="3.2" rx="1.6" fill="#FFFFFF"/><circle cx="15" cy="24" r="2.2" fill="#FEF08A"/><rect x="20" y="22.4" width="14" height="3.2" rx="1.6" fill="#FFFFFF"/><circle cx="15" cy="31" r="2.2" fill="#FEF08A"/><rect x="20" y="29.4" width="10" height="3.2" rx="1.6" fill="#FFFFFF"/></svg>',
    filter: '<svg class="w3d-svg" viewBox="0 0 48 48" fill="none"><defs><linearGradient id="__ID__a" x1="6" y1="8" x2="42" y2="40" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#38BDF8"/><stop offset="55%" stop-color="#2563EB"/><stop offset="100%" stop-color="#1E3A8A"/></linearGradient></defs><path d="M7 10C7 8.3 8.3 7 10 7H38C39.7 7 41 8.3 41 10V13.5C41 14.5 40.6 15.4 39.8 16L29 25.5V37C29 38.2 28.1 39.3 26.9 39.6L21.9 41C20.2 41.5 18.5 40.2 18.5 38.4V25.5L8.2 16C7.4 15.4 7 14.5 7 13.5V10Z" fill="url(#__ID__a)" stroke="#FFFFFF" stroke-width="1.5" stroke-linejoin="round"/></svg>',
    trash: '<svg class="w3d-svg" viewBox="0 0 48 48" fill="none"><defs><linearGradient id="__ID__a" x1="8" y1="10" x2="40" y2="42" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#FDA4AF"/><stop offset="55%" stop-color="#EF4444"/><stop offset="100%" stop-color="#B91C1C"/></linearGradient></defs><rect x="8" y="11" width="32" height="5" rx="2.5" fill="#DC2626" stroke="#FFFFFF" stroke-width="1.4"/><rect x="18" y="6" width="12" height="5" rx="2" fill="#FCA5A5"/><path d="M12 16H36L33.5 40C33.3 41.7 31.8 43 30 43H18C16.2 43 14.7 41.7 14.5 40L12 16Z" fill="url(#__ID__a)" stroke="#FFFFFF" stroke-width="1.5"/><path d="M20 22V36M28 22V36" stroke="#FFFFFF" stroke-width="2.4" stroke-linecap="round"/></svg>',
    warning: '<svg class="w3d-svg" viewBox="0 0 48 48" fill="none"><defs><linearGradient id="__ID__a" x1="6" y1="6" x2="42" y2="42" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#FEF08A"/><stop offset="55%" stop-color="#F59E0B"/><stop offset="100%" stop-color="#B45309"/></linearGradient></defs><path d="M21.2 8.8C22.4 6.6 25.6 6.6 26.8 8.8L42.5 37.5C43.7 39.7 42.1 42.3 39.6 42.3H8.4C5.9 42.3 4.3 39.7 5.5 37.5L21.2 8.8Z" fill="url(#__ID__a)" stroke="#FFFFFF" stroke-width="1.6" stroke-linejoin="round"/><rect x="22" y="18" width="4" height="12" rx="2" fill="#FFFFFF"/><circle cx="24" cy="35" r="2.5" fill="#FFFFFF"/></svg>',
    check: '<svg class="w3d-svg" viewBox="0 0 48 48" fill="none"><defs><linearGradient id="__ID__a" x1="6" y1="6" x2="42" y2="42" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#6EE7B7"/><stop offset="55%" stop-color="#10B981"/><stop offset="100%" stop-color="#047857"/></linearGradient></defs><circle cx="24" cy="24" r="19" fill="url(#__ID__a)" stroke="#FFFFFF" stroke-width="1.5"/><path d="M15.5 24.5L21.5 30.5L33 18" stroke="#FFFFFF" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    plus: '<svg class="w3d-svg" viewBox="0 0 48 48" fill="none"><defs><linearGradient id="__ID__a" x1="6" y1="6" x2="42" y2="42" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#6EE7B7"/><stop offset="55%" stop-color="#10B981"/><stop offset="100%" stop-color="#047857"/></linearGradient></defs><circle cx="24" cy="24" r="19" fill="url(#__ID__a)" stroke="#FFFFFF" stroke-width="1.5"/><path d="M24 14V34M14 24H34" stroke="#FFFFFF" stroke-width="4" stroke-linecap="round"/></svg>',
    arrowdown: '<svg class="w3d-svg" viewBox="0 0 48 48" fill="none"><defs><linearGradient id="__ID__a" x1="6" y1="6" x2="42" y2="42" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#6EE7B7"/><stop offset="55%" stop-color="#10B981"/><stop offset="100%" stop-color="#047857"/></linearGradient></defs><circle cx="24" cy="24" r="19" fill="url(#__ID__a)" stroke="#FFFFFF" stroke-width="1.5"/><path d="M24 14V33M16.5 26.5L24 34L31.5 26.5" stroke="#FFFFFF" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    arrowup: '<svg class="w3d-svg" viewBox="0 0 48 48" fill="none"><defs><linearGradient id="__ID__a" x1="6" y1="6" x2="42" y2="42" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#FDA4AF"/><stop offset="55%" stop-color="#F43F5E"/><stop offset="100%" stop-color="#BE123C"/></linearGradient></defs><circle cx="24" cy="24" r="19" fill="url(#__ID__a)" stroke="#FFFFFF" stroke-width="1.5"/><path d="M24 34V15M16.5 21.5L24 14L31.5 21.5" stroke="#FFFFFF" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    exchange: '<svg class="w3d-svg" viewBox="0 0 48 48" fill="none"><defs><linearGradient id="__ID__a" x1="6" y1="6" x2="42" y2="42" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#C4B5FD"/><stop offset="55%" stop-color="#8B5CF6"/><stop offset="100%" stop-color="#5B21B6"/></linearGradient></defs><circle cx="24" cy="24" r="19" fill="url(#__ID__a)" stroke="#FFFFFF" stroke-width="1.5"/><path d="M14 19H33M28 14L33.5 19L28 24" stroke="#FFFFFF" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/><path d="M34 29H15M20 24L14.5 29L20 34" stroke="#FEF08A" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    telegram: '<svg class="w3d-svg" viewBox="0 0 48 48" fill="none"><defs><linearGradient id="__ID__a" x1="6" y1="6" x2="42" y2="42" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#38BDF8"/><stop offset="55%" stop-color="#0EA5E9"/><stop offset="100%" stop-color="#0284C7"/></linearGradient></defs><circle cx="24" cy="24" r="19" fill="url(#__ID__a)" stroke="#FFFFFF" stroke-width="1.5"/><path d="M34 15L12.5 23.5L19.5 26L22 33L26 28.5L31.5 32.5L34 15Z" fill="#FFFFFF"/></svg>',
    crown: '<svg class="w3d-svg" viewBox="0 0 48 48" fill="none"><defs><linearGradient id="__ID__a" x1="6" y1="10" x2="42" y2="38" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#FEF08A"/><stop offset="55%" stop-color="#F59E0B"/><stop offset="100%" stop-color="#B45309"/></linearGradient></defs><path d="M7 35L11 16L19 23L24 12L29 23L37 16L41 35H7Z" fill="url(#__ID__a)" stroke="#FFFFFF" stroke-width="1.5" stroke-linejoin="round"/><rect x="8" y="35" width="32" height="5" rx="2.5" fill="#D97706" stroke="#FFFFFF" stroke-width="1.3"/></svg>',
    file: '<svg class="w3d-svg" viewBox="0 0 48 48" fill="none"><defs><linearGradient id="__ID__a" x1="9" y1="5" x2="39" y2="43" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#6EE7B7"/><stop offset="55%" stop-color="#059669"/><stop offset="100%" stop-color="#065F46"/></linearGradient></defs><path d="M13 6H28L37 15V39C37 40.7 35.7 42 34 42H13C11.3 42 10 40.7 10 39V9C10 7.3 11.3 6 13 6Z" fill="url(#__ID__a)" stroke="#FFFFFF" stroke-width="1.5"/><rect x="16" y="21" width="15" height="3" rx="1.5" fill="#FFFFFF"/><rect x="16" y="28" width="11" height="3" rx="1.5" fill="#FEF08A"/></svg>',
    mobile: '<svg class="w3d-svg" viewBox="0 0 48 48" fill="none"><defs><linearGradient id="__ID__a" x1="11" y1="5" x2="37" y2="43" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#7DD3FC"/><stop offset="55%" stop-color="#0EA5E9"/><stop offset="100%" stop-color="#0369A1"/></linearGradient></defs><rect x="12" y="5" width="24" height="38" rx="6" fill="url(#__ID__a)" stroke="#FFFFFF" stroke-width="1.5"/><rect x="16" y="11" width="16" height="22" rx="2.5" fill="#E0F2FE"/><circle cx="24" cy="38" r="2.2" fill="#FFFFFF"/></svg>',
    money: '<svg class="w3d-svg" viewBox="0 0 48 48" fill="none"><defs><linearGradient id="__ID__a" x1="5" y1="10" x2="43" y2="38" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#34D399"/><stop offset="55%" stop-color="#059669"/><stop offset="100%" stop-color="#065F46"/></linearGradient></defs><rect x="5" y="11" width="38" height="26" rx="6" fill="url(#__ID__a)" stroke="#FFFFFF" stroke-width="1.5"/><circle cx="24" cy="24" r="6" fill="#FACC15" stroke="#FFFFFF" stroke-width="1.5"/></svg>',
    lock: '<svg class="w3d-svg" viewBox="0 0 48 48" fill="none"><defs><linearGradient id="__ID__a" x1="8" y1="20" x2="40" y2="43" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#FCD34D"/><stop offset="55%" stop-color="#F59E0B"/><stop offset="100%" stop-color="#B45309"/></linearGradient></defs><path d="M15 21V15C15 10 19 6 24 6C29 6 33 10 33 15V21" stroke="#94A3B8" stroke-width="4.5" stroke-linecap="round"/><rect x="9" y="20" width="30" height="23" rx="6.5" fill="url(#__ID__a)" stroke="#FFFFFF" stroke-width="1.5"/><circle cx="24" cy="30" r="3" fill="#FFFFFF"/></svg>',
    info: '<svg class="w3d-svg" viewBox="0 0 48 48" fill="none"><defs><linearGradient id="__ID__a" x1="6" y1="6" x2="42" y2="42" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#7DD3FC"/><stop offset="55%" stop-color="#0EA5E9"/><stop offset="100%" stop-color="#0369A1"/></linearGradient></defs><circle cx="24" cy="24" r="19" fill="url(#__ID__a)" stroke="#FFFFFF" stroke-width="1.5"/><circle cx="24" cy="15.5" r="2.6" fill="#FEF08A"/><rect x="21.8" y="21" width="4.4" height="14" rx="2.2" fill="#FFFFFF"/></svg>',
    tag: '<svg class="w3d-svg" viewBox="0 0 48 48" fill="none"><defs><linearGradient id="__ID__a" x1="6" y1="6" x2="42" y2="42" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#F472B6"/><stop offset="55%" stop-color="#A855F7"/><stop offset="100%" stop-color="#6B21A8"/></linearGradient></defs><path d="M10 11C10 8.8 11.8 7 14 7H24.5C25.8 7 27 7.5 27.9 8.4L39.6 20.1C41.5 22 41.5 25.1 39.6 27L27 39.6C25.1 41.5 22 41.5 20.1 39.6L8.4 27.9C7.5 27 7 25.8 7 24.5V14C7 12.3 8.3 11 10 11Z" fill="url(#__ID__a)" stroke="#FFFFFF" stroke-width="1.5"/><circle cx="17" cy="17" r="3" fill="#FEF08A"/></svg>'
  };

  function pick3DKey(cls) {
    if (!cls || /fa-(?:spin|spinner|chevron|angle|caret|times\b|xmark)/.test(cls)) return null;
    if (/fa-flask|fa-wand-magic|fa-magic/.test(cls)) return 'flask';
    if (/fa-piggy-bank/.test(cls)) return 'piggy';
    if (/fa-wallet|fa-briefcase/.test(cls)) return 'wallet';
    if (/fa-coins/.test(cls)) return 'coins';
    if (/fa-chart|fa-percent/.test(cls)) return 'chart';
    if (/fa-box|fa-cube|fa-warehouse|fa-inbox|fa-layer-group/.test(cls)) return 'box';
    if (/fa-shopping|fa-cart|fa-cash-register/.test(cls)) return 'cart';
    if (/fa-university|fa-building-columns/.test(cls)) return 'bank';
    if (/fa-receipt|fa-file-invoice/.test(cls)) return 'receipt';
    if (/fa-hand-holding|fa-handshake/.test(cls)) return 'debt';
    if (/fa-users|fa-user|fa-id-card|fa-address-book/.test(cls)) return 'users';
    if (/fa-print|fa-bluetooth/.test(cls)) return 'printer';
    if (/fa-cloud|fa-google-drive|fa-database/.test(cls)) return 'cloud';
    if (/fa-shield|fa-key/.test(cls)) return 'shield';
    if (/fa-bolt|fa-robot/.test(cls)) return 'bolt';
    if (/fa-store|fa-home/.test(cls)) return 'store';
    if (/fa-palette|fa-droplet|fa-shapes|fa-gem|fa-star/.test(cls)) return 'palette';
    if (/fa-language|fa-globe/.test(cls)) return 'globe';
    if (/fa-cog|fa-sliders|fa-tools|fa-microchip/.test(cls)) return 'gear';
    if (/fa-filter/.test(cls)) return 'filter';
    if (/fa-clock|fa-history|fa-hourglass|fa-calendar/.test(cls)) return 'clock';
    if (/fa-list|fa-clipboard|fa-table|fa-th-large|fa-stream|fa-book/.test(cls)) return 'list';
    if (/fa-trash|fa-eraser/.test(cls)) return 'trash';
    if (/fa-exclamation|fa-triangle-exclamation|fa-ban|fa-times-circle/.test(cls)) return 'warning';
    if (/fa-check|fa-circle-check/.test(cls)) return 'check';
    if (/fa-plus/.test(cls)) return 'plus';
    if (/fa-arrow-down|fa-arrow-circle-down|fa-download|fa-sign-in/.test(cls)) return 'arrowdown';
    if (/fa-arrow-up|fa-upload/.test(cls)) return 'arrowup';
    if (/fa-exchange|fa-sync|fa-rotate|fa-redo|fa-undo|fa-balance-scale/.test(cls)) return 'exchange';
    if (/fa-telegram|fa-paper-plane|fa-share/.test(cls)) return 'telegram';
    if (/fa-crown|fa-trophy/.test(cls)) return 'crown';
    if (/fa-file|fa-folder|fa-sticky-note|fa-pen|fa-edit/.test(cls)) return 'file';
    if (/fa-mobile|fa-laptop|fa-desktop|fa-phone|fa-qrcode|fa-barcode|fa-camera/.test(cls)) return 'mobile';
    if (/fa-money|fa-credit-card|fa-calculator/.test(cls)) return 'money';
    if (/fa-lock|fa-unlock/.test(cls)) return 'lock';
    if (/fa-tag/.test(cls)) return 'tag';
    if (/fa-info|fa-circle-info|fa-question/.test(cls)) return 'info';
    return null;
  }

  let seq = 0, rafId = 0;
  function upgradeIconsTo3D() {
    if (!document.getElementById('webposGlobal3dSvgStyle')) {
      const st = document.createElement('style');
      st.id = 'webposGlobal3dSvgStyle';
      st.textContent = [
        '.w3d-svg{display:inline-block;flex-shrink:0;vertical-align:middle;filter:drop-shadow(0 2px 4px rgba(15,23,42,0.28));transition:transform .18s ease;}',
        ':is(.tab-btn,.report-tab,.category-tab,.filter-tab,.tab-item,.receipt-type-tab,.viewer-tab-btn,.mode-tab-btn,.mode-btn) .w3d-svg{width:20px;height:20px;}',
        ':is(.card-title,.data-card-title,.section-title,.hybrid-notice) .w3d-svg{width:21px;height:21px;}',
        ':is(.stat-icon,.hybrid-kpi-icon,.static-balance-icon,.reset-icon,.kas-stat-icon,.summary-card-icon,.warning-icon,.action-icon,.qa-icon,.kas-item-icon,.tool-btn-icon-wrap,.closing-banner-icon,.csb-icon) .w3d-svg{width:24px;height:24px;}',
        ':is(.quick-action-btn,.kas-action-btn) .w3d-svg{width:22px;height:22px;}',
        ':is(.tab-btn,.report-tab,.stat-card,.hybrid-kpi-card,.quick-action-btn):hover .w3d-svg{transform:scale(1.12);}'
      ].join('\n');
      document.head.appendChild(st);
    }

    const targets = document.querySelectorAll([
      '.tab-btn > i', '.report-tab > i', '.category-tab > i', '.filter-tab > i',
      '.tab-item > i', '.receipt-type-tab > i', '.viewer-tab-btn > i', '.mode-tab-btn > i', '.mode-btn > i',
      '.stat-icon > i', '.hybrid-kpi-icon > i', '.static-balance-icon > i', '.reset-icon > i',
      '.kas-stat-icon > i', '.summary-card-icon > i', '.warning-icon > i', '.action-icon > i',
      '.qa-icon > i', '.kas-item-icon > i', '.tool-btn-icon-wrap > i', '.closing-banner-icon > i', '.csb-icon > i',
      '.card-title > i', '.data-card-title > i', '.section-title > i', '.hybrid-notice > i',
      '.quick-action-btn > i', '.kas-action-btn > i'
    ].join(','));

    targets.forEach(el => {
      if (!el || el.id || el.closest('.sidebar, .mobile-nav, .mobile-bar, .header-actions')) return;
      const key = pick3DKey(el.className || '');
      if (!key || !ICONS[key]) return;
      seq++;
      const holder = document.createElement('span');
      holder.innerHTML = ICONS[key].replace(/__ID__/g, 'w3d_' + seq + '_');
      const svg = holder.firstElementChild;
      if (svg && el.parentNode) el.parentNode.replaceChild(svg, el);
    });
  }

  function scheduleUpgrade() {
    if (rafId) return;
    rafId = requestAnimationFrame(() => { rafId = 0; upgradeIconsTo3D(); });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      upgradeIconsTo3D();
      if (document.body && typeof MutationObserver !== 'undefined') {
        new MutationObserver(scheduleUpgrade).observe(document.body, { childList: true, subtree: true });
      }
    });
  } else {
    upgradeIconsTo3D();
    if (document.body && typeof MutationObserver !== 'undefined') {
      new MutationObserver(scheduleUpgrade).observe(document.body, { childList: true, subtree: true });
    }
  }
  window.addEventListener('load', upgradeIconsTo3D);
})();
