// js/qr-order.js — Pesanan QR Real-Time + Pengaturan Suara Lengkap + Generator Poster QR
(function () {
  "use strict";
  if (window.WebPOSQrOrder) return;

  var SOUND_CFG_KEY = "webpos_qr_sound_cfg_v2";
  var CUSTOM_AUDIO_KEY = "webpos_qr_custom_audio_v1";
  var QR_CDN_URL = "https://cdn.jsdelivr.net/npm/qrcode@1.5.3/build/qrcode.min.js";
  var MAX_CUSTOM_AUDIO_BYTES = 800 * 1024; // 800 KB

  var DEFAULT_SOUND_CFG = {
    enabled: true,
    tone: "dingdong",   // dingdong | gofood | bell | alarm | voice | custom
    volume: 0.9,        // 0.2 .. 1.0
    repeat: "2",        // "1" | "2" | "3" | "loop"
    vibrate: true
  };

  function loadSoundConfig() {
    try {
      var raw = JSON.parse(localStorage.getItem(SOUND_CFG_KEY) || "null");
      if (raw && typeof raw === "object") {
        return {
          enabled: raw.enabled !== false,
          tone: ["dingdong", "gofood", "bell", "alarm", "voice", "custom"].indexOf(raw.tone) >= 0 ? raw.tone : "dingdong",
          volume: Math.min(1, Math.max(0.2, Number(raw.volume) || 0.9)),
          repeat: ["1", "2", "3", "loop"].indexOf(String(raw.repeat)) >= 0 ? String(raw.repeat) : "2",
          vibrate: raw.vibrate !== false
        };
      }
      var legacy = localStorage.getItem("webpos_qr_order_sound");
      if (legacy === "off") {
        return Object.assign({}, DEFAULT_SOUND_CFG, { enabled: false });
      }
    } catch (e) {}
    return Object.assign({}, DEFAULT_SOUND_CFG);
  }

  function saveSoundConfig(cfg) {
    try { localStorage.setItem(SOUND_CFG_KEY, JSON.stringify(cfg)); } catch (e) {}
  }

  function loadCustomAudio() {
    try {
      var raw = JSON.parse(localStorage.getItem(CUSTOM_AUDIO_KEY) || "null");
      if (raw && raw.dataUrl && /^data:audio\//i.test(raw.dataUrl)) return raw;
    } catch (e) {}
    return null;
  }

  function saveCustomAudio(name, dataUrl) {
    localStorage.setItem(CUSTOM_AUDIO_KEY, JSON.stringify({ name: String(name || "Audio Custom"), dataUrl: dataUrl }));
  }

  function clearCustomAudio() {
    try { localStorage.removeItem(CUSTOM_AUDIO_KEY); } catch (e) {}
  }

  var state = {
    orders: [],
    filter: "new",
    activeTab: "orders",
    soundCfg: loadSoundConfig(),
    customAudio: loadCustomAudio(),
    unsub: null,
    initialLoaded: false,
    knownNewIds: {},
    catalogMeta: null,
    audioCtx: null,
    audioUnlocked: false,
    pendingChimeOrder: null,
    loopTimer: null,
    qrLibLoading: null,
    mountedSetting: false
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
      box.style.cssText = "position:fixed;bottom:84px;left:50%;transform:translateX(-50%);z-index:10050;padding:10px 16px;border-radius:12px;font-size:0.84rem;font-weight:700;color:#fff;background:#0f172a;box-shadow:0 10px 25px rgba(0,0,0,0.22);max-width:92vw;text-align:center;transition:opacity 0.2s;";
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

  // ===== ENGINE SUARA NOTIFIKASI (MULTI-NADA + TTS + CUSTOM MP3 + MOBILE UNLOCK) =====
  async function unlockAudio() {
    try {
      var AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return false;
      if (!state.audioCtx) state.audioCtx = new AudioCtx();
      if (state.audioCtx.state === "suspended") {
        await state.audioCtx.resume();
      }
      if (!state.audioUnlocked && state.audioCtx.state === "running") {
        var buf = state.audioCtx.createBuffer(1, 1, 22050);
        var src = state.audioCtx.createBufferSource();
        src.buffer = buf;
        src.connect(state.audioCtx.destination);
        src.start(0);
        state.audioUnlocked = true;
      }
      return state.audioCtx.state === "running";
    } catch (e) {
      return false;
    }
  }

  function playSynthNote(ctx, freq, startOffset, duration, gainLevel, waveType) {
    var t0 = ctx.currentTime + startOffset;
    var osc = ctx.createOscillator();
    var oscHarm = ctx.createOscillator();
    var gain = ctx.createGain();
    var harmGain = ctx.createGain();

    osc.type = waveType || "triangle";
    osc.frequency.setValueAtTime(freq, t0);

    oscHarm.type = "sine";
    oscHarm.frequency.setValueAtTime(freq * 2, t0);

    var peak = Math.min(0.95, Math.max(0.08, gainLevel));
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(peak, t0 + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);

    harmGain.gain.setValueAtTime(0.0001, t0);
    harmGain.gain.exponentialRampToValueAtTime(peak * 0.25, t0 + 0.015);
    harmGain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration * 0.7);

    osc.connect(gain);
    oscHarm.connect(harmGain);
    harmGain.connect(gain);
    gain.connect(ctx.destination);

    osc.start(t0);
    oscHarm.start(t0);
    osc.stop(t0 + duration + 0.03);
    oscHarm.stop(t0 + duration + 0.03);
  }

  function playSingleSynthPattern(ctx, tone, vol) {
    var g = vol * 0.85;
    if (tone === "gofood") {
      playSynthNote(ctx, 1046.5, 0.00, 0.16, g, "triangle");
      playSynthNote(ctx, 1318.5, 0.13, 0.16, g, "triangle");
      playSynthNote(ctx, 1568.0, 0.26, 0.18, g, "triangle");
      playSynthNote(ctx, 2093.0, 0.40, 0.36, g, "sine");
      return 850;
    }
    if (tone === "bell") {
      playSynthNote(ctx, 1760.0, 0.00, 0.55, g, "sine");
      playSynthNote(ctx, 2637.0, 0.01, 0.42, g * 0.55, "sine");
      playSynthNote(ctx, 1760.0, 0.28, 0.60, g, "sine");
      return 950;
    }
    if (tone === "alarm") {
      playSynthNote(ctx, 987.8, 0.00, 0.14, g, "square");
      playSynthNote(ctx, 1318.5, 0.16, 0.14, g, "square");
      playSynthNote(ctx, 987.8, 0.32, 0.14, g, "square");
      playSynthNote(ctx, 1318.5, 0.48, 0.22, g, "square");
      return 820;
    }
    playSynthNote(ctx, 1174.66, 0.00, 0.38, g, "triangle");
    playSynthNote(ctx, 880.00, 0.26, 0.52, g, "triangle");
    return 860;
  }

  function speakOrderVoice(orderInfo, vol) {
    try {
      if (!("speechSynthesis" in window)) return false;
      window.speechSynthesis.cancel();
      var text = "Pesanan baru masuk";
      if (orderInfo && orderInfo.customerName) {
        text += " dari " + String(orderInfo.customerName).slice(0, 30);
      }
      if (orderInfo && orderInfo.tableNo) {
        text += ", meja " + String(orderInfo.tableNo).slice(0, 15);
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

  async function playCustomFileOnce(vol) {
    if (!state.customAudio || !state.customAudio.dataUrl) return false;
    try {
      var audio = new Audio(state.customAudio.dataUrl);
      audio.volume = Math.min(1, Math.max(0.2, vol));
      await audio.play();
      return true;
    } catch (e) {
      return false;
    }
  }

  async function playAlertSound(orderInfo, isTest) {
    var cfg = state.soundCfg;
    if (!isTest && !cfg.enabled) return;

    if (cfg.vibrate && navigator.vibrate) {
      try { navigator.vibrate([180, 90, 220]); } catch (e) {}
    }

    var vol = cfg.volume || 0.9;
    var tone = cfg.tone || "dingdong";
    var times = isTest ? 1 : (cfg.repeat === "loop" ? 1 : Math.max(1, parseInt(cfg.repeat, 10) || 1));

    if (tone === "custom") {
      var playedCustom = await playCustomFileOnce(vol);
      if (playedCustom) {
        if (times > 1) {
          for (var c = 1; c < times; c++) {
            (function (idx) {
              setTimeout(function () { playCustomFileOnce(vol); }, idx * 1400);
            })(c);
          }
        }
        return;
      }
      tone = "dingdong";
    }

    var ok = await unlockAudio();
    var ctx = state.audioCtx;

    if (tone === "voice") {
      if (ok && ctx) playSingleSynthPattern(ctx, "dingdong", vol * 0.75);
      var spoke = speakOrderVoice(orderInfo || { customerName: "Pelanggan", tableNo: "1" }, vol);
      if (!spoke && ok && ctx) {
        playSingleSynthPattern(ctx, "dingdong", vol);
      }
      return;
    }

    if (!ok || !ctx) {
      if (isTest) {
        notify("Browser belum mengizinkan suara. Pastikan HP tidak mode senyap lalu ketuk Tes Bunyi lagi.", "warning");
      }
      return;
    }

    var patternMs = playSingleSynthPattern(ctx, tone, vol);
    for (var i = 1; i < times; i++) {
      (function (idx) {
        setTimeout(function () {
          if (state.audioCtx && state.audioCtx.state === "running") {
            playSingleSynthPattern(state.audioCtx, tone, vol);
          }
        }, idx * (patternMs + 180));
      })(i);
    }
  }

  function syncLoopReminder() {
    if (state.loopTimer) {
      clearInterval(state.loopTimer);
      state.loopTimer = null;
    }
    var cfg = state.soundCfg;
    if (!cfg.enabled || cfg.repeat !== "loop") return;
    var hasNew = state.orders.some(function (o) { return o.status === "new"; });
    if (!hasNew) return;

    state.loopTimer = setInterval(function () {
      var newest = state.orders.find(function (o) { return o.status === "new"; });
      if (!newest || !state.soundCfg.enabled || state.soundCfg.repeat !== "loop") {
        clearInterval(state.loopTimer);
        state.loopTimer = null;
        return;
      }
      if (!document.hidden) {
        playAlertSound(newest, false);
      }
    }, 8000);
  }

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

      ".wpos-qr-backdrop{position:fixed;inset:0;z-index:9990;background:rgba(15,23,42,0.58);backdrop-filter:blur(4px);display:none;align-items:center;justify-content:center;padding:12px;}",
      ".wpos-qr-backdrop.active{display:flex;}",
      ".wpos-qr-modal{width:100%;max-width:560px;max-height:92dvh;background:var(--bg-card,var(--bg-surface,#fff));color:var(--text-primary,var(--text-main,#0f172a));border-radius:18px;box-shadow:0 20px 50px rgba(0,0,0,0.28);border:1px solid var(--border-color,var(--border,#e2e8f0));display:flex;flex-direction:column;overflow:hidden;}",
      ".wpos-qr-header{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:14px 16px;border-bottom:1px solid var(--border-color,var(--border,#e2e8f0));flex-shrink:0;}",
      ".wpos-qr-title{margin:0;font-size:1rem;font-weight:800;display:flex;align-items:center;gap:8px;min-width:0;}",
      ".wpos-qr-tabs{display:flex;gap:4px;padding:8px 12px 0;border-bottom:1px solid var(--border-color,var(--border,#e2e8f0));flex-shrink:0;overflow-x:auto;}",
      ".wpos-qr-tab{flex:1;padding:9px 8px;border:none;background:transparent;color:var(--text-muted,#64748b);font-weight:700;font-size:0.8rem;cursor:pointer;border-bottom:2px solid transparent;display:inline-flex;align-items:center;justify-content:center;gap:5px;white-space:nowrap;}",
      ".wpos-qr-tab.active{color:var(--primary,#4f46e5);border-bottom-color:var(--primary,#4f46e5);}",
      ".wpos-qr-body{padding:14px 16px;overflow-y:auto;-webkit-overflow-scrolling:touch;flex:1;min-height:0;}",

      ".wpos-qr-filters{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:12px;}",
      ".wpos-qr-fbtn{padding:6px 11px;border-radius:999px;border:1px solid var(--border-color,var(--border,#e2e8f0));background:transparent;color:var(--text-secondary,var(--text-muted,#475569));font-size:0.75rem;font-weight:700;cursor:pointer;}",
      ".wpos-qr-fbtn.active{background:var(--primary,#4f46e5);color:#fff;border-color:var(--primary,#4f46e5);}",

      ".wpos-qr-card{border:1px solid var(--border-color,var(--border,#e2e8f0));border-radius:14px;padding:12px;margin-bottom:10px;background:var(--bg-subtle,rgba(148,163,184,0.06));}",
      ".wpos-qr-card.is-new{border-left:4px solid #ef4444;}",
      ".wpos-qr-card.is-processing{border-left:4px solid #f59e0b;}",
      ".wpos-qr-card.is-completed{border-left:4px solid #10b981;opacity:0.85;}",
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

      ".wpos-qr-sound-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;}",
      ".wpos-qr-tone-card{padding:10px;border-radius:12px;border:1px solid var(--border-color,var(--border,#e2e8f0));background:var(--bg-subtle,rgba(148,163,184,0.06));cursor:pointer;text-align:left;transition:border-color 0.15s,background 0.15s;}",
      ".wpos-qr-tone-card.active{border-color:var(--primary,#4f46e5);background:rgba(79,70,229,0.1);}",
      ".wpos-qr-tone-title{font-size:0.8rem;font-weight:800;color:var(--text-primary,#0f172a);}",
      ".wpos-qr-tone-sub{font-size:0.7rem;color:var(--text-muted,#64748b);margin-top:2px;}",
      ".wpos-qr-row-box{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 12px;border-radius:12px;border:1px solid var(--border-color,var(--border,#e2e8f0));background:var(--bg-subtle,rgba(148,163,184,0.06));}"
    ].join("\n");
    var style = document.createElement("style");
    style.id = "wposQrOrderStyles";
    style.textContent = css;
    document.head.appendChild(style);
  }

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

    var filtersHtml =
      '<div class="wpos-qr-filters">' +
        '<button type="button" class="wpos-qr-fbtn' + (state.filter === "new" ? " active" : "") + '" data-qr-filter="new">Baru (' + counts.new + ')</button>' +
        '<button type="button" class="wpos-qr-fbtn' + (state.filter === "processing" ? " active" : "") + '" data-qr-filter="processing">Diproses (' + counts.processing + ')</button>' +
        '<button type="button" class="wpos-qr-fbtn' + (state.filter === "completed" ? " active" : "") + '" data-qr-filter="completed">Selesai (' + counts.completed + ')</button>' +
        '<button type="button" class="wpos-qr-fbtn' + (state.filter === "all" ? " active" : "") + '" data-qr-filter="all">Semua (' + counts.all + ')</button>' +
      '</div>';

    if (!filtered.length) {
      return filtersHtml +
        '<div style="text-align:center;padding:28px 14px;color:var(--text-muted,#64748b);border:1px dashed var(--border-color,var(--border,#cbd5e1));border-radius:14px;">' +
          '<i class="fas fa-bell-slash" style="font-size:1.7rem;opacity:0.45;display:block;margin-bottom:8px;"></i>' +
          '<div style="font-weight:700;font-size:0.88rem;">Belum ada pesanan di tab ini</div>' +
          '<div style="font-size:0.76rem;margin-top:4px;">Bagikan QR Menu toko agar pelanggan bisa pesan langsung dari HP mereka.</div>' +
        '</div>';
    }

    var isKasirPage = typeof window.wposLoadQrOrderToCart === "function";

    var cardsHtml = filtered.map(function (o) {
      var st = o.status || "new";
      var stLabel = st === "new" ? "BARU" : (st === "processing" ? "DIPROSES" : (st === "completed" ? "SELESAI" : "DIBATALKAN"));
      var typeLabel = o.orderType === "takeaway" ? "Bungkus" : (o.orderType === "delivery" ? "Delivery" : "Dine-In");
      var items = Array.isArray(o.items) ? o.items : [];

      var itemsRows = items.map(function (it) {
        return '<div class="wpos-qr-item-row">' +
          '<span><strong>' + (Number(it.quantity) || 1) + 'x</strong> ' + escHtml(it.name || "Produk") + '</span>' +
          '<span style="white-space:nowrap;font-weight:700;">' + escHtml(formatRp(it.subtotal || ((Number(it.price) || 0) * (Number(it.quantity) || 1)))) + '</span>' +
        '</div>';
      }).join("");

      var actionsHtml = "";
      if (isKasirPage && st !== "completed" && st !== "cancelled") {
        actionsHtml += '<button type="button" class="wpos-qr-actbtn primary" data-qr-act="load" data-oid="' + escHtml(o.id) + '"><i class="fas fa-cart-plus"></i> Muat ke Kasir</button>';
      }
      if (st === "new") {
        actionsHtml += '<button type="button" class="wpos-qr-actbtn" data-qr-act="process" data-oid="' + escHtml(o.id) + '"><i class="fas fa-fire"></i> Proses</button>';
      }
      if (st !== "completed") {
        actionsHtml += '<button type="button" class="wpos-qr-actbtn success" data-qr-act="complete" data-oid="' + escHtml(o.id) + '"><i class="fas fa-check"></i> Selesai</button>';
      }
      actionsHtml += '<button type="button" class="wpos-qr-actbtn danger" data-qr-act="delete" data-oid="' + escHtml(o.id) + '"><i class="fas fa-trash"></i></button>';

      return (
        '<div class="wpos-qr-card is-' + escHtml(st) + '">' +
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
          '<div class="wpos-qr-actions">' + actionsHtml + '</div>' +
        '</div>'
      );
    }).join("");

    return filtersHtml + cardsHtml;
  }

  function buildSoundSettingHtml() {
    var cfg = state.soundCfg;
    var volPct = Math.round((cfg.volume || 0.9) * 100);
    var tones = [
      { id: "dingdong", title: "Ting-Tong Kasir", sub: "Bel toko jernih & klasik" },
      { id: "gofood", title: "Order Masuk (4 Nada)", sub: "Ceria & cepat seperti ojol" },
      { id: "bell", title: "Lonceng Resto", sub: "Nyaring untuk F&B ramai" },
      { id: "alarm", title: "Alarm Perhatian", sub: "Tegas, anti terlewat" },
      { id: "voice", title: "Suara Bicara (ID)", sub: "Sebut nama & meja pembeli" },
      { id: "custom", title: "MP3 / Nada Sendiri", sub: state.customAudio ? ("File: " + state.customAudio.name.slice(0, 18)) : "Upload audio dari HP/PC" }
    ];

    var toneCards = tones.map(function (t) {
      var active = cfg.tone === t.id ? " active" : "";
      return (
        '<button type="button" class="wpos-qr-tone-card' + active + '" data-qr-tone="' + t.id + '">' +
          '<div class="wpos-qr-tone-title">' + escHtml(t.title) + '</div>' +
          '<div class="wpos-qr-tone-sub">' + escHtml(t.sub) + '</div>' +
        '</button>'
      );
    }).join("");

    var customUploadHtml = cfg.tone === "custom"
      ? '<div style="padding:10px 12px;border-radius:12px;border:1px dashed var(--primary,#4f46e5);background:rgba(79,70,229,0.05);">' +
          '<div style="font-size:0.78rem;font-weight:700;margin-bottom:6px;">Pilih File Audio (MP3 / WAV / OGG, maks 800 KB)</div>' +
          '<div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">' +
            '<label class="wpos-qr-actbtn primary" style="position:relative;overflow:hidden;margin:0;">' +
              '<i class="fas fa-upload"></i> Pilih File Audio' +
              '<input type="file" id="wposQrCustomAudioInput" accept="audio/*" style="position:absolute;inset:0;opacity:0;cursor:pointer;">' +
            '</label>' +
            (state.customAudio
              ? '<button type="button" class="wpos-qr-actbtn danger" data-qr-clear-audio="1"><i class="fas fa-trash"></i> Hapus Audio</button>'
              : '') +
          '</div>' +
          (state.customAudio
            ? '<div style="font-size:0.72rem;color:#059669;margin-top:6px;"><i class="fas fa-music"></i> Terpasang: ' + escHtml(state.customAudio.name) + '</div>'
            : '<div style="font-size:0.72rem;color:var(--text-muted,#64748b);margin-top:6px;">Belum ada file audio. Jika kosong, otomatis memakai Ting-Tong Kasir.</div>') +
        '</div>'
      : '';

    return (
      '<div class="wpos-qr-setup-box">' +
        '<div class="wpos-qr-row-box">' +
          '<div>' +
            '<div style="font-weight:800;font-size:0.86rem;">Bunyi Notifikasi Pesanan Masuk</div>' +
            '<div style="font-size:0.73rem;color:var(--text-muted,#64748b);">Berbunyi otomatis saat ada order QR baru</div>' +
          '</div>' +
          '<button type="button" class="wpos-qr-actbtn ' + (cfg.enabled ? 'success' : '') + '" data-qr-sound-enable="1">' +
            (cfg.enabled ? '<i class="fas fa-volume-up"></i> AKTIF' : '<i class="fas fa-volume-mute"></i> MATI') +
          '</button>' +
        '</div>' +

        '<div>' +
          '<div style="font-size:0.78rem;font-weight:800;margin-bottom:6px;">Pilih Jenis Nada (ketuk untuk langsung coba)</div>' +
          '<div class="wpos-qr-sound-grid">' + toneCards + '</div>' +
        '</div>' +

        customUploadHtml +

        '<div class="wpos-qr-row-box" style="flex-direction:column;align-items:stretch;gap:8px;">' +
          '<div style="display:flex;justify-content:space-between;font-size:0.78rem;font-weight:800;">' +
            '<span>Volume Suara</span>' +
            '<span id="wposQrVolLabel">' + volPct + '%</span>' +
          '</div>' +
          '<input type="range" id="wposQrVolRange" min="20" max="100" step="5" value="' + volPct + '" style="width:100%;accent-color:var(--primary,#4f46e5);">' +
        '</div>' +

        '<div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;">' +
          '<div>' +
            '<label style="display:block;font-size:0.75rem;font-weight:800;margin-bottom:4px;">Ulangi Bunyi</label>' +
            '<select id="wposQrRepeatSelect" style="width:100%;padding:8px 10px;border-radius:10px;border:1px solid var(--border-color,var(--border,#cbd5e1));background:var(--bg-card,#fff);color:var(--text-primary,#0f172a);font-size:0.8rem;font-weight:700;">' +
              '<option value="1"' + (cfg.repeat === "1" ? " selected" : "") + '>1x Bunyi</option>' +
              '<option value="2"' + (cfg.repeat === "2" ? " selected" : "") + '>2x Bunyi (Disarankan)</option>' +
              '<option value="3"' + (cfg.repeat === "3" ? " selected" : "") + '>3x Bunyi</option>' +
              '<option value="loop"' + (cfg.repeat === "loop" ? " selected" : "") + '>Berulang tiap 8 dtk (sampai dibuka)</option>' +
            '</select>' +
          '</div>' +
          '<div>' +
            '<label style="display:block;font-size:0.75rem;font-weight:800;margin-bottom:4px;">Getar di HP</label>' +
            '<button type="button" class="wpos-qr-actbtn ' + (cfg.vibrate ? 'primary' : '') + '" data-qr-vibrate-toggle="1" style="width:100%;justify-content:center;height:36px;">' +
              (cfg.vibrate ? '<i class="fas fa-mobile-alt"></i> Getar AKTIF' : '<i class="fas fa-ban"></i> Getar MATI') +
            '</button>' +
          '</div>' +
        '</div>' +

        '<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">' +
          '<button type="button" class="wpos-qr-actbtn primary" data-qr-test-sound="1" style="flex:1;justify-content:center;padding:10px 14px;font-size:0.84rem;">' +
            '<i class="fas fa-play-circle"></i> Tes Bunyi Sekarang' +
          '</button>' +
        '</div>' +

        '<div style="font-size:0.72rem;color:var(--text-muted,#64748b);line-height:1.45;padding:8px 10px;border-radius:10px;background:rgba(245,158,11,0.08);">' +
          '<i class="fas fa-info-circle" style="color:#d97706;"></i> <strong>Tips di HP:</strong> Pastikan volume media HP naik (tidak mode senyap) dan tekan <strong>Tes Bunyi Sekarang</strong> sekali setelah membuka halaman Kasir agar izin suara HP langsung aktif.' +
        '</div>' +
      '</div>'
    );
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
              (meta ? (enabled ? '<span style="color:#059669;">AKTIF</span>' : '<span style="color:#dc2626;">NONAKTIF</span>') : '<span style="color:#d97706;">BELUM DISINKRON</span>') +
            '</div>' +
            '<div style="font-size:0.74rem;color:var(--text-muted,#64748b);margin-top:2px;">' +
              prodCount + ' produk tayang • Update: ' + escHtml(updatedLabel) +
            '</div>' +
          '</div>' +
          '<div style="display:flex;gap:6px;flex-wrap:wrap;">' +
            '<button type="button" class="wpos-qr-actbtn primary" data-qr-sync="' + p + '"><i class="fas fa-sync-alt"></i> Sinkronkan Produk</button>' +
            (meta ? '<button type="button" class="wpos-qr-actbtn" data-qr-toggle="' + p + '">' + (enabled ? '<i class="fas fa-pause"></i> Nonaktifkan' : '<i class="fas fa-play"></i> Aktifkan') + '</button>' : '') +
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

  async function loadCatalogMeta() {
    if (!window.db) return;
    try {
      var snap = await getPublicCatalogRef().get();
      state.catalogMeta = snap.exists ? snap.data() : null;
    } catch (e) {
      console.warn("Load public_catalog meta:", e);
    }
  }

  async function syncPublicCatalog() {
    if (!window.db) {
      notify("Database belum siap", "error");
      return;
    }
    notify("Menyinkronkan daftar produk ke Menu QR...", "info");
    try {
      var results = await Promise.all([
        window.db.collection("products").get(),
        window.db.collection("categories").get(),
        window.db.collection("settings").doc("store").get().catch(function () { return { exists: false }; })
      ]);

      var prodSnap = results[0];
      var catSnap = results[1];
      var setDoc = results[2];
      var storeSet = (setDoc && setDoc.exists) ? (setDoc.data() || {}) : {};

      var catMap = {};
      var categories = [];
      catSnap.forEach(function (doc) {
        var d = doc.data() || {};
        var name = String(d.name || "").trim();
        if (!name) return;
        catMap[doc.id] = name;
        categories.push({ id: doc.id, name: name });
      });
      categories.sort(function (a, b) { return a.name.localeCompare(b.name); });

      var rawProducts = [];
      prodSnap.forEach(function (doc) {
        var d = doc.data() || {};
        if (d.isActive === false || d.hidden === true) return;
        var name = String(d.name || "").trim();
        if (!name) return;
        var isUnlimited = d.isUnlimited === true;
        var stock = Number(d.stock) || 0;
        var img = String(d.imageUrl || d.image || "").trim();
        var cleanImg = "";
        if (/^https?:\/\//i.test(img) || /^\.\/[a-zA-Z0-9._\-\/]+$/.test(img)) {
          cleanImg = img;
        } else if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.test(img) && img.length <= 35000) {
          cleanImg = img;
        }

        rawProducts.push({
          id: doc.id,
          name: name.slice(0, 80),
          categoryId: String(d.categoryId || ""),
          categoryName: catMap[d.categoryId] || "",
          price: Math.max(0, Math.round(Number(d.sellingPrice || d.price || 0))),
          image: cleanImg,
          available: isUnlimited || stock > 0
        });
      });

      rawProducts.sort(function (a, b) { return a.name.localeCompare(b.name); });

      var estimatedBytes = 0;
      var safeProducts = rawProducts.map(function (item) {
        var rowLen = JSON.stringify(item).length;
        if (estimatedBytes + rowLen > 720000 && item.image && item.image.indexOf("data:image/") === 0) {
          item = Object.assign({}, item, { image: "" });
          rowLen = JSON.stringify(item).length;
        }
        estimatedBytes += rowLen;
        return item;
      });

      var payload = {
        storeId: getCatalogStoreId(),
        storeName: String(storeSet.name || getActiveStoreName()).trim().slice(0, 80),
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
      refreshViews();
      notify("Berhasil! " + safeProducts.length + " produk tayang di Menu QR.", "success");
    } catch (err) {
      console.error("Gagal sinkron Menu QR:", err);
      notify("Gagal sinkron produk ke Menu QR. Pastikan Rules public_catalog sudah dipasang.", "error");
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

  async function updateOrderStatus(orderId, nextStatus) {
    if (!window.db || !orderId) return;
    try {
      await window.db.collection("online_orders").doc(orderId).update({
        status: nextStatus,
        updatedAtMs: Date.now()
      });
      if (nextStatus === "completed") notify("Pesanan ditandai selesai", "success");
      else if (nextStatus === "processing") notify("Pesanan masuk status diproses", "info");
    } catch (err) {
      console.error("Update order status gagal:", err);
      notify("Gagal mengubah status pesanan", "error");
    }
  }

  async function deleteOrder(orderId) {
    var runDelete = async function () {
      try {
        await window.db.collection("online_orders").doc(orderId).delete();
        notify("Pesanan dihapus", "info");
      } catch (err) {
        notify("Gagal menghapus pesanan", "error");
      }
    };
    if (typeof window.showCustomConfirm === "function") {
      window.showCustomConfirm("Hapus pesanan QR ini dari daftar?", runDelete);
    } else {
      runDelete();
    }
  }

  function loadOrderIntoKasir(orderId) {
    var order = state.orders.find(function (o) { return o.id === orderId; });
    if (!order) return;
    if (typeof window.wposLoadQrOrderToCart !== "function") {
      notify("Buka halaman Kasir untuk memuat pesanan ke keranjang", "warning");
      return;
    }
    window.wposLoadQrOrderToCart(order, function () {
      if (order.status === "new") {
        updateOrderStatus(order.id, "processing");
      }
      closeModal();
    });
  }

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
    var soundBtn = document.getElementById("wposQrSoundToggle");
    if (soundBtn) {
      soundBtn.innerHTML = '<i class="fas ' + (state.soundCfg.enabled ? "fa-volume-up" : "fa-volume-mute") + '"></i>';
    }
  }

  function bindSoundTabControls() {
    var volRange = document.getElementById("wposQrVolRange");
    var volLbl = document.getElementById("wposQrVolLabel");
    if (volRange) {
      volRange.addEventListener("input", function () {
        var v = Math.min(100, Math.max(20, parseInt(volRange.value, 10) || 90));
        if (volLbl) volLbl.textContent = v + "%";
        state.soundCfg.volume = v / 100;
        saveSoundConfig(state.soundCfg);
      });
      volRange.addEventListener("change", function () {
        playAlertSound(null, true);
      });
    }

    var repSel = document.getElementById("wposQrRepeatSelect");
    if (repSel) {
      repSel.addEventListener("change", function () {
        state.soundCfg.repeat = repSel.value;
        saveSoundConfig(state.soundCfg);
        syncLoopReminder();
        notify("Pengulangan bunyi disimpan", "success");
      });
    }

    var fileInp = document.getElementById("wposQrCustomAudioInput");
    if (fileInp) {
      fileInp.addEventListener("change", function () {
        var file = fileInp.files && fileInp.files[0];
        if (!file) return;
        if (!/^audio\//i.test(file.type)) {
          notify("Pilih file audio (MP3, WAV, atau OGG)", "warning");
          return;
        }
        if (file.size > MAX_CUSTOM_AUDIO_BYTES) {
          notify("Ukuran audio terlalu besar (maks 800 KB / nada pendek 2-10 detik)", "warning");
          return;
        }
        var reader = new FileReader();
        reader.onload = function () {
          try {
            var dataUrl = String(reader.result || "");
            saveCustomAudio(file.name, dataUrl);
            state.customAudio = { name: file.name, dataUrl: dataUrl };
            refreshModalBody();
            playAlertSound(null, true);
            notify("Audio notifikasi berhasil dipasang!", "success");
          } catch (e) {
            notify("Memori browser penuh untuk file ini, coba file lebih kecil (< 400 KB)", "error");
          }
        };
        reader.readAsDataURL(file);
      });
    }
  }

  function refreshModalBody() {
    var body = document.getElementById("wposQrModalBody");
    if (!body) return;
    if (state.activeTab === "orders") {
      body.innerHTML = buildOrderListHtml();
    } else if (state.activeTab === "sound") {
      body.innerHTML = buildSoundSettingHtml();
      bindSoundTabControls();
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
    syncLoopReminder();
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
            '<button type="button" class="wpos-qr-actbtn" id="wposQrSoundToggle" title="Aktif/Matikan Suara">' +
              '<i class="fas ' + (state.soundCfg.enabled ? "fa-volume-up" : "fa-volume-mute") + '"></i>' +
            '</button>' +
            '<button type="button" class="wpos-qr-actbtn" id="wposQrModalClose" aria-label="Tutup"><i class="fas fa-times"></i></button>' +
          '</div>' +
        '</div>' +
        '<div class="wpos-qr-tabs">' +
          '<button type="button" class="wpos-qr-tab active" data-qr-tab="orders"><i class="fas fa-bell"></i> Pesanan</button>' +
          '<button type="button" class="wpos-qr-tab" data-qr-tab="setup"><i class="fas fa-qrcode"></i> Menu &amp; QR</button>' +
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
        state.soundCfg.enabled = !state.soundCfg.enabled;
        saveSoundConfig(state.soundCfg);
        updateHeaderBadge();
        syncLoopReminder();
        if (state.soundCfg.enabled) playAlertSound(null, true);
        if (state.activeTab === "sound") refreshModalBody();
        notify(state.soundCfg.enabled ? "Suara notifikasi pesanan aktif" : "Suara notifikasi dimatikan", "info");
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
    var fbtn = e.target.closest("[data-qr-filter]");
    if (fbtn) {
      state.filter = fbtn.getAttribute("data-qr-filter") || "new";
      refreshModalBody();
      return;
    }

    var actBtn = e.target.closest("[data-qr-act][data-oid]");
    if (actBtn) {
      var act = actBtn.getAttribute("data-qr-act");
      var oid = actBtn.getAttribute("data-oid");
      if (act === "load") loadOrderIntoKasir(oid);
      else if (act === "process") updateOrderStatus(oid, "processing");
      else if (act === "complete") updateOrderStatus(oid, "completed");
      else if (act === "delete") deleteOrder(oid);
      return;
    }

    var toneBtn = e.target.closest("[data-qr-tone]");
    if (toneBtn) {
      state.soundCfg.tone = toneBtn.getAttribute("data-qr-tone") || "dingdong";
      state.soundCfg.enabled = true;
      saveSoundConfig(state.soundCfg);
      updateHeaderBadge();
      refreshModalBody();
      playAlertSound(null, true);
      return;
    }

    if (e.target.closest("[data-qr-sound-enable]")) {
      state.soundCfg.enabled = !state.soundCfg.enabled;
      saveSoundConfig(state.soundCfg);
      updateHeaderBadge();
      syncLoopReminder();
      refreshModalBody();
      if (state.soundCfg.enabled) playAlertSound(null, true);
      return;
    }

    if (e.target.closest("[data-qr-vibrate-toggle]")) {
      state.soundCfg.vibrate = !state.soundCfg.vibrate;
      saveSoundConfig(state.soundCfg);
      refreshModalBody();
      if (state.soundCfg.vibrate && navigator.vibrate) {
        try { navigator.vibrate(150); } catch (err) {}
      }
      return;
    }

    if (e.target.closest("[data-qr-test-sound]")) {
      playAlertSound({ customerName: "Budi", tableNo: "3" }, true);
      return;
    }

    if (e.target.closest("[data-qr-clear-audio]")) {
      clearCustomAudio();
      state.customAudio = null;
      refreshModalBody();
      notify("Audio custom dihapus", "info");
      return;
    }

    var syncBtn = e.target.closest("[data-qr-sync]");
    if (syncBtn) {
      syncPublicCatalog();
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
    if (initialTab) state.activeTab = initialTab;
    var modal = document.getElementById("wposQrModalBackdrop");
    if (!modal) return;
    modal.querySelectorAll("[data-qr-tab]").forEach(function (b) {
      b.classList.toggle("active", b.getAttribute("data-qr-tab") === state.activeTab);
    });
    modal.classList.add("active");
    loadCatalogMeta().then(refreshModalBody);
    refreshModalBody();
  }

  function closeModal() {
    var modal = document.getElementById("wposQrModalBackdrop");
    if (modal) modal.classList.remove("active");
  }

  function mountKasirHeaderButton() {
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
      openModal("orders");
    });

    actions.insertBefore(btn, actions.firstChild);
    updateHeaderBadge();
  }

  function mountSettingCard() {
    if (state.mountedSetting) return;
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

          state.orders = list;
          state.initialLoaded = true;
          refreshViews();

          if (incomingNew.length > 0) {
            var first = incomingNew[0];
            var who = (first.customerName || "Pelanggan") + (first.tableNo ? (" (Meja " + first.tableNo + ")") : "");
            notify("Pesanan QR baru dari " + who + "!", "success");

            if (document.hidden) {
              state.pendingChimeOrder = first;
            } else {
              playAlertSound(first, false);
            }
          }
        }, function (err) {
          console.warn("Listener online_orders belum aktif / menunggu rules:", err && err.message);
        });
    } catch (e) {
      console.warn("Gagal pasang listener online_orders:", e);
    }
  }

  function boot() {
    injectStyles();

    var onGesture = function () {
      if (!state.audioUnlocked || (state.audioCtx && state.audioCtx.state === "suspended")) {
        unlockAudio();
      }
    };
    document.addEventListener("click", onGesture, true);
    document.addEventListener("touchstart", onGesture, true);
    document.addEventListener("keydown", onGesture, true);

    document.addEventListener("visibilitychange", function () {
      if (!document.hidden && state.pendingChimeOrder) {
        var pending = state.pendingChimeOrder;
        state.pendingChimeOrder = null;
        playAlertSound(pending, false);
      }
    });

    var isKasir = /page-kasir\.html/i.test(window.location.pathname) || Boolean(document.getElementById("headerPenjualan"));
    var isSetting = /page-setting\.html/i.test(window.location.pathname) || Boolean(document.querySelector("#tab-toko .settings-grid"));

    if (isKasir) mountKasirHeaderButton();
    if (isSetting) mountSettingCard();

    if (window.auth && typeof window.auth.onAuthStateChanged === "function") {
      window.auth.onAuthStateChanged(function (user) {
        if (!user) return;
        if (isKasir) startOrderListener();
        if (isSetting) loadCatalogMeta().then(refreshSettingCard);
      });
    } else if (window.db) {
      if (isKasir) startOrderListener();
      if (isSetting) loadCatalogMeta().then(refreshSettingCard);
    }
  }

  window.WebPOSQrOrder = {
    openModal: openModal,
    closeModal: closeModal,
    syncPublicCatalog: syncPublicCatalog,
    buildOrderUrl: buildOrderUrl,
    testSound: function () { return playAlertSound({ customerName: "Pelanggan", tableNo: "1" }, true); }
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
