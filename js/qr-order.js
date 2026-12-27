// js/qr-order.js — Pesanan QR Real-Time Global (Semua Halaman, Badge Merah Khusus Kasir) + Auto-Stok Anti Dobel Order + Tab Suara + Notif Bar HP + Poster QR
(function () {
  "use strict";
  if (window.WebPOSQrOrder) return;

  var SOUND_KEY = "webpos_qr_order_sound";
  var SOUND_CFG_KEY = "webpos_qr_sound_cfg_v2";
  var CUSTOM_AUDIO_KEY = "webpos_qr_custom_audio_v1";
  var AUTO_PRINT_KEY = "webpos_qr_auto_print_ticket_v1";

  function loadAutoPrintTicket() {
    try {
      var v = localStorage.getItem(AUTO_PRINT_KEY);
      if (v === "on") return true;
      if (v === "off") return false;
      return Boolean(localStorage.getItem("webpos_printer_mac"));
    } catch (e) { return false; }
  }

  function saveAutoPrintTicket(enabled) {
    try { localStorage.setItem(AUTO_PRINT_KEY, enabled ? "on" : "off"); } catch (e) {}
  }
  
  var QR_CDN_URL = "https://cdn.jsdelivr.net/npm/qrcode@1.5.3/build/qrcode.min.js";
  var MAX_CUSTOM_AUDIO_BYTES = 800 * 1024;

  var DEFAULT_SOUND_CFG = {
    enabled: localStorage.getItem(SOUND_KEY) !== "off",
    tone: "tingtong",
    volume: 0.9,
    repeat: "2x",
    vibrate: true,
    systemNotif: false
  };

  function loadSoundCfg() {
    var cfg = Object.assign({}, DEFAULT_SOUND_CFG);
    try {
      var raw = localStorage.getItem(SOUND_CFG_KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object") {
          if (typeof parsed.enabled === "boolean") cfg.enabled = parsed.enabled;
          if (typeof parsed.tone === "string") cfg.tone = parsed.tone;
          if (typeof parsed.volume === "number" && !isNaN(parsed.volume)) {
            cfg.volume = Math.min(1, Math.max(0.2, parsed.volume));
          }
          if (["1x", "2x", "3x", "loop"].indexOf(parsed.repeat) !== -1) cfg.repeat = parsed.repeat;
          if (typeof parsed.vibrate === "boolean") cfg.vibrate = parsed.vibrate;
          if (typeof parsed.systemNotif === "boolean") cfg.systemNotif = parsed.systemNotif;
        }
      }
    } catch (e) {}
    return cfg;
  }

  function syncAndroidSoundConfig(cfg) {
    try {
      if (window.AndroidNotify && typeof window.AndroidNotify.syncSoundConfig === "function") {
        var c = cfg || DEFAULT_SOUND_CFG;
        window.AndroidNotify.syncSoundConfig(
          Boolean(c.enabled),
          String(c.tone || "tingtong"),
          Number(c.volume || 0.9),
          String(c.repeat || "2x"),
          Boolean(c.vibrate)
        );
      }
    } catch (e) {}
  }

  function syncAndroidCustomAudio(dataUrl) {
    try {
      if (window.AndroidNotify && typeof window.AndroidNotify.saveCustomAudio === "function") {
        window.AndroidNotify.saveCustomAudio(String(dataUrl || ""));
      }
    } catch (e) {}
  }

  function saveSoundCfg(cfg) {
    try {
      localStorage.setItem(SOUND_CFG_KEY, JSON.stringify(cfg));
      localStorage.setItem(SOUND_KEY, cfg.enabled ? "on" : "off");
    } catch (e) {}
    syncAndroidSoundConfig(cfg);
  }

  function getCustomAudioData() {
    try {
      var raw = localStorage.getItem(CUSTOM_AUDIO_KEY);
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      if (parsed && parsed.dataUrl) return parsed;
    } catch (e) {}
    return null;
  }

  function saveCustomAudioData(name, dataUrl) {
    try {
      localStorage.setItem(CUSTOM_AUDIO_KEY, JSON.stringify({ name: name || "Custom Audio", dataUrl: dataUrl }));
      syncAndroidCustomAudio(dataUrl);
      return true;
    } catch (e) {
      return false;
    }
  }

  function clearCustomAudioData() {
    try { localStorage.removeItem(CUSTOM_AUDIO_KEY); } catch (e) {}
    syncAndroidCustomAudio("");
  }
  
  var state = {
    orders: [],
    filter: "new",
    activeTab: "orders",
    histPeriod: "today",
    histSearch: "",
    soundCfg: loadSoundCfg(),
    unsub: null,
    unsubProducts: null,
    initialLoaded: false,
    initialProductsLoaded: false,
    knownNewIds: {},
    catalogMeta: null,
    audioCtx: null,
    audioUnlocked: false,
    qrLibLoading: null,
    mountedSetting: false,
    loopTimer: null,
    pendingBgOrder: null,
    highlightOrderId: "",
    isKasirPage: false,
    isSettingPage: false,
    isProdukPage: false,
    bannerTimer: null,
    activeBannerOrderId: "",
    customAudioEl: null,
    autoSyncTimer: null,
    syncInFlight: false,
    lastCatalogSig: "",
    autoPrintTicket: loadAutoPrintTicket(),
    printInFlight: false,
    printedOrderIds: {}
  };

  function escHtml(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function formatRp(num) {
    var n = Math.round(Number(num) || 0);
    return "Rp " + n.toLocaleString("id-ID");
  }

  function timeAgo(ms) {
    var diff = Math.max(0, Math.floor((Date.now() - (Number(ms) || Date.now())) / 1000));
    if (diff < 60) return "Baru saja";
    if (diff < 3600) return Math.floor(diff / 60) + " mnt lalu";
    if (diff < 86400) return Math.floor(diff / 3600) + " jam lalu";
    return new Date(ms).toLocaleDateString("id-ID", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
  }

  function notify(msg, type) {
    if (typeof window.showToast === "function") {
      window.showToast(msg, type || "info");
      return;
    }
    var box = document.getElementById("wposQrInlineToast");
    if (!box) {
      box = document.createElement("div");
      box.id = "wposQrInlineToast";
      box.style.cssText = "position:fixed;bottom:84px;left:50%;transform:translateX(-50%);z-index:10080;padding:10px 16px;border-radius:12px;font-size:0.84rem;font-weight:700;color:#fff;background:#0f172a;box-shadow:0 10px 25px rgba(0,0,0,0.22);max-width:92vw;text-align:center;transition:opacity 0.2s;";
      document.body.appendChild(box);
    }
    box.style.background = type === "error" ? "#dc2626" : (type === "success" ? "#059669" : (type === "warning" ? "#d97706" : "#0f172a"));
    box.textContent = String(msg || "");
    box.style.opacity = "1";
    box.style.display = "block";
    clearTimeout(box._t);
    box._t = setTimeout(function () {
      box.style.opacity = "0";
      setTimeout(function () { box.style.display = "none"; }, 220);
    }, 3000);
  }

  function getCatalogStoreId() {
    var sid = (window.WebPOSTenant && typeof window.WebPOSTenant.getActiveStoreId === "function")
      ? window.WebPOSTenant.getActiveStoreId()
      : "";
    return sid || "legacy_root";
  }

  function getActiveStoreName() {
    var tName = (window.WebPOSTenant && typeof window.WebPOSTenant.getStoreName === "function")
      ? window.WebPOSTenant.getStoreName()
      : "";
    if (tName) return tName;
    try {
      var ls = localStorage.getItem("webpos_store_name");
      if (ls) return ls;
    } catch (e) {}
    return getCatalogStoreId() === "legacy_root" ? "HIFZI CELL" : getCatalogStoreId();
  }

  function getActiveBusinessType() {
    if (window.WebPOSTenant && typeof window.WebPOSTenant.getBusinessType === "function") {
      return window.WebPOSTenant.getBusinessType() || "konter";
    }
    return "konter";
  }

  function getPublicCatalogRef() {
    var sid = getCatalogStoreId();
    if (window.WebPOSTenant && typeof window.WebPOSTenant.rawCollection === "function") {
      return window.WebPOSTenant.rawCollection("public_catalog").doc(sid);
    }
    return window.db.collection("public_catalog").doc(sid);
  }

  function buildOrderUrl(tableNo) {
    var basePath = window.location.pathname.replace(/[^\/]*$/, "");
    var url = window.location.origin + basePath + "order.html?store=" + encodeURIComponent(getCatalogStoreId());
    var meja = String(tableNo || "").trim();
    if (meja) url += "&meja=" + encodeURIComponent(meja);
    return url;
  }

  function buildKasirOrderUrl(orderId) {
    var basePath = window.location.pathname.replace(/[^\/]*$/, "");
    var url = basePath + "page-kasir.html";
    if (orderId) url += "?qr_order=" + encodeURIComponent(orderId);
    return url;
  }

  // ==================== RESERVED STOCK HELPER (ANTI DOBEL ORDER) ====================
  function buildReservedMap(orders) {
    var map = {};
    (orders || []).forEach(function (o) {
      var st = o && o.status;
      if (st !== "new" && st !== "processing") return;
      var items = Array.isArray(o.items) ? o.items : [];
      items.forEach(function (it) {
        var pid = String((it && it.productId) || "");
        if (!pid) return;
        var q = Math.max(0, Math.floor(Number(it.quantity) || 0));
        if (q > 0) map[pid] = (map[pid] || 0) + q;
      });
    });
    return map;
  }

  function sanitizeCatalogImage(raw, maxBase64Len) {
    var img = String(raw || "").trim();
    if (!img) return "";
    if (/^https?:\/\//i.test(img) || /^\.?\/[a-zA-Z0-9._\-\/]+$/.test(img)) return img;
    if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.test(img) && img.length <= (maxBase64Len || 35000)) return img;
    return "";
  }

  function computeCatalogSignature(products, metaExtra) {
    var base = (products || []).map(function (p) {
      return p.id + "|" + p.name + "|" + p.price + "|" + (p.isUnlimited ? "U" : String(p.stock)) + "|" + (p.available ? "1" : "0") + "|" + (p.image ? p.image.length : 0);
    }).join(";");
    return base + "::" + String(metaExtra || "");
  }
  
  function scheduleAutoCatalogSync() {
    if (!window.db) return;
    clearTimeout(state.autoSyncTimer);
    state.autoSyncTimer = setTimeout(function () {
      syncPublicCatalog({ silent: true, onlyIfEnabled: true });
    }, 1100);
  }

  // ==================== AUDIO ENGINE (MOBILE-PROOF + CUSTOM) ====================
  function unlockAudio() {
    try {
      var AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return Promise.resolve(false);
      if (!state.audioCtx) state.audioCtx = new AudioCtx();
      var ctx = state.audioCtx;
      var finishUnlock = function () {
        if (!state.audioUnlocked && ctx.state === "running") {
          try {
            var buf = ctx.createBuffer(1, 1, 22050);
            var src = ctx.createBufferSource();
            src.buffer = buf;
            src.connect(ctx.destination);
            src.start(0);
          } catch (e) {}
          state.audioUnlocked = true;
        }
        return ctx.state === "running";
      };
      if (ctx.state === "suspended") {
        return ctx.resume().then(finishUnlock).catch(function () { return false; });
      }
      return Promise.resolve(finishUnlock());
    } catch (e) {
      return Promise.resolve(false);
    }
  }

  function playSynthTone(ctx, tone, vol) {
    var now = ctx.currentTime + 0.02;
    var master = ctx.createGain();
    master.gain.setValueAtTime(Math.min(1, Math.max(0.15, vol)), now);
    master.connect(ctx.destination);

    function note(freq, startOffset, dur, wave, peak, harmonicMult) {
      var osc = ctx.createOscillator();
      var g = ctx.createGain();
      osc.type = wave || "triangle";
      osc.frequency.setValueAtTime(freq, now + startOffset);
      g.gain.setValueAtTime(0.0001, now + startOffset);
      g.gain.linearRampToValueAtTime(peak || 0.75, now + startOffset + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0008, now + startOffset + dur);
      osc.connect(g);
      g.connect(master);
      osc.start(now + startOffset);
      osc.stop(now + startOffset + dur + 0.03);

      if (harmonicMult) {
        var osc2 = ctx.createOscillator();
        var g2 = ctx.createGain();
        osc2.type = "sine";
        osc2.frequency.setValueAtTime(freq * harmonicMult, now + startOffset);
        g2.gain.setValueAtTime(0.0001, now + startOffset);
        g2.gain.linearRampToValueAtTime((peak || 0.75) * 0.35, now + startOffset + 0.015);
        g2.gain.exponentialRampToValueAtTime(0.0008, now + startOffset + dur * 0.85);
        osc2.connect(g2);
        g2.connect(master);
        osc2.start(now + startOffset);
        osc2.stop(now + startOffset + dur + 0.03);
      }
    }

    if (tone === "order4") {
      note(659.25, 0.00, 0.18, "triangle", 0.75, 2);
      note(783.99, 0.13, 0.18, "triangle", 0.8, 2);
      note(987.77, 0.26, 0.18, "triangle", 0.85, 2);
      note(1318.51, 0.39, 0.42, "triangle", 0.9, 1.5);
    } else if (tone === "resto") {
      note(1046.5, 0.00, 0.75, "sine", 0.85, 2.756);
      note(1567.98, 0.08, 0.65, "sine", 0.45, 2);
      note(1318.51, 0.36, 0.85, "sine", 0.8, 2.756);
    } else if (tone === "alarm") {
      note(960, 0.00, 0.14, "sawtooth", 0.55, 0);
      note(1280, 0.16, 0.14, "sawtooth", 0.6, 0);
      note(960, 0.36, 0.14, "sawtooth", 0.55, 0);
      note(1280, 0.52, 0.22, "sawtooth", 0.65, 0);
    } else {
      note(987.77, 0.00, 0.36, "triangle", 0.85, 2);
      note(1318.51, 0.18, 0.58, "triangle", 0.9, 2);
    }
  }

  function playTtsAlert(order, vol) {
    if (!("speechSynthesis" in window)) return false;
    try {
      window.speechSynthesis.cancel();
      var text = "Pesanan baru masuk";
      if (order) {
        if (order.customerName) text += " dari " + order.customerName;
        if (order.tableNo) text += ", meja " + order.tableNo;
      }
      var utter = new SpeechSynthesisUtterance(text);
      utter.lang = "id-ID";
      utter.volume = Math.min(1, Math.max(0.2, vol));
      utter.rate = 1.02;
      window.speechSynthesis.speak(utter);
      return true;
    } catch (e) {
      return false;
    }
  }

  function playCustomAudio(vol) {
    var saved = getCustomAudioData();
    if (!saved || !saved.dataUrl) return false;
    try {
      if (!state.customAudioEl) state.customAudioEl = new Audio();
      state.customAudioEl.pause();
      state.customAudioEl.src = saved.dataUrl;
      state.customAudioEl.currentTime = 0;
      state.customAudioEl.volume = Math.min(1, Math.max(0.2, vol));
      var p = state.customAudioEl.play();
      if (p && typeof p.catch === "function") {
        p.catch(function () {});
      }
      return true;
    } catch (e) {
      return false;
    }
  }

  function playOnce(order, forcePlay) {
    var cfg = state.soundCfg;
    if (!cfg.enabled && !forcePlay) return;
    if (cfg.vibrate && navigator.vibrate) {
      try { navigator.vibrate([180, 90, 220]); } catch (e) {}
    }

    if (window.AndroidNotify && typeof window.AndroidNotify.playAlertSound === "function") {
      try {
        syncAndroidSoundConfig(cfg);
        var cName = (order && order.customerName) ? String(order.customerName) : "";
        var tNo = (order && order.tableNo) ? String(order.tableNo) : "";
        window.AndroidNotify.playAlertSound(cName, tNo, Boolean(forcePlay));
        return;
      } catch (e) {}
    }

    var vol = cfg.volume || 0.9;
    var tone = cfg.tone || "tingtong";

    if (tone === "custom") {
      if (playCustomAudio(vol)) return;
      tone = "tingtong";
    }
    if (tone === "tts") {
      unlockAudio().then(function (ok) {
        if (ok && state.audioCtx) playSynthTone(state.audioCtx, "tingtong", Math.min(0.6, vol));
      });
      if (playTtsAlert(order, vol)) return;
      tone = "tingtong";
    }

    unlockAudio().then(function (ok) {
      if (ok && state.audioCtx) {
        playSynthTone(state.audioCtx, tone, vol);
      }
    });
  }

  function stopLoopAlert() {
    if (state.loopTimer) {
      clearInterval(state.loopTimer);
      state.loopTimer = null;
    }
    if (window.AndroidNotify && typeof window.AndroidNotify.stopAlertSound === "function") {
      try { window.AndroidNotify.stopAlertSound(); } catch (e) {}
    }
    if (state.customAudioEl) {
      try { state.customAudioEl.pause(); } catch (e) {}
    }
    if ("speechSynthesis" in window) {
      try { window.speechSynthesis.cancel(); } catch (e) {}
    }
    var stopBtn = document.getElementById("wposQrStopLoopBtn");
    if (stopBtn) stopBtn.style.display = "none";
  }

  function triggerOrderAlertSound(order, isTest) {
    var cfg = state.soundCfg;
    if (!cfg.enabled && !isTest) return;

    stopLoopAlert();
    playOnce(order, Boolean(isTest));

    if (isTest) return;

    var repeat = cfg.repeat || "2x";
    var stepMs = cfg.tone === "tts" ? 2800 : 1350;
    if (repeat === "2x") {
      setTimeout(function () { playOnce(order, false); }, stepMs);
    } else if (repeat === "3x") {
      setTimeout(function () { playOnce(order, false); }, stepMs);
      setTimeout(function () { playOnce(order, false); }, stepMs * 2);
    } else if (repeat === "loop") {
      state.loopTimer = setInterval(function () {
        var hasNew = state.orders.some(function (o) { return o.status === "new"; });
        if (!hasNew || !state.soundCfg.enabled) {
          stopLoopAlert();
          return;
        }
        playOnce(order, false);
      }, 8000);
    }
  }
  // ==================== SYSTEM NOTIFICATION BAR (HP / DESKTOP / APK ANDROID) ====================
  function hasAndroidNotifBridge() {
    return typeof window !== "undefined" &&
      window.AndroidNotify &&
      typeof window.AndroidNotify.showOrderNotification === "function";
  }

  function syncAndroidBackgroundMonitor(forceEnable) {
    if (!hasAndroidNotifBridge()) return;
    var active = typeof forceEnable === "boolean"
      ? forceEnable
      : (state.soundCfg.systemNotif && getSystemNotifPermission() === "granted");
    if (!active) {
      if (typeof window.AndroidNotify.stopBackgroundMonitor === "function") {
        try { window.AndroidNotify.stopBackgroundMonitor(); } catch (e) {}
      }
      return;
    }
    if (typeof window.AndroidNotify.startBackgroundMonitor !== "function") return;
    var user = window.auth && window.auth.currentUser;
    if (!user || typeof user.getIdToken !== "function") return;
    var apiKey = (window.firebaseConfig && window.firebaseConfig.apiKey) || "";
    var storeId = getCatalogStoreId();
    user.getIdToken(false).then(function (idToken) {
      try {
        window.AndroidNotify.startBackgroundMonitor(
          storeId,
          String(idToken || ""),
          String(user.refreshToken || ""),
          String(apiKey || "")
        );
      } catch (e) {}
    }).catch(function () {});
  }
  
  function getSystemNotifPermission() {
    if (hasAndroidNotifBridge()) {
      try {
        if (typeof window.AndroidNotify.isPermissionGranted === "function") {
          return window.AndroidNotify.isPermissionGranted() ? "granted" : "default";
        }
        return "granted";
      } catch (e) {
        return "default";
      }
    }
    if (typeof Notification === "undefined") return "unsupported";
    return Notification.permission || "default";
  }

  function showSystemNotification(order) {
    if (!state.soundCfg.systemNotif) return;
    if (getSystemNotifPermission() !== "granted") return;

    var who = (order && order.customerName) ? order.customerName : "Pelanggan";
    var meja = (order && order.tableNo) ? (" • Meja " + order.tableNo) : "";
    var itemCount = (order && Array.isArray(order.items)) ? order.items.reduce(function (acc, it) {
      return acc + (Number(it.quantity) || 1);
    }, 0) : 0;
    var title = "Pesanan QR Baru #" + ((order && order.orderCode) || "BARU");
    var body = who + meja + " • " + itemCount + " item • " + formatRp((order && order.total) || 0);
    var targetUrl = buildKasirOrderUrl(order && order.id);

    if (hasAndroidNotifBridge()) {
      try {
        var fullUrl = targetUrl;
        try { fullUrl = new URL(targetUrl, window.location.href).href; } catch (e) {}
        window.AndroidNotify.showOrderNotification(title, body, fullUrl, Boolean(state.soundCfg.vibrate));
        return;
      } catch (e) {}
    }

    if (typeof Notification === "undefined") return;

    var opts = {
      body: body,
      icon: "./icon-192.png",
      badge: "./icon-192.png",
      tag: "webpos-qr-" + ((order && order.id) || Date.now()),
      renotify: true,
      vibrate: state.soundCfg.vibrate ? [200, 100, 220] : undefined,
      data: { url: targetUrl }
    };

    if ("serviceWorker" in navigator && navigator.serviceWorker.ready) {
      navigator.serviceWorker.ready.then(function (reg) {
        if (reg && typeof reg.showNotification === "function") {
          return reg.showNotification(title, opts);
        }
        new Notification(title, opts);
      }).catch(function () {
        try { new Notification(title, opts); } catch (e) {}
      });
    } else {
      try {
        var n = new Notification(title, opts);
        n.onclick = function () {
          window.focus();
          window.location.href = targetUrl;
        };
      } catch (e) {}
    }
  }

  function requestSystemNotifPermission() {
    if (hasAndroidNotifBridge()) {
      if (getSystemNotifPermission() === "granted") {
        state.soundCfg.systemNotif = true;
        saveSoundCfg(state.soundCfg);
        syncAndroidBackgroundMonitor(true);
        refreshModalBody();
        notify("Notifikasi Bar Atas HP + Siaga Latar Belakang aktif!", "success");
        try {
          var testUrl = new URL("./page-kasir.html", window.location.href).href;
          window.AndroidNotify.showOrderNotification(
            "Notifikasi Pesanan QR Aktif",
            "Pesanan QR baru dari pelanggan akan muncul otomatis di bar atas HP Anda.",
            testUrl,
            Boolean(state.soundCfg.vibrate)
          );
        } catch (e) {}
        return Promise.resolve(true);
      }

      return new Promise(function (resolve) {
        var settled = false;
        var timer = setTimeout(function () {
          if (settled) return;
          settled = true;
          window.removeEventListener("androidNotifPermissionResult", onResult);
          var ok = getSystemNotifPermission() === "granted";
          state.soundCfg.systemNotif = ok;
          saveSoundCfg(state.soundCfg);
          refreshModalBody();
          resolve(ok);
        }, 15000);

        function onResult(ev) {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          window.removeEventListener("androidNotifPermissionResult", onResult);
          var detail = (ev && ev.detail) || {};
          var granted = Boolean(detail.granted);
          state.soundCfg.systemNotif = granted;
          saveSoundCfg(state.soundCfg);
          refreshModalBody();
          if (granted) {
            syncAndroidBackgroundMonitor(true);
            notify("Notifikasi Bar Atas HP + Siaga Latar Belakang aktif!", "success");
            try {
              var testUrl = new URL("./page-kasir.html", window.location.href).href;
              window.AndroidNotify.showOrderNotification(
                "Notifikasi Pesanan QR Aktif",
                "Pesanan QR baru dari pelanggan akan muncul otomatis di bar atas HP Anda.",
                testUrl,
                Boolean(state.soundCfg.vibrate)
              );
            } catch (e) {}
          } else if (detail.permanentlyDenied && typeof window.AndroidNotify.openNotificationSettings === "function") {
            notify("Izin notifikasi diblokir HP. Membuka Pengaturan Notifikasi Aplikasi...", "warning");
            try { window.AndroidNotify.openNotificationSettings(); } catch (e) {}
          } else {
            notify("Izin notifikasi HP tidak disetujui", "warning");
          }
          resolve(granted);
        }

        window.addEventListener("androidNotifPermissionResult", onResult);
        try {
          window.AndroidNotify.requestPermission();
        } catch (e) {
          settled = true;
          clearTimeout(timer);
          window.removeEventListener("androidNotifPermissionResult", onResult);
          notify("Gagal meminta izin notifikasi Android", "error");
          resolve(false);
        }
      });
    }

    if (typeof Notification === "undefined") {
      notify("Browser ini belum mendukung Notifikasi Bar HP. Update APK Android terbaru agar aktif.", "warning");
      return Promise.resolve(false);
    }
    if (Notification.permission === "granted") {
      state.soundCfg.systemNotif = true;
      saveSoundCfg(state.soundCfg);
      refreshModalBody();
      notify("Notifikasi Bar Atas HP aktif!", "success");
      return Promise.resolve(true);
    }
    if (Notification.permission === "denied") {
      notify("Izin notifikasi diblokir browser. Aktifkan di Pengaturan Situs browser HP Anda.", "error");
      return Promise.resolve(false);
    }
    return Notification.requestPermission().then(function (perm) {
      var granted = perm === "granted";
      state.soundCfg.systemNotif = granted;
      saveSoundCfg(state.soundCfg);
      refreshModalBody();
      if (granted) {
        notify("Notifikasi Bar Atas HP berhasil diaktifkan!", "success");
      } else {
        notify("Izin notifikasi tidak disetujui", "warning");
      }
      return granted;
    }).catch(function () {
      notify("Gagal meminta izin notifikasi", "error");
      return false;
    });
  }
  
  // ==================== FLOATING INCOMING ORDER BANNER (SEMUA 27 HALAMAN) ====================
  function hideIncomingOrderBanner() {
    var banner = document.getElementById("wposQrFloatBanner");
    if (banner) {
      banner.classList.remove("show");
      setTimeout(function () {
        if (banner && !banner.classList.contains("show")) banner.style.display = "none";
      }, 240);
    }
    clearTimeout(state.bannerTimer);
  }

  function showIncomingOrderBanner(order) {
    if (!order) return;
    state.activeBannerOrderId = order.id || "";

    var banner = document.getElementById("wposQrFloatBanner");
    if (!banner) {
      banner = document.createElement("div");
      banner.id = "wposQrFloatBanner";
      banner.className = "wpos-qr-float-banner";
      document.body.appendChild(banner);
    }

    var items = Array.isArray(order.items) ? order.items : [];
    var previewItems = items.slice(0, 2).map(function (it) {
      return (Number(it.quantity) || 1) + "x " + (it.name || "Produk");
    }).join(", ");
    if (items.length > 2) previewItems += " +" + (items.length - 2) + " lainnya";

    var who = escHtml(order.customerName || "Pelanggan");
    var mejaTag = order.tableNo ? ('<span class="wpos-qr-tag meja">Meja ' + escHtml(order.tableNo) + '</span>') : '';
    var codeTag = '<span class="wpos-qr-tag new">#' + escHtml(order.orderCode || (order.id || "").slice(0, 6)) + '</span>';
    var primaryBtnHtml = state.isKasirPage
      ? '<button type="button" class="wpos-qr-actbtn primary" data-qr-banner-act="load"><i class="fas fa-cart-plus"></i> Muat ke Kasir</button>'
      : '<button type="button" class="wpos-qr-actbtn primary" data-qr-banner-act="goto"><i class="fas fa-cash-register"></i> Buka di Kasir</button>';

    banner.innerHTML =
      '<div class="wpos-qr-fb-head">' +
        '<div class="wpos-qr-fb-title">' +
          '<span class="wpos-qr-fb-dot"></span>' +
          '<span>Pesanan QR Masuk!</span>' +
          codeTag + mejaTag +
        '</div>' +
        '<button type="button" class="wpos-qr-fb-close" data-qr-banner-act="close" aria-label="Tutup"><i class="fas fa-times"></i></button>' +
      '</div>' +
      '<div class="wpos-qr-fb-meta">' +
        '<strong>' + who + '</strong> • <strong style="color:var(--primary,#4f46e5);">' + escHtml(formatRp(order.total || 0)) + '</strong>' +
      '</div>' +
      (previewItems ? '<div class="wpos-qr-fb-items">' + escHtml(previewItems) + '</div>' : '') +
      '<div class="wpos-qr-fb-actions">' +
        primaryBtnHtml +
        '<button type="button" class="wpos-qr-actbtn success" data-qr-banner-act="process-print"><i class="fas fa-print"></i> Proses &amp; Cetak</button>' +
        '<button type="button" class="wpos-qr-actbtn" data-qr-banner-act="detail"><i class="fas fa-eye"></i> Detail</button>' +
      '</div>';

    banner.onclick = function (ev) {
      var btn = ev.target.closest("[data-qr-banner-act]");
      if (!btn) return;
      var act = btn.getAttribute("data-qr-banner-act");
      stopLoopAlert();
      if (act === "close") {
        hideIncomingOrderBanner();
      } else if (act === "load") {
        hideIncomingOrderBanner();
        loadOrderIntoKasir(state.activeBannerOrderId);
      } else if (act === "goto") {
        window.location.href = buildKasirOrderUrl(state.activeBannerOrderId);
      } else if (act === "process-print") {
        var targetId = state.activeBannerOrderId;
        hideIncomingOrderBanner();
        processAndPrintOrder(targetId);
      } else if (act === "detail") {
        hideIncomingOrderBanner();
        state.highlightOrderId = state.activeBannerOrderId;
        state.filter = "new";
        openModal("orders");
      }
    };

    banner.style.display = "block";
    requestAnimationFrame(function () {
      banner.classList.add("show");
    });

    clearTimeout(state.bannerTimer);
    if (state.soundCfg.repeat !== "loop") {
      state.bannerTimer = setTimeout(hideIncomingOrderBanner, 14000);
    }
  }

  // ==================== QR LIBRARY ====================
  function ensureQrLibrary() {
    if (window.QRCode && typeof window.QRCode.toCanvas === "function") {
      return Promise.resolve(true);
    }
    if (state.qrLibLoading) return state.qrLibLoading;
    state.qrLibLoading = new Promise(function (resolve) {
      var s = document.createElement("script");
      s.src = QR_CDN_URL;
      s.async = true;
      s.onload = function () { resolve(Boolean(window.QRCode && window.QRCode.toCanvas)); };
      s.onerror = function () { resolve(false); };
      document.head.appendChild(s);
    });
    return state.qrLibLoading;
  }

  // ==================== STYLES ====================
  function injectStyles() {
    if (document.getElementById("wposQrOrderStyles")) return;
    var css = [
      ".wpos-qr-btn{position:relative;display:inline-flex;align-items:center;justify-content:center;gap:6px;padding:0 10px;height:38px;border-radius:10px;border:1px solid var(--border-color,var(--border,#e2e8f0));background:var(--bg-card,var(--bg-surface,#fff));color:var(--text-primary,var(--text-main,#0f172a));font-weight:700;font-size:0.78rem;cursor:pointer;transition:transform 0.15s,box-shadow 0.15s,border-color 0.15s;white-space:nowrap;}",
      ".wpos-qr-btn:hover{border-color:var(--primary,#4f46e5);transform:translateY(-1px);}",
      ".wpos-qr-btn.has-new{border-color:#ef4444;background:rgba(239,68,68,0.08);color:#dc2626;}",
      ".wpos-qr-badge{position:absolute;top:-6px;right:-6px;min-width:19px;height:19px;padding:0 5px;border-radius:999px;background:#ef4444;color:#fff;font-size:0.68rem;font-weight:800;display:none;align-items:center;justify-content:center;box-shadow:0 2px 6px rgba(239,68,68,0.45);animation:wposQrPulse 1.4s infinite;}",
      ".wpos-qr-badge.show{display:inline-flex;}",
      "@keyframes wposQrPulse{0%,100%{transform:scale(1);}50%{transform:scale(1.12);}}",
      "@media (max-width:480px){.wpos-qr-btn .wpos-qr-label{display:none;}.wpos-qr-btn{width:38px;padding:0;}}",

      ".wpos-qr-float-banner{position:fixed;top:14px;right:14px;z-index:10070;width:min(380px,calc(100vw - 24px));background:var(--bg-card,var(--bg-surface,#ffffff));color:var(--text-primary,var(--text-main,#0f172a));border:2px solid #ef4444;border-radius:16px;padding:12px 14px;box-shadow:0 18px 42px rgba(15,23,42,0.28);display:none;opacity:0;transform:translateY(-18px);transition:opacity 0.22s ease,transform 0.22s ease;}",
      ".wpos-qr-float-banner.show{opacity:1;transform:translateY(0);}",
      "@media (max-width:520px){.wpos-qr-float-banner{left:12px;right:12px;width:auto;top:10px;}}",
      ".wpos-qr-fb-head{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px;}",
      ".wpos-qr-fb-title{display:flex;align-items:center;gap:6px;flex-wrap:wrap;font-size:0.84rem;font-weight:800;color:#dc2626;}",
      ".wpos-qr-fb-dot{width:9px;height:9px;border-radius:999px;background:#ef4444;box-shadow:0 0 0 4px rgba(239,68,68,0.22);animation:wposQrPulse 1.2s infinite;flex-shrink:0;}",
      ".wpos-qr-fb-close{border:none;background:transparent;color:var(--text-muted,#64748b);width:28px;height:28px;border-radius:8px;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;flex-shrink:0;}",
      ".wpos-qr-fb-close:hover{background:rgba(148,163,184,0.16);}",
      ".wpos-qr-fb-meta{font-size:0.86rem;margin-bottom:4px;}",
      ".wpos-qr-fb-items{font-size:0.76rem;color:var(--text-muted,#64748b);margin-bottom:10px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}",
      ".wpos-qr-fb-actions{display:flex;gap:6px;flex-wrap:wrap;}",

      ".wpos-qr-backdrop{position:fixed;inset:0;z-index:10060;background:rgba(15,23,42,0.58);backdrop-filter:blur(4px);display:none;align-items:center;justify-content:center;padding:12px;}",
      ".wpos-qr-backdrop.active{display:flex;}",
      ".wpos-qr-modal{width:100%;max-width:560px;max-height:92dvh;background:var(--bg-card,var(--bg-surface,#fff));color:var(--text-primary,var(--text-main,#0f172a));border-radius:18px;box-shadow:0 20px 50px rgba(0,0,0,0.28);border:1px solid var(--border-color,var(--border,#e2e8f0));display:flex;flex-direction:column;overflow:hidden;}",
      ".wpos-qr-header{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:14px 16px;border-bottom:1px solid var(--border-color,var(--border,#e2e8f0));flex-shrink:0;}",
      ".wpos-qr-title{margin:0;font-size:1rem;font-weight:800;display:flex;align-items:center;gap:8px;min-width:0;}",
      ".wpos-qr-tabs{display:flex;gap:4px;padding:8px 12px 0;border-bottom:1px solid var(--border-color,var(--border,#e2e8f0));flex-shrink:0;}",
      ".wpos-qr-tab{flex:1;padding:9px 6px;border:none;background:transparent;color:var(--text-muted,#64748b);font-weight:700;font-size:0.78rem;cursor:pointer;border-bottom:2px solid transparent;display:inline-flex;align-items:center;justify-content:center;gap:5px;white-space:nowrap;}",
      ".wpos-qr-tab.active{color:var(--primary,#4f46e5);border-bottom-color:var(--primary,#4f46e5);}",
      ".wpos-qr-body{padding:14px 16px;overflow-y:auto;-webkit-overflow-scrolling:touch;flex:1;min-height:0;}",

      ".wpos-qr-filters{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:12px;}",
      ".wpos-qr-fbtn{padding:6px 11px;border-radius:999px;border:1px solid var(--border-color,var(--border,#e2e8f0));background:transparent;color:var(--text-secondary,var(--text-muted,#475569));font-size:0.75rem;font-weight:700;cursor:pointer;}",
      ".wpos-qr-fbtn.active{background:var(--primary,#4f46e5);color:#fff;border-color:var(--primary,#4f46e5);}",

      ".wpos-qr-card{border:1px solid var(--border-color,var(--border,#e2e8f0));border-radius:14px;padding:12px;margin-bottom:10px;background:var(--bg-subtle,rgba(148,163,184,0.06));}",
      ".wpos-qr-card.is-new{border-left:4px solid #ef4444;}",
      ".wpos-qr-card.is-processing{border-left:4px solid #f59e0b;}",
      ".wpos-qr-card.is-completed{border-left:4px solid #10b981;opacity:0.85;}",
      ".wpos-qr-card.is-highlight{box-shadow:0 0 0 2px var(--primary,#4f46e5),0 10px 24px rgba(79,70,229,0.18);}",
      ".wpos-qr-card-top{display:flex;justify-content:space-between;align-items:flex-start;gap:8px;margin-bottom:8px;}",
      ".wpos-qr-cust{font-weight:800;font-size:0.9rem;display:flex;align-items:center;gap:6px;flex-wrap:wrap;}",
      ".wpos-qr-tag{font-size:0.68rem;font-weight:800;padding:2px 7px;border-radius:999px;background:rgba(79,70,229,0.12);color:var(--primary,#4f46e5);}",
      ".wpos-qr-tag.meja{background:rgba(16,185,129,0.14);color:#059669;}",
      ".wpos-qr-tag.new{background:rgba(239,68,68,0.14);color:#dc2626;}",
      ".wpos-qr-tag.processing{background:rgba(245,158,11,0.15);color:#b45309;}",
      ".wpos-qr-tag.completed{background:rgba(16,185,129,0.14);color:#047857;}",
      ".wpos-qr-items{background:var(--bg-card,var(--bg-surface,#fff));border:1px solid var(--border-color,var(--border,#e2e8f0));border-radius:10px;padding:8px 10px;margin:8px 0;font-size:0.8rem;}",
      ".wpos-qr-item-row{display:flex;justify-content:space-between;gap:8px;padding:3px 0;}",
      ".wpos-qr-note{font-size:0.78rem;padding:7px 9px;border-radius:8px;background:rgba(245,158,11,0.12);color:#92400e;margin-bottom:8px;word-break:break-word;}",
      ".wpos-qr-actions{display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end;margin-top:8px;}",
      ".wpos-qr-actbtn{display:inline-flex;align-items:center;gap:5px;padding:7px 11px;border-radius:9px;border:1px solid var(--border-color,var(--border,#e2e8f0));background:var(--bg-card,#fff);color:var(--text-primary,#0f172a);font-size:0.76rem;font-weight:700;cursor:pointer;}",
      ".wpos-qr-actbtn.primary{background:var(--primary,#4f46e5);color:#fff;border-color:var(--primary,#4f46e5);}",
      ".wpos-qr-actbtn.success{background:#10b981;color:#fff;border-color:#10b981;}",
      ".wpos-qr-actbtn.danger{color:#dc2626;border-color:rgba(239,68,68,0.35);}",

      ".wpos-qr-setup-box{display:flex;flex-direction:column;gap:12px;}",
      ".wpos-qr-preview-wrap{display:flex;flex-direction:column;align-items:center;justify-content:center;padding:14px;border-radius:14px;border:1px dashed var(--border-color,var(--border,#cbd5e1));background:#ffffff;color:#0f172a;text-align:center;}",
      ".wpos-qr-preview-wrap canvas,.wpos-qr-preview-wrap img{max-width:210px;width:100%;height:auto;border-radius:8px;}",
      ".wpos-qr-link-box{display:flex;gap:6px;align-items:center;}",
      ".wpos-qr-link-box input{flex:1;min-width:0;padding:8px 10px;border-radius:10px;border:1px solid var(--border-color,var(--border,#cbd5e1));background:var(--bg-subtle,#f8fafc);color:var(--text-primary,#0f172a);font-size:0.78rem;}",

      ".wpos-qr-sound-row{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:11px 13px;border-radius:12px;border:1px solid var(--border-color,var(--border,#e2e8f0));background:var(--bg-subtle,rgba(148,163,184,0.06));}",
      ".wpos-qr-tone-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;}",
      "@media (max-width:440px){.wpos-qr-tone-grid{grid-template-columns:1fr;}}",
      ".wpos-qr-tone-card{text-align:left;padding:10px 11px;border-radius:12px;border:1.5px solid var(--border-color,var(--border,#e2e8f0));background:var(--bg-card,#fff);color:var(--text-primary,#0f172a);cursor:pointer;display:flex;flex-direction:column;gap:2px;transition:border-color 0.15s,background 0.15s;}",
      ".wpos-qr-tone-card.active{border-color:var(--primary,#4f46e5);background:rgba(79,70,229,0.08);}",
      ".wpos-qr-pill-row{display:flex;gap:6px;flex-wrap:wrap;}",
      ".wpos-qr-pill{padding:7px 11px;border-radius:10px;border:1px solid var(--border-color,var(--border,#cbd5e1));background:var(--bg-card,#fff);color:var(--text-primary,#0f172a);font-size:0.76rem;font-weight:700;cursor:pointer;}",
      ".wpos-qr-pill.active{background:var(--primary,#4f46e5);color:#fff;border-color:var(--primary,#4f46e5);}"
    ].join("\n");
    var style = document.createElement("style");
    style.id = "wposQrOrderStyles";
    style.textContent = css;
    document.head.appendChild(style);
  }

  // ==================== VIEW BUILDERS ====================
  function buildOrderListHtml() {
    var counts = { new: 0, processing: 0, completed: 0, all: state.orders.length };
    state.orders.forEach(function (o) {
      if (o.status === "new") counts.new++;
      else if (o.status === "processing") counts.processing++;
      else if (o.status === "completed") counts.completed++;
    });

    var filtered = state.orders.filter(function (o) {
      if (state.filter === "all") return true;
      return o.status === state.filter;
    });

    if (state.highlightOrderId) {
      filtered.sort(function (a, b) {
        if (a.id === state.highlightOrderId) return -1;
        if (b.id === state.highlightOrderId) return 1;
        return 0;
      });
    }

    var savedPrinterName = "";
    var savedPrinterMac = "";
    try {
      savedPrinterName = localStorage.getItem("webpos_printer_name") || "";
      savedPrinterMac = localStorage.getItem("webpos_printer_mac") || "";
    } catch (e) {}
    var printerStatusText = savedPrinterMac
      ? ("Printer: " + (savedPrinterName || savedPrinterMac))
      : "Printer Bluetooth belum dipilih (cetak via browser)";

    var filtersHtml =
      '<div class="wpos-qr-filters">' +
        '<button type="button" class="wpos-qr-fbtn' + (state.filter === "new" ? " active" : "") + '" data-qr-filter="new">Baru (' + counts.new + ')</button>' +
        '<button type="button" class="wpos-qr-fbtn' + (state.filter === "processing" ? " active" : "") + '" data-qr-filter="processing">Diproses (' + counts.processing + ')</button>' +
        '<button type="button" class="wpos-qr-fbtn' + (state.filter === "completed" ? " active" : "") + '" data-qr-filter="completed">Selesai (' + counts.completed + ')</button>' +
        '<button type="button" class="wpos-qr-fbtn' + (state.filter === "all" ? " active" : "") + '" data-qr-filter="all">Semua (' + counts.all + ')</button>' +
      '</div>' +
      '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;padding:8px 11px;margin-bottom:10px;border-radius:11px;background:var(--bg-subtle,rgba(148,163,184,0.08));border:1px solid var(--border-color,var(--border,#e2e8f0));font-size:0.74rem;">' +
        '<div style="min-width:0;color:var(--text-muted,#64748b);font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' +
          '<i class="fas fa-print" style="margin-right:5px;color:' + (savedPrinterMac ? '#059669' : '#94a3b8') + ';"></i>' + escHtml(printerStatusText) +
        '</div>' +
        '<button type="button" class="wpos-qr-actbtn ' + (state.autoPrintTicket ? 'success' : '') + '" style="padding:5px 9px;font-size:0.72rem;" data-qr-toggle-autoprint="1">' +
          '<i class="fas fa-print"></i> Auto-Cetak saat Proses: ' + (state.autoPrintTicket ? 'ON' : 'OFF') +
        '</button>' +
      '</div>';
    
    if (!filtered.length) {
      return filtersHtml +
        '<div style="text-align:center;padding:28px 14px;color:var(--text-muted,#64748b);border:1px dashed var(--border-color,var(--border,#cbd5e1));border-radius:14px;">' +
          '<i class="fas fa-bell-slash" style="font-size:1.7rem;opacity:0.45;display:block;margin-bottom:8px;"></i>' +
          '<div style="font-weight:700;font-size:0.88rem;">Belum ada pesanan di tab ini</div>' +
          '<div style="font-size:0.76rem;margin-top:4px;">Bagikan QR Menu toko agar pelanggan bisa pesan langsung dari HP mereka.</div>' +
        '</div>';
    }

    var canLoadKasir = typeof window.wposLoadQrOrderToCart === "function";

    var cardsHtml = filtered.map(function (o) {
      var st = o.status || "new";
      var stLabel = st === "new" ? "BARU" : (st === "processing" ? "DIPROSES" : (st === "completed" ? "SELESAI" : (o.cancelledBy === "customer" ? "BATAL (PELANGGAN)" : "DIBATALKAN")));
      var typeLabel = o.orderTypeLabel || (o.orderType === "takeaway" ? "Ambil / Bungkus" : (o.orderType === "delivery" ? "Antar" : "Di Tempat"));
      var items = Array.isArray(o.items) ? o.items : [];
      var isHi = state.highlightOrderId && o.id === state.highlightOrderId;

      var itemsRows = items.map(function (it) {
        var targetBadge = "";
        if (it.targetNumber) {
          targetBadge =
            '<div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-top:4px;padding:5px 8px;border-radius:8px;background:rgba(79,70,229,0.09);border:1px solid rgba(79,70,229,0.22);font-size:0.74rem;">' +
              '<span style="word-break:break-all;font-weight:800;color:var(--primary,#4f46e5);"><i class="fas fa-hashtag"></i> ' + escHtml(it.targetLabel || "Tujuan") + ': ' + escHtml(it.targetNumber) + '</span>' +
              '<button type="button" class="wpos-qr-actbtn" style="padding:3px 7px;font-size:0.7rem;" data-qr-copy-val="' + escHtml(it.targetNumber) + '"><i class="fas fa-copy"></i> Salin</button>' +
            '</div>';
        }
        return '<div style="padding:3px 0;">' +
          '<div class="wpos-qr-item-row" style="padding:0;">' +
            '<span><strong>' + (Number(it.quantity) || 1) + 'x</strong> ' + escHtml(it.name || "Produk") + '</span>' +
            '<span style="white-space:nowrap;font-weight:700;">' + escHtml(formatRp(it.subtotal || ((Number(it.price) || 0) * (Number(it.quantity) || 1)))) + '</span>' +
          '</div>' +
          targetBadge +
        '</div>';
      }).join("");
      
      var actionsHtml = "";
      if (st !== "completed" && st !== "cancelled") {
        if (canLoadKasir) {
          actionsHtml += '<button type="button" class="wpos-qr-actbtn primary" data-qr-act="load" data-oid="' + escHtml(o.id) + '"><i class="fas fa-cart-plus"></i> Muat ke Kasir</button>';
        } else {
          actionsHtml += '<button type="button" class="wpos-qr-actbtn primary" data-qr-act="goto-kasir" data-oid="' + escHtml(o.id) + '"><i class="fas fa-cash-register"></i> Buka di Kasir</button>';
        }
      }
      if (st === "new") {
        actionsHtml += '<button type="button" class="wpos-qr-actbtn" data-qr-act="process" data-oid="' + escHtml(o.id) + '">' +
          (state.autoPrintTicket ? '<i class="fas fa-print"></i> Proses &amp; Cetak' : '<i class="fas fa-fire"></i> Proses') +
        '</button>';
      }
      if (st !== "cancelled") {
        actionsHtml += '<button type="button" class="wpos-qr-actbtn" data-qr-act="print" data-oid="' + escHtml(o.id) + '" title="Cetak Tiket Pesanan / Dapur"><i class="fas fa-print"></i> Tiket</button>';
      }
      if (st !== "completed" && st !== "cancelled") {
        actionsHtml += '<button type="button" class="wpos-qr-actbtn success" data-qr-act="complete" data-oid="' + escHtml(o.id) + '"><i class="fas fa-check"></i> Selesai</button>';
      }
      if (st === "new" || st === "processing") {
        actionsHtml += '<button type="button" class="wpos-qr-actbtn" style="color:#d97706;border-color:rgba(245,158,11,0.4);" data-qr-act="cancel" data-oid="' + escHtml(o.id) + '"><i class="fas fa-ban"></i> Batal</button>';
      }
      actionsHtml += '<button type="button" class="wpos-qr-actbtn danger" data-qr-act="delete" data-oid="' + escHtml(o.id) + '"><i class="fas fa-trash"></i></button>';

      return (
        '<div class="wpos-qr-card is-' + escHtml(st) + (isHi ? " is-highlight" : "") + '">' +
          '<div class="wpos-qr-card-top">' +
            '<div style="min-width:0;">' +
              '<div class="wpos-qr-cust">' +
                '<span>#' + escHtml(o.orderCode || o.id.slice(0, 6)) + ' • ' + escHtml(o.customerName || "Pelanggan") + '</span>' +
                '<span class="wpos-qr-tag ' + escHtml(st) + '">' + stLabel + '</span>' +
                '<span class="wpos-qr-tag">' + escHtml(typeLabel) + '</span>' +
                (o.tableNo ? '<span class="wpos-qr-tag meja">Meja ' + escHtml(o.tableNo) + '</span>' : '') +
              '</div>' +
              '<div style="font-size:0.73rem;color:var(--text-muted,#64748b);margin-top:3px;">' +
                '<i class="far fa-clock"></i> ' + escHtml(timeAgo(o.createdAtMs)) +
                (o.phone ? ' • <i class="fas fa-phone"></i> ' + escHtml(o.phone) : '') +
              '</div>' +
            '</div>' +
            '<div style="font-size:0.95rem;font-weight:800;color:var(--primary,#4f46e5);white-space:nowrap;">' + escHtml(formatRp(o.total || 0)) + '</div>' +
          '</div>' +
          '<div class="wpos-qr-items">' + itemsRows + '</div>' +
          (o.note ? '<div class="wpos-qr-note"><i class="fas fa-sticky-note"></i> <strong>Catatan:</strong> ' + escHtml(o.note) + '</div>' : '') +
          (st === "cancelled" && o.cancelReason ? '<div class="wpos-qr-note" style="background:rgba(239,68,68,0.08);border-color:rgba(239,68,68,0.28);color:#b91c1c;"><i class="fas fa-ban"></i> <strong>Alasan Batal:</strong> ' + escHtml(o.cancelReason) + '</div>' : '') +
          '<div class="wpos-qr-actions">' + actionsHtml + '</div>' +
        '</div>'
      );
    }).join("");

    return filtersHtml + cardsHtml;
  }

  function buildOrderHistoryTabHtml() {
    var now = new Date();
    var startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    var period = state.histPeriod || "today";
    var q = String(state.histSearch || "").trim().toLowerCase();

    var filtered = state.orders.filter(function (o) {
      var ms = Number(o.createdAtMs) || 0;
      if (period === "today" && ms < startOfToday) return false;
      if (period === "7d" && ms < Date.now() - 7 * 86400000) return false;
      if (period === "30d" && ms < Date.now() - 30 * 86400000) return false;
      if (q) {
        var hay = [
          o.orderCode, o.customerName, o.phone, o.note, o.tableNo,
          (o.items || []).map(function (it) { return (it.name || "") + " " + (it.targetNumber || ""); }).join(" ")
        ].join(" ").toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    });

    var doneOrders = filtered.filter(function (o) { return o.status === "completed"; });
    var doneTotal = doneOrders.reduce(function (s, o) { return s + (Number(o.total) || 0); }, 0);

    var periods = [
      { id: "today", label: "Hari Ini" },
      { id: "7d", label: "7 Hari" },
      { id: "30d", label: "30 Hari" },
      { id: "all", label: "Semua" }
    ];

    var summaryHtml =
      '<div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin-bottom:10px;">' +
        '<div style="padding:10px;border-radius:12px;background:var(--bg-subtle,rgba(79,70,229,0.06));border:1px solid var(--border-color,var(--border,#e2e8f0));text-align:center;">' +
          '<div style="font-size:0.68rem;color:var(--text-muted,#64748b);font-weight:700;">Total Order</div>' +
          '<div style="font-size:1rem;font-weight:800;">' + filtered.length + '</div>' +
        '</div>' +
        '<div style="padding:10px;border-radius:12px;background:rgba(16,185,129,0.08);border:1px solid rgba(16,185,129,0.24);text-align:center;">' +
          '<div style="font-size:0.68rem;color:#047857;font-weight:700;">Selesai</div>' +
          '<div style="font-size:1rem;font-weight:800;color:#059669;">' + doneOrders.length + '</div>' +
        '</div>' +
        '<div style="padding:10px;border-radius:12px;background:rgba(79,70,229,0.08);border:1px solid rgba(79,70,229,0.22);text-align:center;">' +
          '<div style="font-size:0.68rem;color:var(--primary,#4f46e5);font-weight:700;">Omzet Selesai</div>' +
          '<div style="font-size:0.86rem;font-weight:800;color:var(--primary,#4f46e5);">' + escHtml(formatRp(doneTotal)) + '</div>' +
        '</div>' +
      '</div>' +
      '<div class="wpos-qr-filters">' +
        periods.map(function (p) {
          return '<button type="button" class="wpos-qr-fbtn' + (period === p.id ? " active" : "") + '" data-qr-hperiod="' + p.id + '">' + p.label + '</button>';
        }).join("") +
      '</div>' +
      '<div style="margin-bottom:10px;">' +
        '<input type="search" id="wposQrHistSearch" value="' + escHtml(state.histSearch || "") + '" placeholder="Cari kode #QR, nama, no HP, no token PLN..." style="width:100%;padding:9px 12px;border-radius:11px;border:1px solid var(--border-color,var(--border,#cbd5e1));background:var(--bg-subtle,#f8fafc);color:var(--text-primary,#0f172a);font-size:0.82rem;">' +
      '</div>';

    if (!filtered.length) {
      return summaryHtml +
        '<div style="text-align:center;padding:24px 12px;color:var(--text-muted,#64748b);border:1px dashed var(--border-color,var(--border,#cbd5e1));border-radius:14px;">Belum ada riwayat pembelian QR pada filter ini.</div>';
    }

    var rowsHtml = filtered.map(function (o) {
      var st = o.status || "new";
      var stLabel = st === "new" ? "BARU" : (st === "processing" ? "DIPROSES" : (st === "completed" ? "SELESAI" : "DIBATALKAN"));
      var dtStr = o.createdAtMs ? new Date(o.createdAtMs).toLocaleString("id-ID", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : "";
      var itemsRows = (o.items || []).map(function (it) {
        return '<div style="font-size:0.78rem;padding:2px 0;">' +
          '<strong>' + (Number(it.quantity) || 1) + 'x</strong> ' + escHtml(it.name) +
          (it.targetNumber ? ' <span style="color:var(--primary,#4f46e5);font-weight:800;">[' + escHtml(it.targetNumber) + ']</span>' : '') +
        '</div>';
      }).join("");
      return (
        '<div class="wpos-qr-card is-' + escHtml(st) + '">' +
          '<div class="wpos-qr-card-top">' +
            '<div>' +
              '<div class="wpos-qr-cust"><span>#' + escHtml(o.orderCode || o.id.slice(0, 6)) + ' • ' + escHtml(o.customerName || "Pelanggan") + '</span><span class="wpos-qr-tag ' + escHtml(st) + '">' + stLabel + '</span></div>' +
              '<div style="font-size:0.72rem;color:var(--text-muted,#64748b);margin-top:2px;">' + escHtml(dtStr) + ' • ' + escHtml(o.orderTypeLabel || o.orderType || "Order") + (o.phone ? " • " + escHtml(o.phone) : "") + '</div>' +
            '</div>' +
            '<div style="font-weight:800;color:var(--primary,#4f46e5);white-space:nowrap;">' + escHtml(formatRp(o.total || 0)) + '</div>' +
          '</div>' +
          '<div class="wpos-qr-items">' + itemsRows + '</div>' +
          (o.note ? '<div class="wpos-qr-note"><i class="fas fa-sticky-note"></i> <strong>Catatan:</strong> ' + escHtml(o.note) + '</div>' : '') +
          (st !== "cancelled" ? '<div class="wpos-qr-actions"><button type="button" class="wpos-qr-actbtn" data-qr-act="print" data-oid="' + escHtml(o.id) + '"><i class="fas fa-print"></i> Cetak Tiket</button></div>' : '') +
        '</div>'
      );
    }).join("");

    return summaryHtml + rowsHtml;
  }

  function buildQrSetupHtml(prefix) {
    var p = prefix || "modal";
    var meta = state.catalogMeta;
    var enabled = meta ? meta.enabled !== false : false;
    var prodCount = meta && Array.isArray(meta.products) ? meta.products.length : 0;
    var updatedLabel = meta && meta.updatedAtMs
      ? new Date(meta.updatedAtMs).toLocaleString("id-ID", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })
      : "Belum pernah disinkronkan";
    var defaultUrl = buildOrderUrl("");

    return (
      '<div class="wpos-qr-setup-box">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;padding:11px 13px;border-radius:12px;background:var(--bg-subtle,rgba(79,70,229,0.06));border:1px solid var(--border-color,var(--border,#e2e8f0));">' +
          '<div>' +
            '<div style="font-weight:800;font-size:0.86rem;">Status Menu QR: ' +
              (meta ? (enabled ? '<span style="color:#059669;">AKTIF (Auto-Stok)</span>' : '<span style="color:#dc2626;">NONAKTIF</span>') : '<span style="color:#d97706;">BELUM DISINKRON</span>') +
            '</div>' +
            '<div style="font-size:0.74rem;color:var(--text-muted,#64748b);margin-top:2px;">' +
              prodCount + ' produk tayang • Update: ' + escHtml(updatedLabel) +
            '</div>' +
          '</div>' +
          '<div style="display:flex;gap:6px;flex-wrap:wrap;">' +
            '<button type="button" class="wpos-qr-actbtn primary" data-qr-sync="' + p + '"><i class="fas fa-sync-alt"></i> Sinkronkan Produk</button>' +
            (meta ? '<button type="button" class="wpos-qr-actbtn" data-qr-toggle="' + p + '">' + (enabled ? '<i class="fas fa-pause"></i> Nonaktifkan' : '<i class="fas fa-play"></i> Aktifkan') + '</button>' : '') +
            (p === "setting" ? '<button type="button" class="wpos-qr-actbtn" data-qr-open-sound="1"><i class="fas fa-volume-up"></i> Atur Suara &amp; Notif</button>' : '') +
          '</div>' +
        '</div>' +

        '<div>' +
          '<label style="display:block;font-size:0.78rem;font-weight:700;margin-bottom:5px;">Nomor Meja / Label QR (Opsional — khusus F&amp;B / Kuliner)</label>' +
          '<input type="text" id="wposQrTableInput_' + p + '" placeholder="Kosongkan untuk QR Toko Umum, atau ketik misal: 1, 2, A3" maxlength="30" style="width:100%;padding:9px 11px;border-radius:10px;border:1px solid var(--border-color,var(--border,#cbd5e1));background:var(--bg-card,#fff);color:var(--text-primary,#0f172a);font-size:0.84rem;box-sizing:border-box;">' +
        '</div>' +

        '<div class="wpos-qr-preview-wrap">' +
          '<div style="font-weight:800;font-size:0.92rem;margin-bottom:2px;" id="wposQrStoreLabel_' + p + '">' + escHtml(getActiveStoreName()) + '</div>' +
          '<div style="font-size:0.74rem;color:#475569;margin-bottom:8px;" id="wposQrTableLabel_' + p + '">Scan QR untuk lihat menu &amp; pesan langsung</div>' +
          '<div id="wposQrCanvasWrap_' + p + '" style="min-height:190px;display:flex;align-items:center;justify-content:center;"></div>' +
          '<div style="display:flex;gap:6px;flex-wrap:wrap;justify-content:center;margin-top:10px;">' +
            '<button type="button" class="wpos-qr-actbtn primary" data-qr-download="' + p + '"><i class="fas fa-download"></i> Download Poster PNG</button>' +
            '<a class="wpos-qr-actbtn" id="wposQrOpenLink_' + p + '" href="' + escHtml(defaultUrl) + '" target="_blank" rel="noopener noreferrer" style="text-decoration:none;"><i class="fas fa-external-link-alt"></i> Buka Menu</a>' +
          '</div>' +
        '</div>' +

        '<div>' +
          '<label style="display:block;font-size:0.76rem;font-weight:700;margin-bottom:4px;">Link Menu Digital Toko Ini</label>' +
          '<div class="wpos-qr-link-box">' +
            '<input type="text" readonly id="wposQrUrlInput_' + p + '" value="' + escHtml(defaultUrl) + '">' +
            '<button type="button" class="wpos-qr-actbtn" data-qr-copy="' + p + '"><i class="fas fa-copy"></i> Salin</button>' +
          '</div>' +
        '</div>' +
      '</div>'
    );
  }

  function buildSoundSetupHtml() {
    var cfg = state.soundCfg;
    var customAudio = getCustomAudioData();
    var volPct = Math.round((cfg.volume || 0.9) * 100);
    var notifPerm = getSystemNotifPermission();
    var notifActive = notifPerm === "granted" && cfg.systemNotif;
    var tones = [
      { id: "tingtong", icon: "fa-bell", name: "Ting-Tong Kasir", desc: "2 nada cerah klasik" },
      { id: "order4", icon: "fa-music", name: "Order Masuk 4 Nada", desc: "Melodi naik bersemangat" },
      { id: "resto", icon: "fa-concierge-bell", name: "Lonceng Resto", desc: "Denting lonceng dapur" },
      { id: "alarm", icon: "fa-bullhorn", name: "Alarm Perhatian", desc: "Beep tegas anti terlewat" },
      { id: "tts", icon: "fa-comment-dots", name: "Suara Bicara (ID)", desc: "Bacakan nama & meja" },
      { id: "custom", icon: "fa-file-audio", name: "MP3 / WAV Sendiri", desc: customAudio ? customAudio.name.slice(0, 22) : "Upload nada pilihan" }
    ];

    var toneCardsHtml = tones.map(function (t) {
      var active = cfg.tone === t.id ? " active" : "";
      return (
        '<button type="button" class="wpos-qr-tone-card' + active + '" data-qr-tone="' + t.id + '">' +
          '<div style="font-weight:800;font-size:0.8rem;display:flex;align-items:center;gap:6px;">' +
            '<i class="fas ' + t.icon + '" style="color:var(--primary,#4f46e5);"></i> ' + escHtml(t.name) +
          '</div>' +
          '<div style="font-size:0.71rem;color:var(--text-muted,#64748b);">' + escHtml(t.desc) + '</div>' +
        '</button>'
      );
    }).join("");

    var repeats = [
      { id: "1x", label: "1x Bunyi" },
      { id: "2x", label: "2x Bunyi" },
      { id: "3x", label: "3x Bunyi" },
      { id: "loop", label: "Berulang (tiap 8 dtk)" }
    ];

    var repeatHtml = repeats.map(function (r) {
      return '<button type="button" class="wpos-qr-pill' + (cfg.repeat === r.id ? " active" : "") + '" data-qr-repeat="' + r.id + '">' + r.label + '</button>';
    }).join("");

    return (
      '<div class="wpos-qr-setup-box">' +
        '<div class="wpos-qr-sound-row">' +
          '<div>' +
            '<div style="font-weight:800;font-size:0.86rem;">Suara Notifikasi Pesanan</div>' +
            '<div style="font-size:0.73rem;color:var(--text-muted,#64748b);">Bunyi otomatis di semua menu saat ada order QR baru</div>' +
          '</div>' +
          '<button type="button" class="wpos-qr-actbtn ' + (cfg.enabled ? "success" : "") + '" data-qr-sound-enabled="1">' +
            '<i class="fas ' + (cfg.enabled ? "fa-volume-up" : "fa-volume-mute") + '"></i> ' + (cfg.enabled ? "AKTIF" : "MATI") +
          '</button>' +
        '</div>' +

        '<div class="wpos-qr-sound-row">' +
          '<div>' +
            '<div style="font-weight:800;font-size:0.84rem;">Notifikasi Bar Atas HP</div>' +
            '<div style="font-size:0.72rem;color:var(--text-muted,#64748b);">Muncul di bar atas HP saat Anda buka WA/aplikasi lain (selama browser tetap jalan di latar)</div>' +
          '</div>' +
          '<button type="button" class="wpos-qr-actbtn ' + (notifActive ? "success" : "primary") + '" data-qr-sys-notif="1">' +
            '<i class="fas fa-bell"></i> ' + (notifActive ? "AKTIF" : (notifPerm === "denied" ? "DIBLOKIR" : "AKTIFKAN")) +
          '</button>' +
        '</div>' +

        '<div>' +
          '<div style="font-size:0.78rem;font-weight:800;margin-bottom:6px;">Pilih Jenis Nada</div>' +
          '<div class="wpos-qr-tone-grid">' + toneCardsHtml + '</div>' +
        '</div>' +

        (cfg.tone === "custom" ? (
          '<div class="wpos-qr-sound-row" style="flex-direction:column;align-items:stretch;">' +
            '<div style="font-size:0.76rem;font-weight:700;">Upload Audio Sendiri (MP3 / WAV / OGG, maks 800 KB)</div>' +
            '<div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">' +
              '<label class="wpos-qr-actbtn primary" style="cursor:pointer;">' +
                '<i class="fas fa-upload"></i> Pilih File Audio' +
                '<input type="file" accept="audio/*" id="wposQrAudioFileInput" style="display:none;">' +
              '</label>' +
              (customAudio ? '<button type="button" class="wpos-qr-actbtn danger" data-qr-clear-audio="1"><i class="fas fa-trash"></i> Hapus</button>' : '') +
              '<span style="font-size:0.72rem;color:var(--text-muted,#64748b);">' + (customAudio ? escHtml(customAudio.name) : "Belum ada file") + '</span>' +
            '</div>' +
          '</div>'
        ) : '') +

        '<div class="wpos-qr-sound-row" style="flex-direction:column;align-items:stretch;gap:8px;">' +
          '<div style="display:flex;justify-content:space-between;align-items:center;">' +
            '<span style="font-size:0.78rem;font-weight:800;">Volume Suara</span>' +
            '<strong id="wposQrVolLabel" style="font-size:0.8rem;color:var(--primary,#4f46e5);">' + volPct + '%</strong>' +
          '</div>' +
          '<input type="range" id="wposQrVolSlider" min="20" max="100" step="5" value="' + volPct + '" style="width:100%;accent-color:var(--primary,#4f46e5);">' +
        '</div>' +

        '<div>' +
          '<div style="font-size:0.78rem;font-weight:800;margin-bottom:6px;">Pengulangan Bunyi</div>' +
          '<div class="wpos-qr-pill-row">' + repeatHtml + '</div>' +
        '</div>' +

        '<div class="wpos-qr-sound-row">' +
          '<div>' +
            '<div style="font-weight:800;font-size:0.82rem;">Getar HP saat Order Masuk</div>' +
            '<div style="font-size:0.72rem;color:var(--text-muted,#64748b);">Berfungsi di HP Android</div>' +
          '</div>' +
          '<button type="button" class="wpos-qr-actbtn ' + (cfg.vibrate ? "success" : "") + '" data-qr-vibrate="1">' +
            '<i class="fas fa-mobile-alt"></i> ' + (cfg.vibrate ? "ON" : "OFF") +
          '</button>' +
        '</div>' +

        '<div style="display:flex;gap:8px;flex-wrap:wrap;">' +
          '<button type="button" class="wpos-qr-actbtn primary" style="flex:1;justify-content:center;padding:10px 14px;" data-qr-test-sound="1">' +
            '<i class="fas fa-play-circle"></i> Test Bunyi Sekarang' +
          '</button>' +
          '<button type="button" class="wpos-qr-actbtn danger" id="wposQrStopLoopBtn" style="display:' + (state.loopTimer ? "inline-flex" : "none") + ';" data-qr-stop-loop="1">' +
            '<i class="fas fa-stop-circle"></i> Stop Loop' +
          '</button>' +
        '</div>' +
      '</div>'
    );
  }

  // ==================== QR RENDER & POSTER DOWNLOAD ====================
  async function renderQrCanvas(prefix) {
    var p = prefix || "modal";
    var tableInput = document.getElementById("wposQrTableInput_" + p);
    var tableNo = tableInput ? tableInput.value.trim() : "";
    var url = buildOrderUrl(tableNo);

    var urlInput = document.getElementById("wposQrUrlInput_" + p);
    if (urlInput) urlInput.value = url;

    var openLink = document.getElementById("wposQrOpenLink_" + p);
    if (openLink) openLink.href = url;

    var tableLbl = document.getElementById("wposQrTableLabel_" + p);
    if (tableLbl) {
      tableLbl.textContent = tableNo ? ("MEJA " + tableNo.toUpperCase() + " • Scan untuk pesan") : "Scan QR untuk lihat menu & pesan langsung";
    }

    var wrap = document.getElementById("wposQrCanvasWrap_" + p);
    if (!wrap) return;

    var ok = await ensureQrLibrary();
    wrap.innerHTML = "";
    if (ok && window.QRCode && window.QRCode.toCanvas) {
      var canvas = document.createElement("canvas");
      canvas.id = "wposQrCanvas_" + p;
      wrap.appendChild(canvas);
      try {
        await window.QRCode.toCanvas(canvas, url, {
          width: 200,
          margin: 2,
          color: { dark: "#0f172a", light: "#ffffff" }
        });
        return;
      } catch (e) {}
    }

    var img = document.createElement("img");
    img.alt = "QR Menu Toko";
    img.src = "https://api.qrserver.com/v1/create-qr-code/?size=220x220&margin=10&data=" + encodeURIComponent(url);
    wrap.appendChild(img);
  }

  async function downloadQrPoster(prefix) {
    var p = prefix || "modal";
    var tableInput = document.getElementById("wposQrTableInput_" + p);
    var tableNo = tableInput ? tableInput.value.trim() : "";
    var url = buildOrderUrl(tableNo);
    var storeName = getActiveStoreName();

    var ok = await ensureQrLibrary();
    if (!ok || !window.QRCode || !window.QRCode.toCanvas) {
      notify("Gagal memuat pembuat QR offline, coba salin link menu.", "warning");
      return;
    }

    try {
      var qrCanvas = document.createElement("canvas");
      await window.QRCode.toCanvas(qrCanvas, url, {
        width: 440,
        margin: 2,
        color: { dark: "#0f172a", light: "#ffffff" }
      });

      var poster = document.createElement("canvas");
      poster.width = 600;
      poster.height = 760;
      var ctx = poster.getContext("2d");

      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, poster.width, poster.height);

      ctx.fillStyle = "#4f46e5";
      ctx.fillRect(0, 0, poster.width, 118);

      ctx.fillStyle = "#ffffff";
      ctx.textAlign = "center";
      ctx.font = "bold 32px sans-serif";
      ctx.fillText(storeName.slice(0, 26), poster.width / 2, 58);

      ctx.font = "600 18px sans-serif";
      ctx.fillStyle = "rgba(255,255,255,0.9)";
      ctx.fillText("MENU DIGITAL • SCAN UNTUK PESAN", poster.width / 2, 92);

      ctx.strokeStyle = "#e2e8f0";
      ctx.lineWidth = 4;
      ctx.strokeRect(70, 148, 460, 460);
      ctx.drawImage(qrCanvas, 80, 158, 440, 440);

      ctx.fillStyle = "#0f172a";
      ctx.font = "bold 30px sans-serif";
      ctx.fillText(tableNo ? ("MEJA " + tableNo.toUpperCase()) : "SCAN MENU DI SINI", poster.width / 2, 662);

      ctx.fillStyle = "#64748b";
      ctx.font = "500 17px sans-serif";
      ctx.fillText("Pilih menu dari HP Anda, pesanan otomatis masuk kasir", poster.width / 2, 706);

      var a = document.createElement("a");
      var slug = storeName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "toko";
      var suffix = tableNo ? ("-meja-" + tableNo.toLowerCase().replace(/[^a-z0-9]+/g, "-")) : "";
      a.download = "QR-Menu-" + slug + suffix + ".png";
      a.href = poster.toDataURL("image/png");
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      notify("Poster QR siap cetak berhasil diunduh!", "success");
    } catch (err) {
      console.error("Download QR gagal:", err);
      notify("Gagal mengunduh gambar QR", "error");
    }
  }

  // ==================== FIRESTORE OPERATIONS (AUTO-STOK + ANTI DOBEL ORDER) ====================
  async function loadCatalogMeta() {
    if (!window.db) return;
    try {
      var snap = await getPublicCatalogRef().get();
      state.catalogMeta = snap.exists ? snap.data() : null;
      if (state.catalogMeta && Array.isArray(state.catalogMeta.products)) {
        state.lastCatalogSig = computeCatalogSignature(state.catalogMeta.products);
      }
    } catch (e) {
      console.warn("Load public_catalog meta:", e);
    }
  }

  async function syncPublicCatalog(opts) {
    var options = opts || {};
    var silent = Boolean(options.silent);
    var onlyIfEnabled = Boolean(options.onlyIfEnabled);

    if (!window.db) {
      if (!silent) notify("Database belum siap", "error");
      return;
    }
    if (state.syncInFlight) return;
    state.syncInFlight = true;

    try {
      if (onlyIfEnabled) {
        if (!state.catalogMeta) await loadCatalogMeta();
        if (!state.catalogMeta || state.catalogMeta.enabled === false) {
          return;
        }
      }

      if (!silent) notify("Menyinkronkan daftar produk & stok ke Menu QR...", "info");

      var results = await Promise.all([
        window.db.collection("products").get(),
        window.db.collection("categories").get(),
        window.db.collection("settings").doc("store").get().catch(function () { return { exists: false }; })
      ]);

      var prodSnap = results[0];
      var catSnap = results[1];
      var setDoc = results[2];
      var storeSet = (setDoc && setDoc.exists) ? (setDoc.data() || {}) : {};
      var reservedMap = buildReservedMap(state.orders);

      var storeLogo = sanitizeCatalogImage(storeSet.logoDataUrl || storeSet.storeLogo || "", 160000);
      var logoShape = String(storeSet.logoShape || "rounded").trim();

      var catMap = {};
      var categories = [];
      catSnap.forEach(function (doc) {
        var d = doc.data() || {};
        var name = String(d.name || "").trim();
        if (!name) return;
        var catImg = sanitizeCatalogImage(d.imageUrl || d.image || "", 90000);
        var preset = String(d.iconPreset || "").trim();
        catMap[doc.id] = name;
        categories.push({ id: doc.id, name: name, imageUrl: catImg, iconPreset: preset });
      });
      categories.sort(function (a, b) { return a.name.localeCompare(b.name); });

      var rawProducts = [];
      prodSnap.forEach(function (doc) {
        var d = doc.data() || {};
        if (d.isActive === false || d.hidden === true || d.status === "inactive") return;
        var name = String(d.name || "").trim();
        if (!name) return;
        var isUnlimited = d.isUnlimited === true;
        var realStock = Math.max(0, Math.floor(Number(d.stock) || 0));
        var reserved = reservedMap[doc.id] || 0;
        var effectiveStock = isUnlimited ? 9999 : Math.max(0, realStock - reserved);
        var rawImg = d.imageUrl || d.image || d.photoUrl || d.photo || d.foto || d.gambar || d.thumbnail || "";
        if (rawImg && typeof rawImg === "object") rawImg = rawImg.url || rawImg.downloadURL || rawImg.src || "";
        var cleanImg = sanitizeCatalogImage(rawImg, 50000);
        
        rawProducts.push({
          id: doc.id,
          name: name.slice(0, 80),
          categoryId: String(d.categoryId || ""),
          categoryName: catMap[d.categoryId] || "",
          price: Math.max(0, Math.round(Number(d.sellingPrice || d.price || 0))),
          image: cleanImg,
          isUnlimited: isUnlimited,
          stock: effectiveStock,
          available: isUnlimited || effectiveStock > 0
        });
      });

      rawProducts.sort(function (a, b) { return a.name.localeCompare(b.name); });

      var estimatedBytes = storeLogo.length + JSON.stringify(categories).length;
      var safeProducts = rawProducts.map(function (item) {
        var rowLen = JSON.stringify(item).length;
        if (estimatedBytes + rowLen > 760000 && item.image && item.image.indexOf("data:image/") === 0) {
          item = Object.assign({}, item, { image: "" });
          rowLen = JSON.stringify(item).length;
        }
        estimatedBytes += rowLen;
        return item;
      });

      var metaSig = storeLogo.length + "|" + logoShape + "|" + categories.map(function (c) {
        return c.id + ":" + (c.iconPreset || "") + ":" + (c.imageUrl ? c.imageUrl.length : 0);
      }).join(",");
      var nextSig = computeCatalogSignature(safeProducts, metaSig);
      if (silent && nextSig === state.lastCatalogSig) {
        return;
      }

      var payload = {
        storeId: getCatalogStoreId(),
        storeName: String(storeSet.name || getActiveStoreName()).trim().slice(0, 80),
        storeLogo: storeLogo,
        logoShape: logoShape,
        businessType: getActiveBusinessType(),
        address: String(storeSet.address || "").trim().slice(0, 180),
        phone: String(storeSet.phone || "").trim().slice(0, 30),
        enabled: true,
        categories: categories,
        products: safeProducts,
        updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
        updatedAtMs: Date.now()
      };
      await getPublicCatalogRef().set(payload, { merge: false });
      state.catalogMeta = payload;
      state.lastCatalogSig = nextSig;
      refreshViews();
      if (!silent) {
        notify("Berhasil! " + safeProducts.length + " produk & stok tayang di Menu QR.", "success");
      }
    } catch (err) {
      console.error("Gagal sinkron Menu QR:", err);
      if (!silent) {
        notify("Gagal sinkron produk ke Menu QR. Pastikan Rules public_catalog sudah dipasang.", "error");
      }
    } finally {
      state.syncInFlight = false;
    }
  }

  async function toggleCatalogEnabled() {
    if (!state.catalogMeta) return;
    var nextVal = state.catalogMeta.enabled === false;
    try {
      await getPublicCatalogRef().set({ enabled: nextVal, updatedAtMs: Date.now() }, { merge: true });
      state.catalogMeta.enabled = nextVal;
      refreshViews();
      notify(nextVal ? "Menu QR diaktifkan kembali" : "Menu QR dinonaktifkan sementara", "info");
    } catch (err) {
      notify("Gagal mengubah status Menu QR", "error");
    }
  }

  // ==================== CETAK TIKET PESANAN QR (KASIR / DAPUR 58mm ESC/POS) ====================
  function ensureBluetoothSerialBridge() {
    if (window.bluetoothSerial && typeof window.bluetoothSerial.connect === "function") {
      return Promise.resolve(window.bluetoothSerial);
    }
    if (!window.AndroidBT) {
      return Promise.resolve(null);
    }
    if (document.querySelector('script[src*="cordova-shim.js"]')) {
      return new Promise(function (resolve) {
        setTimeout(function () { resolve(window.bluetoothSerial || null); }, 180);
      });
    }
    return new Promise(function (resolve) {
      var s = document.createElement("script");
      s.src = "js/cordova-shim.js";
      s.onload = function () { resolve(window.bluetoothSerial || null); };
      s.onerror = function () { resolve(window.bluetoothSerial || null); };
      document.head.appendChild(s);
    });
  }

  function sanitizeTicketAscii(str) {
    return String(str == null ? "" : str)
      .replace(/[\u2018\u2019]/g, "'")
      .replace(/[\u201C\u201D]/g, '"')
      .replace(/[\u2013\u2014]/g, "-")
      .replace(/[^\x20-\x7E\n]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function wrapTicketLine(text, width) {
    var w = width || 32;
    var clean = sanitizeTicketAscii(text);
    if (!clean) return [];
    var words = clean.split(" ");
    var lines = [];
    var cur = "";
    for (var i = 0; i < words.length; i++) {
      var word = words[i];
      if (!cur) cur = word;
      else if ((cur + " " + word).length <= w) cur += " " + word;
      else { lines.push(cur); cur = word; }
      while (cur.length > w) {
        lines.push(cur.slice(0, w));
        cur = cur.slice(w);
      }
    }
    if (cur) lines.push(cur);
    return lines;
  }

  function buildEscPosOrderTicket(order) {
    var bytes = [];
    var pushRaw = function (arr) { for (var i = 0; i < arr.length; i++) bytes.push(arr[i] & 0xff); };
    var pushStr = function (s) {
      var ascii = String(s || "").replace(/[^\x0A\x20-\x7E]/g, " ");
      for (var i = 0; i < ascii.length; i++) bytes.push(ascii.charCodeAt(i) & 0xff);
    };
    var pushLine = function (s) { pushStr(s || ""); bytes.push(0x0a); };

    var ESC_INIT = [0x1b, 0x40];
    var ALIGN_LEFT = [0x1b, 0x61, 0x00];
    var ALIGN_CENTER = [0x1b, 0x61, 0x01];
    var BOLD_ON = [0x1b, 0x45, 0x01];
    var BOLD_OFF = [0x1b, 0x45, 0x00];
    var SIZE_NORMAL = [0x1d, 0x21, 0x00];
    var SIZE_TALL = [0x1d, 0x21, 0x01];
    var SIZE_DOUBLE = [0x1d, 0x21, 0x11];

    var storeName = sanitizeTicketAscii(getActiveStoreName() || "TOKO").toUpperCase();
    var code = "#" + sanitizeTicketAscii(order.orderCode || String(order.id || "").slice(0, 6) || "QR");
    var cust = sanitizeTicketAscii(order.customerName || "Pelanggan");
    var typeLbl = sanitizeTicketAscii(order.orderTypeLabel || (order.orderType === "takeaway" ? "Bungkus / Ambil" : (order.orderType === "delivery" ? "Antar" : "Di Tempat")));
    var tableNo = sanitizeTicketAscii(order.tableNo || "");
    var phone = sanitizeTicketAscii(order.phone || "");
    var note = sanitizeTicketAscii(order.note || "");
    var items = Array.isArray(order.items) ? order.items : [];
    var dt = new Date(Number(order.createdAtMs) || Date.now());
    var dtStr = sanitizeTicketAscii(dt.toLocaleString("id-ID", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }));

    pushRaw(ESC_INIT);
    pushRaw(ALIGN_CENTER);
    pushRaw(BOLD_ON);
    pushLine(storeName.slice(0, 32));
    pushRaw(SIZE_TALL);
    pushLine("TIKET PESANAN QR");
    pushRaw(SIZE_NORMAL);
    pushRaw(BOLD_OFF);
    pushLine("--------------------------------");

    pushRaw(BOLD_ON);
    pushRaw(SIZE_DOUBLE);
    pushLine(tableNo ? ("MEJA " + tableNo.toUpperCase()) : code);
    pushRaw(SIZE_NORMAL);
    if (tableNo) pushLine("ANTRIAN: " + code);
    pushRaw(BOLD_OFF);

    pushRaw(ALIGN_LEFT);
    pushLine("--------------------------------");
    pushLine("Pemesan : " + cust.slice(0, 22));
    pushLine("Tipe    : " + typeLbl.slice(0, 22));
    if (phone) pushLine("HP      : " + phone.slice(0, 22));
    pushLine("Waktu   : " + dtStr);
    pushLine("--------------------------------");

    pushRaw(BOLD_ON);
    items.forEach(function (it) {
      var qty = Math.max(1, Number(it.quantity) || 1);
      var nm = sanitizeTicketAscii(it.name || "Produk");
      wrapTicketLine(qty + "x " + nm, 32).forEach(function (ln) { pushLine(ln); });
      if (it.targetNumber) {
        pushRaw(BOLD_OFF);
        var tLbl = sanitizeTicketAscii(it.targetLabel || "Tujuan");
        var tVal = sanitizeTicketAscii(it.targetNumber);
        wrapTicketLine("> " + tLbl + ": " + tVal, 30).forEach(function (ln) { pushLine("  " + ln); });
        pushRaw(BOLD_ON);
      }
    });
    pushRaw(BOLD_OFF);

    if (note) {
      pushLine("--------------------------------");
      pushRaw(BOLD_ON);
      pushLine("CATATAN:");
      wrapTicketLine(note, 32).forEach(function (ln) { pushLine(ln); });
      pushRaw(BOLD_OFF);
    }

    pushLine("--------------------------------");
    pushLine("Estimasi: " + sanitizeTicketAscii(formatRp(order.total || 0)));
    pushRaw(ALIGN_CENTER);
    pushRaw(BOLD_ON);
    pushLine(order.status === "completed" ? "*** PESANAN SELESAI ***" : "*** BELUM DIBAYAR (QR) ***");
    pushRaw(BOLD_OFF);
    pushLine("");
    pushLine("");
    pushLine("");
    pushRaw([0x1d, 0x56, 0x00]);
    return new Uint8Array(bytes);
  }

  function printTicketViaBrowserIframe(order) {
    var oldFrame = document.getElementById("wposQrTicketPrintFrame");
    if (oldFrame) oldFrame.remove();
    var iframe = document.createElement("iframe");
    iframe.id = "wposQrTicketPrintFrame";
    iframe.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden;";
    document.body.appendChild(iframe);

    var code = "#" + escHtml(order.orderCode || String(order.id || "").slice(0, 6) || "QR");
    var typeLbl = escHtml(order.orderTypeLabel || (order.orderType === "takeaway" ? "Bungkus / Ambil" : (order.orderType === "delivery" ? "Antar" : "Di Tempat")));
    var dt = new Date(Number(order.createdAtMs) || Date.now());
    var dtStr = escHtml(dt.toLocaleString("id-ID", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }));
    var itemsHtml = (Array.isArray(order.items) ? order.items : []).map(function (it) {
      var qty = Math.max(1, Number(it.quantity) || 1);
      var targetHtml = it.targetNumber
        ? ('<div style="font-size:11px;font-weight:400;padding-left:10px;">&gt; ' + escHtml(it.targetLabel || "Tujuan") + ': ' + escHtml(it.targetNumber) + '</div>')
        : '';
      return '<div style="margin:4px 0;font-weight:700;font-size:13px;">' + qty + 'x ' + escHtml(it.name || "Produk") + targetHtml + '</div>';
    }).join("");

    var docHtml =
      '<!DOCTYPE html><html><head><meta charset="utf-8"><title>Tiket ' + code + '</title>' +
      '<style>@page{size:58mm auto;margin:2mm;}body{font-family:monospace;width:54mm;margin:0 auto;color:#000;font-size:12px;line-height:1.35;}.c{text-align:center;}.b{font-weight:700;}.big{font-size:20px;font-weight:900;margin:4px 0;}.hr{border-top:1px dashed #000;margin:6px 0;}</style>' +
      '</head><body>' +
        '<div class="c b">' + escHtml(getActiveStoreName()).toUpperCase() + '</div>' +
        '<div class="c b" style="font-size:14px;">TIKET PESANAN QR</div>' +
        '<div class="hr"></div>' +
        '<div class="c big">' + (order.tableNo ? ('MEJA ' + escHtml(order.tableNo).toUpperCase()) : code) + '</div>' +
        (order.tableNo ? ('<div class="c b">ANTRIAN: ' + code + '</div>') : '') +
        '<div class="hr"></div>' +
        '<div>Pemesan : ' + escHtml(order.customerName || "Pelanggan") + '</div>' +
        '<div>Tipe    : ' + typeLbl + '</div>' +
        (order.phone ? ('<div>HP      : ' + escHtml(order.phone) + '</div>') : '') +
        '<div>Waktu   : ' + dtStr + '</div>' +
        '<div class="hr"></div>' +
        itemsHtml +
        (order.note ? ('<div class="hr"></div><div class="b">CATATAN:</div><div class="b">' + escHtml(order.note) + '</div>') : '') +
        '<div class="hr"></div>' +
        '<div>Estimasi: ' + escHtml(formatRp(order.total || 0)) + '</div>' +
        '<div class="c b" style="margin-top:6px;">' + (order.status === "completed" ? '*** PESANAN SELESAI ***' : '*** BELUM DIBAYAR (QR) ***') + '</div>' +
      '</body></html>';

    var win = iframe.contentWindow;
    if (!win) return;
    win.document.open();
    win.document.write(docHtml);
    win.document.close();
    setTimeout(function () {
      try { win.focus(); win.print(); } catch (e) {}
      setTimeout(function () { if (iframe && iframe.parentNode) iframe.remove(); }, 2000);
    }, 180);
  }

  async function printOrderTicket(orderOrId, opts) {
    opts = opts || {};
    var order = typeof orderOrId === "string"
      ? state.orders.find(function (o) { return o.id === orderOrId; })
      : orderOrId;
    if (!order) return false;
    if (state.printInFlight) {
      if (!opts.auto) notify("Printer sedang mencetak, tunggu sebentar...", "warning");
      return false;
    }

    var mac = "";
    try { mac = localStorage.getItem("webpos_printer_mac") || ""; } catch (e) {}
    var bt = await ensureBluetoothSerialBridge();

    // Jalur 1: Printer Thermal Bluetooth di APK Android WebPOS
    if (bt && mac) {
      state.printInFlight = true;
      var codeLabel = "#" + (order.orderCode || String(order.id || "").slice(0, 6));
      notify("Mencetak tiket " + codeLabel + "...", "info");
      try {
        await new Promise(function (resolve, reject) {
          bt.connect(mac, resolve, reject);
        });
        var bytes = buildEscPosOrderTicket(order);
        var chunkSize = 256;
        for (var i = 0; i < bytes.length; i += chunkSize) {
          var part = bytes.slice(i, Math.min(i + chunkSize, bytes.length));
          await new Promise(function (resolve, reject) {
            bt.write(part, resolve, reject);
          });
          if (i + chunkSize < bytes.length) {
            await new Promise(function (r) { setTimeout(r, 28); });
          }
        }
        state.printedOrderIds[order.id] = true;
        notify("Tiket " + codeLabel + " berhasil dicetak!", "success");
        return true;
      } catch (err) {
        console.error("Cetak tiket QR Bluetooth gagal:", err);
        notify("Gagal cetak ke printer Bluetooth. Pastikan printer menyala & terhubung.", "error");
        return false;
      } finally {
        try {
          await new Promise(function (r) { bt.disconnect(r, r); });
        } catch (e) {}
        state.printInFlight = false;
      }
    }

    // Jika sedang mode auto-cetak saat klik Proses, jangan ganggu dengan dialog print browser
    if (opts.auto) {
      if (window.AndroidBT && !mac) {
        notify("Auto-cetak aktif, tetapi printer Bluetooth belum dipilih di Pengaturan > Printer.", "warning");
      }
      return false;
    }

    // Jalur 2 (Manual di Browser / Laptop): Cetak tiket 58mm via iframe print
    if (window.AndroidBT && !mac) {
      notify("Pilih printer Bluetooth dulu di menu Pengaturan > Printer untuk cetak langsung.", "warning");
      return false;
    }
    printTicketViaBrowserIframe(order);
    state.printedOrderIds[order.id] = true;
    return true;
  }

  async function processAndPrintOrder(orderId) {
    if (!orderId) return;
    stopLoopAlert();
    var ok = await updateOrderStatus(orderId, "processing", { skipAutoPrint: true });
    if (ok !== false) {
      await printOrderTicket(orderId, { auto: false });
    }
  }

  async function updateOrderStatus(orderId, nextStatus, opts) {
    opts = opts || {};
    if (!window.db || !orderId) return false;
    try {
      await window.db.collection("online_orders").doc(orderId).update({
        status: nextStatus,
        updatedAtMs: Date.now()
      });
      if (nextStatus === "completed") notify("Pesanan ditandai selesai", "success");
      else if (nextStatus === "processing") {
        stopLoopAlert();
        notify("Pesanan masuk status diproses", "info");
        if (!opts.skipAutoPrint && state.autoPrintTicket && !state.printedOrderIds[orderId]) {
          printOrderTicket(orderId, { auto: true });
        }
      }
      else if (nextStatus === "cancelled") notify("Pesanan dibatalkan & stok QR dikembalikan", "warning");
      return true;
    } catch (err) {
      console.error("Update order status gagal:", err);
      notify("Gagal mengubah status pesanan", "error");
      return false;
    }
  }
  
  function showQrConfirm(message, onConfirm) {
    var old = document.getElementById("wposQrConfirmOverlay");
    if (old) old.remove();
    var ov = document.createElement("div");
    ov.id = "wposQrConfirmOverlay";
    ov.style.cssText = "position:fixed;inset:0;z-index:10090;background:rgba(15,23,42,0.62);backdrop-filter:blur(4px);-webkit-backdrop-filter:blur(4px);display:flex;align-items:center;justify-content:center;padding:16px;";
    ov.innerHTML =
      '<div role="dialog" aria-modal="true" style="width:100%;max-width:360px;background:var(--bg-card,var(--bg-surface,#ffffff));color:var(--text-primary,var(--text-main,#0f172a));border:1px solid var(--border-color,var(--border,#e2e8f0));border-radius:20px;padding:22px 20px;box-shadow:0 24px 55px rgba(15,23,42,0.36);text-align:center;">' +
        '<div style="width:56px;height:56px;margin:0 auto 12px;border-radius:18px;background:linear-gradient(135deg,#f87171,#dc2626);color:#fff;display:flex;align-items:center;justify-content:center;font-size:1.4rem;box-shadow:0 6px 16px rgba(220,38,38,0.34);"><i class="fas fa-trash-alt"></i></div>' +
        '<div style="font-size:1.02rem;font-weight:800;margin-bottom:6px;">Konfirmasi Hapus</div>' +
        '<div style="font-size:0.84rem;color:var(--text-muted,#64748b);line-height:1.45;margin-bottom:18px;">' + escHtml(message) + '</div>' +
        '<div style="display:flex;gap:8px;">' +
          '<button type="button" id="wposQrConfirmCancel" style="flex:1;padding:10px 12px;border-radius:12px;border:1px solid var(--border-color,var(--border,#cbd5e1));background:transparent;color:inherit;font-weight:700;font-size:0.84rem;cursor:pointer;">Batal</button>' +
          '<button type="button" id="wposQrConfirmOk" style="flex:1;padding:10px 12px;border-radius:12px;border:none;background:linear-gradient(135deg,#ef4444,#dc2626);color:#fff;font-weight:800;font-size:0.84rem;cursor:pointer;box-shadow:0 6px 14px rgba(220,38,38,0.32);">Ya, Hapus</button>' +
        '</div>' +
      '</div>';
    document.body.appendChild(ov);
    var closeConfirm = function () { if (ov && ov.parentNode) ov.parentNode.removeChild(ov); };
    ov.addEventListener("click", function (e) { if (e.target === ov) closeConfirm(); });
    var btnCancel = document.getElementById("wposQrConfirmCancel");
    var btnOk = document.getElementById("wposQrConfirmOk");
    if (btnCancel) btnCancel.addEventListener("click", closeConfirm);
    if (btnOk) btnOk.addEventListener("click", function () {
      closeConfirm();
      if (typeof onConfirm === "function") onConfirm();
    });
  }

  async function deleteOrder(orderId) {
    var runDelete = async function () {
      try {
        await window.db.collection("online_orders").doc(orderId).delete();
        notify("Pesanan dihapus & stok QR dikembalikan", "info");
      } catch (err) {
        notify("Gagal menghapus pesanan", "error");
      }
    };
    showQrConfirm("Hapus pesanan QR ini dari daftar? Stok barang yang dipesan akan otomatis dikembalikan.", runDelete);
  }
  

  function loadOrderIntoKasir(orderId) {
    var order = state.orders.find(function (o) { return o.id === orderId; });
    if (!order) return;
    if (typeof window.wposLoadQrOrderToCart !== "function") {
      window.location.href = buildKasirOrderUrl(orderId);
      return;
    }
    stopLoopAlert();
    window.wposLoadQrOrderToCart(order, function () {
      if (order.status === "new") {
        updateOrderStatus(order.id, "processing");
      }
      closeModal();
    });
  }

  // ==================== UI SYNC ====================
  function updateHeaderBadge() {
    var newCount = state.orders.filter(function (o) { return o.status === "new"; }).length;
    var btn = document.getElementById("wposBtnQrOrders");
    var badge = document.getElementById("wposQrOrderBadge");
    if (badge) {
      badge.textContent = newCount > 99 ? "99+" : String(newCount);
      badge.classList.toggle("show", newCount > 0);
    }
    if (btn) {
      btn.classList.toggle("has-new", newCount > 0);
    }
    if (newCount === 0) {
      stopLoopAlert();
    }
  }

  function updateHeaderSoundIcon() {
    var soundBtn = document.getElementById("wposQrSoundToggle");
    if (soundBtn) {
      soundBtn.innerHTML = '<i class="fas ' + (state.soundCfg.enabled ? "fa-volume-up" : "fa-volume-mute") + '"></i>';
    }
  }

  function refreshModalBody() {
    var body = document.getElementById("wposQrModalBody");
    if (!body) return;
    if (state.activeTab === "orders") {
      body.innerHTML = buildOrderListHtml();
    } else if (state.activeTab === "history") {
      body.innerHTML = buildOrderHistoryTabHtml();
      var hs = document.getElementById("wposQrHistSearch");
      if (hs) {
        hs.addEventListener("input", function () {
          state.histSearch = hs.value || "";
          refreshModalBody();
          var nextInp = document.getElementById("wposQrHistSearch");
          if (nextInp) { nextInp.focus(); nextInp.setSelectionRange(nextInp.value.length, nextInp.value.length); }
        });
      }
    } else if (state.activeTab === "sound") {
      body.innerHTML = buildSoundSetupHtml();
      var slider = document.getElementById("wposQrVolSlider");
      if (slider) {
        slider.addEventListener("input", function () {
          var v = Math.min(100, Math.max(20, Number(slider.value) || 90));
          state.soundCfg.volume = v / 100;
          saveSoundCfg(state.soundCfg);
          var lbl = document.getElementById("wposQrVolLabel");
          if (lbl) lbl.textContent = v + "%";
        });
      }
      var fileInp = document.getElementById("wposQrAudioFileInput");
      if (fileInp) {
        fileInp.addEventListener("change", function () {
          var file = fileInp.files && fileInp.files[0];
          if (!file) return;
          if (file.size > MAX_CUSTOM_AUDIO_BYTES) {
            notify("Ukuran audio terlalu besar (maksimal 800 KB)", "error");
            return;
          }
          var reader = new FileReader();
          reader.onload = function () {
            var ok = saveCustomAudioData(file.name, String(reader.result || ""));
            if (!ok) {
              notify("Penyimpanan browser penuh, pilih file lebih kecil", "error");
              return;
            }
            state.soundCfg.tone = "custom";
            saveSoundCfg(state.soundCfg);
            refreshModalBody();
            playOnce(null, true);
            notify("Nada custom berhasil disimpan!", "success");
          };
          reader.readAsDataURL(file);
        });
      }
    } else {
      body.innerHTML = buildQrSetupHtml("modal");
      var inp = document.getElementById("wposQrTableInput_modal");
      if (inp) {
        inp.addEventListener("input", function () { renderQrCanvas("modal"); });
      }
      renderQrCanvas("modal");
    }
  }

  function refreshSettingCard() {
    var host = document.getElementById("wposQrSettingBody");
    if (!host) return;
    host.innerHTML = buildQrSetupHtml("setting");
    var inp = document.getElementById("wposQrTableInput_setting");
    if (inp) {
      inp.addEventListener("input", function () { renderQrCanvas("setting"); });
    }
    renderQrCanvas("setting");
  }

  function refreshViews() {
    updateHeaderBadge();
    updateHeaderSoundIcon();
    var modal = document.getElementById("wposQrModalBackdrop");
    if (modal && modal.classList.contains("active")) {
      refreshModalBody();
    }
    refreshSettingCard();
  }

  function ensureModal() {
    if (document.getElementById("wposQrModalBackdrop")) return;
    var el = document.createElement("div");
    el.id = "wposQrModalBackdrop";
    el.className = "wpos-qr-backdrop";
    el.innerHTML =
      '<div class="wpos-qr-modal" role="dialog" aria-modal="true">' +
        '<div class="wpos-qr-header">' +
          '<h3 class="wpos-qr-title"><i class="fas fa-qrcode" style="color:var(--primary,#4f46e5);"></i> Pesanan &amp; Menu QR</h3>' +
          '<div style="display:flex;align-items:center;gap:6px;">' +
            '<button type="button" class="wpos-qr-actbtn" id="wposQrSoundToggle" title="Buka Pengaturan Suara">' +
              '<i class="fas ' + (state.soundCfg.enabled ? "fa-volume-up" : "fa-volume-mute") + '"></i>' +
            '</button>' +
            '<button type="button" class="wpos-qr-actbtn" id="wposQrModalClose" aria-label="Tutup"><i class="fas fa-times"></i></button>' +
          '</div>' +
        '</div>' +
        '<div class="wpos-qr-tabs">' +
          '<button type="button" class="wpos-qr-tab active" data-qr-tab="orders"><i class="fas fa-bell"></i> Pesanan</button>' +
          '<button type="button" class="wpos-qr-tab" data-qr-tab="history"><i class="fas fa-history"></i> Riwayat</button>' +
          '<button type="button" class="wpos-qr-tab" data-qr-tab="setup"><i class="fas fa-qrcode"></i> QR Toko</button>' +
          '<button type="button" class="wpos-qr-tab" data-qr-tab="sound"><i class="fas fa-volume-up"></i> Suara</button>' +
        '</div>' +
        '<div class="wpos-qr-body" id="wposQrModalBody"></div>' +
      '</div>';

    document.body.appendChild(el);

    el.addEventListener("click", function (e) {
      if (e.target === el) { closeModal(); return; }
      handleDelegatedClick(e);
    });

    var closeBtn = document.getElementById("wposQrModalClose");
    if (closeBtn) closeBtn.addEventListener("click", closeModal);

    var soundBtn = document.getElementById("wposQrSoundToggle");
    if (soundBtn) {
      soundBtn.addEventListener("click", function () {
        unlockAudio();
        openModal("sound");
      });
    }

    el.querySelectorAll("[data-qr-tab]").forEach(function (tabBtn) {
      tabBtn.addEventListener("click", function () {
        state.activeTab = tabBtn.getAttribute("data-qr-tab") || "orders";
        el.querySelectorAll("[data-qr-tab]").forEach(function (b) {
          b.classList.toggle("active", b.getAttribute("data-qr-tab") === state.activeTab);
        });
        if (state.activeTab === "setup" && !state.catalogMeta) {
          loadCatalogMeta().then(refreshModalBody);
        } else {
          refreshModalBody();
        }
      });
    });
  }

  function handleDelegatedClick(e) {
    var openSoundBtn = e.target.closest("[data-qr-open-sound]");
    if (openSoundBtn) {
      unlockAudio();
      openModal("sound");
      return;
    }

    var copyValBtn = e.target.closest("[data-qr-copy-val]");
    if (copyValBtn) {
      var copyTxt = copyValBtn.getAttribute("data-qr-copy-val") || "";
      if (copyTxt) {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(copyTxt).then(function () {
            notify("Nomor disalin: " + copyTxt, "success");
          }).catch(function () { notify("Nomor: " + copyTxt, "info"); });
        } else {
          notify("Nomor: " + copyTxt, "info");
        }
      }
      return;
    }

    var hpBtn = e.target.closest("[data-qr-hperiod]");
    if (hpBtn) {
      state.histPeriod = hpBtn.getAttribute("data-qr-hperiod") || "today";
      refreshModalBody();
      return;
    }

    var fbtn = e.target.closest("[data-qr-filter]");
    if (fbtn) {
      state.filter = fbtn.getAttribute("data-qr-filter") || "new";
      refreshModalBody();
      return;
    }

    var autoPrintToggle = e.target.closest("[data-qr-toggle-autoprint]");
    if (autoPrintToggle) {
      state.autoPrintTicket = !state.autoPrintTicket;
      saveAutoPrintTicket(state.autoPrintTicket);
      refreshModalBody();
      notify(state.autoPrintTicket ? "Auto-Cetak Tiket saat Proses: AKTIF" : "Auto-Cetak Tiket saat Proses: MATI", "info");
      return;
    }

    var actBtn = e.target.closest("[data-qr-act][data-oid]");
    if (actBtn) {
      var act = actBtn.getAttribute("data-qr-act");
      var oid = actBtn.getAttribute("data-oid");
      if (act === "load") loadOrderIntoKasir(oid);
      else if (act === "goto-kasir") window.location.href = buildKasirOrderUrl(oid);
      else if (act === "process") updateOrderStatus(oid, "processing");
      else if (act === "print") printOrderTicket(oid, { auto: false });
      else if (act === "complete") updateOrderStatus(oid, "completed");
      else if (act === "cancel") updateOrderStatus(oid, "cancelled");
      else if (act === "delete") deleteOrder(oid);
      return;
    }
    
    var soundToggle = e.target.closest("[data-qr-sound-enabled]");
    if (soundToggle) {
      state.soundCfg.enabled = !state.soundCfg.enabled;
      saveSoundCfg(state.soundCfg);
      if (!state.soundCfg.enabled) stopLoopAlert();
      else playOnce(null, true);
      refreshViews();
      notify(state.soundCfg.enabled ? "Suara notifikasi aktif" : "Suara notifikasi dimatikan", "info");
      return;
    }

    var sysNotifBtn = e.target.closest("[data-qr-sys-notif]");
    if (sysNotifBtn) {
      if (getSystemNotifPermission() === "granted" && state.soundCfg.systemNotif) {
        state.soundCfg.systemNotif = false;
        saveSoundCfg(state.soundCfg);
        syncAndroidBackgroundMonitor(false);
        refreshModalBody();
        notify("Notifikasi Bar Atas HP & Siaga Latar Belakang dimatikan", "info");
      } else {
        requestSystemNotifPermission();
      }
      return;
    }

    var toneBtn = e.target.closest("[data-qr-tone]");
    if (toneBtn) {
      state.soundCfg.tone = toneBtn.getAttribute("data-qr-tone") || "tingtong";
      saveSoundCfg(state.soundCfg);
      refreshModalBody();
      if (state.soundCfg.tone !== "custom" || getCustomAudioData()) {
        playOnce({ customerName: "Pelanggan Demo", tableNo: "5" }, true);
      }
      return;
    }

    var repBtn = e.target.closest("[data-qr-repeat]");
    if (repBtn) {
      state.soundCfg.repeat = repBtn.getAttribute("data-qr-repeat") || "2x";
      saveSoundCfg(state.soundCfg);
      refreshModalBody();
      return;
    }

    var vibBtn = e.target.closest("[data-qr-vibrate]");
    if (vibBtn) {
      state.soundCfg.vibrate = !state.soundCfg.vibrate;
      saveSoundCfg(state.soundCfg);
      if (state.soundCfg.vibrate && navigator.vibrate) {
        try { navigator.vibrate(140); } catch (err) {}
      }
      refreshModalBody();
      return;
    }

    var clearAudioBtn = e.target.closest("[data-qr-clear-audio]");
    if (clearAudioBtn) {
      clearCustomAudioData();
      state.soundCfg.tone = "tingtong";
      saveSoundCfg(state.soundCfg);
      refreshModalBody();
      notify("File audio custom dihapus", "info");
      return;
    }

    var testSoundBtn = e.target.closest("[data-qr-test-sound]");
    if (testSoundBtn) {
      unlockAudio();
      triggerOrderAlertSound({ customerName: "Budi", tableNo: "3" }, true);
      notify("Memutar suara notifikasi...", "info");
      return;
    }

    var stopLoopBtn = e.target.closest("[data-qr-stop-loop]");
    if (stopLoopBtn) {
      stopLoopAlert();
      notify("Pengulangan bunyi dihentikan", "info");
      return;
    }

    var syncBtn = e.target.closest("[data-qr-sync]");
    if (syncBtn) {
      syncPublicCatalog({ silent: false, onlyIfEnabled: false });
      return;
    }

    var toggleBtn = e.target.closest("[data-qr-toggle]");
    if (toggleBtn) {
      toggleCatalogEnabled();
      return;
    }

    var dlBtn = e.target.closest("[data-qr-download]");
    if (dlBtn) {
      downloadQrPoster(dlBtn.getAttribute("data-qr-download"));
      return;
    }

    var copyBtn = e.target.closest("[data-qr-copy]");
    if (copyBtn) {
      var p = copyBtn.getAttribute("data-qr-copy");
      var inp = document.getElementById("wposQrUrlInput_" + p);
      var txt = inp ? inp.value : buildOrderUrl("");
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(txt).then(function () {
          notify("Link Menu QR disalin!", "success");
        }).catch(function () {
          if (inp) { inp.select(); document.execCommand("copy"); }
          notify("Link Menu QR disalin!", "success");
        });
      } else if (inp) {
        inp.select();
        document.execCommand("copy");
        notify("Link Menu QR disalin!", "success");
      }
    }
  }

  function openModal(initialTab) {
    ensureModal();
    stopLoopAlert();
    if (initialTab) state.activeTab = initialTab;
    var modal = document.getElementById("wposQrModalBackdrop");
    if (!modal) return;
    modal.querySelectorAll("[data-qr-tab]").forEach(function (b) {
      b.classList.toggle("active", b.getAttribute("data-qr-tab") === state.activeTab);
    });
    modal.classList.add("active");
    if (state.activeTab === "setup") {
      loadCatalogMeta().then(refreshModalBody);
    }
    refreshModalBody();
  }

  function closeModal() {
    var modal = document.getElementById("wposQrModalBackdrop");
    if (modal) modal.classList.remove("active");
    state.highlightOrderId = "";
  }

  // ==================== MOUNTING (BADGE MERAH KHUSUS KASIR!) ====================
  function mountKasirHeaderButton() {
    if (!state.isKasirPage) return;
    if (document.getElementById("wposBtnQrOrders")) return;
    var actions = document.querySelector(".header-actions");
    if (!actions) return;

    var btn = document.createElement("button");
    btn.type = "button";
    btn.id = "wposBtnQrOrders";
    btn.className = "wpos-qr-btn";
    btn.title = "Pesanan Masuk & QR Menu";
    btn.innerHTML = '<i class="fas fa-qrcode"></i><span class="wpos-qr-label">Pesanan QR</span><span class="wpos-qr-badge" id="wposQrOrderBadge">0</span>';
    btn.addEventListener("click", function () {
      unlockAudio();
      hideIncomingOrderBanner();
      openModal("orders");
    });

    actions.insertBefore(btn, actions.firstChild);
    updateHeaderBadge();
  }

  function mountSettingCard() {
    if (!state.isSettingPage || state.mountedSetting) return;
    var tabToko = document.querySelector("#tab-toko .settings-grid");
    if (!tabToko) return;
    state.mountedSetting = true;

    var card = document.createElement("div");
    card.className = "card";
    card.id = "wposQrSettingCard";
    card.innerHTML =
      '<div class="card-header">' +
        '<h3 class="card-title"><i class="fas fa-qrcode" style="color:var(--primary);"></i> Menu QR &amp; Self-Order Pelanggan</h3>' +
      '</div>' +
      '<div class="card-body" id="wposQrSettingBody">Memuat pengaturan Menu QR...</div>';

    tabToko.appendChild(card);
    card.addEventListener("click", handleDelegatedClick);
    loadCatalogMeta().then(refreshSettingCard);
  }

  // ==================== DEEP LINK (?qr_order=ID DI KASIR) ====================
  function handleDeepLinkOrder() {
    if (!state.isKasirPage) return;
    try {
      var params = new URLSearchParams(window.location.search || "");
      var oid = params.get("qr_order");
      if (!oid) return;
      state.highlightOrderId = oid;
      state.filter = "all";
      if (window.history && window.history.replaceState) {
        params.delete("qr_order");
        var cleanUrl = window.location.pathname + (params.toString() ? ("?" + params.toString()) : "") + (window.location.hash || "");
        window.history.replaceState({}, "", cleanUrl);
      }
      setTimeout(function () { openModal("orders"); }, 250);
    } catch (e) {}
  }

  // ==================== REAL-TIME LISTENERS (ORDERS + AUTO-STOK) ====================
  function startOrderListener() {
    if (!window.db || state.unsub) return;
    try {
      state.unsub = window.db
        .collection("online_orders")
        .orderBy("createdAtMs", "desc")
        .limit(50)
        .onSnapshot(function (snap) {
          var list = [];
          var incomingNew = [];
          snap.forEach(function (doc) {
            var d = doc.data() || {};
            d.id = doc.id;
            list.push(d);
            if (d.status === "new" && state.initialLoaded && !state.knownNewIds[doc.id]) {
              incomingNew.push(d);
            }
            if (d.status === "new") {
              state.knownNewIds[doc.id] = true;
            }
          });

          var wasLoaded = state.initialLoaded;
          state.orders = list;
          state.initialLoaded = true;
          refreshViews();

          if (wasLoaded) {
            scheduleAutoCatalogSync();
          }

          if (hasAndroidNotifBridge() && typeof window.AndroidNotify.markOrderSeen === "function") {
            list.forEach(function (item) {
              if (item && item.id && item.status === "new") {
                try { window.AndroidNotify.markOrderSeen(item.id); } catch (e) {}
              }
            });
          }

          if (incomingNew.length > 0) {
            var first = incomingNew[0];
            showIncomingOrderBanner(first);
            showSystemNotification(first);
            if (document.hidden) {
              state.pendingBgOrder = first;
            }
            triggerOrderAlertSound(first, false);
          }
        }, function (err) {
          console.warn("Listener online_orders belum aktif / menunggu rules:", err && err.message);
        });
    } catch (e) {
      console.warn("Gagal pasang listener online_orders:", e);
    }
  }

  function checkAndAutoUpgradeCatalog() {
    if (!state.catalogMeta || state.catalogMeta.enabled === false) return;
    var cats = Array.isArray(state.catalogMeta.categories) ? state.catalogMeta.categories : [];
    var missingLogoField = typeof state.catalogMeta.storeLogo === "undefined";
    var missingCatImgField = cats.length > 0 && typeof cats[0].imageUrl === "undefined";
    if (missingLogoField || missingCatImgField) {
      scheduleAutoCatalogSync();
    }
  }

  function startProductStockAutoSync() {
    if (!window.db || state.unsubProducts) return;
    if (!state.isKasirPage && !state.isProdukPage && !state.isSettingPage) return;
    try {
      if (state.isKasirPage || state.isProdukPage) {
        state.unsubProducts = window.db.collection("products").onSnapshot(function () {
          if (!state.initialProductsLoaded) {
            state.initialProductsLoaded = true;
            return;
          }
          scheduleAutoCatalogSync();
        }, function () {});
      }
      if (state.isProdukPage && !state.unsubCategories) {
        state.unsubCategories = window.db.collection("categories").onSnapshot(function () {
          if (!state.initialCategoriesLoaded) {
            state.initialCategoriesLoaded = true;
            return;
          }
          scheduleAutoCatalogSync();
        }, function () {});
      }
      if (state.isSettingPage && !state.unsubStoreSettings) {
        state.unsubStoreSettings = window.db.collection("settings").doc("store").onSnapshot(function () {
          if (!state.initialSettingsLoaded) {
            state.initialSettingsLoaded = true;
            return;
          }
          scheduleAutoCatalogSync();
        }, function () {});
      }
    } catch (e) {}
  }

  function attachAuthAndListener(attempt) {
    var tries = attempt || 0;
    if (window.auth && typeof window.auth.onAuthStateChanged === "function" && window.db) {
      window.auth.onAuthStateChanged(function (user) {
        if (!user) {
          syncAndroidBackgroundMonitor(false);
          return;
        }
        loadCatalogMeta().then(function () {
          if (state.isSettingPage) refreshSettingCard();
          checkAndAutoUpgradeCatalog();
        });
        startOrderListener();
        startProductStockAutoSync();
        syncAndroidBackgroundMonitor();
      });
      return;
    }
    if (window.db && !window.auth) {
      loadCatalogMeta().then(function () {
        if (state.isSettingPage) refreshSettingCard();
        checkAndAutoUpgradeCatalog();
      });
      startOrderListener();
      startProductStockAutoSync();
      return;
    }
    if (tries < 12) {
      setTimeout(function () { attachAuthAndListener(tries + 1); }, 350);
    }
  }

  function boot() {
    if (/login\.html|order\.html/i.test(window.location.pathname || "")) return;

    injectStyles();

    ["pointerdown", "touchstart", "click", "keydown"].forEach(function (evName) {
      document.addEventListener(evName, unlockAudio, { passive: true });
    });

    document.addEventListener("visibilitychange", function () {
      if (!document.hidden && state.pendingBgOrder) {
        var o = state.pendingBgOrder;
        state.pendingBgOrder = null;
        showIncomingOrderBanner(o);
        triggerOrderAlertSound(o, false);
      }
    });

    state.isKasirPage = /page-kasir\.html/i.test(window.location.pathname) || Boolean(document.getElementById("headerPenjualan"));
    state.isSettingPage = /page-setting\.html/i.test(window.location.pathname) || Boolean(document.querySelector("#tab-toko .settings-grid"));
    state.isProdukPage = /page-produk\.html/i.test(window.location.pathname);

    if (state.isKasirPage) {
      mountKasirHeaderButton();
      handleDeepLinkOrder();
    }
    if (state.isSettingPage) {
      mountSettingCard();
    }

    syncAndroidSoundConfig(state.soundCfg);
    var savedAud = getCustomAudioData();
    if (savedAud && savedAud.dataUrl) syncAndroidCustomAudio(savedAud.dataUrl);

    attachAuthAndListener(0);
  }
  window.WebPOSQrOrder = {
    openModal: openModal,
    closeModal: closeModal,
    syncPublicCatalog: syncPublicCatalog,
    buildOrderUrl: buildOrderUrl,
    markCompleted: function (orderId) { if (orderId) updateOrderStatus(orderId, "completed"); },
    testSound: function () { triggerOrderAlertSound({ customerName: "Test", tableNo: "1" }, true); }
  };
  
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
