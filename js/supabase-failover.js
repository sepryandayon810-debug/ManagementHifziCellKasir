// js/supabase-failover.js — Hot Mirror & Failover Database Cadangan (Supabase)
(function() {
  'use strict';
  if (window.WebPOSSupabase) return;

  var CONFIG_KEY = 'webpos_supabase_config';
  var QUEUE_KEY = 'webpos_supabase_pending_queue';

  function cleanUrl(url) {
    return String(url || '').trim().replace(/\/rest\/v1\/?$/i, '').replace(/\/+$/, '');
  }

  function isPrivilegedRole() {
    try {
      var r = String(window.currentUserRole || localStorage.getItem('webpos_user_role') || '').toLowerCase();
      return r === 'owner' || r === 'developer';
    } catch (e) {
      return false;
    }
  }

  function isTenantActive() {
    return !!(window.WebPOSTenant && typeof window.WebPOSTenant.isTenantMode === 'function' && window.WebPOSTenant.isTenantMode());
  }

  function getConfig() {
    try {
      if (isTenantActive()) return null;
      if (!isPrivilegedRole()) return null;
      var raw = localStorage.getItem(CONFIG_KEY);
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      if (!parsed || !parsed.url || !parsed.key || !parsed.secret) return null;
      return {
        url: cleanUrl(parsed.url),
        key: String(parsed.key).trim(),
        secret: String(parsed.secret).trim(),
        enabled: parsed.enabled !== false
      };
    } catch (e) {
      return null;
    }
  }

  function saveConfigLocal(cfg) {
    try {
      var clean = {
        url: cleanUrl(cfg.url),
        key: String(cfg.key || '').trim(),
        secret: String(cfg.secret || '').trim(),
        enabled: cfg.enabled !== false,
        updatedAt: Date.now()
      };
      localStorage.setItem(CONFIG_KEY, JSON.stringify(clean));
      return clean;
    } catch (e) {
      return null;
    }
  }

  function buildHeaders(cfg) {
    var headers = {
      'Content-Type': 'application/json',
      'apikey': cfg.key
    };
    if (/^eyJ/i.test(cfg.key)) {
      headers['Authorization'] = 'Bearer ' + cfg.key;
    }
    return headers;
  }

  async function callRpc(fnName, body, overrideCfg) {
    var cfg = overrideCfg || getConfig();
    if (!cfg || !cfg.url || !cfg.key || !cfg.secret) {
      throw new Error('Konfigurasi Supabase belum lengkap');
    }
    var res = await fetch(cfg.url + '/rest/v1/rpc/' + fnName, {
      method: 'POST',
      headers: buildHeaders(cfg),
      body: JSON.stringify(body || {})
    });
    if (!res.ok) {
      var errTxt = '';
      try { errTxt = await res.text(); } catch (e) {}
      throw new Error('Supabase RPC ' + fnName + ' (' + res.status + '): ' + (errTxt || res.statusText));
    }
    var text = await res.text();
    return text ? JSON.parse(text) : null;
  }

  function serializeVal(val, depth) {
    if ((depth || 0) > 8) return null;
    if (val === null || val === undefined) return null;
    if (typeof val === 'string' || typeof val === 'number' || typeof val === 'boolean') return val;
    if (val instanceof Date) return val.getTime();
    if (typeof val.toMillis === 'function') return val.toMillis();
    if (typeof val === 'object') {
      if (val._methodName === 'serverTimestamp') return Date.now();
      if (val._methodName === 'deleteField') return undefined;
      if (val._methodName === 'increment') return Number(val.operand || 0);
      if (Array.isArray(val)) {
        return val.map(function(item) { return serializeVal(item, (depth || 0) + 1); });
      }
      var out = {};
      Object.keys(val).forEach(function(k) {
        if (k.charAt(0) === '_') return;
        var sv = serializeVal(val[k], (depth || 0) + 1);
        if (sv !== undefined) out[k] = sv;
      });
      return out;
    }
    return undefined;
  }

  function getQueue() {
    try {
      var raw = localStorage.getItem(QUEUE_KEY);
      var arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch (e) {
      return [];
    }
  }

  function setQueue(arr) {
    try { localStorage.setItem(QUEUE_KEY, JSON.stringify(arr || [])); } catch (e) {}
  }

  function getRefPath(ref) {
    try {
      if (ref && typeof ref.path === 'string' && ref.path) return ref.path;
      var segs = ref && ref._delegate && ref._delegate._query && ref._delegate._query.path && ref._delegate._query.path.segments;
      if (segs && segs.length) return segs.join('/');
    } catch (e) {}
    return '';
  }

  function isConfigured() {
    var cfg = getConfig();
    return !!(cfg && cfg.enabled && cfg.url && cfg.key && cfg.secret);
  }

  async function mirrorUpsert(col, docId, payload, docRef) {
    if (!isConfigured() || !col || !docId) return;
    if (col === 'settings' && docId === 'supabase') return;
    var cfg = getConfig();
    var cleanData = serializeVal(payload, 0) || {};
    if (docRef && typeof docRef.get === 'function') {
      try {
        var cachedSnap = await docRef.get({ source: 'cache' });
        if (cachedSnap && cachedSnap.exists && cachedSnap.data()) {
          cleanData = serializeVal(cachedSnap.data(), 0) || cleanData;
        }
      } catch (e) {}
    }
    await callRpc('webpos_upsert_doc', {
      p_secret: cfg.secret,
      p_collection: String(col),
      p_doc_id: String(docId),
      p_data: cleanData
    }, cfg);
  }

  async function mirrorDelete(col, docId) {
    if (!isConfigured() || !col || !docId) return;
    var cfg = getConfig();
    await callRpc('webpos_delete_doc', {
      p_secret: cfg.secret,
      p_collection: String(col),
      p_doc_id: String(docId)
    }, cfg);
  }

  async function pushFailoverWrite(action, col, docId, payload) {
    var cfg = getConfig();
    var cleanData = serializeVal(payload, 0) || {};
    var localId = 'q_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8);
    var q = getQueue();
    q.push({
      localId: localId,
      action: action,
      col: col,
      docId: docId || '',
      payload: cleanData,
      createdAt: Date.now()
    });
    setQueue(q);

    if (cfg && cfg.enabled && cfg.url && cfg.key && cfg.secret) {
      try {
        await callRpc('webpos_queue_push', {
          p_secret: cfg.secret,
          p_local_id: localId,
          p_collection: String(col),
          p_doc_id: String(docId || ''),
          p_action: String(action || 'set'),
          p_payload: cleanData
        }, cfg);
        if (docId && action !== 'delete') {
          await callRpc('webpos_upsert_doc', {
            p_secret: cfg.secret,
            p_collection: String(col),
            p_doc_id: String(docId),
            p_data: cleanData
          }, cfg);
        }
      } catch (e) {}
    }
  }

  function makeSnapDoc(id, data) {
    return {
      id: id,
      exists: true,
      data: function() { return Object.assign({}, data); }
    };
  }

  function getNestedVal(obj, fieldPath) {
    if (!obj || !fieldPath) return undefined;
    var parts = String(fieldPath).split('.');
    var cur = obj;
    for (var i = 0; i < parts.length; i++) {
      if (cur == null || typeof cur !== 'object') return undefined;
      cur = cur[parts[i]];
    }
    return cur;
  }

  function matchesFilter(data, f) {
    var actual = getNestedVal(data, f.field);
    var target = f.val;
    switch (f.op) {
      case '==': return actual === target;
      case '!=': return actual !== target;
      case '<': return actual != null && actual < target;
      case '<=': return actual != null && actual <= target;
      case '>': return actual != null && actual > target;
      case '>=': return actual != null && actual >= target;
      case 'in': return Array.isArray(target) && target.indexOf(actual) !== -1;
      case 'not-in': return Array.isArray(target) && target.indexOf(actual) === -1;
      case 'array-contains': return Array.isArray(actual) && actual.indexOf(target) !== -1;
      case 'array-contains-any':
        return Array.isArray(actual) && Array.isArray(target) && actual.some(function(v) { return target.indexOf(v) !== -1; });
      default: return true;
    }
  }

  async function readFallback(ref, isDoc) {
    if (!isConfigured()) return null;
    var cfg = getConfig();
    var path = getRefPath(ref);
    if (!path) return null;
    var parts = path.split('/').filter(Boolean);
    var col = isDoc ? parts.slice(0, -1).join('/') : parts.join('/');
    var docId = isDoc ? (parts[parts.length - 1] || '') : '';
    if (!col) return null;

    var rows = await callRpc('webpos_read_collection', {
      p_secret: cfg.secret,
      p_collection: col,
      p_limit: 1000
    }, cfg);

    if (!Array.isArray(rows)) return null;

    if (isDoc) {
      var found = rows.find(function(r) { return String(r.doc_id) === String(docId); });
      if (!found) {
        return { exists: false, id: docId, data: function() { return undefined; } };
      }
      return makeSnapDoc(found.doc_id, found.data || {});
    }

    var filtered = rows;
    var filters = (ref && Array.isArray(ref.__wposFilters)) ? ref.__wposFilters : [];
    if (filters.length) {
      filtered = filtered.filter(function(r) {
        var d = r.data || {};
        for (var i = 0; i < filters.length; i++) {
          if (!matchesFilter(d, filters[i])) return false;
        }
        return true;
      });
    }

    var orders = (ref && Array.isArray(ref.__wposOrderBy)) ? ref.__wposOrderBy : [];
    if (orders.length) {
      filtered = filtered.slice().sort(function(a, b) {
        for (var i = 0; i < orders.length; i++) {
          var o = orders[i];
          var va = getNestedVal(a.data || {}, o.field);
          var vb = getNestedVal(b.data || {}, o.field);
          if (va === vb) continue;
          if (va == null) return o.dir === 'desc' ? 1 : -1;
          if (vb == null) return o.dir === 'desc' ? -1 : 1;
          if (va < vb) return o.dir === 'desc' ? 1 : -1;
          if (va > vb) return o.dir === 'desc' ? -1 : 1;
        }
        return 0;
      });
    }

    var lim = (ref && ref.__wposLimit > 0) ? ref.__wposLimit : 0;
    if (lim > 0 && filtered.length > lim) {
      filtered = filtered.slice(0, lim);
    }

    var docs = filtered.map(function(r) { return makeSnapDoc(r.doc_id, r.data || {}); });
    return {
      empty: docs.length === 0,
      size: docs.length,
      docs: docs,
      forEach: function(cb) { docs.forEach(cb); }
    };
  }

  async function syncFromFirestoreSettings() {
    try {
      if (!window.db) return;
      if (isTenantActive() || !isPrivilegedRole()) {
        try { localStorage.removeItem(CONFIG_KEY); } catch (e) {}
        return;
      }
      var doc = await window.db.collection('settings').doc('supabase').get();
      if (doc && doc.exists && doc.data()) {
        var d = doc.data();
        if (d.url && d.key && d.secret) {
          saveConfigLocal(d);
        }
      }
    } catch (e) {}
  }
  
  async function testConnection(url, key, secret) {
    var cfg = { url: cleanUrl(url), key: String(key || '').trim(), secret: String(secret || '').trim(), enabled: true };
    await callRpc('webpos_read_collection', {
      p_secret: cfg.secret,
      p_collection: 'settings',
      p_limit: 5
    }, cfg);
    return true;
  }

  var _flushing = false;
  async function flushPendingToFirebase() {
    if (isTenantActive()) return { synced: 0, remaining: getQueue().length };
    if (_flushing || !window.db || !navigator.onLine) return { synced: 0, remaining: getQueue().length };
    var q = getQueue();
    if (!q.length) return { synced: 0, remaining: 0 };
    _flushing = true;
    var remaining = [];
    var synced = 0;
    try {
      for (var i = 0; i < q.length; i++) {
        var item = q[i];
        try {
          var colRef = window.db.collection(item.col);
          if (item.action === 'delete' && item.docId) {
            await colRef.doc(item.docId).delete();
          } else if (item.docId) {
            await colRef.doc(item.docId).set(item.payload || {}, { merge: true });
          } else {
            await colRef.add(item.payload || {});
          }
          synced++;
        } catch (e) {
          remaining.push(item);
        }
      }
      setQueue(remaining);
    } finally {
      _flushing = false;
    }
    return { synced: synced, remaining: remaining.length };
  }

  async function mirrorAllToSupabase(onProgress) {
    if (!isConfigured() || !window.db) throw new Error('Supabase atau Firestore belum siap');
    var cfg = getConfig();
    var masterCols = ['users', 'settings', 'categories', 'products', 'customers', 'customer_directory_v2', 'saldo_tools_config'];
    var recentCols = ['transactions', 'debts', 'shifts', 'closing', 'purchases', 'payrolls', 'saldo_topup_history', 'saldo_sisa_history'];
    var totalSteps = masterCols.length + recentCols.length;
    var done = 0;
    var totalDocs = 0;

    async function processCol(colName, isLimited) {
      var snap = isLimited
        ? await window.db.collection(colName).orderBy('timestamp', 'desc').limit(200).get().catch(function() { return window.db.collection(colName).limit(200).get(); })
        : await window.db.collection(colName).get();
      var docs = (snap && snap.docs) ? snap.docs : [];
      for (var i = 0; i < docs.length; i += 10) {
        var chunk = docs.slice(i, i + 10);
        await Promise.all(chunk.map(function(d) {
          if (colName === 'settings' && String(d.id) === 'supabase') return Promise.resolve();
          var payload = serializeVal(d.data ? d.data() : {}, 0) || {};
          return callRpc('webpos_upsert_doc', {
            p_secret: cfg.secret,
            p_collection: colName,
            p_doc_id: String(d.id),
            p_data: payload
          }, cfg).then(function() { totalDocs++; });
        }));
      }
      done++;
      if (typeof onProgress === 'function') onProgress(Math.round((done / totalSteps) * 100), colName, totalDocs);
    }

    for (var m = 0; m < masterCols.length; m++) await processCol(masterCols[m], false);
    for (var r = 0; r < recentCols.length; r++) await processCol(recentCols[r], true);
    return totalDocs;
  }

  window.WebPOSSupabase = {
    getConfig: getConfig,
    saveConfigLocal: saveConfigLocal,
    isConfigured: isConfigured,
    mirrorUpsert: mirrorUpsert,
    mirrorDelete: mirrorDelete,
    pushFailoverWrite: pushFailoverWrite,
    readFallback: readFallback,
    syncFromFirestoreSettings: syncFromFirestoreSettings,
    testConnection: testConnection,
    flushPendingToFirebase: flushPendingToFirebase,
    mirrorAllToSupabase: mirrorAllToSupabase,
    getPendingCount: function() { return getQueue().length; }
  };
})();
