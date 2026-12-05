// Google Workspace adapter: data in a Google Sheet in the user's own Drive,
// follow-ups as events on their primary Google Calendar.
// Runs entirely in the browser. No server, nothing stored by the app's publisher.
window.GoogleAdapter = (function () {
  "use strict";
  const SCOPES = "https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/calendar.events";
  const SHEETS = "https://sheets.googleapis.com/v4/spreadsheets";
  const DRIVE = "https://www.googleapis.com/drive/v3/files";
  const CAL = "https://www.googleapis.com/calendar/v3/calendars/primary/events";

  let cfg = null, tokenClient = null, token = null, tokenExp = 0, sheetId = null, schema = null;
  let onStatus = () => {};
  const queue = {}; let chain = Promise.resolve();

  function keyName(k) { return cfg.storageKey + "." + k; }
  function loadScript(src) {
    return new Promise((res, rej) => {
      if (document.querySelector(`script[src="${src}"]`)) return res();
      const s = document.createElement("script"); s.src = src; s.async = true; s.onload = res; s.onerror = () => rej(new Error("Could not load Google sign-in"));
      document.head.appendChild(s);
    });
  }

  function restoreToken() {
    try {
      const t = JSON.parse(localStorage.getItem(keyName("gtoken")) || "null");
      if (t && t.exp > Date.now() + 60000) { token = t.token; tokenExp = t.exp; return true; }
    } catch (e) {}
    return false;
  }

  async function init(config, sch, statusFn) {
    cfg = config; schema = sch; onStatus = statusFn || onStatus;
    sheetId = localStorage.getItem(keyName("sheetId")) || null;
    restoreToken();
    // CRM-002: the sign-in is shared by every tab of this browser. Follow sign-in/out done in another tab.
    window.addEventListener("storage", e => {
      if (e.key !== keyName("gtoken")) return;
      if (!e.newValue) { token = null; tokenExp = 0; onStatus("signedout"); }   // Disconnect in another tab
      else if (restoreToken()) onStatus("token");                                   // signed in / reconnected elsewhere
      else { token = null; tokenExp = 0; onStatus("expired"); }                     // session ran out in another tab
    });
  }

  function hasToken() { return !!token && tokenExp > Date.now() + 30000; }

  // Must be called from a click (opens Google's sign-in popup).
  async function signIn(clientId) {
    if (!clientId) throw new Error("Add your Google OAuth Client ID in Settings first.");
    await loadScript("https://accounts.google.com/gsi/client");
    return new Promise((resolve, reject) => {
      tokenClient = google.accounts.oauth2.initTokenClient({
        client_id: clientId, scope: SCOPES,
        callback: (r) => {
          if (r.error) return reject(new Error(r.error_description || r.error));
          token = r.access_token; tokenExp = Date.now() + (r.expires_in || 3600) * 1000;
          localStorage.setItem(keyName("gtoken"), JSON.stringify({ token, exp: tokenExp }));
          resolve();
        },
        error_callback: (e) => reject(new Error(e && e.message ? e.message : "Sign-in was closed"))
      });
      tokenClient.requestAccessToken({ prompt: "" });
    });
  }

  function signOut() {
    if (token && window.google && google.accounts) { try { google.accounts.oauth2.revoke(token, () => {}); } catch (e) {} }
    token = null; tokenExp = 0; localStorage.removeItem(keyName("gtoken"));
  }

  async function api(url, opts = {}) {
    if (!hasToken()) { onStatus("expired"); throw new Error("Google session expired. Tap Reconnect."); }
    const res = await fetch(url, { ...opts, headers: { "Authorization": "Bearer " + token, "Content-Type": "application/json", ...(opts.headers || {}) } });
    if (res.status === 401) { token = null; localStorage.setItem(keyName("gtoken"), JSON.stringify({ token: null, exp: 0 })); onStatus("expired"); throw new Error("Google session expired. Tap Reconnect."); }
    if (!res.ok) { let msg = res.status + ""; try { const j = await res.json(); msg = (j.error && j.error.message) || msg; } catch (e) {} const err = new Error(msg); err.status = res.status; throw err; }
    return res.status === 204 ? null : res.json();
  }

  const TABS = ["contacts", "deals", "activities", "settings"];
  const tabTitle = t => t.charAt(0).toUpperCase() + t.slice(1);

  async function findOrCreateSheet() {
    if (sheetId) {
      try { await api(`${SHEETS}/${sheetId}?fields=spreadsheetId`); return { id: sheetId, created: false }; }
      catch (e) { if (e.status !== 404 && e.status !== 403) throw e; sheetId = null; }
    }
    const q = encodeURIComponent(`name='${cfg.google.sheetName.replace(/'/g, "\\'")}' and mimeType='application/vnd.google-apps.spreadsheet' and trashed=false`);
    const found = await api(`${DRIVE}?q=${q}&fields=files(id,name)&spaces=drive`);
    if (found.files && found.files.length) { sheetId = found.files[0].id; localStorage.setItem(keyName("sheetId"), sheetId); return { id: sheetId, created: false }; }
    const body = {
      properties: { title: cfg.google.sheetName },
      sheets: TABS.map(t => ({ properties: { title: tabTitle(t), gridProperties: { frozenRowCount: 1 } } }))
    };
    const made = await api(SHEETS, { method: "POST", body: JSON.stringify(body) });
    sheetId = made.spreadsheetId; localStorage.setItem(keyName("sheetId"), sheetId);
    await api(`${SHEETS}/${sheetId}/values:batchUpdate`, { method: "POST", body: JSON.stringify({
      valueInputOption: "RAW",
      data: TABS.map(t => ({ range: `${tabTitle(t)}!A1`, values: [schema[t]] }))
    }) });
    return { id: sheetId, created: true };
  }

  function rowsToObjects(values, cols) {
    if (!values || !values.length) return [];
    const head = values[0];
    return values.slice(1).filter(r => r.some(v => v !== "")).map(r => {
      const o = {}; cols.forEach(c => { const i = head.indexOf(c); o[c] = i >= 0 && r[i] != null ? String(r[i]) : ""; }); return o;
    });
  }

  async function load() {
    const info = await findOrCreateSheet();
    const ranges = TABS.map(t => "ranges=" + encodeURIComponent(`${tabTitle(t)}!A1:ZZ`)).join("&");
    const got = await api(`${SHEETS}/${sheetId}/values:batchGet?${ranges}&valueRenderOption=UNFORMATTED_VALUE`);
    const out = { created: info.created };
    TABS.forEach((t, i) => { out[t] = rowsToObjects(got.valueRanges[i] && got.valueRanges[i].values, schema[t]); });
    const settings = {}; out.settings.forEach(r => { if (r.key) settings[r.key] = r.value; }); out.settings = settings;
    return out;
  }

  // Whole-table write, debounced per table and run one at a time.
  const latest = {}; let inflight = 0;
  const busy = () => inflight > 0 || Object.keys(queue).length > 0;
  function save(table, rows) {
    latest[table] = rows; clearTimeout(queue[table]); onStatus("saving");
    queue[table] = setTimeout(() => {
      delete queue[table]; const data = latest[table]; inflight++;
      chain = chain.then(() => writeTable(table, data))
        .then(() => { inflight--; if (!busy()) onStatus("saved"); })
        .catch(e => { inflight--; onStatus("error", e.message); });
    }, 500);
  }

  async function writeTable(table, rows) {
    const cols = schema[table];
    const values = [cols, ...rows.map(r => cols.map(c => r[c] == null ? "" : String(r[c])))];
    const range = `${tabTitle(table)}!A1:ZZ`;
    await api(`${SHEETS}/${sheetId}/values/${encodeURIComponent(range)}:clear`, { method: "POST", body: "{}" });
    await api(`${SHEETS}/${sheetId}/values/${encodeURIComponent(tabTitle(table) + "!A1")}?valueInputOption=RAW`, { method: "PUT", body: JSON.stringify({ values }) });
  }

  // Create or update the follow-up event for a contact. Returns the event id.
  async function pushEvent(ev) {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const body = {
      summary: ev.summary, description: ev.description,
      start: { dateTime: ev.start, timeZone: tz }, end: { dateTime: ev.end, timeZone: tz },
      reminders: { useDefault: false, overrides: [{ method: "popup", minutes: ev.reminderMin }] }
    };
    if (ev.eventId) {
      try { const r = await api(`${CAL}/${encodeURIComponent(ev.eventId)}`, { method: "PATCH", body: JSON.stringify(body) }); return r.id; }
      catch (e) { if (e.status !== 404 && e.status !== 410) throw e; }
    }
    const r = await api(CAL, { method: "POST", body: JSON.stringify(body) });
    return r.id;
  }
  // Remove a follow-up event. An event already gone (deleted by hand) is not an error.
  async function deleteEvent(id) {
    if (!id) return;
    try { await api(`${CAL}/${encodeURIComponent(id)}`, { method: "DELETE" }); }
    catch (e) { if (e.status !== 404 && e.status !== 410) throw e; }
  }

  return {
    init, signIn, signOut, load, save, pushEvent, deleteEvent, hasToken,
    sheetUrl: () => sheetId ? `https://docs.google.com/spreadsheets/d/${sheetId}/edit` : "",
    isBusy: busy
  };
})();
