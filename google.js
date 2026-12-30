// Google Workspace adapter: data in a Google Sheet in the user's own Drive,
// follow-ups as events on their primary Google Calendar.
// Runs entirely in the browser. No server, nothing stored by the app's publisher.
window.GoogleAdapter = (function () {
  "use strict";
  const SCOPES = "https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/calendar.events";
  const SHEETS = "https://sheets.googleapis.com/v4/spreadsheets";
  const DRIVE = "https://www.googleapis.com/drive/v3/files";
  const CAL = "https://www.googleapis.com/calendar/v3/calendars/primary/events";

  let cfg = null, tokenClient = null, token = null, tokenExp = 0, sheetId = null, shared = false, ownOnly = false, schema = null;
  let onStatus = () => {};
  const queue = {}; let chain = Promise.resolve();

  function keyName(k) { return cfg.storageKey + "." + k; }
  function loadScript(src) {
    return new Promise((res, rej) => {
      if (document.querySelector(`script[src="${src}"]`)) return res();
      const s = document.createElement("script"); s.src = src; s.async = true; s.onload = res; s.onerror = () => { s.remove(); rej(new Error("Could not load Google. Check your connection and try again.")); };
      document.head.appendChild(s);
    });
  }

  // CRM-019: "sheetShared" marks a Sheet someone else shared, picked by hand. The app never makes a new
  // Sheet in its place, so a person whose access was taken away is told so instead of getting a blank CRM.
  function readSheetChoice() {
    sheetId = localStorage.getItem(keyName("sheetId")) || null;
    shared = !!sheetId && localStorage.getItem(keyName("sheetShared")) === "1";
  }
  function chooseSheet(id, isShared) {
    sheetId = id; shared = !!id && isShared; ownOnly = !id;   // after "Use my own Sheet", don't find the shared one again
    // The flag goes first: other tabs react to sheetId and read both.
    if (shared) localStorage.setItem(keyName("sheetShared"), "1"); else localStorage.removeItem(keyName("sheetShared"));
    if (id) localStorage.setItem(keyName("sheetId"), id); else localStorage.removeItem(keyName("sheetId"));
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
    readSheetChoice();
    restoreToken();
    // CRM-002: the sign-in is shared by every tab of this browser. Follow sign-in/out done in another tab.
    window.addEventListener("storage", e => {
      // CRM-019: another tab switched to a different Sheet. Follow it before anything else is saved.
      if (e.key === keyName("sheetId") && (e.newValue || null) !== sheetId) { readSheetChoice(); onStatus("sheet"); return; }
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

  const gone = e => e.status === 403 || e.status === 404;
  function noAccess() {
    const err = new Error("You don't have access to that shared Sheet. Ask its owner to share it with you.");
    err.noAccess = true; onStatus("noaccess"); return err;
  }

  // CRM-019: Google's file picker. Picking a file is what lets this app open a Sheet someone else made;
  // sharing it in Google Drive isn't enough by itself. Resolves to the file id, or null if closed.
  async function pickSheet(clientId) {
    await loadScript("https://apis.google.com/js/api.js");
    await new Promise((res, rej) => gapi.load("picker", { callback: res, onerror: () => rej(new Error("Could not load Google's file picker")) }));
    return new Promise(resolve => {
      const P = google.picker;
      // Google's own error pages (blocked cookies, signed out) have no way out of the picker, so the app adds one.
      const bar = document.createElement("div"); bar.id = "pickerBar"; bar.className = "picker-bar";
      bar.innerHTML = `<span>Cookie or sign-in message? Your browser is blocking Google's file picker. See the setup guide, "Give another person access".</span><button type="button" class="btn small">Close</button>`;
      const onKey = e => { if (e.key === "Escape") finish(null); };
      const finish = v => {
        document.removeEventListener("keydown", onKey); bar.remove();
        try { picker.setVisible(false); picker.dispose(); } catch (e) {}
        resolve(v);
      };
      bar.querySelector("button").onclick = () => finish(null);
      document.addEventListener("keydown", onKey);
      const view = new P.DocsView(P.ViewId.SPREADSHEETS).setOwnedByMe(false).setMode(P.DocsViewMode.LIST);
      const picker = new P.PickerBuilder()
        .setTitle("Pick the CRM Sheet someone shared with you")
        .setAppId(clientId.split("-")[0])   // the Cloud project number is the first part of the Client ID
        .setOAuthToken(token).addView(view)
        .setCallback(d => {
          const act = d[P.Response.ACTION];
          if (act !== P.Action.PICKED && act !== P.Action.CANCEL) return;
          finish(act === P.Action.PICKED ? d[P.Response.DOCUMENTS][0][P.Document.ID] : null);
        }).build();
      picker.setVisible(true);
      document.body.appendChild(bar); bar.querySelector("button").focus();
    });
  }

  // Switch to a picked Sheet, after checking it really is a CRM Sheet. Nothing is written to it.
  async function useSharedSheet(id) {
    let meta;
    try { meta = await api(`${SHEETS}/${id}?fields=sheets.properties.title`); }
    catch (e) { throw gone(e) ? new Error("The CRM couldn't open that Sheet. Check that it's shared with this Google account.") : e; }
    const have = (meta.sheets || []).map(s => s.properties.title);
    if (!TABS.every(t => have.includes(tabTitle(t)))) throw new Error("That isn't a CRM Sheet. Pick the one the CRM made.");
    chooseSheet(id, true);
  }

  async function findOrCreateSheet(mayCreate) {
    if (sheetId) {
      try { await api(`${SHEETS}/${sheetId}?fields=spreadsheetId`); return { id: sheetId, created: false }; }
      catch (e) {
        if (e.status !== 404 && e.status !== 403) throw e;
        if (shared) throw noAccess();
        if (mayCreate) sheetId = null;
      }
    }
    if (!mayCreate) throw new Error("Click Connect Google in Settings to open your CRM Sheet.");
    const q = encodeURIComponent(`name='${cfg.google.sheetName.replace(/'/g, "\\'")}' and mimeType='application/vnd.google-apps.spreadsheet' and trashed=false`);
    const found = await api(`${DRIVE}?q=${q}&fields=files(id,name,ownedByMe)&spaces=drive`);
    // A Sheet you own comes first. A shared one only turns up here if this person already picked it (on another device, say).
    const files = found.files || [], mine = files.find(f => f.ownedByMe !== false), pick = mine || (ownOnly ? null : files[0]);
    if (pick) { chooseSheet(pick.id, !mine); return { id: sheetId, created: false }; }
    const body = {
      properties: { title: cfg.google.sheetName },
      sheets: TABS.map(t => ({ properties: { title: tabTitle(t), gridProperties: { frozenRowCount: 1 } } }))
    };
    const made = await api(SHEETS, { method: "POST", body: JSON.stringify(body) });
    chooseSheet(made.spreadsheetId, false);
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

  // mayCreate: only a click on Connect may look for a Sheet or make one. A background load (page open, or a sign-in
  // in another tab) sticks to the Sheet already chosen, so it can't make a stray blank one.
  async function load(mayCreate) {
    const info = await findOrCreateSheet(mayCreate), id = info.id;
    const ranges = TABS.map(t => "ranges=" + encodeURIComponent(`${tabTitle(t)}!A1:ZZ`)).join("&");
    const got = await api(`${SHEETS}/${id}/values:batchGet?${ranges}&valueRenderOption=UNFORMATTED_VALUE`);
    if (id !== sheetId) throw new Error("The Sheet was switched. Loading the new one.");
    const out = { created: info.created };
    TABS.forEach((t, i) => { out[t] = rowsToObjects(got.valueRanges[i] && got.valueRanges[i].values, schema[t]); });
    const settings = {}; out.settings.forEach(r => { if (r.key) settings[r.key] = r.value; }); out.settings = settings;
    return out;
  }

  // Whole-table write, debounced per table and run one at a time.
  const latest = {}; let inflight = 0;
  const busy = () => inflight > 0 || Object.keys(queue).length > 0;
  function save(table, rows) {
    const id = sheetId;   // rows always go to the Sheet they came from, even if the Sheet is switched meanwhile
    latest[table] = rows; clearTimeout(queue[table]); onStatus("saving");
    queue[table] = setTimeout(() => {
      delete queue[table]; const data = latest[table]; inflight++;
      chain = chain.then(() => writeTable(id, table, data))
        .then(() => { inflight--; if (!busy()) onStatus("saved"); })
        .catch(async e => {
          inflight--;
          if (shared && id === sheetId && gone(e)) {
            // Can this person still open the Sheet? If not, access was taken away. If so, it's view only.
            try { await api(`${SHEETS}/${id}?fields=spreadsheetId`); }
            catch (e2) { if (gone(e2)) { noAccess(); return; } }
            return onStatus("error", "you can view this Sheet but not change it. Ask its owner to make you an Editor.");
          }
          onStatus("error", e.message);
        });
    }, 500);
  }

  async function writeTable(id, table, rows) {
    const cols = schema[table];
    const values = [cols, ...rows.map(r => cols.map(c => r[c] == null ? "" : String(r[c])))];
    const range = `${tabTitle(table)}!A1:ZZ`;
    await api(`${SHEETS}/${id}/values/${encodeURIComponent(range)}:clear`, { method: "POST", body: "{}" });
    await api(`${SHEETS}/${id}/values/${encodeURIComponent(tabTitle(table) + "!A1")}?valueInputOption=RAW`, { method: "PUT", body: JSON.stringify({ values }) });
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
    pickSheet, useSharedSheet, forgetSheet: () => chooseSheet(null, false), isShared: () => shared,
    sheetUrl: () => sheetId ? `https://docs.google.com/spreadsheets/d/${sheetId}/edit` : "",
    isBusy: busy
  };
})();
