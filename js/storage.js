// Multi-layer browser persistence:
// 1. Primary: localStorage (full session history, thousands of records)
// 2. Secondary async mirror: IndexedDB (durable recovery if localStorage is cleared)
// 3. Persistent browser cookie backup: compact recent sessions + prefs (< 3.2 KB limit)

const LS_SESSIONS_KEY = 'cadence_sessions_v1';
const LS_PREFS_KEY = 'cadence_prefs_v1';
const COOKIE_PREFS = 'cadence_prefs_v1';
const COOKIE_BACKUP = 'cadence_bak_v1';
const COOKIE_MAX_AGE = 34560000; // 400 days (browser maximum)
const COOKIE_BYTE_LIMIT = 3200;

const IDB_NAME = 'cadence_db';
const IDB_VERSION = 1;
const IDB_STORE = 'sessions';

let idbPromise = null;
let lastSyncInfo = {
  localStorageAvailable: true,
  cookieActive: false,
  cookieBytes: 0,
  cookieSessionCount: 0,
  idbActive: false,
  hydratedFrom: null,
};

function testLocalStorage() {
  try {
    const key = '__cadence_probe__';
    localStorage.setItem(key, '1');
    localStorage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

function getCookie(name) {
  if (typeof document === 'undefined' || !document.cookie) return null;
  const parts = document.cookie.split(';');
  const prefix = `${name}=`;
  for (const raw of parts) {
    const item = raw.trim();
    if (item.startsWith(prefix)) {
      return decodeURIComponent(item.slice(prefix.length));
    }
  }
  return null;
}

function setCookie(name, value) {
  if (typeof document === 'undefined') return false;
  const encoded = encodeURIComponent(value);
  const secureFlag = window.location?.protocol === 'https:' ? '; Secure' : '';
  document.cookie = `${name}=${encoded}; Max-Age=${COOKIE_MAX_AGE}; Path=/; SameSite=Lax${secureFlag}`;
  return getCookie(name) !== null;
}

function openIDB() {
  if (idbPromise) return idbPromise;
  idbPromise = new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') {
      resolve(null);
      return;
    }
    try {
      const req = indexedDB.open(IDB_NAME, IDB_VERSION);
      req.onupgradeneeded = (e) => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE, { keyPath: 'id' });
        }
      };
      req.onsuccess = (e) => {
        lastSyncInfo.idbActive = true;
        resolve(e.target.result);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return idbPromise;
}

async function idbPutAll(sessions) {
  const db = await openIDB();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      store.clear();
      for (const s of sessions) {
        store.put(s);
      }
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

async function idbPutOne(session) {
  const db = await openIDB();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(session);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

async function idbDeleteOne(id) {
  const db = await openIDB();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).delete(id);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

async function idbGetAll() {
  const db = await openIDB();
  if (!db) return [];
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).getAll();
      req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

// Compact cookie encoding: array of tuples [id, testId, ts, score, primaryMetric, primaryUnit, tags]
function encodeCompactSession(s) {
  return [
    s.id,
    s.testId,
    s.timestamp,
    Math.round(s.score),
    s.primaryMetric,
    s.primaryUnit,
    Array.isArray(s.tags) ? s.tags : [],
  ];
}

function decodeCompactSession(arr) {
  if (!Array.isArray(arr) || arr.length < 6) return null;
  const [id, testId, timestamp, score, primaryMetric, primaryUnit, tags] = arr;
  const d = new Date(timestamp);
  if (Number.isNaN(d.getTime())) return null;
  const dow = d.getDay();
  return {
    id,
    testId,
    timestamp,
    iso: d.toISOString(),
    localHour: d.getHours(),
    localMinute: d.getMinutes(),
    dayOfWeek: dow,
    isWeekend: dow === 0 || dow === 6,
    score: Number(score),
    primaryMetric: Number(primaryMetric),
    primaryUnit: String(primaryUnit || ''),
    metrics: {},
    tags: Array.isArray(tags) ? tags : [],
    durationMs: 0,
    recoveredFromCookie: true,
  };
}

function syncCookieBackup(sessions) {
  try {
    const sorted = [...sessions].sort((a, b) => b.timestamp - a.timestamp);
    const packed = [];
    for (const s of sorted) {
      packed.push(encodeCompactSession(s));
      const candidate = JSON.stringify({ v: 1, s: packed });
      const encodedLen = encodeURIComponent(candidate).length;
      if (encodedLen > COOKIE_BYTE_LIMIT) {
        packed.pop();
        break;
      }
    }
    const payload = JSON.stringify({ v: 1, s: packed });
    const ok = setCookie(COOKIE_BACKUP, payload);
    lastSyncInfo.cookieActive = ok;
    lastSyncInfo.cookieBytes = encodeURIComponent(payload).length;
    lastSyncInfo.cookieSessionCount = packed.length;
  } catch {
    lastSyncInfo.cookieActive = false;
  }
}

function readCookieBackup() {
  try {
    const raw = getCookie(COOKIE_BACKUP);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.s)) return [];
    return parsed.s.map(decodeCompactSession).filter(Boolean);
  } catch {
    return [];
  }
}

export function loadPrefs() {
  const defaults = { soundEnabled: true };
  try {
    const cookieRaw = getCookie(COOKIE_PREFS);
    if (cookieRaw) {
      return { ...defaults, ...JSON.parse(cookieRaw) };
    }
  } catch { /* ignore */ }
  try {
    const lsRaw = localStorage.getItem(LS_PREFS_KEY);
    if (lsRaw) {
      return { ...defaults, ...JSON.parse(lsRaw) };
    }
  } catch { /* ignore */ }
  return defaults;
}

export function savePrefs(prefs) {
  const payload = JSON.stringify(prefs);
  try {
    localStorage.setItem(LS_PREFS_KEY, payload);
  } catch { /* ignore */ }
  setCookie(COOKIE_PREFS, payload);
}

function saveToLocalStorage(sessions) {
  try {
    localStorage.setItem(LS_SESSIONS_KEY, JSON.stringify(sessions));
    lastSyncInfo.localStorageAvailable = true;
    return true;
  } catch {
    lastSyncInfo.localStorageAvailable = false;
    return false;
  }
}

export function loadSessions() {
  lastSyncInfo.localStorageAvailable = testLocalStorage();
  let sessions = [];
  if (lastSyncInfo.localStorageAvailable) {
    try {
      const raw = localStorage.getItem(LS_SESSIONS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          sessions = parsed.filter((s) => s && s.id && s.testId && Number.isFinite(s.timestamp));
        }
      }
    } catch {
      sessions = [];
    }
  }

  // Automatic fallback hydration from persistent cookie backup if localStorage is empty
  if (sessions.length === 0) {
    const fromCookie = readCookieBackup();
    if (fromCookie.length > 0) {
      sessions = fromCookie;
      lastSyncInfo.hydratedFrom = 'cookie';
      saveToLocalStorage(sessions);
    }
  }

  // Ensure cookie backup & prefs exist and reflect current state
  const prefs = loadPrefs();
  setCookie(COOKIE_PREFS, JSON.stringify(prefs));
  syncCookieBackup(sessions);
  return sessions.sort((a, b) => a.timestamp - b.timestamp);
}

// Asynchronous hydration check from IndexedDB when localStorage has fewer records
export async function hydrateFromIndexedDB() {
  const idbSessions = await idbGetAll();
  const current = loadSessions();
  if (idbSessions.length > current.length) {
    const byId = new Map();
    for (const s of idbSessions) {
      if (s && s.id && s.testId) byId.set(s.id, s);
    }
    for (const s of current) {
      if (s && s.id && s.testId) byId.set(s.id, s);
    }
    const merged = [...byId.values()].sort((a, b) => a.timestamp - b.timestamp);
    saveToLocalStorage(merged);
    syncCookieBackup(merged);
    lastSyncInfo.hydratedFrom = 'indexeddb';
    return { updated: true, sessions: merged };
  }
  if (current.length > 0 && idbSessions.length === 0) {
    await idbPutAll(current);
  }
  return { updated: false, sessions: current };
}

export function createSessionRecord({ testId, score, primaryMetric, primaryUnit, metrics, durationMs = 0, tags = [], timestamp = Date.now() }) {
  const d = new Date(timestamp);
  const dow = d.getDay();
  const rand = Math.random().toString(36).slice(2, 7);
  return {
    id: `c_${timestamp.toString(36)}_${rand}`,
    testId,
    timestamp,
    iso: d.toISOString(),
    localHour: d.getHours(),
    localMinute: d.getMinutes(),
    dayOfWeek: dow, // 0 = Sun, 1 = Mon, ..., 6 = Sat
    isWeekend: dow === 0 || dow === 6,
    score: Math.round(score),
    primaryMetric: Number(primaryMetric),
    primaryUnit: String(primaryUnit),
    metrics: metrics || {},
    tags: Array.isArray(tags) ? tags : [],
    durationMs: Math.round(durationMs),
  };
}

export function saveSession(record) {
  const sessions = loadSessions();
  sessions.push(record);
  sessions.sort((a, b) => a.timestamp - b.timestamp);
  saveToLocalStorage(sessions);
  syncCookieBackup(sessions);
  idbPutOne(record).catch(() => {});
  return sessions;
}

export function updateSessionTags(sessionId, tags) {
  const sessions = loadSessions();
  const idx = sessions.findIndex((s) => s.id === sessionId);
  if (idx === -1) return sessions;
  const cleanTags = [...new Set(tags.filter((t) => typeof t === 'string' && t.trim()))];
  sessions[idx] = { ...sessions[idx], tags: cleanTags };
  saveToLocalStorage(sessions);
  syncCookieBackup(sessions);
  idbPutOne(sessions[idx]).catch(() => {});
  return sessions;
}

export function deleteSession(sessionId) {
  const sessions = loadSessions().filter((s) => s.id !== sessionId);
  saveToLocalStorage(sessions);
  syncCookieBackup(sessions);
  idbDeleteOne(sessionId).catch(() => {});
  return sessions;
}

export function clearAllSessions() {
  saveToLocalStorage([]);
  syncCookieBackup([]);
  idbPutAll([]).catch(() => {});
  return [];
}

export function exportJSON(sessions = loadSessions()) {
  const payload = {
    app: 'Cadence',
    version: 1,
    exportedAt: new Date().toISOString(),
    count: sessions.length,
    sessions,
  };
  return JSON.stringify(payload, null, 2);
}

export function exportCSV(sessions = loadSessions()) {
  const headers = [
    'id', 'testId', 'iso', 'localHour', 'localMinute', 'dayOfWeek', 'isWeekend',
    'score', 'primaryMetric', 'primaryUnit', 'tags', 'durationMs',
  ];
  const escape = (val) => {
    const str = val === null || val === undefined ? '' : String(val);
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const rows = [headers.join(',')];
  for (const s of sessions) {
    rows.push([
      escape(s.id),
      escape(s.testId),
      escape(s.iso),
      escape(s.localHour),
      escape(s.localMinute),
      escape(s.dayOfWeek),
      escape(s.isWeekend),
      escape(s.score),
      escape(s.primaryMetric),
      escape(s.primaryUnit),
      escape((s.tags || []).join('|')),
      escape(s.durationMs || 0),
    ].join(','));
  }
  return rows.join('\n');
}

export function importJSON(rawText) {
  const parsed = JSON.parse(rawText);
  const incoming = Array.isArray(parsed) ? parsed : (Array.isArray(parsed?.sessions) ? parsed.sessions : null);
  if (!incoming) {
    throw new Error('Invalid JSON structure: expected a Cadence export file.');
  }
  const existing = loadSessions();
  const byId = new Map(existing.map((s) => [s.id, s]));
  let added = 0;

  for (const item of incoming) {
    if (!item || !item.id || !item.testId || !Number.isFinite(Number(item.timestamp)) || !Number.isFinite(Number(item.score))) {
      continue;
    }
    if (!byId.has(item.id)) {
      const ts = Number(item.timestamp);
      const d = new Date(ts);
      const dow = d.getDay();
      byId.set(item.id, {
        id: String(item.id),
        testId: String(item.testId),
        timestamp: ts,
        iso: item.iso || d.toISOString(),
        localHour: Number.isFinite(item.localHour) ? item.localHour : d.getHours(),
        localMinute: Number.isFinite(item.localMinute) ? item.localMinute : d.getMinutes(),
        dayOfWeek: Number.isFinite(item.dayOfWeek) ? item.dayOfWeek : dow,
        isWeekend: typeof item.isWeekend === 'boolean' ? item.isWeekend : (dow === 0 || dow === 6),
        score: Math.max(0, Math.min(100, Math.round(Number(item.score)))),
        primaryMetric: Number(item.primaryMetric ?? item.score),
        primaryUnit: String(item.primaryUnit ?? ''),
        metrics: item.metrics && typeof item.metrics === 'object' ? item.metrics : {},
        tags: Array.isArray(item.tags) ? item.tags.map(String) : [],
        durationMs: Number(item.durationMs || 0),
      });
      added += 1;
    }
  }

  const merged = [...byId.values()].sort((a, b) => a.timestamp - b.timestamp);
  saveToLocalStorage(merged);
  syncCookieBackup(merged);
  idbPutAll(merged).catch(() => {});
  return { added, total: merged.length, sessions: merged };
}

export function getStorageStatus() {
  const sessions = loadSessions();
  return {
    totalSessions: sessions.length,
    localStorageAvailable: lastSyncInfo.localStorageAvailable,
    cookieActive: lastSyncInfo.cookieActive,
    cookieBytes: lastSyncInfo.cookieBytes,
    cookieLimit: COOKIE_BYTE_LIMIT,
    cookieSessionCount: lastSyncInfo.cookieSessionCount,
    idbActive: lastSyncInfo.idbActive,
    hydratedFrom: lastSyncInfo.hydratedFrom,
  };
}

// Deterministic seeded PRNG for consistent Sample Data Preview mode
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function generateSampleSessions() {
  const rand = mulberry32(42197);
  const testIds = ['pvt', 'stroop', 'spatial', 'nback', 'trail'];
  const hoursPool = [7, 8, 9, 10, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22];

  // Realistic circadian rhythm curve centered around a mid-morning peak (9–11am)
  // with a classic post-lunch dip (14–16h) and gentle late-afternoon rebound (17–18h).
  const hourEffect = (h, testId) => {
    let base = 0;
    if (h >= 9 && h <= 11) base = 11;
    else if (h === 8 || h === 12) base = 5;
    else if (h === 13) base = -1;
    else if (h >= 14 && h <= 15) base = -10;
    else if (h === 16) base = -5;
    else if (h === 17 || h === 18) base = 4;
    else if (h === 19 || h === 20) base = -2;
    else if (h >= 21) base = -9;
    else base = -4;

    // Slight domain differentiation: reaction peaks slightly earlier, memory holds well late afternoon
    if (testId === 'pvt' && h >= 8 && h <= 10) base += 3;
    if (testId === 'nback' && (h === 10 || h === 11)) base += 3;
    if (testId === 'spatial' && h >= 17 && h <= 18) base += 4;
    return base;
  };

  const weekdayEffect = (dow) => {
    // Tue/Wed/Thu crispest; Fri slight fatigue; Weekend relaxed mid-level
    if (dow === 2 || dow === 3) return 5;
    if (dow === 4) return 3;
    if (dow === 1) return 1;
    if (dow === 5) return -4;
    if (dow === 6) return -1;
    return 0;
  };

  const now = new Date();
  const baseMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const sessions = [];

  for (let i = 0; i < 64; i += 1) {
    const daysAgo = Math.floor((63 - i) * (27 / 63));
    const hour = hoursPool[Math.floor(rand() * hoursPool.length)];
    const minute = Math.floor(rand() * 58);
    const ts = baseMidnight - daysAgo * 86400000 + hour * 3600000 + minute * 60000;
    const d = new Date(ts);
    const dow = d.getDay();
    const testId = testIds[(i + Math.floor(rand() * 2)) % testIds.length];

    // Gentle upward practice drift across the 4-week window
    const practiceDrift = (i / 64) * 5;
    const tags = [];
    let tagEffect = 0;

    if (hour <= 11 && rand() < 0.58) {
      tags.push('caffeinated');
      tagEffect += 4;
    }
    if ((dow === 0 || dow === 6 || rand() < 0.25) && hour >= 9 && hour <= 13) {
      tags.push('well-rested');
      tagEffect += 6;
    }
    if ((hour >= 14 && hour <= 15 && rand() < 0.55) || (hour === 13 && rand() < 0.3)) {
      tags.push('post-meal');
      tagEffect -= 5;
    }
    if (hour >= 21 && rand() < 0.6) {
      tags.push('tired');
      tagEffect -= 7;
    }
    if (hour >= 9 && hour <= 12 && rand() < 0.3) {
      tags.push('focused');
      tagEffect += 5;
    }
    if (dow === 5 && hour >= 15 && rand() < 0.35) {
      tags.push('stressed');
      tagEffect -= 4;
    }

    const noise = (rand() - 0.5) * 14;
    const score = Math.max(22, Math.min(99, Math.round(70 + hourEffect(hour, testId) + weekdayEffect(dow) + practiceDrift + tagEffect + noise)));

    let primaryMetric = 0;
    let primaryUnit = '';
    let metrics = {};

    if (testId === 'pvt') {
      primaryMetric = Math.round(190 + (100 - score) * 2.8);
      primaryUnit = 'ms';
      metrics = { medianRT: primaryMetric, meanRT: primaryMetric + 14, fastestRT: primaryMetric - 32, lapses: score < 55 ? 1 : 0, falseStarts: 0 };
    } else if (testId === 'stroop') {
      primaryMetric = Math.round(540 + (100 - score) * 7.5);
      primaryUnit = 'ms';
      metrics = { accuracy: Math.min(100, Math.round(74 + score * 0.26)), incongruentRT: primaryMetric, congruentRT: primaryMetric - 110, interference: 110 };
    } else if (testId === 'spatial') {
      primaryMetric = Math.max(3, Math.min(10, Math.round(2.6 + score / 15)));
      primaryUnit = 'tiles';
      metrics = { maxSpan: primaryMetric, roundsCleared: primaryMetric - 2, accuracy: Math.min(100, Math.round(68 + score * 0.3)) };
    } else if (testId === 'nback') {
      primaryMetric = Math.max(45, Math.min(100, Math.round(52 + score * 0.46)));
      primaryUnit = '%';
      metrics = { balancedAccuracy: primaryMetric, hits: 5, misses: 1, falseAlarms: score < 65 ? 2 : 1, medianRT: Math.round(680 + (100 - score) * 6) };
    } else if (testId === 'trail') {
      primaryMetric = Number((14 + (100 - score) * 0.42).toFixed(1));
      primaryUnit = 's';
      metrics = { completionSec: primaryMetric, errors: score < 60 ? 1 : 0, avgTransitionMs: Math.round((primaryMetric * 1000) / 15) };
    }

    sessions.push({
      id: `sample_${i}`,
      testId,
      timestamp: ts,
      iso: d.toISOString(),
      localHour: hour,
      localMinute: minute,
      dayOfWeek: dow,
      isWeekend: dow === 0 || dow === 6,
      score,
      primaryMetric,
      primaryUnit,
      metrics,
      tags: [...new Set(tags)],
      durationMs: 35000,
      isSample: true,
    });
  }

  return sessions.sort((a, b) => a.timestamp - b.timestamp);
}
