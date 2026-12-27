// js/role-guard.js - Pengatur Hak Akses Lengkap (Menu, Submenu, Mobile Bar, Widget & Semua Tab Halaman)
(function() {
  "use strict";

  var MENU_HREF_MAP = {
    "dashboard": "index.html",
    "kasir": "page-kasir.html",
    "produk": "page-produk.html",
    "riwayat": "page-riwayat.html",
    "pembelian": "page-pembelian.html",
    "hutang": "page-hutang.html",
    "kas_ringkasan": "page-kas.html",
    "kas_modal": "page-modal-harian.html",
    "kas_masuk": "page-kas-masuk.html",
    "kas_keluar": "page-kas-keluar.html",
    "kas_shift": "page-kas-shift.html",
    "kas_closing": "page-closing.html",
    "kas_topup": "page-kas-topup.html",
    "kas_tarik": "page-kas-tarik.html",
    "laporan": "page-laporan.html",
    "laporan-stok": "page-laporan-stok.html",
    "laporan-terlaris": "page-laporan-terlaris.html",
    "telegram": "page-saldo-telegram.html",
    "pelanggan": "page-data-pelanggan.html",
    "data-pelanggan": "page-data-pelanggan.html",
    "penggajian": "page-penggajian.html",
    "pengguna": "page-pengguna.html",
    "setting": "page-setting.html",
    "backup": "page-backup.html",
    "log-aktivitas": "page-log-aktivitas.html",
    "printer": "page-printer.html",
    "reset": "page-reset.html",
    "kantor_agen": "page-kantor-agen.html"
  };

  var PAGE_TO_PERM_KEY = {
    "page-kasir.html": "kasir",
    "page-produk.html": "produk",
    "page-riwayat.html": "riwayat",
    "page-pembelian.html": "pembelian",
    "page-hutang.html": "hutang",
    "page-kas.html": "kas_ringkasan",
    "page-modal-harian.html": "kas_modal",
    "page-kas-masuk.html": "kas_masuk",
    "page-kas-keluar.html": "kas_keluar",
    "page-kas-shift.html": "kas_shift",
    "page-closing.html": "kas_closing",
    "page-kas-topup.html": "kas_topup",
    "page-kas-tarik.html": "kas_tarik",
    "page-laporan.html": "laporan",
    "page-laporan-stok.html": "laporan-stok",
    "page-laporan-terlaris.html": "laporan-terlaris",
    "page-saldo-telegram.html": "telegram",
    "page-data-pelanggan.html": "pelanggan",
    "page-penggajian.html": "penggajian",
    "page-pengguna.html": "pengguna",
    "page-setting.html": "setting",
    "page-backup.html": "backup",
    "page-log-aktivitas.html": "log-aktivitas",
    "page-printer.html": "printer",
    "page-reset.html": "reset",
    "page-kantor-agen.html": "kantor_agen"
  };

  // Filter menu khusus jenis usaha (HANYA aktif pada toko baru / tenant; Hifzi Cell legacy_root 100% tidak terpengaruh)
  var BIZ_DENIED_MENUS = {
    kuliner: { kas_topup: true, kas_tarik: true, telegram: true, kantor_agen: true, kasir_rekap: true },
    retail: { kas_topup: true, kas_tarik: true, telegram: true, kantor_agen: true, kasir_rekap: true },
    jasa: { kas_topup: true, kas_tarik: true, telegram: true, kantor_agen: true, kasir_rekap: true },
    apotek: { kas_topup: true, kas_tarik: true, telegram: true, kantor_agen: true, kasir_rekap: true }
  };
  var BIZ_DENIED_TABS = {
    kuliner: {
      tab_kasir_reseller: true, tab_riwayat_reseller: true, tab_riwayat_topup: true,
      tab_printer_pln: true, tab_printer_transfer: true, tab_printer_ewallet: true
    },
    retail: {
      tab_riwayat_topup: true,
      tab_printer_pln: true, tab_printer_transfer: true, tab_printer_ewallet: true
    },
    jasa: {
      tab_kasir_reseller: true, tab_riwayat_reseller: true, tab_riwayat_topup: true,
      tab_printer_pln: true, tab_printer_transfer: true, tab_printer_ewallet: true
    },
    apotek: {
      tab_riwayat_topup: true,
      tab_printer_pln: true, tab_printer_transfer: true, tab_printer_ewallet: true
    }
  };
  
  function ensureBusinessAdapterLoaded(biz) {
    if (!biz || biz === "konter") return;
    if (window.WebPOSBusinessAdapter && typeof window.WebPOSBusinessAdapter.apply === "function") {
      try { window.WebPOSBusinessAdapter.apply(biz); } catch (e) {}
      return;
    }
    if (document.querySelector('script[data-wpos-biz-adapter="1"]')) return;
    var s = document.createElement("script");
    s.src = "js/business-adapter.js";
    s.async = false;
    s.setAttribute("data-wpos-biz-adapter", "1");
    (document.head || document.documentElement).appendChild(s);
  }

  function ensureRoleGuardLockStyle() {
    if (document.getElementById("wposRoleGuardLockStyle")) return;
    var st = document.createElement("style");
    st.id = "wposRoleGuardLockStyle";
    st.textContent = '[data-wpos-locked-hidden="1"]{display:none !important;}';
    (document.head || document.documentElement).appendChild(st);
  }

  function setLockedHidden(el, hide) {
    if (!el) return;
    ensureRoleGuardLockStyle();
    if (hide) {
      el.setAttribute("data-wpos-locked-hidden", "1");
      el.style.display = "none";
    } else {
      el.removeAttribute("data-wpos-locked-hidden");
      el.style.display = "";
    }
  }

  function getActiveBizDeniedTabs() {
    if (!window.WebPOSTenant || !window.WebPOSTenant.isTenantMode || !window.WebPOSTenant.isTenantMode()) return null;
    var biz = window.WebPOSTenant.getBusinessType ? window.WebPOSTenant.getBusinessType() : "konter";
    return BIZ_DENIED_TABS[biz] || null;
  }

  function applyBusinessTypeVisibility() {
    if (!window.WebPOSTenant || !window.WebPOSTenant.isTenantMode || !window.WebPOSTenant.isTenantMode()) return;
    var biz = window.WebPOSTenant.getBusinessType ? window.WebPOSTenant.getBusinessType() : "konter";
    var deniedMenus = BIZ_DENIED_MENUS[biz];
    if (deniedMenus) {
      var curPage = getCurrentPageName();
      var curPermKey = PAGE_TO_PERM_KEY[curPage];
      if (curPermKey && deniedMenus[curPermKey]) {
        window.location.replace("index.html");
        return;
      }
      Object.keys(deniedMenus).forEach(function(k) {
        setMenuVisibilityByKey(k, false);
      });
      syncDropdownAndSections();
    }
    var deniedTabs = BIZ_DENIED_TABS[biz];
    if (deniedTabs) {
      var pageName = getCurrentPageName();
      var tabDefs = PAGE_TABS_MAP[pageName] || [];
      tabDefs.forEach(function(def) {
        if (!deniedTabs[def.key]) return;
        document.querySelectorAll(def.selector).forEach(function(btn) {
          setLockedHidden(btn, true);
        });
      });
    }
    ensureBusinessAdapterLoaded(biz);
  }
  
  function renderDevTenantBanner(realRole) {
    var existing = document.getElementById("devTenantBanner");
    var storedRole = "";
    try { storedRole = String(localStorage.getItem("webpos_user_role") || "").toLowerCase(); } catch (e) {}
    var isActualDev = (realRole === "developer" || storedRole === "developer");
    if (!isActualDev || !window.WebPOSTenant || !window.WebPOSTenant.isTenantMode()) {
      if (existing) existing.remove();
      return;
    }
    if (existing) return;
    var sid = window.WebPOSTenant.getActiveStoreId();
    var sName = window.WebPOSTenant.getStoreName() || sid;
    var biz = window.WebPOSTenant.getBusinessType();
    var bar = document.createElement("div");
    bar.id = "devTenantBanner";
    bar.style.cssText = "position:fixed; bottom:66px; right:12px; z-index:4500; background:#1e1b4b; color:#fff; border:1px solid #818cf8; border-radius:12px; padding:0.55rem 0.85rem; box-shadow:0 8px 24px rgba(0,0,0,0.3); display:flex; align-items:center; gap:0.65rem; font-size:0.76rem; font-family:inherit; max-width:92vw;";
    var info = document.createElement("span");
    info.textContent = "Inspeksi Toko: " + sName + " (" + biz.toUpperCase() + ")";
    var btnBack = document.createElement("button");
    btnBack.type = "button";
    btnBack.textContent = "Kembali ke Hifzi Cell";
    btnBack.style.cssText = "background:#facc15; color:#0f172a; border:none; border-radius:8px; padding:0.35rem 0.65rem; font-weight:800; font-size:0.72rem; cursor:pointer; white-space:nowrap;";
    btnBack.onclick = function() {
      if (typeof window.WebPOSTenant.clearTenantCaches === "function") {
        window.WebPOSTenant.clearTenantCaches();
      }
      window.WebPOSTenant.setDevViewStore("legacy_root", "konter", "");
      window.location.href = "index.html";
    };
    
    bar.appendChild(info);
    bar.appendChild(btnBack);
    if (document.body) document.body.appendChild(bar);
  }

  var ADMIN_DEFAULT_DENIED = {
    "penggajian": true,
    "reset": true,
    "log-aktivitas": true,
    "backup": true,
    "setting": true,
    "kantor_agen": true
  };

 var IT_DEFAULT_DENIED = {
    "reset": true
  };
  var IT_DEFAULT_DENIED_TABS = {};

  var KASIR_DEFAULT_DENIED = {
    "kantor_agen": true,
    "pembelian": true,
    "laporan": true,
    "laporan-stok": true,
    "laporan-terlaris": true,
    "telegram": true,
    "pelanggan": true,
    "data-pelanggan": true,
    "setting": true,
    "penggajian": true,
    "backup": true,
    "reset": true,
    "log-aktivitas": true,
    "transfer_shift": true,
    "total_laba": true,
    "modal_awal": true
  };

  var ADMIN_DEFAULT_DENIED_TABS = {
    "tab_laporan_audit": true,
    "tab_setting_toko": true,
    "tab_setting_lanjutan": true,
    "tab_backup_transaksi": true,
    "tab_backup_produk": true,
    "tab_backup_hutang": true,
    "tab_backup_kas": true,
    "tab_backup_pembelian": true,
    "tab_backup_pelanggan": true,
    "tab_backup_gaji": true,
    "tab_backup_saldo": true
  };

  var KASIR_DEFAULT_DENIED_TABS = {
    "tab_produk_excel": true,
    "tab_riwayat_operasional": true,
    "tab_riwayat_semua": true,
    "tab_beli_ada": true,
    "tab_beli_baru": true,
    "tab_laporan_penjualan": true,
    "tab_laporan_kas": true,
    "tab_laporan_proyeksi": true,
    "tab_laporan_audit": true,
    "tab_tele_topup": true,
    "tab_tele_sisa": true,
    "tab_tele_hybrid": true,
    "tab_pengguna_pending": true,
    "tab_setting_toko": true,
    "tab_setting_lanjutan": true,
    "tab_backup_transaksi": true,
    "tab_backup_produk": true,
    "tab_backup_hutang": true,
    "tab_backup_kas": true,
    "tab_backup_pembelian": true,
    "tab_backup_pelanggan": true,
    "tab_backup_gaji": true,
    "tab_backup_saldo": true
  };

  var PAGE_TABS_MAP = {
    "page-kasir.html": [
      { key: "tab_kasir_normal", selector: "#btnNormalMode" },
      { key: "tab_kasir_reseller", selector: "#btnResellerMode" }
    ],
    "page-produk.html": [
      { key: "tab_produk_kategori", selector: '.tab-btn[data-tab="kategori"]' },
      { key: "tab_produk_daftar", selector: '.tab-btn[data-tab="produk"]' },
      { key: "tab_produk_excel", selector: '.tab-btn[data-tab="excel"]' }
    ],
    "page-riwayat.html": [
      { key: "tab_riwayat_buku", selector: '.category-tab[data-category="buku_kasir"]' },
      { key: "tab_riwayat_kalkulator", selector: '.category-tab[data-category="kalkulator_laci"]' },
      { key: "tab_riwayat_umum", selector: '.category-tab[data-category="penjualan"]' },
      { key: "tab_riwayat_reseller", selector: '.category-tab[data-category="reseller"]' },
      { key: "tab_riwayat_topup", selector: '.category-tab[data-category="topup_tarik"]' },
      { key: "tab_riwayat_operasional", selector: '.category-tab[data-category="operasional"]' },
      { key: "tab_riwayat_semua", selector: '.category-tab[data-category="all"]' }
    ],
    "page-kas-shift.html": [
      { key: "tab_shift_aktif", selector: '.report-tab[data-tab="shift"]' },
      { key: "tab_shift_arsip", selector: '.report-tab[data-tab="arsip"], #tabBtnArsip' }
    ],
    "page-modal-harian.html": [
      { key: "tab_modal_manual", selector: "#tabModeManual" },
      { key: "tab_modal_pecahan", selector: "#tabModePecahan" }
    ],
    "page-pembelian.html": [
      { key: "tab_beli_ada", selector: "#btnModeSelect" },
      { key: "tab_beli_baru", selector: "#btnModeManual" }
    ],
    "page-hutang.html": [
      { key: "tab_hutang_semua", selector: '.filter-tab[data-filter="all"]' },
      { key: "tab_hutang_hutang", selector: '.filter-tab[data-filter="hutang"]' },
      { key: "tab_hutang_piutang", selector: '.filter-tab[data-filter="piutang"]' }
    ],
    "page-laporan.html": [
      { key: "tab_laporan_penjualan", selector: '.report-tab[data-report="penjualan"]' },
      { key: "tab_laporan_kas", selector: '.report-tab[data-report="kas"]' },
      { key: "tab_laporan_proyeksi", selector: '.report-tab[data-report="proyeksi"], #tabProyeksi' },
      { key: "tab_laporan_audit", selector: '.report-tab[data-report="audit"], #tabAudit' }
    ],
    "page-saldo-telegram.html": [
      { key: "tab_tele_topup", selector: '.tab-btn[data-tab="topup"]' },
      { key: "tab_tele_sisa", selector: '.tab-btn[data-tab="sisa"]' },
      { key: "tab_tele_hybrid", selector: '.tab-btn[data-tab="hybrid"]' }
    ],
    "page-pengguna.html": [
      { key: "tab_pengguna_aktif", selector: '.tab-item[data-tab="active"]' },
      { key: "tab_pengguna_pending", selector: '.tab-item[data-tab="pending"]' }
    ],
    "page-setting.html": [
      { key: "tab_setting_toko", selector: '.tab-btn[data-tab="tab-toko"]' },
      { key: "tab_setting_akun", selector: '.tab-btn[data-tab="tab-akun"]' },
      { key: "tab_setting_printer", selector: '.tab-btn[data-tab="tab-printer"]' },
      { key: "tab_setting_tampilan", selector: '.tab-btn[data-tab="tab-tampilan"]' },
      { key: "tab_setting_bahasa", selector: '.tab-btn[data-tab="tab-bahasa"]' },
      { key: "tab_setting_lanjutan", selector: '.tab-btn[data-tab="tab-lanjutan"]' }
    ],
    "page-printer.html": [
      { key: "tab_printer_pln", selector: '.receipt-type-tab[data-type="token_pln"]' },
      { key: "tab_printer_transfer", selector: '.receipt-type-tab[data-type="transfer"]' },
      { key: "tab_printer_ewallet", selector: '.receipt-type-tab[data-type="top_up"]' }
    ],
    "page-backup.html": [
      { key: "tab_backup_transaksi", selector: '.viewer-tab-btn[data-tab="transaksi"]' },
      { key: "tab_backup_produk", selector: '.viewer-tab-btn[data-tab="produk"]' },
      { key: "tab_backup_hutang", selector: '.viewer-tab-btn[data-tab="hutang"]' },
      { key: "tab_backup_kas", selector: '.viewer-tab-btn[data-tab="kas"]' },
      { key: "tab_backup_pembelian", selector: '.viewer-tab-btn[data-tab="pembelian"]' },
      { key: "tab_backup_pelanggan", selector: '.viewer-tab-btn[data-tab="pelanggan"]' },
      { key: "tab_backup_gaji", selector: '.viewer-tab-btn[data-tab="gaji"]' },
      { key: "tab_backup_saldo", selector: '.viewer-tab-btn[data-tab="saldo"]' }
    ]
  };

  function getCurrentPageName() {
    var p = (window.location.pathname || "").split("/").pop() || "index.html";
    return p.toLowerCase();
  }

  function setMenuVisibilityByKey(menuKey, visible) {
    var disp = visible ? "" : "none";
    var selectors = [
      '[data-menu="' + menuKey + '"]',
      '[data-menu="data-' + menuKey + '"]'
    ];
    if (menuKey === "pelanggan") selectors.push('[data-menu="data-pelanggan"]');
    if (menuKey === "data-pelanggan") selectors.push('[data-menu="pelanggan"]');

    document.querySelectorAll(selectors.join(", ")).forEach(function(el) {
      var item = el.closest(".nav-item") || el.closest("li") || el;
      setLockedHidden(item, !visible);
    });

    var hrefFile = MENU_HREF_MAP[menuKey];
    if (hrefFile) {
      document.querySelectorAll('.sidebar .nav-submenu a[href*="' + hrefFile + '"]').forEach(function(a) {
        var li = a.closest("li") || a;
        setLockedHidden(li, !visible);
      });
      document.querySelectorAll('.mobile-bar a[href*="' + hrefFile + '"], .mobile-nav-item[href*="' + hrefFile + '"]').forEach(function(m) {
        setLockedHidden(m, !visible);
      });
      document.querySelectorAll('.quick-actions a[href*="' + hrefFile + '"], #lowStockModal a[href*="' + hrefFile + '"], .kas-actions a[href*="' + hrefFile + '"], .kas-actions button[onclick*="' + hrefFile + '"]').forEach(function(q) {
        setLockedHidden(q, !visible);
      });
    }
    
    if (menuKey === "total_laba") {
      var laba = document.getElementById("totalLaba");
      if (laba && laba.closest(".stat-card")) laba.closest(".stat-card").style.display = disp;
      var headerLaba = document.getElementById("headerLaba");
      if (headerLaba && headerLaba.closest(".stat-item")) {
        var labaStatItem = headerLaba.closest(".stat-item");
        if (visible) labaStatItem.style.removeProperty("display");
        else labaStatItem.style.setProperty("display", "none", "important");
      }
      if (!visible) {
        var cartProfitBox = document.getElementById("cartProfitPreviewBox");
        if (cartProfitBox) cartProfitBox.style.display = "none";
        var checkoutProfitBox = document.getElementById("checkoutProfitBox");
        if (checkoutProfitBox) checkoutProfitBox.style.display = "none";
      }
    }
    
    if (menuKey === "modal_awal") {
      var modal = document.getElementById("modalAwal");
      if (modal && modal.closest(".stat-card")) modal.closest(".stat-card").style.display = disp;
      var kasModal = document.getElementById("kasModalAwal");
      if (kasModal && kasModal.closest(".kas-item")) kasModal.closest(".kas-item").style.display = disp;
    }
    if (menuKey === "transfer_shift") {
      var btnT = document.getElementById("btnTransferShift");
      if (btnT) btnT.style.display = disp;
    }
    if (menuKey === "telegram") {
      var linkTele = document.getElementById("linkSaldoTelegramKasir");
      if (linkTele) linkTele.style.display = disp;
    }

    // Sinkronkan tombol cepat di halaman Kasir (pakai !important agar menimpa display:flex !important CSS)
    function setKasirQuickBtn(sel, show) {
      var nodes = document.querySelectorAll(sel);
      if (!nodes.length) return;
      var touchedBars = [];
      nodes.forEach(function(b) {
        if (show) b.style.removeProperty("display");
        else b.style.setProperty("display", "none", "important");
        var parentBar = b.closest(".quick-actions-bar, .kas-action-bar");
        if (parentBar && touchedBars.indexOf(parentBar) === -1) touchedBars.push(parentBar);
      });
      var isMobileView = window.innerWidth <= 768;
      touchedBars.forEach(function(bar) {
        var totalCount = bar.children.length;
        var visibleCount = 0;
        Array.prototype.forEach.call(bar.children, function(ch) {
          if (ch.style.display !== "none") visibleCount++;
        });
        if (visibleCount <= 0) return;
        if (visibleCount === totalCount) {
          bar.style.removeProperty("grid-template-columns");
        } else if (bar.classList.contains("quick-actions-bar") && isMobileView) {
          bar.style.setProperty("grid-template-columns", "repeat(" + Math.min(visibleCount, 2) + ", minmax(0, 1fr))", "important");
        } else {
          bar.style.setProperty("grid-template-columns", "repeat(" + visibleCount + ", minmax(0, 1fr))", "important");
        }
      });
    }
    if (menuKey === "kas_masuk") setKasirQuickBtn(".kas-masuk", visible);
    if (menuKey === "kas_keluar") setKasirQuickBtn(".kas-keluar", visible);
    if (menuKey === "kas_topup") setKasirQuickBtn(".qa-topup, .kas-topup", visible);
    if (menuKey === "kas_tarik") setKasirQuickBtn(".qa-tarik, .kas-tarik", visible);
    if (menuKey === "hutang") setKasirQuickBtn(".kas-hutang", visible);
    if (menuKey === "pembelian") setKasirQuickBtn(".kas-beli", visible);
    if (menuKey === "kasir_rekap") setKasirQuickBtn(".kas-rekap", visible);
  }

  function syncDropdownAndSections() {
    document.querySelectorAll(".sidebar .nav-dropdown").forEach(function(dd) {
      var subs = dd.querySelectorAll(".nav-submenu li");
      if (!subs.length) return;
      var anyVisible = false;
      subs.forEach(function(li) {
        if (li.style.display !== "none" && li.getAttribute("data-wpos-locked-hidden") !== "1") anyVisible = true;
      });
      setLockedHidden(dd, !anyVisible);
    });

    document.querySelectorAll(".sidebar .nav-section").forEach(function(sec) {
      var items = sec.querySelectorAll(".nav-menu > .nav-item");
      if (!items.length) return;
      var anyVisible = false;
      items.forEach(function(li) {
        if (li.style.display !== "none" && li.getAttribute("data-wpos-locked-hidden") !== "1") anyVisible = true;
      });
      setLockedHidden(sec, !anyVisible);
    });
  }

  function applyPageTabsPermissions(perms, role) {
    var safePerms = (perms && typeof perms === "object") ? perms : {};
    var r = String(role || window.__webposLastRole || localStorage.getItem("webpos_user_role") || "kasir").toLowerCase();
    if (r === "owner" || r === "developer") return;

    var pageName = getCurrentPageName();
    var tabDefs = PAGE_TABS_MAP[pageName];
    if (!tabDefs || !tabDefs.length) return;

    var defaultDeniedTabs = (r === "admin") ? ADMIN_DEFAULT_DENIED_TABS : ((r === "it") ? IT_DEFAULT_DENIED_TABS : KASIR_DEFAULT_DENIED_TABS);
    var bizDeniedTabs = getActiveBizDeniedTabs();
    var hiddenActive = false;
    var firstVisibleBtn = null;

    tabDefs.forEach(function(def) {
      var explicit = safePerms[def.key];
      var allowed = (explicit === true) ? true : (explicit === false ? false : !defaultDeniedTabs[def.key]);
      if (bizDeniedTabs && bizDeniedTabs[def.key]) allowed = false;
      var nodes = document.querySelectorAll(def.selector);
      if (!nodes.length) return;
      nodes.forEach(function(btn) {
        if (!allowed) {
          if (btn.classList.contains("active")) hiddenActive = true;
          setLockedHidden(btn, true);
        } else {
          setLockedHidden(btn, false);
          if (!firstVisibleBtn) firstVisibleBtn = btn;
        }
      });
    });

    if (hiddenActive && firstVisibleBtn) {
      setTimeout(function() {
        try { firstVisibleBtn.click(); } catch (e) {}
      }, 60);
    }
  }

  function applyExplicitPermissions(perms, role) {
    var safePerms = (perms && typeof perms === "object") ? perms : {};
    Object.keys(safePerms).forEach(function(menuKey) {
      if (menuKey.indexOf("tab_") === 0 || menuKey.indexOf("aksi_") === 0) return;
      if (safePerms[menuKey] === true) {
        setMenuVisibilityByKey(menuKey, true);
      } else if (safePerms[menuKey] === false) {
        setMenuVisibilityByKey(menuKey, false);
      }
    });
    syncDropdownAndSections();
    applyPageTabsPermissions(safePerms, role);
  }
  function isPageAllowedForUser(pageName, role, perms) {
    if (role === "owner" || role === "developer") return true;
    var permKey = PAGE_TO_PERM_KEY[pageName];
    if (!permKey) return true;

    var explicit = perms[permKey];
    if (permKey === "pelanggan" && explicit === undefined && perms["data-pelanggan"] !== undefined) {
      explicit = perms["data-pelanggan"];
    }
    if (explicit === true) return true;
    if (explicit === false) return false;

    var defaultDenied = role === "admin" ? ADMIN_DEFAULT_DENIED : (role === "it" ? IT_DEFAULT_DENIED : KASIR_DEFAULT_DENIED);
    return !defaultDenied[permKey];
  }

  window.RoleGuard = {
    hideMenu: function(selector) {
      document.querySelectorAll(selector).forEach(function(el) {
        var item = el.closest(".nav-item") || el.closest("li") || el;
        setLockedHidden(item, true);
      });
      if (selector.indexOf("setting") !== -1) {
        document.querySelectorAll('.mobile-bar a[href*="page-setting.html"], .mobile-nav-item[href*="setting"]').forEach(function(m) {
          setLockedHidden(m, true);
        });
      }
    },

    applyDefaults: function(userRole) {
      var role = (userRole || "kasir").toLowerCase();
      if (role === "developer" || role === "owner") return;
      var deniedMap = role === "admin" ? ADMIN_DEFAULT_DENIED : (role === "it" ? IT_DEFAULT_DENIED : KASIR_DEFAULT_DENIED);
      Object.keys(deniedMap).forEach(function(k) {
        setMenuVisibilityByKey(k, false);
      });
      syncDropdownAndSections();
    },

    hasPerm: function(permKey, defaultAdmin, defaultKasir) {
      var rawRole = String(window.__webposLastRole || window.currentUserRole || localStorage.getItem("webpos_user_role") || "kasir").toLowerCase();
      var role = (typeof window.getEffectiveUserRole === "function") ? window.getEffectiveUserRole(rawRole) : rawRole;
      if (role === "owner" || role === "developer") return true;
      var isSim = (typeof window.isDevRoleSimActive === "function" && window.isDevRoleSimActive());
      var perms = isSim ? {} : (window.currentUserPerms || window.__webposLastPerms || null);
      if (!perms) {
        try { perms = JSON.parse(localStorage.getItem("webpos_user_permissions") || "{}"); } catch (e) { perms = {}; }
      }
      if (perms && perms[permKey] === true) return true;
      if (perms && perms[permKey] === false) return false;
      return role === "it" ? (permKey !== "reset") : (role === "admin" ? !!defaultAdmin : !!defaultKasir);
    },

    apply: function(userRole) {
      var rawRole = (userRole || "kasir").toLowerCase();
      var role = (typeof window.getEffectiveUserRole === "function") ? window.getEffectiveUserRole(rawRole) : rawRole;
      window.__webposLastRole = role;
      if (role !== "owner" && role !== "developer") {
        this.applyDefaults(role);
        try {
          var isSimNow = (typeof window.isDevRoleSimActive === "function" && window.isDevRoleSimActive());
          var cached = isSimNow ? {} : JSON.parse(localStorage.getItem("webpos_user_permissions") || "{}");
          window.__webposLastPerms = cached;
          applyExplicitPermissions(cached, role);
        } catch (e) {
          applyPageTabsPermissions({}, role);
        }
      }
      applyBusinessTypeVisibility();
      renderDevTenantBanner(rawRole);
      if (typeof firebase !== "undefined" && firebase.auth && firebase.firestore) {
        if (!window.__webposRouteGuardBound) {
          window.__webposRouteGuardBound = true;
          firebase.auth().onAuthStateChanged(function(user) {
            if (!user) return;
            var pageName = getCurrentPageName();

            firebase.firestore().collection("users").doc(user.uid).get().then(function(doc) {
              if (!doc.exists || !doc.data()) return;
              var uData = doc.data();
              var liveStatus = (uData.status || "active").toLowerCase();
              if (liveStatus === "inactive" || liveStatus === "rejected" || liveStatus === "pending") {
                firebase.auth().signOut().finally(function() {
                  window.location.replace("login.html");
                });
                return;
              }

              var realRole = (uData.role || "kasir").toLowerCase();
              var isSim = (realRole === "developer" && typeof window.isDevRoleSimActive === "function" && window.isDevRoleSimActive());
              var liveRole = (typeof window.getEffectiveUserRole === "function") ? window.getEffectiveUserRole(realRole) : realRole;
              var livePerms = isSim ? {} : ((uData.permissions && typeof uData.permissions === "object") ? uData.permissions : {});
              window.currentUserPerms = livePerms;
              window.__webposLastPerms = livePerms;

              if (!isSim) {
                try { localStorage.setItem("webpos_user_permissions", JSON.stringify(livePerms)); } catch (e) {}
              }

              window.__webposLastRole = liveRole;
              if (typeof window.__onRolePermsSynced === "function") {
                try { window.__onRolePermsSynced(liveRole, livePerms); } catch (e) {}
              }
              // Sinkronkan status toko secara live untuk akun tenant (Hifzi Cell legacy_root dilewati 100%)
              if (realRole !== "developer" && window.WebPOSTenant) {
                var liveSid = window.WebPOSTenant.sanitizeStoreId(uData.storeId);
                if (liveSid) {
                  firebase.firestore().collection("stores").doc(liveSid).get().then(function(stDoc) {
                    if (stDoc.exists) {
                      var stData = stDoc.data() || {};
                      if (String(stData.status || "active").toLowerCase() === "suspended") {
                        firebase.auth().signOut().finally(function() { window.location.replace("login.html"); });
                        return;
                      }
                      window.WebPOSTenant.setStoreContext(liveSid, stData.businessType || "konter", stData.name || "");
                      applyBusinessTypeVisibility();
                    }
                  }).catch(function() {});
                } else if (window.WebPOSTenant.isTenantMode()) {
                  window.WebPOSTenant.clearStoreContext();
                }
              }
              renderDevTenantBanner(realRole);
              applyBusinessTypeVisibility();

              if (liveRole === "owner" || liveRole === "developer") return;

              window.RoleGuard.applyDefaults(liveRole);
              applyExplicitPermissions(livePerms, liveRole);
              applyBusinessTypeVisibility();
              if (!isPageAllowedForUser(pageName, liveRole, livePerms)) {
                window.location.replace("index.html");
              }
            }).catch(function(err) {
              console.warn("Gagal sync izin:", err);
              try {
                var cachedRole = String(localStorage.getItem("webpos_user_role") || "kasir").toLowerCase();
                window.__webposLastRole = cachedRole;
                if (cachedRole === "owner" || cachedRole === "developer") return;
                var cachedPerms = JSON.parse(localStorage.getItem("webpos_user_permissions") || "{}");
                applyExplicitPermissions(cachedPerms, cachedRole);
                if (!isPageAllowedForUser(pageName, cachedRole, cachedPerms)) {
                  window.location.replace("index.html");
                }
              } catch (e) {}
            });
          });
        }
      }
    }
  };

 document.addEventListener("DOMContentLoaded", function() {
    var r = window.__webposLastRole || localStorage.getItem("webpos_user_role") || "";
    if (window.__webposLastPerms) {
      applyExplicitPermissions(window.__webposLastPerms, r);
    } else if (r) {
      applyPageTabsPermissions({}, r);
    }
    applyBusinessTypeVisibility();
    renderDevTenantBanner(String(localStorage.getItem("webpos_user_role") || "").toLowerCase());
  });
})();
var RoleGuard = window.RoleGuard;

document.addEventListener("DOMContentLoaded", function () {
  var p = window.location.pathname || "";
  if (/login\.html|order\.html/i.test(p)) return;
  if (window.WebPOSQrOrder || document.querySelector('script[src*="qr-order.js"]')) return;
  var s = document.createElement("script");
  s.src = "js/qr-order.js";
  s.defer = true;
  document.body.appendChild(s);
});
