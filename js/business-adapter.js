// js/business-adapter.js - Adaptor Tampilan Multi-Jenis Usaha (Kuliner, Retail/Grosir, Jasa)
// HANYA aktif untuk toko baru (tenant) non-konter. Hifzi Cell (legacy_root) 100% tidak terpengaruh.
(function() {
  "use strict";

  var BIZ_PRESETS = {
    kuliner: {
      label: "Kuliner / F&B",
      orderTitle: "Detail Pesanan",
      orderIcon: "fa-utensils",
      modes: [
        { value: "Dine-in", label: "Makan Sini" },
        { value: "Take Away", label: "Bungkus" },
        { value: "Online", label: "Online" }
      ],
      refPlaceholder: "No. Meja / Nama Pemesan",
      notePlaceholder: "Catatan dapur (cth: tanpa pedas, es sedikit)...",
      searchPlaceholder: "Cari menu makanan / minuman...",
      prodNamePlaceholder: "Contoh: Nasi Goreng Spesial / Es Teh Manis",
      unlimitedLabel: "Menu Selalu Tersedia / Made-to-Order (tanpa batas stok)",
      hideReseller: true,
      renameResellerToGrosir: false,
      showHppCalc: true
    },
    jasa: {
      label: "Usaha Jasa",
      orderTitle: "Detail Layanan / Order",
      orderIcon: "fa-screwdriver-wrench",
      modes: [
        { value: "Langsung", label: "Langsung" },
        { value: "Proses/Antri", label: "Proses / Antri" },
        { value: "Ambil Nanti", label: "Ambil Nanti" }
      ],
      refPlaceholder: "Nama Pelanggan / Plat / No. HP",
      notePlaceholder: "Catatan layanan (cth: 3kg ekspres / ganti oli)...",
      searchPlaceholder: "Cari layanan / jasa...",
      prodNamePlaceholder: "Contoh: Cuci Kiloan Express / Potong Rambut",
      unlimitedLabel: "Layanan / Jasa Tanpa Batas Stok (centang untuk jasa)",
      hideReseller: true,
      renameResellerToGrosir: false
    },
    retail: {
      label: "Toko Retail / Grosir",
      orderTitle: "",
      orderIcon: "fa-bag-shopping",
      modes: [],
      refPlaceholder: "",
      notePlaceholder: "",
      searchPlaceholder: "Cari barang / scan barcode...",
      prodNamePlaceholder: "Contoh: Beras 5kg / Kaos Polos L",
      unlimitedLabel: "Stok Tanpa Batas (untuk barang/jasa tanpa hitung stok)",
      hideReseller: false,
      renameResellerToGrosir: true,
      showHppCalc: true
    },
    apotek: {
      label: "Apotek / Farmasi",
      orderTitle: "Pelayanan & Etiket Obat",
      orderIcon: "fa-pills",
      modes: [
        { value: "Umum/OTC", label: "Umum" },
        { value: "Resep", label: "Resep Dokter" },
        { value: "Racikan", label: "Racikan" }
      ],
      refPlaceholder: "Nama Pasien / Dokter (opsional)",
      notePlaceholder: "Aturan pakai (cth: 3x1 sesudah makan)...",
      searchPlaceholder: "Cari nama obat, zat aktif, atau scan barcode...",
      prodNamePlaceholder: "Contoh: Paracetamol 500mg Strip 10 Tab (ED 12/2027)",
      unlimitedLabel: "Layanan / Jasa Farmasi Tanpa Batas Stok (cth: Cek Tensi / Gula)",
      hideReseller: false,
      renameResellerToGrosir: true,
      showApotekCalc: true
    }
  };

  var lastOrderNote = "";
  var receiptWrapped = false;
  var observerBound = false;

  function getActiveNonKonterBiz(explicitBiz) {
    if (!window.WebPOSTenant || typeof window.WebPOSTenant.isTenantMode !== "function") return "";
    if (!window.WebPOSTenant.isTenantMode()) return "";
    var biz = String(explicitBiz || (window.WebPOSTenant.getBusinessType ? window.WebPOSTenant.getBusinessType() : "konter")).toLowerCase();
    return BIZ_PRESETS[biz] ? biz : "";
  }

  function getPageName() {
    var p = (window.location.pathname || "").split("/").pop() || "index.html";
    return p.toLowerCase();
  }

  function hideEl(el) {
    if (el && el.style) {
      if (typeof el.style.setProperty === "function") el.style.setProperty("display", "none", "important");
      else el.style.display = "none";
    }
  }

  function setButtonIconAndText(btn, iconClass, text) {
    if (!btn) return;
    btn.textContent = "";
    if (iconClass) {
      var ic = document.createElement("i");
      ic.className = iconClass;
      btn.appendChild(ic);
      btn.appendChild(document.createTextNode(" "));
    }
    btn.appendChild(document.createTextNode(text));
  }

  function composeOrderNote(mode, refVal, noteVal) {
    var parts = [];
    var m = String(mode || "").trim();
    var r = String(refVal || "").trim();
    var n = String(noteVal || "").trim();
    if (m) parts.push(m);
    if (r) parts.push(r);
    var head = parts.length ? ("[" + parts.join(" | ") + "]") : "";
    if (head && n) return head + " " + n;
    return head || n;
  }

  function syncOrderNoteToStorage() {
    var panel = document.getElementById("wposBizOrderPanel");
    if (!panel) return;
    var activeBtn = panel.querySelector(".wpos-biz-mode-btn.active");
    var modeVal = activeBtn ? (activeBtn.getAttribute("data-mode") || "") : "";
    var refInput = document.getElementById("wposBizRefInput");
    var noteInput = document.getElementById("wposBizNoteInput");
    var refVal = refInput ? refInput.value : "";
    var noteVal = noteInput ? noteInput.value : "";
    var combined = composeOrderNote(modeVal, refVal, noteVal);
    lastOrderNote = combined;
    try {
      if (combined) localStorage.setItem("kasir_note", combined);
      else localStorage.removeItem("kasir_note");
    } catch (e) {}
  }

  function resetOrderPanelInputs() {
    var panel = document.getElementById("wposBizOrderPanel");
    var refInput = document.getElementById("wposBizRefInput");
    var noteInput = document.getElementById("wposBizNoteInput");
    if (refInput) refInput.value = "";
    if (noteInput) noteInput.value = "";
    if (panel) {
      var btns = panel.querySelectorAll(".wpos-biz-mode-btn");
      btns.forEach(function(b, idx) {
        if (idx === 0) b.classList.add("active");
        else b.classList.remove("active");
      });
    }
  }

  function injectOrderPanelStyle() {
    if (document.getElementById("wposBizAdapterStyle")) return;
    var st = document.createElement("style");
    st.id = "wposBizAdapterStyle";
    st.textContent =
      ".wpos-biz-panel{margin-bottom:0.6rem;padding:0.6rem 0.65rem;border-radius:0.75rem;background:var(--bg-secondary,#f8fafc);border:1px solid var(--border-color,#e2e8f0);}" +
      ".wpos-biz-head{display:flex;align-items:center;justify-content:space-between;gap:0.4rem;margin-bottom:0.45rem;font-size:0.74rem;font-weight:800;color:var(--text-primary,#0f172a);}" +
      ".wpos-biz-modes{display:flex;gap:0.35rem;flex-wrap:wrap;margin-bottom:0.45rem;}" +
      ".wpos-biz-mode-btn{flex:1;min-width:74px;padding:0.34rem 0.45rem;border-radius:0.55rem;border:1px solid var(--border-color,#cbd5e1);background:var(--bg-card,#ffffff);color:var(--text-secondary,#475569);font-size:0.72rem;font-weight:700;cursor:pointer;text-align:center;}" +
      ".wpos-biz-mode-btn.active{background:var(--primary,#4f46e5);color:#ffffff;border-color:var(--primary,#4f46e5);}" +
      ".wpos-biz-inputs{display:grid;grid-template-columns:1fr 1fr;gap:0.35rem;}" +
      ".wpos-biz-input{width:100%;min-width:0;box-sizing:border-box;padding:0.38rem 0.55rem;border-radius:0.55rem;border:1px solid var(--border-color,#cbd5e1);background:var(--bg-card,#ffffff);color:var(--text-primary,#0f172a);font-size:0.74rem;font-family:inherit;outline:none;}" +
      ".wpos-biz-input:focus{border-color:var(--primary,#4f46e5);}" +
      "[data-theme='dark'] .wpos-biz-panel{background:#1e293b;border-color:#334155;}" +
      "[data-theme='dark'] .wpos-biz-input{background:#0f172a;color:#f8fafc;border-color:#334155;}" +
      "[data-theme='dark'] .wpos-biz-mode-btn{background:#0f172a;color:#cbd5e1;border-color:#334155;}" +
      "[data-theme='dark'] .wpos-biz-mode-btn.active{background:var(--primary,#4f46e5);color:#ffffff;border-color:var(--primary,#4f46e5);}";
    (document.head || document.documentElement).appendChild(st);
  }

  function mountKasirOrderPanel(preset, biz) {
    if (!preset.modes || !preset.modes.length) return;
    if (document.getElementById("wposBizOrderPanel")) return;
    var cartFooter = document.querySelector(".cart-footer");
    if (!cartFooter) return;

    injectOrderPanelStyle();

    var panel = document.createElement("div");
    panel.id = "wposBizOrderPanel";
    panel.className = "wpos-biz-panel";
    panel.setAttribute("data-biz", biz);

    var head = document.createElement("div");
    head.className = "wpos-biz-head";
    var titleSpan = document.createElement("span");
    var icon = document.createElement("i");
    icon.className = "fas " + preset.orderIcon;
    icon.style.marginRight = "0.35rem";
    icon.style.color = "var(--primary,#4f46e5)";
    titleSpan.appendChild(icon);
    titleSpan.appendChild(document.createTextNode(preset.orderTitle));
    head.appendChild(titleSpan);
    panel.appendChild(head);

    var modeRow = document.createElement("div");
    modeRow.className = "wpos-biz-modes";
    preset.modes.forEach(function(m, idx) {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "wpos-biz-mode-btn" + (idx === 0 ? " active" : "");
      btn.setAttribute("data-mode", m.value);
      btn.textContent = m.label;
      btn.onclick = function() {
        modeRow.querySelectorAll(".wpos-biz-mode-btn").forEach(function(b) { b.classList.remove("active"); });
        btn.classList.add("active");
        syncOrderNoteToStorage();
      };
      modeRow.appendChild(btn);
    });
    panel.appendChild(modeRow);

    var inputsWrap = document.createElement("div");
    inputsWrap.className = "wpos-biz-inputs";

    var refInput = document.createElement("input");
    refInput.type = "text";
    refInput.id = "wposBizRefInput";
    refInput.className = "wpos-biz-input";
    refInput.placeholder = preset.refPlaceholder;
    refInput.autocomplete = "off";
    refInput.addEventListener("input", syncOrderNoteToStorage);
    inputsWrap.appendChild(refInput);

    var noteInput = document.createElement("input");
    noteInput.type = "text";
    noteInput.id = "wposBizNoteInput";
    noteInput.className = "wpos-biz-input";
    noteInput.placeholder = preset.notePlaceholder;
    noteInput.autocomplete = "off";
    noteInput.addEventListener("input", syncOrderNoteToStorage);
    inputsWrap.appendChild(noteInput);

    panel.appendChild(inputsWrap);

    cartFooter.insertBefore(panel, cartFooter.firstChild);
    syncOrderNoteToStorage();

    var btnClear = document.getElementById("btnClearCart");
    if (btnClear && !btnClear.__wposBizBound) {
      btnClear.__wposBizBound = true;
      btnClear.addEventListener("click", function() {
        setTimeout(function() {
          resetOrderPanelInputs();
          syncOrderNoteToStorage();
        }, 60);
      });
    }
  }

  function adaptIndexPage() {
    hideEl(document.getElementById("btnOpenTopUpDetail"));
    hideEl(document.getElementById("btnOpenTarikDetail"));
    document.querySelectorAll('[onclick*="openNonTunaiModal(\'in\')"], [onclick*="openNonTunaiModal(\'out\')"]').forEach(hideEl);
    document.querySelectorAll('[onclick*="executeOpenWithTelegram"]').forEach(hideEl);
    var modalCard = document.getElementById("modalAwal");
    if (modalCard) {
      var statCard = modalCard.closest(".stat-card");
      if (statCard && String(statCard.getAttribute("onclick") || "").indexOf("page-saldo-telegram.html") !== -1) {
        statCard.setAttribute("onclick", "window.location.href='page-modal-harian.html';");
        statCard.title = "Buka Modal Harian";
      }
    }
  }

  function adaptKasirPage(preset, biz) {
    if (!document.getElementById("wposBizKasirHideStyle")) {
      var kSt = document.createElement("style");
      kSt.id = "wposBizKasirHideStyle";
      kSt.textContent =
        ".quick-actions-bar .qa-topup, .quick-actions-bar .qa-tarik, .kas-action-bar .kas-rekap { display: none !important; }" +
        ".quick-actions-bar { grid-template-columns: repeat(2, minmax(0, 1fr)) !important; }" +
        ".kas-action-bar { grid-template-columns: repeat(auto-fit, minmax(0, 1fr)) !important; }";
      (document.head || document.documentElement).appendChild(kSt);
    }
    document.querySelectorAll(".qa-topup, .qa-tarik, .kas-rekap, .kas-topup, .kas-tarik, #linkSaldoTelegramKasir").forEach(hideEl);

    var uangTasVal = document.getElementById("kasirStatUangTas");
    if (uangTasVal && uangTasVal.parentElement) hideEl(uangTasVal.parentElement);

    var searchInput = document.getElementById("productSearch");
    if (searchInput && preset.searchPlaceholder) {
      searchInput.placeholder = preset.searchPlaceholder;
    }

   hideEl(document.getElementById("beliBlankoBox"));
    var kasirPotongKonter = document.getElementById("togglePotongSaldoKonter");
    if (kasirPotongKonter) hideEl(kasirPotongKonter.closest(".toggle-group") || kasirPotongKonter.parentElement);

    var beliResEl = document.getElementById("beliResellerPrice");
    var quickResEl = document.getElementById("quickEditResellerPrice");
    if (preset.hideReseller) {
      document.querySelectorAll(".reseller-toolbar").forEach(hideEl);
      if (beliResEl) hideEl(beliResEl.closest(".form-group"));
      if (quickResEl) hideEl(quickResEl.closest(".form-group"));
      var btnNormal = document.getElementById("btnNormalMode");
      if (btnNormal && !btnNormal.classList.contains("active")) {
        try { btnNormal.click(); } catch (e) {}
      }
    } else if (preset.renameResellerToGrosir) {
      var btnNorm = document.getElementById("btnNormalMode");
      var btnRes = document.getElementById("btnResellerMode");
      var resInp = document.getElementById("resellerCounterInput");
      if (btnNorm) setButtonIconAndText(btnNorm, "fas fa-store", "Eceran");
      if (btnRes) setButtonIconAndText(btnRes, "fas fa-boxes-stacked", "Grosir");
      if (resInp) resInp.placeholder = "Ketik nama pelanggan grosir...";
      var manageBtn = document.querySelector(".reseller-manage-btn");
      if (manageBtn) manageBtn.title = "Daftar Pelanggan Grosir";
      if (beliResEl && beliResEl.closest(".form-group")) {
        var bLbl = beliResEl.closest(".form-group").querySelector(".form-label");
        if (bLbl) bLbl.textContent = "Harga Grosir (Opsional)";
      }
      if (quickResEl && quickResEl.closest(".form-group")) {
        var qLbl = quickResEl.closest(".form-group").querySelector(".form-label");
        if (qLbl) qLbl.textContent = "Harga Grosir";
      }
      var resModal = document.getElementById("modalKelolaResellerKasir");
      if (resModal) {
        var mTitle = resModal.querySelector(".modal-title");
        if (mTitle) setButtonIconAndText(mTitle, "fas fa-boxes-stacked", "Daftar Pelanggan Grosir");
        var newIn = document.getElementById("newResellerModalInput");
        if (newIn) newIn.placeholder = "Tambah nama pelanggan grosir...";
        var srchIn = document.getElementById("searchResellerModalInput");
        if (srchIn) srchIn.placeholder = "Cari pelanggan tersimpan...";
      }
      var syncGrosirBadges = function() {
        document.querySelectorAll(".reseller-price-note").forEach(function(el) {
          if (el.textContent && el.textContent.toLowerCase().indexOf("reseller") !== -1) {
            el.textContent = "Harga grosir";
          }
        });
      };
      syncGrosirBadges();
      var pGrid = document.getElementById("productGrid");
      if (pGrid && !pGrid.__wposGrosirObs && typeof MutationObserver === "function") {
        pGrid.__wposGrosirObs = true;
        new MutationObserver(syncGrosirBadges).observe(pGrid, { childList: true, subtree: true });
      }
    }
    
    mountKasirOrderPanel(preset, biz);

    var cartCountEl = document.getElementById("cartCount");
    if (cartCountEl && !observerBound && typeof MutationObserver === "function") {
      observerBound = true;
      var obs = new MutationObserver(function() {
        var count = parseInt(cartCountEl.textContent || "0", 10) || 0;
        var hasStored = false;
        try { hasStored = !!localStorage.getItem("kasir_note"); } catch (e) {}
        if (count === 0 && !hasStored) {
          resetOrderPanelInputs();
          setTimeout(function() {
            var stillEmpty = (parseInt(cartCountEl.textContent || "0", 10) || 0) === 0;
            if (stillEmpty) syncOrderNoteToStorage();
          }, 1200);
        }
      });
      obs.observe(cartCountEl, { childList: true, characterData: true, subtree: true });
    }
  }

  function adaptProdukPage(preset) {
    var nameInput = document.getElementById("produkName");
    if (nameInput && preset.prodNamePlaceholder) nameInput.placeholder = preset.prodNamePlaceholder;

    var unlCb = document.getElementById("produkUnlimited");
    if (unlCb && unlCb.parentElement) {
      var span = unlCb.parentElement.querySelector("span");
      if (span && preset.unlimitedLabel) span.textContent = preset.unlimitedLabel;
    }

    var resInput = document.getElementById("produkResellerPrice");
    if (resInput) {
      var resGroup = resInput.closest(".form-group");
      if (preset.hideReseller) {
        hideEl(resGroup);
      } else if (preset.renameResellerToGrosir && resGroup) {
        var lbl = resGroup.querySelector(".form-label");
        if (lbl) lbl.textContent = "Harga Grosir";
      }
    }

    if (preset.hideReseller) {
      document.querySelectorAll('option[value="reseller"]').forEach(hideEl);
      document.querySelectorAll(".produk-reseller, .produk-list-reseller").forEach(hideEl);
    } else if (preset.renameResellerToGrosir) {
      document.querySelectorAll('option[value="reseller"]').forEach(function(opt) {
        opt.textContent = "Harga Grosir";
      });
      document.querySelectorAll("th").forEach(function(th) {
        if ((th.textContent || "").trim() === "Harga Reseller") th.textContent = "Harga Grosir";
      });
      document.querySelectorAll(".produk-reseller, .produk-list-reseller").forEach(function(el) {
        if (el.textContent && el.textContent.indexOf("Reseller:") !== -1) {
          el.textContent = el.textContent.replace("Reseller:", "Grosir:");
        }
      });
    }

    if (preset.showApotekCalc || preset.showHppCalc) {
      mountApotekHppCalculator(!!preset.showApotekCalc);
    }
  }

  function mountApotekHppCalculator(isApotek) {
    if (document.getElementById("wposApotekCalcBox")) return;
    var costInput = document.getElementById("produkCost");
    if (!costInput) return;
    var priceRow = costInput.closest(".form-row");
    if (!priceRow || !priceRow.parentElement) return;

    if (!document.getElementById("wposApotekCalcStyle")) {
      var st = document.createElement("style");
      st.id = "wposApotekCalcStyle";
      st.textContent =
        ".wpos-apt-calc{margin-bottom:0.9rem;padding:0.75rem;border-radius:10px;background:var(--bg-subtle,#f8fafc);border:1px solid var(--border,#e2e8f0);}" +
        ".wpos-apt-head{display:flex;align-items:center;justify-content:space-between;gap:0.5rem;cursor:pointer;font-size:0.78rem;font-weight:800;color:var(--primary,#4f46e5);user-select:none;}" +
        ".wpos-apt-body{margin-top:0.65rem;display:none;}" +
        ".wpos-apt-body.open{display:block;}" +
        ".wpos-apt-grid{display:grid;grid-template-columns:1fr 1fr;gap:0.45rem;margin-bottom:0.5rem;}" +
        ".wpos-apt-lbl{display:block;font-size:0.69rem;font-weight:700;color:var(--text-muted,#64748b);margin-bottom:2px;}" +
        ".wpos-apt-in{width:100%;box-sizing:border-box;padding:0.4rem 0.55rem;border-radius:7px;border:1px solid var(--border,#cbd5e1);background:var(--bg-surface,#fff);color:var(--text-main,#0f172a);font-size:0.78rem;font-family:inherit;}" +
        ".wpos-apt-presets{display:flex;flex-wrap:wrap;gap:0.35rem;margin-bottom:0.55rem;}" +
        ".wpos-apt-chip{padding:0.25rem 0.5rem;border-radius:6px;border:1px solid var(--border,#cbd5e1);background:var(--bg-surface,#fff);color:var(--text-main,#0f172a);font-size:0.69rem;font-weight:700;cursor:pointer;}" +
        ".wpos-apt-chip:hover{border-color:var(--primary,#4f46e5);color:var(--primary,#4f46e5);}" +
        ".wpos-apt-res{padding:0.55rem 0.65rem;border-radius:8px;background:var(--bg-surface,#fff);border:1px dashed var(--primary,#4f46e5);font-size:0.75rem;line-height:1.5;color:var(--text-main,#0f172a);margin-bottom:0.55rem;}" +
        ".wpos-apt-apply{width:100%;padding:0.48rem 0.7rem;border-radius:8px;border:none;background:var(--primary,#4f46e5);color:#fff;font-size:0.76rem;font-weight:700;cursor:pointer;}";
      (document.head || document.documentElement).appendChild(st);
    }

    var box = document.createElement("div");
    box.id = "wposApotekCalcBox";
    box.className = "wpos-apt-calc";
    box.innerHTML =
      '<div class="wpos-apt-head" id="wposAptToggle">' +
        '<span><i class="fas fa-calculator"></i> ' + (isApotek ? 'Kalkulator HPP &amp; Harga Jual Obat (Box &rarr; Ecer)' : 'Kalkulator HPP &amp; Harga Jual (Dus/Pack &rarr; Ecer)') + '</span>' +
        '<i class="fas fa-chevron-down" id="wposAptChev"></i>' +
      '</div>' +
      '<div class="wpos-apt-body" id="wposAptBody">' +
        '<div class="wpos-apt-grid">' +
          '<div><label class="wpos-apt-lbl">' + (isApotek ? 'Harga Beli 1 Box (Rp)' : 'Harga Beli 1 Dus/Pack (Rp)') + '</label><input type="number" class="wpos-apt-in" id="aptBoxPrice" placeholder="50000" min="0"></div>' +
          '<div><label class="wpos-apt-lbl">' + (isApotek ? 'Isi per Box (Strip/Tab)' : 'Isi per Dus/Pack (Pcs)') + '</label><input type="number" class="wpos-apt-in" id="aptBoxQty" value="10" min="1"></div>' +
          '<div><label class="wpos-apt-lbl">' + (isApotek ? 'Diskon PBF (%)' : 'Diskon Supplier (%)') + '</label><input type="number" class="wpos-apt-in" id="aptDiscPct" value="0" min="0" max="90"></div>' +
          '<div><label class="wpos-apt-lbl">Target Margin (%)</label><input type="number" class="wpos-apt-in" id="aptMarginPct" value="25" min="0" max="300"></div>' +
        '</div>' +
        '<label style="display:flex;align-items:center;gap:6px;font-size:0.73rem;font-weight:600;margin-bottom:0.45rem;cursor:pointer;">' +
          '<input type="checkbox" id="aptUsePpn"' + (isApotek ? ' checked' : '') + '> Tambah PPN 11% (opsional)' +
        '</label>' +
        '<div class="wpos-apt-presets">' +
          '<button type="button" class="wpos-apt-chip" data-margin="20">' + (isApotek ? 'Generik/Keras 20%' : 'Margin 20%') + '</button>' +
          '<button type="button" class="wpos-apt-chip" data-margin="25">' + (isApotek ? 'Obat Bebas 25%' : 'Margin 25%') + '</button>' +
          '<button type="button" class="wpos-apt-chip" data-margin="30">' + (isApotek ? 'Vitamin/Alkes 30%' : 'Margin 30%') + '</button>' +
        '</div>' +
        '<div class="wpos-apt-res" id="wposAptResult">Masukkan Harga Beli untuk menghitung HPP &amp; harga jual eceran otomatis.</div>' +
        '<button type="button" class="wpos-apt-apply" id="wposAptApply"><i class="fas fa-check"></i> Terapkan ke Harga Beli &amp; Harga Jual</button>' +
      '</div>';

    priceRow.parentElement.insertBefore(box, priceRow);

    var lastHpp = 0;
    var lastSell = 0;
    var fmtRp = function(n) { return "Rp " + Math.round(n || 0).toString().replace(/\B(?=(\d{3})+(?!\d))/g, "."); };

    function recalc() {
      var boxPrice = parseFloat(document.getElementById("aptBoxPrice").value) || 0;
      var boxQty = Math.max(1, parseInt(document.getElementById("aptBoxQty").value, 10) || 1);
      var discPct = Math.min(90, Math.max(0, parseFloat(document.getElementById("aptDiscPct").value) || 0));
      var marginPct = Math.max(0, parseFloat(document.getElementById("aptMarginPct").value) || 0);
      var usePpn = !!document.getElementById("aptUsePpn").checked;
      var resEl = document.getElementById("wposAptResult");
      if (!boxPrice) {
        lastHpp = 0;
        lastSell = 0;
        resEl.textContent = "Masukkan Harga Beli 1 Box untuk menghitung HPP & harga jual eceran otomatis.";
        return;
      }
      var afterDisc = boxPrice * (1 - discPct / 100);
      var totalBox = usePpn ? afterDisc * 1.11 : afterDisc;
      var hppUnit = Math.round(totalBox / boxQty);
      var rawSell = hppUnit * (1 + marginPct / 100);
      var sellRound = Math.ceil(rawSell / 500) * 500;
      var profit = Math.max(0, sellRound - hppUnit);
      lastHpp = hppUnit;
      lastSell = sellRound;
      resEl.innerHTML =
        '<div>Modal 1 Box' + (usePpn ? ' (+PPN 11%)' : '') + ': <strong>' + fmtRp(totalBox) + '</strong></div>' +
        '<div>HPP / Satuan Jual: <strong>' + fmtRp(hppUnit) + '</strong></div>' +
        '<div>Rekomendasi Jual (bulat Rp 500): <strong style="color:var(--success,#059669);">' + fmtRp(sellRound) + '</strong> (Laba ' + fmtRp(profit) + ')</div>';
    }

    document.getElementById("wposAptToggle").addEventListener("click", function() {
      var body = document.getElementById("wposAptBody");
      var chev = document.getElementById("wposAptChev");
      var open = body.classList.toggle("open");
      if (chev) chev.style.transform = open ? "rotate(180deg)" : "";
    });
    ["aptBoxPrice", "aptBoxQty", "aptDiscPct", "aptMarginPct", "aptUsePpn"].forEach(function(id) {
      var el = document.getElementById(id);
      if (el) {
        el.addEventListener("input", recalc);
        el.addEventListener("change", recalc);
      }
    });
    box.querySelectorAll(".wpos-apt-chip").forEach(function(btn) {
      btn.addEventListener("click", function() {
        document.getElementById("aptMarginPct").value = btn.getAttribute("data-margin") || "25";
        recalc();
      });
    });
    document.getElementById("wposAptApply").addEventListener("click", function() {
      recalc();
      if (!lastHpp || !lastSell) return;
      var cIn = document.getElementById("produkCost");
      var pIn = document.getElementById("produkPrice");
      var sIn = document.getElementById("produkStock");
      if (cIn) { cIn.value = lastHpp; cIn.dispatchEvent(new Event("input", { bubbles: true })); }
      if (pIn) { pIn.value = lastSell; pIn.dispatchEvent(new Event("input", { bubbles: true })); }
      if (sIn && (!sIn.value || Number(sIn.value) === 0)) {
        sIn.value = Math.max(1, parseInt(document.getElementById("aptBoxQty").value, 10) || 1);
      }
    });
  }

  function hideCounterBreakdownRows() {
    document.querySelectorAll(".laci-breakdown-item").forEach(function(item) {
      var txt = (item.textContent || "").toLowerCase();
      if (txt.indexOf("top up") !== -1 || txt.indexOf("tarik tunai") !== -1) hideEl(item);
    });
  }

  function adaptRiwayatPage(preset) {
    var srch = document.getElementById("searchRiwayat");
    if (srch) srch.placeholder = preset.renameResellerToGrosir ? "Cari keterangan, pelanggan grosir, kasir..." : "Cari keterangan, catatan, kasir...";
    if (preset.renameResellerToGrosir) {
      var tabRes = document.querySelector('.category-tab[data-category="reseller"]');
      if (tabRes) setButtonIconAndText(tabRes, "fas fa-boxes-stacked", "Penjualan Grosir");
    }
    hideCounterBreakdownRows();
    if (!document.__wposRiwayatObs && typeof MutationObserver === "function" && document.body) {
      document.__wposRiwayatObs = true;
      new MutationObserver(hideCounterBreakdownRows).observe(document.body, { childList: true, subtree: true });
    }
  }

  function adaptPembelianPage(preset) {
    hideEl(document.getElementById("blankoInjectBox"));
    var potongKonter = document.getElementById("togglePotongSaldoKonter");
    if (potongKonter) hideEl(potongKonter.closest(".kas-toggle-box") || potongKonter.parentElement);
    ["updateResellerPrice", "manualResellerPrice"].forEach(function(id) {
      var el = document.getElementById(id);
      if (!el) return;
      var grp = el.closest(".form-group");
      if (preset.hideReseller) {
        hideEl(grp);
      } else if (preset.renameResellerToGrosir && grp) {
        var lbl = grp.querySelector(".form-label");
        if (lbl) lbl.textContent = "Harga Grosir";
      }
    });
  }

  function adaptClosingAndShiftPage() {
    ["sistemTopup", "sistemTarik", "summaryTopup", "summaryTarik"].forEach(function(id) {
      var el = document.getElementById(id);
      if (!el) return;
      var row = el.closest(".system-data-item") || el.closest(".kas-item");
      if (row) hideEl(row);
    });
  }

 function adaptPrinterPage() {
    var ocr = document.getElementById("ocrUploadArea");
    if (ocr && ocr.closest(".card")) hideEl(ocr.closest(".card"));
    var manual = document.getElementById("manualFormContainer");
    if (manual && manual.closest(".card")) hideEl(manual.closest(".card"));
    var nameIn = document.getElementById("receiptStoreName");
    if (nameIn) {
      nameIn.placeholder = "Masukkan nama toko Anda...";
      var nameLbl = nameIn.closest(".form-group") && nameIn.closest(".form-group").querySelector(".form-label");
      if (nameLbl) nameLbl.textContent = "Nama Toko / Usaha *";
    }
    var addrIn = document.getElementById("receiptAddress");
    if (addrIn) addrIn.placeholder = "Alamat lengkap toko / usaha...";
  }

  function adaptModalHarianPage() {
    hideEl(document.getElementById("cardSourceTelegram"));
  }

  function adaptBackupPage(preset) {
    document.querySelectorAll('.viewer-tab-btn[data-tab="saldo"]').forEach(hideEl);
    if (preset.renameResellerToGrosir) {
      document.querySelectorAll("th").forEach(function(th) {
        if ((th.textContent || "").trim() === "Harga Reseller") th.textContent = "Harga Grosir";
      });
    }
  }

  function adaptLaporanPage() {
    function hideCounterRows() {
      document.querySelectorAll("tr").forEach(function(tr) {
        var firstTd = tr.querySelector("td");
        if (!firstTd) return;
        var t = (firstTd.textContent || "").trim().toLowerCase();
        if (t === "top up" || t === "tarik tunai" || t.indexOf("laba admin top up") !== -1) {
          hideEl(tr);
        }
      });
    }
    hideCounterRows();
    if (!document.__wposLapObs && typeof MutationObserver === "function" && document.body) {
      document.__wposLapObs = true;
      new MutationObserver(hideCounterRows).observe(document.body, { childList: true, subtree: true });
    }
  }

  function adaptSettingAndKasKeluarPage(page) {
    if (page === "page-setting.html") {
      var stName = document.getElementById("storeName");
      if (stName) stName.placeholder = "Masukkan nama toko Anda...";
      var optIcon = document.querySelector('#storeLogoMode option[value="icon_text"]');
      if (optIcon) optIcon.textContent = "Ikon Logo + Nama Toko";
    } else if (page === "page-kas-keluar.html") {
      var kNote = document.getElementById("keluarNote");
      if (kNote) kNote.placeholder = "Contoh: Beli bahan, bayar listrik, kemasan...";
    }
  }

  function adaptReceiptText(rawText, tx, biz) {
    var out = String(rawText || "");
    if (!out) return out;
    if (biz === "retail" || biz === "apotek") {
      out = out
        .replace(/NOTA PENJUALAN RESELLER/g, "NOTA PENJUALAN GROSIR")
        .replace(/NOTA RESELLER \(HUTANG\)/g, "NOTA GROSIR (HUTANG)")
        .replace(/BUKTI PENJUALAN RESELLER/g, "BUKTI PENJUALAN GROSIR")
        .replace(/Konter :/g, "Grosir :")
        .replace(/Konter:/g, "Grosir:")
        .replace(/Tipe   : RESELLER/g, "Tipe   : GROSIR");
      if (biz === "retail") return out;
    }
    if (biz === "kuliner" || biz === "jasa" || biz === "apotek") {
      var noteText = String((tx && (tx.catatan || tx.note || tx.__wposBizOrderNote)) || lastOrderNote || "").trim();
      if (tx && typeof tx === "object" && noteText && !tx.__wposBizOrderNote) {
        tx.__wposBizOrderNote = noteText;
      }
      if (noteText && out.indexOf(noteText) === -1) {
        var labelPrefix = biz === "apotek" ? "Etiket : " : "Order  : ";
        var line = labelPrefix + noteText;
        var sepIdx = out.indexOf("--------------------------------");
        if (sepIdx !== -1) {
          out = out.slice(0, sepIdx) + line + "\n" + out.slice(sepIdx);
        } else {
          out = out + "\n" + line;
        }
      }
    }
    return out;
  }

  function wrapReceiptEngine() {
    if (receiptWrapped || !window.WebPOSReceipt) return;
    receiptWrapped = true;
    var origPlain = window.WebPOSReceipt.buildPlain;
    var origEscPos = window.WebPOSReceipt.buildEscPos;

    if (typeof origPlain === "function") {
      window.WebPOSReceipt.buildPlain = function(tx) {
        var curBiz = getActiveNonKonterBiz();
        var txt = origPlain.call(this, tx);
        if (!curBiz) return txt;
        return adaptReceiptText(txt, tx, curBiz);
      };
    }
    if (typeof origEscPos === "function") {
      window.WebPOSReceipt.buildEscPos = function(tx) {
        var curBiz = getActiveNonKonterBiz();
        var txt = origEscPos.call(this, tx);
        if (!curBiz) return txt;
        return adaptReceiptText(txt, tx, curBiz);
      };
    }
  }

  function apply(explicitBiz) {
    var biz = getActiveNonKonterBiz(explicitBiz);
    if (!biz) return false;
    var preset = BIZ_PRESETS[biz];
    var page = getPageName();

    if (page === "" || page === "index.html") {
      adaptIndexPage();
    } else if (page === "page-kasir.html") {
      adaptKasirPage(preset, biz);
    } else if (page === "page-produk.html") {
      adaptProdukPage(preset);
      var grid = document.getElementById("produkGrid");
      if (grid && !grid.__wposBizObserved && typeof MutationObserver === "function") {
        grid.__wposBizObserved = true;
        new MutationObserver(function() { adaptProdukPage(preset); }).observe(grid, { childList: true, subtree: true });
      }
   } else if (page === "page-riwayat.html") {
      adaptRiwayatPage(preset);
    } else if (page === "page-pembelian.html") {
      adaptPembelianPage(preset);
    } else if (page === "page-closing.html" || page === "page-kas-shift.html") {
      adaptClosingAndShiftPage();
    } else if (page === "page-printer.html") {
      adaptPrinterPage();
    } else if (page === "page-modal-harian.html") {
      adaptModalHarianPage();
    } else if (page === "page-backup.html") {
      adaptBackupPage(preset);
    } else if (page === "page-laporan.html") {
      adaptLaporanPage();
    } else if (page === "page-setting.html" || page === "page-kas-keluar.html") {
      adaptSettingAndKasKeluarPage(page);
    }

    if (biz === "apotek") {
      adaptApotekSidebarRole();
    }

    wrapReceiptEngine();
    return true;
  }

  function adaptApotekSidebarRole() {
    var roleEl = document.getElementById("userRole");
    if (!roleEl) return;
    var mapLabel = function() {
      var raw = String(roleEl.textContent || "").trim().toLowerCase();
      if (raw === "admin") roleEl.textContent = "Apoteker (APA)";
      else if (raw === "kasir") roleEl.textContent = "TTK / Kasir";
      else if (raw === "owner") roleEl.textContent = "Owner (PSA)";
    };
    mapLabel();
    if (!roleEl.__wposApotekRoleObs && typeof MutationObserver === "function") {
      roleEl.__wposApotekRoleObs = true;
      new MutationObserver(mapLabel).observe(roleEl, { childList: true, characterData: true, subtree: true });
    }
  }

  window.WebPOSBusinessAdapter = {
    apply: apply,
    getPreset: function(biz) { return BIZ_PRESETS[String(biz || "").toLowerCase()] || null; },
    getLastOrderNote: function() { return lastOrderNote; },
    composeOrderNote: composeOrderNote
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", function() { apply(); });
  } else {
    apply();
  }
})();
