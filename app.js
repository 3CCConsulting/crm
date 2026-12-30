(function () {
  "use strict";
  const C = window.CRM_CONFIG;
  const G = window.GoogleAdapter;

  // ---------- helpers ----------
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const pad = n => String(n).padStart(2, "0");
  const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const today = () => ymd(new Date());
  const parseYmd = s => { const [y, m, d] = String(s).split("-").map(Number); return new Date(y, m - 1, d); };
  const isYmd = s => /^\d{4}-\d{2}-\d{2}$/.test(s || "");
  function weekRange() {
    const d = new Date(); const back = (d.getDay() + 6) % 7; // Monday start
    const mon = new Date(d.getFullYear(), d.getMonth(), d.getDate() - back);
    const sun = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + 6);
    return [ymd(mon), ymd(sun)];
  }
  // CRM-008: optional follow-up time, stored as "HH:MM" (24h). Also reads times typed into the Sheet
  // ("2:30 PM", "14:30", or a Sheets time number such as 0.604).
  const normTime = v => {
    if (v == null || v === "") return "";
    const s = String(v).trim(); let m;
    if (/^0?\.\d+$|^0$/.test(s)) { const mins = Math.round(parseFloat(s) * 1440) % 1440; return `${pad(Math.floor(mins / 60))}:${pad(mins % 60)}`; }
    if ((m = s.match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*([ap])\.?m?\.?$/i))) { let h = +m[1] % 12; if (/p/i.test(m[3])) h += 12; return +m[2] < 60 ? `${pad(h)}:${m[2]}` : ""; }
    if ((m = s.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/)) && +m[1] < 24 && +m[2] < 60) return `${pad(+m[1])}:${m[2]}`;
    return "";
  };
  const fmtTime = v => { const t = normTime(v); if (!t) return ""; const [h, m] = t.split(":").map(Number); return new Date(2000, 0, 1, h, m).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }); };
  const fmtDate = s => {
    if (!isYmd(s)) return "";
    const d = parseYmd(s); const opts = { month: "short", day: "numeric" };
    if (d.getFullYear() !== new Date().getFullYear()) opts.year = "numeric";
    return d.toLocaleDateString(undefined, opts);
  };
  const fmtWhen = iso => { const d = new Date(iso); return isNaN(d) ? "" : d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }) + " · " + d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }); };
  const money = n => new Intl.NumberFormat(undefined, { style: "currency", currency: C.currency || "USD", maximumFractionDigits: 0 }).format(Math.round(n || 0));
  const options = (list, sel, blank) => (blank ? `<option value="">${esc(blank)}</option>` : "") + (sel && !list.includes(sel) ? [sel, ...list] : list).map(v => `<option${v === sel ? " selected" : ""}>${esc(v)}</option>`).join(""); // a value not on the list stays, so saving doesn't erase it
  const truthy = v => v === true || v === "true" || v === "TRUE";

  // ---------- schema & state ----------
  const SCHEMA = {
    contacts: ["id", "name", "company", "title", "email", "phone", "city", "website", "source", "industry", "referredBy", "type", "tags", "preferred", "optIn", "optInDate", "adFlag", "nextStep", "nextDue", "calEventId", "createdAt", "updatedAt", "nextTime"],
    deals: ["id", "contactId", "title", "stage", "valueType", "amount", "months", "probability", "expectedClose", "closedDate", "lostReason", "createdAt", "updatedAt"],
    activities: ["id", "contactId", "date", "type", "text"],
    settings: ["key", "value"]
  };
  let S = { contacts: [], deals: [], activities: [], settings: {} };
  const K = k => C.storageKey + "." + k;
  const local = {
    get: (k, d) => { try { const v = localStorage.getItem(K(k)); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set: (k, v) => { try { localStorage.setItem(K(k), JSON.stringify(v)); } catch (e) {} }
  };
  // ?demo in the address: sample data for this tab only. Never reads or writes the Google Sheet or Calendar,
  // never changes this device's saved data source, and starts fresh in each new tab.
  const demoTab = /[?&]demo\b/.test(location.search);
  const source = () => demoTab ? "demo" : local.get("source", "demo"); // "demo" | "google"
  const demoStore = demoTab
    ? { get: () => { try { return JSON.parse(sessionStorage.getItem(K("demodata")) || "null"); } catch (e) { return null; } },
        set: v => { try { sessionStorage.setItem(K("demodata"), JSON.stringify(v)); } catch (e) {} } }
    : { get: () => local.get("data", null), set: v => local.set("data", v) };
  // CRM-009: tick contacts on the Contacts page and delete them in one go (demo data and Google).
  const bulkOn = () => true;
  const sel = new Set();
  const fuSel = new Set(); // CRM-011: follow-ups ticked on the Follow-ups page
  const demoLabel = () => demoTab ? "Demo (this tab only)" : "Saved on this device";
  const clientId = () => local.get("clientId", "") || (C.google && C.google.clientId) || "";
  let googleReady = false, lastLoad = 0;

  // ---------- adapters ----------
  const Demo = {
    load() {
      const d = demoStore.get();
      if (d && d.contacts) return d;
      const s = window.CRM_SAMPLE(); demoStore.set(s); return s;
    },
    save() { demoStore.set(S); setSync(demoLabel()); },
    reset() { const s = window.CRM_SAMPLE(); demoStore.set(s); return s; }
  };
  function persist(table) {
    if (source() === "google") {
      if (!googleReady) return;
      G.save(table, table === "settings" ? Object.entries(S.settings).map(([key, value]) => ({ key, value })) : S[table]);
    } else Demo.save();
    updateBadge();
  }
  function upsert(table, obj) {
    const now = new Date().toISOString();
    const i = S[table].findIndex(x => x.id === obj.id);
    if (i < 0) { obj.id = obj.id || uid(); obj.createdAt = now; obj.updatedAt = now; S[table].push(obj); }
    else { S[table][i] = { ...S[table][i], ...obj, updatedAt: now }; obj = S[table][i]; }
    persist(table); return obj;
  }
  // Rows typed straight into the Sheet may have a blank or repeated id. Give each one a unique id
  // (and blank timestamps a value) so it can be opened and edited; returns the tables that changed.
  function fixSheetIds() {
    const now = new Date().toISOString(), changed = [];
    ["contacts", "deals", "activities"].forEach(t => {
      const seen = new Set(); let fixed = false;
      S[t].forEach(r => {
        const id = String(r.id || "").trim();
        if (!id || seen.has(id)) { do { r.id = uid(); } while (seen.has(r.id)); fixed = true; }
        else if (id !== r.id) { r.id = id; fixed = true; }
        seen.add(r.id);
        if (SCHEMA[t].includes("createdAt") && !r.createdAt) { r.createdAt = now; fixed = true; }
        if (SCHEMA[t].includes("updatedAt") && !r.updatedAt) { r.updatedAt = now; fixed = true; }
      });
      if (fixed) changed.push(t);
    });
    return changed;
  }
  function updateBulkBar() {
    const bar = $("#bulkbar"); if (!bar) return;
    bar.hidden = sel.size === 0; $("#selCount").textContent = `${sel.size} selected`;
    const all = $("#selAll"); if (all) all.checked = sel.size > 0 && sel.size === document.querySelectorAll("[data-sel]").length;
  }
  function updateFuBar() {
    const n = fuSel.size, all = $("#fuAll"); if (!all) return;
    $("#fuCount").textContent = n ? `${n} selected` : "";
    document.querySelectorAll('[data-act="fu-bulk-done"], [data-act="fu-bulk-clear"]').forEach(b => { b.hidden = !n; });
    all.checked = n > 0 && n === document.querySelectorAll("[data-fusel]").length;
  }
  function markFollowupsDone(ids) {
    const now = new Date().toISOString();
    ids.map(contactById).filter(c => c && c.nextStep).forEach(c => {
      S.activities.push({ id: uid(), contactId: c.id, date: now, type: "Note", text: "Done: " + c.nextStep });
      removeCalEvent(c.calEventId);
      Object.assign(c, { nextStep: "", nextDue: "", nextTime: "", calEventId: "", updatedAt: now });
    });
    persist("contacts"); persist("activities");
  }
  function deleteContacts(ids) {
    const gone = new Set(ids);
    S.contacts.filter(c => gone.has(c.id)).forEach(c => removeCalEvent(c.calEventId));
    S.contacts = S.contacts.filter(c => !gone.has(c.id));
    S.deals = S.deals.filter(d => !gone.has(d.contactId));
    S.activities = S.activities.filter(x => !gone.has(x.contactId));
    persist("contacts"); persist("deals"); persist("activities");
  }
  function removeRow(table, id) { S[table] = S[table].filter(x => x.id !== id); persist(table); }
  function logActivity(contactId, type, text) {
    const a = { id: uid(), contactId, date: new Date().toISOString(), type, text };
    S.activities.push(a); persist("activities"); return a;
  }

  // ---------- pipeline math ----------
  function stages() {
    let saved = null; try { saved = S.settings.stages ? JSON.parse(S.settings.stages) : null; } catch (e) {}
    return C.stages.map(st => {
      const o = saved && saved.find(x => x.id === st.id);
      return o ? { ...st, name: o.name || st.name, prob: isNaN(+o.prob) ? st.prob : +o.prob } : { ...st };
    });
  }
  const stageById = id => stages().find(s => s.id === id) || stages()[0];
  const isClosed = d => !!stageById(d.stage).closed;
  const dealValue = d => d.valueType === "retainer" ? (+d.amount || 0) * (+d.months || 12) : (+d.amount || 0);
  const dealProb = d => {
    const st = stageById(d.stage);
    if (st.closed) return st.closed === "won" ? 100 : 0;
    return d.probability !== "" && d.probability != null && !isNaN(+d.probability) ? Math.max(0, Math.min(100, +d.probability)) : st.prob;
  };
  const contactById = id => S.contacts.find(c => c.id === id);
  const lastContacted = cid => S.activities.filter(a => a.contactId === cid).map(a => a.date).sort().pop() || "";
  const isStale = d => !isClosed(d) && isYmd(d.expectedClose) && d.expectedClose < today();

  function forecast() {
    const t = today(); const now = new Date();
    const monthKey = s => s.slice(0, 7);
    const thisMonth = ymd(now).slice(0, 7);
    const qStartMonth = Math.floor(now.getMonth() / 3) * 3;
    const qStart = ymd(new Date(now.getFullYear(), qStartMonth, 1));
    const qEnd = ymd(new Date(now.getFullYear(), qStartMonth + 3, 0));
    const open = S.deals.filter(d => !isClosed(d));
    const won = S.deals.filter(d => stageById(d.stage).closed === "won");
    const lost = S.deals.filter(d => stageById(d.stage).closed === "lost");
    const months = [0, 1, 2].map(i => { const d = new Date(now.getFullYear(), now.getMonth() + i, 1); return { key: ymd(d).slice(0, 7), label: d.toLocaleDateString(undefined, { month: "short", year: "numeric" }), weighted: 0, total: 0, count: 0 }; });
    open.forEach(d => {
      let k = isYmd(d.expectedClose) ? monthKey(d.expectedClose) : null;
      if (k && k < thisMonth) k = thisMonth; // past-due deals land in this month
      const m = months.find(x => x.key === k);
      if (m) { m.weighted += dealValue(d) * dealProb(d) / 100; m.total += dealValue(d); m.count++; }
    });
    const lostReasons = {}; lost.forEach(d => { const r = d.lostReason || "Not recorded"; lostReasons[r] = (lostReasons[r] || 0) + 1; });
    return {
      pipeline: open.reduce((s, d) => s + dealValue(d), 0),
      weighted: open.reduce((s, d) => s + dealValue(d) * dealProb(d) / 100, 0),
      openCount: open.length,
      wonMonth: won.filter(d => (d.closedDate || "").slice(0, 7) === thisMonth).reduce((s, d) => s + dealValue(d), 0),
      wonQuarter: won.filter(d => d.closedDate >= qStart && d.closedDate <= qEnd).reduce((s, d) => s + dealValue(d), 0),
      winRate: won.length + lost.length ? Math.round(100 * won.length / (won.length + lost.length)) : null,
      wonCount: won.length, lostCount: lost.length,
      byStage: stages().filter(s => !s.closed).map(s => {
        const ds = open.filter(d => d.stage === s.id);
        return { stage: s, count: ds.length, total: ds.reduce((a, d) => a + dealValue(d), 0), weighted: ds.reduce((a, d) => a + dealValue(d) * dealProb(d) / 100, 0) };
      }),
      months, stale: open.filter(isStale), lostReasons
    };
  }

  // One row per lead source. A customer is a contact with at least one won deal.
  function bySource() {
    const rows = new Map();
    const row = name => { if (!rows.has(name)) rows.set(name, { source: name, contacts: 0, customers: 0, won: 0 }); return rows.get(name); };
    const nameOf = c => String((c && c.source) || "").trim(); // "" = not set
    const wonIds = new Set();
    S.deals.filter(d => stageById(d.stage).closed === "won").forEach(d => {
      wonIds.add(d.contactId); row(nameOf(contactById(d.contactId))).won += dealValue(d);
    });
    S.contacts.forEach(c => { const r = row(nameOf(c)); r.contacts++; if (wonIds.has(c.id)) r.customers++; });
    return [...rows.values()].sort((a, b) => (!a.source - !b.source) || b.won - a.won || b.customers - a.customers || b.contacts - a.contacts || a.source.localeCompare(b.source));
  }

  function followups() {
    const t = today(); const [, weekEnd] = weekRange();
    const withDue = S.contacts.filter(c => c.nextStep && isYmd(c.nextDue)).sort((a, b) => (a.nextDue + (normTime(a.nextTime) || "99")).localeCompare(b.nextDue + (normTime(b.nextTime) || "99")));
    const openDealContacts = new Set(S.deals.filter(d => !isClosed(d)).map(d => d.contactId));
    return {
      overdue: withDue.filter(c => c.nextDue < t),
      week: withDue.filter(c => c.nextDue >= t && c.nextDue <= weekEnd),
      later: withDue.filter(c => c.nextDue > weekEnd).slice(0, 15),
      noNext: S.contacts.filter(c => openDealContacts.has(c.id) && !(c.nextStep && isYmd(c.nextDue)))
    };
  }

  // ---------- UI chrome ----------
  function setSync(text, err) { const el = $("#sync"); el.textContent = text || ""; el.classList.toggle("err", !!err); }
  function toast(msg) { const t = document.createElement("div"); t.className = "toast"; t.textContent = msg; $("#toasts").appendChild(t); setTimeout(() => t.remove(), 2600); }
  function updateBadge() {
    const f = followups(); const n = f.overdue.length + f.week.length; const b = $("#fuBadge");
    b.textContent = n; b.hidden = !n;
  }
  function modal(html) {
    return new Promise(resolve => {
      const m = $("#modal"); m.innerHTML = `<div class="box" role="dialog" aria-modal="true">${html}</div>`; m.hidden = false;
      const first = m.querySelector("select, input, textarea, button"); if (first) first.focus();
      const done = v => { m.hidden = true; m.innerHTML = ""; document.removeEventListener("keydown", onKey); resolve(v); };
      const onKey = e => { if (e.key === "Escape") done(null); };
      document.addEventListener("keydown", onKey);
      m.onclick = e => {
        if (e.target === m) return done(null);
        const b = e.target.closest("[data-m]"); if (!b) return;
        if (b.dataset.m === "ok") { const f = m.querySelector("form"); done(f ? Object.fromEntries(new FormData(f)) : true); }
        else done(null);
      };
      const f = m.querySelector("form"); if (f) f.onsubmit = e => { e.preventDefault(); done(Object.fromEntries(new FormData(f))); };
    });
  }
  const confirmBox = (title, text, okLabel = "Delete") => modal(`<h2>${esc(title)}</h2><p>${esc(text)}</p><div class="actions"><button class="btn" data-m="cancel">Cancel</button><button class="btn primary" data-m="ok">${esc(okLabel)}</button></div>`);
  const askLostReason = () => modal(`<h2>Why was it lost?</h2><form><label class="f">Reason<select name="reason" id="lostReason">${options(C.lostReasons, C.lostReasons[0])}</select></label></form><div class="actions"><button class="btn" data-m="cancel">Cancel</button><button class="btn primary" data-m="ok">Mark lost</button></div>`);

  function download(name, text, type) {
    const blob = new Blob([text], { type }); const a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  // ---------- CSV ----------
  function csvCell(v) {
    v = v == null ? "" : String(v);
    if (/^[=@\t\r]/.test(v) || (/^[+-]/.test(v) && !/^[+-]?[\d\s().-]+$/.test(v))) v = "'" + v; // spreadsheet formula guard
    return /[",\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
  }
  const toCSV = (cols, rows) => "\ufeff" + [cols.map(c => csvCell(c.h)).join(","), ...rows.map(r => cols.map(c => csvCell(c.v(r))).join(","))].join("\r\n");
  const stamp = () => today();
  function exportContacts() {
    const cols = [["Name", "name"], ["Company", "company"], ["Title", "title"], ["Email", "email"], ["Phone", "phone"], ["City/State", "city"], ["Website", "website"], ["Type", "type"], ["Lead source", "source"], ["Industry", "industry"], ["Referred by", "referredBy"], ["Tags", "tags"], ["Preferred contact", "preferred"], ["Email opt-in", "optIn"], ["Opt-in date", "optInDate"], ["Next step", "nextStep"], ["Next step due", "nextDue"], ["Next step time", "nextTime"]]
      .map(([h, k]) => ({ h, v: r => k === "optIn" ? (truthy(r.optIn) ? "Yes" : "No") : r[k] }));
    cols.push({ h: "Last contacted", v: r => (lastContacted(r.id) || "").slice(0, 10) });
    cols.push({ h: "Open pipeline", v: r => S.deals.filter(d => d.contactId === r.id && !isClosed(d)).reduce((s, d) => s + dealValue(d), 0) });
    download(`contacts-${stamp()}.csv`, toCSV(cols, S.contacts), "text/csv;charset=utf-8");
  }
  function exportDeals() {
    const cols = [
      { h: "Deal", v: d => d.title }, { h: "Contact", v: d => (contactById(d.contactId) || {}).name },
      { h: "Company", v: d => (contactById(d.contactId) || {}).company }, { h: "Stage", v: d => stageById(d.stage).name },
      { h: "Type", v: d => d.valueType === "retainer" ? "Monthly retainer" : "One-time" }, { h: "Amount", v: d => d.amount },
      { h: "Months", v: d => d.valueType === "retainer" ? (d.months || 12) : "" }, { h: "Total value", v: d => dealValue(d) },
      { h: "Win chance %", v: d => dealProb(d) }, { h: "Weighted value", v: d => Math.round(dealValue(d) * dealProb(d) / 100) },
      { h: "Expected close", v: d => d.expectedClose }, { h: "Closed date", v: d => d.closedDate }, { h: "Lost reason", v: d => d.lostReason }
    ];
    download(`deals-${stamp()}.csv`, toCSV(cols, S.deals), "text/csv;charset=utf-8");
  }
  function exportActivities() {
    const cols = [{ h: "Date", v: a => a.date }, { h: "Contact", v: a => (contactById(a.contactId) || {}).name }, { h: "Type", v: a => a.type }, { h: "Note", v: a => a.text }];
    download(`activity-${stamp()}.csv`, toCSV(cols, [...S.activities].sort((a, b) => b.date.localeCompare(a.date))), "text/csv;charset=utf-8");
  }

  // ---------- calendar ----------
  function eventFor(c) {
    const [hh, mm] = (normTime(c.nextTime) || C.calendar.eventTime || "09:00").split(":").map(Number);
    const start = parseYmd(c.nextDue); start.setHours(hh, mm, 0, 0);
    const end = new Date(start.getTime() + (C.calendar.durationMin || 15) * 60000);
    const local = d => `${ymd(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}:00`;
    return {
      summary: `Follow up: ${c.name}${c.company ? " (" + c.company + ")" : ""}`,
      description: `${c.nextStep}\n\nOpen in CRM: ${location.origin}${location.pathname}#/contact/${c.id}`,
      start: local(start), end: local(end), startDate: start, endDate: end,
      reminderMin: C.calendar.reminderMin || 15, eventId: c.calEventId || ""
    };
  }
  function icsText(c) {
    const e = eventFor(c);
    const f = d => `${ymd(d).replace(/-/g, "")}T${pad(d.getHours())}${pad(d.getMinutes())}00`;
    const x = s => String(s).replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
    const nowUtc = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
    return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//CRM//Follow-up//EN", "BEGIN:VEVENT", `UID:${c.id}-${c.nextDue}@crm`, `DTSTAMP:${nowUtc}`,
      `DTSTART:${f(e.startDate)}`, `DTEND:${f(e.endDate)}`, `SUMMARY:${x(e.summary)}`, `DESCRIPTION:${x(e.description)}`,
      "BEGIN:VALARM", `TRIGGER:-PT${e.reminderMin}M`, "ACTION:DISPLAY", "DESCRIPTION:Follow-up reminder", "END:VALARM", "END:VEVENT", "END:VCALENDAR"].join("\r\n");
  }
  async function pushToCalendar(c) {
    if (!c.nextStep || !isYmd(c.nextDue)) { toast("Set a next step and due date first"); return; }
    if (source() === "google" && googleReady) {
      try { const id = await G.pushEvent(eventFor(c)); upsert("contacts", { id: c.id, calEventId: id }); toast("Added to Google Calendar"); }
      catch (e) { toast("Calendar: " + e.message); }
    } else {
      download(`follow-up-${(c.name || "contact").replace(/[^a-z0-9]+/gi, "-").toLowerCase()}.ics`, icsText(c), "text/calendar;charset=utf-8");
      toast("Calendar file downloaded");
    }
  }
  // Take a contact's follow-up off Google Calendar. Never blocks the action that called it.
  function removeCalEvent(eventId) {
    if (!eventId || source() !== "google" || !googleReady) return;
    G.deleteEvent(eventId).catch(e => toast("Couldn't remove the calendar event: " + e.message));
  }
  // CRM-012: when connected to Google, saving a next step puts it on the calendar in the same click.
  const calOn = () => source() === "google" && googleReady;
  const calLabel = () => source() === "google" && googleReady ? "Add to Google Calendar" : "Add to calendar (.ics)";

  // ---------- views ----------
  const V = {};

  V.board = () => {
    const st = stages();
    const cols = st.map(s => {
      let ds = S.deals.filter(d => d.stage === s.id);
      if (s.closed) ds.sort((a, b) => (b.closedDate || "").localeCompare(a.closedDate || ""));
      else ds.sort((a, b) => (a.expectedClose || "9").localeCompare(b.expectedClose || "9"));
      const total = ds.reduce((a, d) => a + dealValue(d), 0);
      const shown = s.closed ? ds.slice(0, 8) : ds;
      return `<section class="col" data-stage="${esc(s.id)}" ${s.closed ? `data-closed="${s.closed}"` : ""} aria-label="${esc(s.name)}">
        <div class="col-head"><h2>${esc(s.name)} <span class="muted small">(${ds.length})</span></h2><span class="tot">${money(total)}</span></div>
        <div class="cards">${shown.map(cardHtml).join("") || `<div class="more">Drop deals here</div>`}${ds.length > shown.length ? `<div class="more">+${ds.length - shown.length} more</div>` : ""}</div>
      </section>`;
    }).join("");
    const f = forecast();
    return `<div class="page-head"><div><h1>Pipeline</h1><div class="sub">${f.openCount} open · ${money(f.pipeline)} total · ${money(f.weighted)} weighted</div></div>
      <div class="actions"><a class="btn cta" href="#/deal/new">+ New deal</a></div></div>
      <div class="stagebar" role="toolbar" aria-label="Jump to stage">${st.map(s => `<button class="btn small" data-act="jump" data-stage="${esc(s.id)}">${esc(s.name)} <span class="muted">${S.deals.filter(d => d.stage === s.id).length}</span></button>`).join("")}</div>
      <div class="board" id="board">${cols}</div>
      <p class="muted small">Drag a card by its ⠿ handle to move it, or use the stage menu on the card.</p>`;
  };
  function cardHtml(d) {
    const c = contactById(d.contactId) || {};
    const s = stageById(d.stage);
    return `<article class="card" data-id="${esc(d.id)}" tabindex="0" aria-label="${esc(d.title)}">
      <span class="grip" aria-hidden="true">⠿</span>
      <div class="t">${esc(d.title || "Untitled deal")}</div>
      <div class="co">${esc(c.name || "")}${c.company ? " · " + esc(c.company) : ""}</div>
      <div class="meta"><span class="val">${money(dealValue(d))}</span>${d.valueType === "retainer" ? `<span class="pill">retainer</span>` : ""}
        ${s.closed ? (d.closedDate ? `<span class="muted">${fmtDate(d.closedDate)}</span>` : "") : `<span class="pill">${dealProb(d)}%</span>${d.expectedClose ? `<span class="muted">close ${fmtDate(d.expectedClose)}</span>` : ""}`}
        ${isStale(d) ? `<span class="pill bad">past close date</span>` : ""}
        ${s.closed === "lost" && d.lostReason ? `<span class="pill">${esc(d.lostReason)}</span>` : ""}</div>
      <select class="move" data-move="${esc(d.id)}" aria-label="Move ${esc(d.title)} to stage">${stages().map(x => `<option value="${esc(x.id)}"${x.id === d.stage ? " selected" : ""}>${x.id === d.stage ? "Stage: " : "Move to "}${esc(x.name)}</option>`).join("")}</select>
    </article>`;
  }

  async function moveDeal(id, stageId) {
    const d = S.deals.find(x => x.id === id); if (!d || d.stage === stageId) return false;
    const to = stageById(stageId); let lostReason = "";
    if (to.closed === "lost") { const r = await askLostReason(); if (!r) { render(); return false; } lostReason = r.reason; }
    const patch = { id, stage: stageId, closedDate: to.closed ? today() : "", lostReason: to.closed === "lost" ? lostReason : "" };
    upsert("deals", patch);
    logActivity(d.contactId, "Note", `Moved "${d.title}" to ${to.name}${lostReason ? " (" + lostReason + ")" : ""}`);
    toast(`Moved to ${to.name}`);
    render(); return true;
  }

  V.contacts = () => {
    const q = (local.get("cq", "") || "");
    const tf = local.get("ctype", "");
    return `<div class="page-head"><div><h1>Contacts</h1><div class="sub">${S.contacts.length} total</div></div>
      <div class="actions"><button class="btn" data-act="export-contacts">Export CSV</button><a class="btn cta" href="#/contact/new">+ New contact</a></div></div>
      <div class="toolbar"><input type="search" id="cq" placeholder="Search name, company, industry, email, tag…" value="${esc(q)}" aria-label="Search contacts">
        <select id="ctype" aria-label="Filter by type">${options(C.contactTypes, tf, "All types")}</select></div>
      ${bulkOn() ? `<div class="bulkbar" id="bulkbar" hidden><span id="selCount"></span><button class="btn danger small" data-act="bulk-del">Delete selected</button><button class="btn small" data-act="bulk-clear">Clear</button></div>` : ""}
      <div class="list" id="clist">${contactRows(q, tf)}</div>`;
  };
  function contactRows(q, tf) {
    q = (q || "").toLowerCase().trim();
    const rows = S.contacts.filter(c => (!tf || c.type === tf) && (!q || [c.name, c.company, c.email, c.tags, c.industry, c.phone].join(" ").toLowerCase().includes(q)))
      .sort((a, b) => (a.name || "").localeCompare(b.name || ""));
    if (!rows.length) return `<div class="empty">No contacts match.</div>`;
    const t = today();
    const bulk = bulkOn();
    if (bulk) { const shown = new Set(rows.map(c => c.id)); [...sel].forEach(id => { if (!shown.has(id)) sel.delete(id); }); }
    const head = `<div class="row head"><span>Name</span><span>Company</span><span>Type</span><span class="c-ind">Industry</span><span>Next step</span><span>Last contact</span></div>`;
    const wrap = (c, html) => bulk ? `<div class="sel-row${c ? "" : " head"}"><label class="sel">${c
      ? `<input type="checkbox" data-sel="${esc(c.id)}" ${sel.has(c.id) ? "checked" : ""} aria-label="Select ${esc(c.name)}">`
      : `<input type="checkbox" id="selAll" ${sel.size && sel.size === rows.length ? "checked" : ""} aria-label="Select all shown"><span class="sel-txt">Select all</span>`}</label>${html}</div>` : html;
    return wrap(null, head) +
      rows.map(c => {
        const lc = lastContacted(c.id);
        const due = c.nextStep && isYmd(c.nextDue) ? `<span class="pill ${c.nextDue < t ? "bad" : "warn"}">${fmtDate(c.nextDue)}${normTime(c.nextTime) ? " " + fmtTime(c.nextTime) : ""}</span> ${esc(c.nextStep)}` : `<span class="muted">—</span>`;
        return wrap(c, `<a class="row" href="#/contact/${esc(c.id)}" data-cid="${esc(c.id)}"><span class="name">${esc(c.name)}</span><span>${esc(c.company)}</span><span class="c-type"><span class="pill">${esc(c.type || "—")}</span></span><span class="c-ind">${esc(c.industry)}</span><span>${due}</span><span class="muted">${lc ? "Last contact " + fmtDate(lc.slice(0, 10)) : "No activity yet"}</span></a>`);
      }).join("");
  }

  V.contact = (id) => {
    const isNew = id === "new";
    const c = isNew ? { type: "Prospect" } : contactById(id);
    if (!c) return `<div class="empty">Contact not found. <a href="#/contacts">Back to contacts</a></div>`;
    const field = (k, label, type = "text", extra = "") => `<label class="f">${label}<input type="${type}" name="${k}" value="${esc(c[k] || "")}" autocomplete="off" ${extra}></label>`;
    const sel = (k, label, list) => `<label class="f">${label}<select name="${k}">${options(list, c[k], "—")}</select></label>`;
    const details = `<form id="cform" class="panel" autocomplete="off">
      <h2>${isNew ? "New contact" : "Details"}</h2>
      <div class="grid">
        ${field("name", "Name *", "text", "required")}${field("company", "Company")}${field("title", "Title / role")}
        ${field("email", "Email", "email")}${field("phone", "Phone", "tel")}${field("city", "City / state")}${field("website", "Website", "url", 'placeholder="https://"')}
        ${sel("type", "Contact type", C.contactTypes)}${sel("source", "Lead source", C.leadSources)}${sel("industry", "Industry", C.industries)}
        ${field("referredBy", "Referred by")}${sel("preferred", "Best way to reach", C.preferredContact)}${field("tags", "Tags", "text", 'placeholder="comma, separated"')}
      </div>
      <div class="grid" style="margin-top:12px">
        <label class="f chk"><input type="checkbox" name="optIn" ${truthy(c.optIn) ? "checked" : ""}> OK to email marketing (opt-in)</label>
        ${field("optInDate", "Opt-in date", "date")}
        ${C.features && C.features.adFlag ? `<label class="f chk"><input type="checkbox" name="adFlag" ${truthy(c.adFlag) ? "checked" : ""}> ${esc(C.features.adFlagLabel)}</label>` : ""}
      </div>
      ${isNew ? `<div class="grid" style="margin-top:12px">${field("nextStep", "Next step")}${field("nextDue", "Due", "date")}${field("nextTime", "Time (optional)", "time")}${calOn() ? `<label class="f chk"><input type="checkbox" name="addCal" checked> Add to Google Calendar</label>` : ""}</div>` : ""}
      <div class="actions" style="margin-top:16px"><button class="btn primary" type="submit">${isNew ? "Create contact" : "Save details"}</button>
        ${isNew ? `<a class="btn" href="#/contacts">Cancel</a>` : `<button class="btn danger" type="button" data-act="del-contact">Delete contact</button>`}</div>
    </form>`;
    if (isNew) return `<div class="page-head"><h1>New contact</h1></div>${details}`;

    const deals = S.deals.filter(d => d.contactId === c.id);
    const acts = S.activities.filter(a => a.contactId === c.id).sort((a, b) => b.date.localeCompare(a.date));
    const lc = lastContacted(c.id);
    const t = today();
    const adWarn = C.features && C.features.adFlag && truthy(c.adFlag) ? `<div class="alert" id="adAlert">${esc(C.features.adFlagNote)}</div>` : "";
    return `<div class="page-head"><div><h1>${esc(c.name)}</h1><div class="sub">${esc([c.title, c.company].filter(Boolean).join(" · "))} ${c.type ? `<span class="pill">${esc(c.type)}</span>` : ""}</div>
        <div class="quick">${c.phone ? `<a class="btn small" href="tel:${esc(c.phone.replace(/[^\d+]/g, ""))}">Call</a><a class="btn small" href="sms:${esc(c.phone.replace(/[^\d+]/g, ""))}">Text</a>` : ""}${c.email ? `<a class="btn small" href="mailto:${esc(c.email)}">Email</a>` : ""}<a class="btn small" href="#/contacts">← All contacts</a></div></div>
      <div class="muted small">${lc ? "Last contacted " + fmtDate(lc.slice(0, 10)) : "No activity logged yet"}</div></div>
      ${adWarn}
      <div class="two"><div>
        <form id="nextform" class="panel next" autocomplete="off">
          <h2>Next step</h2>
          <div class="grid"><label class="f">What's next<input type="text" name="nextStep" value="${esc(c.nextStep || "")}" placeholder="e.g. Call back about proposal" autocomplete="off"></label>
          <label class="f">Due${c.nextStep && isYmd(c.nextDue) && c.nextDue < t ? ` <span class="pill bad">overdue</span>` : ""}<input type="date" name="nextDue" value="${esc(c.nextDue || "")}" autocomplete="off"></label>
          <label class="f">Time (blank = ${esc(fmtTime(C.calendar.eventTime || "09:00"))})<input type="time" name="nextTime" value="${esc(normTime(c.nextTime))}" autocomplete="off"></label></div>
          ${calOn() ? `<label class="f chk" style="margin-top:10px"><input type="checkbox" name="onCal" ${c.calEventId || !c.nextStep ? "checked" : ""}> On my Google Calendar</label>` : ""}
          <div class="actions" style="margin-top:12px"><button class="btn primary" type="submit">Save next step</button>
            <button class="btn good" type="button" data-act="next-done" ${c.nextStep ? "" : "disabled"}>✓ Done</button>
            ${calOn() ? "" : `<button class="btn" type="button" data-act="cal">${calLabel()}</button>`}</div>
          ${c.calEventId ? `<p class="small muted" style="margin:8px 0 0">On your calendar ✓</p>` : ""}
        </form>
        <section class="panel"><h2>Activity</h2>
          <form id="actform" class="grid actform">
            <label class="f">Type<select name="type">${options(C.activityTypes, "Call")}</select></label>
            <label class="f">Note<input type="text" name="text" placeholder="What happened?" required></label>
            <button class="btn primary" type="submit">Log</button></form>
          <ul class="log" style="margin-top:12px">${acts.map(a => `<li><div class="when">${esc(a.type)} · ${fmtWhen(a.date)}</div>${esc(a.text)}</li>`).join("") || `<li class="muted">Nothing logged yet.</li>`}</ul>
        </section>
        ${details}
      </div><div>
        <section class="panel"><h2>Deals</h2>
          ${deals.map(d => `<a class="deal-mini" href="#/deal/${esc(d.id)}"><span><b>${esc(d.title)}</b><br><span class="small muted">${esc(stageById(d.stage).name)}${!isClosed(d) && d.expectedClose ? " · close " + fmtDate(d.expectedClose) : ""}</span></span><span class="val"><b>${money(dealValue(d))}</b></span></a>`).join("") || `<p class="muted">No deals yet.</p>`}
          <a class="btn small" href="#/deal/new/${esc(c.id)}" style="margin-top:8px">+ Add deal</a>
        </section>
      </div></div>`;
  };

  V.deal = (id, contactId) => {
    const isNew = id === "new";
    const d = isNew ? { contactId: contactId || "", stage: stages()[0].id, valueType: "one-time", amount: "", months: "12", probability: "", expectedClose: "" } : S.deals.find(x => x.id === id);
    if (!d) return `<div class="empty">Deal not found. <a href="#/board">Back to pipeline</a></div>`;
    const st = stageById(d.stage);
    const contactOpts = [...S.contacts].sort((a, b) => (a.name || "").localeCompare(b.name || "")).map(c => `<option value="${esc(c.id)}"${c.id === d.contactId ? " selected" : ""}>${esc(c.name)}${c.company ? " — " + esc(c.company) : ""}</option>`).join("");
    const c = contactById(d.contactId);
    const adWarn = C.features && C.features.adFlag && c && truthy(c.adFlag) && d.stage === "proposal" ? `<div class="alert">${esc(C.features.adFlagNote)}</div>` : "";
    return `<div class="page-head"><div><h1>${isNew ? "New deal" : esc(d.title)}</h1>${c ? `<div class="sub"><a href="#/contact/${esc(c.id)}">${esc(c.name)}${c.company ? " · " + esc(c.company) : ""}</a></div>` : ""}</div>
      <div class="actions"><a class="btn" href="#/board">← Pipeline</a></div></div>
      ${adWarn}
      <form id="dform" class="panel" autocomplete="off">
        <div class="grid">
          <label class="f">Deal name *<input type="text" name="title" value="${esc(d.title || "")}" required placeholder="e.g. Acme: Readiness Assessment"></label>
          <label class="f">Contact *<select name="contactId" required><option value="">Choose a contact…</option>${contactOpts}</select></label>
          <label class="f">Stage<select name="stage">${stages().map(s => `<option value="${esc(s.id)}"${s.id === d.stage ? " selected" : ""}>${esc(s.name)}</option>`).join("")}</select></label>
          <label class="f">Lost reason<select name="lostReason">${options(C.lostReasons, d.lostReason, "—")}</select></label>
          <label class="f">Deal type<select name="valueType"><option value="one-time"${d.valueType !== "retainer" ? " selected" : ""}>One-time project</option><option value="retainer"${d.valueType === "retainer" ? " selected" : ""}>Monthly retainer</option></select></label>
          <label class="f"><span id="amtLbl">${d.valueType === "retainer" ? "Monthly amount ($)" : "Amount ($)"}</span><input type="number" name="amount" min="0" step="1" inputmode="decimal" value="${esc(d.amount || "")}"></label>
          <label class="f" id="monthsWrap" ${d.valueType === "retainer" ? "" : "hidden"}>Months<input type="number" name="months" min="1" step="1" value="${esc(d.months || "12")}"></label>
          <label class="f">Win chance % <span class="muted" style="font-weight:400">(blank = stage default ${st.prob}%)</span><input type="number" name="probability" min="0" max="100" step="1" value="${esc(d.probability || "")}"></label>
          <label class="f">Expected close<input type="date" name="expectedClose" value="${esc(d.expectedClose || "")}"></label>
        </div>
        ${isNew ? "" : `<p class="small muted" style="margin:12px 0 0">Total value ${money(dealValue(d))} · weighted ${money(dealValue(d) * dealProb(d) / 100)}${d.closedDate ? " · closed " + fmtDate(d.closedDate) : ""}</p>`}
        <div class="actions" style="margin-top:16px"><button class="btn primary" type="submit">${isNew ? "Create deal" : "Save deal"}</button>
          ${isNew ? "" : `<button class="btn danger" type="button" data-act="del-deal">Delete deal</button>`}</div>
      </form>`;
  };

  V.followups = () => {
    const f = followups(); const [ws, we] = weekRange(); const t = today();
    const shownIds = new Set([...f.overdue, ...f.week, ...f.later].map(c => c.id));
    [...fuSel].forEach(id => { if (!shownIds.has(id)) fuSel.delete(id); });
    const row = c => `<div class="fu-row" data-cid="${esc(c.id)}"><label class="sel fu-sel"><input type="checkbox" data-fusel="${esc(c.id)}" ${fuSel.has(c.id) ? "checked" : ""} aria-label="Select follow-up for ${esc(c.name)}"></label><div class="who"><a href="#/contact/${esc(c.id)}">${esc(c.name)}</a> <span class="muted small">${esc(c.company || "")}</span><div>${esc(c.nextStep || "")}</div></div>
      <span class="pill ${c.nextDue < t ? "bad" : "warn"}">${c.nextDue === t ? "Today" : fmtDate(c.nextDue)}${normTime(c.nextTime) ? " " + fmtTime(c.nextTime) : ""}</span>
      <span class="actions"><button class="btn small good" data-act="fu-done" data-id="${esc(c.id)}">✓ Done</button><button class="btn small" data-act="fu-cal" data-id="${esc(c.id)}">${source() === "google" && googleReady ? "To calendar" : ".ics"}</button></span></div>`;
    const sec = (title, list, id, emptyText) => `<section class="panel" id="${id}" style="padding:0"><h2 style="padding:16px 16px 0">${title} <span class="muted small">(${list.length})</span></h2><div class="list" style="border:0;box-shadow:none">${list.map(row).join("") || `<div class="empty">${emptyText}</div>`}</div></section>`;
    const bar = shownIds.size ? `<div class="bulkbar fubar" id="fubar"><label class="sel-inline"><input type="checkbox" id="fuAll" ${fuSel.size && fuSel.size === shownIds.size ? "checked" : ""}> Select all</label>
        <span id="fuCount" class="muted">${fuSel.size ? fuSel.size + " selected" : ""}</span>
        <button class="btn good small" data-act="fu-bulk-done" ${fuSel.size ? "" : "hidden"}>✓ Mark selected done</button><button class="btn small" data-act="fu-bulk-clear" ${fuSel.size ? "" : "hidden"}>Clear</button></div>` : "";
    return `<div class="page-head"><div><h1>Follow-ups</h1><div class="sub">This week: ${fmtDate(ws)} – ${fmtDate(we)}</div></div></div>
      ${bar}
      ${sec("Overdue", f.overdue, "fu-overdue", "Nothing overdue.")}
      ${sec("Due this week", f.week, "fu-week", "Nothing else due this week.")}
      ${sec("Coming up", f.later, "fu-later", "Nothing scheduled after this week.")}
      <section class="panel" id="fu-none"><h2>Open deals with no next step <span class="muted small">(${f.noNext.length})</span></h2>
        ${f.noNext.map(c => `<div class="fu-row" style="padding-left:0;padding-right:0"><div class="who"><a href="#/contact/${esc(c.id)}">${esc(c.name)}</a> <span class="muted small">${esc(c.company || "")}</span></div><a class="btn small" href="#/contact/${esc(c.id)}">Set next step</a></div>`).join("") || `<p class="muted">Every open deal has a next step.</p>`}
      </section>`;
  };

  V.forecast = () => {
    const f = forecast();
    const max = Math.max(1, ...f.months.map(m => m.weighted));
    const kpi = (lbl, num, note, id) => `<div class="kpi" id="${id}"><div class="lbl">${lbl}</div><div class="num">${num}</div><div class="note">${note}</div></div>`;
    const src = bySource(); const srcSum = k => src.reduce((n, r) => n + r[k], 0);
    const lr = Object.entries(f.lostReasons).sort((a, b) => b[1] - a[1]);
    return `<div class="page-head"><div><h1>Revenue forecast</h1><div class="sub">Weighted = deal value × win chance. Retainers count monthly amount × months.</div></div>
      <div class="actions"><button class="btn" data-act="export-deals">Export deals CSV</button></div></div>
      <div class="kpis">
        ${kpi("Weighted forecast", money(f.weighted), `${f.openCount} open deals`, "k-weighted")}
        ${kpi("Open pipeline", money(f.pipeline), "if every open deal closed", "k-pipeline")}
        ${kpi("Won this month", money(f.wonMonth), "", "k-wonmonth")}
        ${kpi("Won this quarter", money(f.wonQuarter), "", "k-wonq")}
        ${kpi("Win rate", f.winRate == null ? "—" : f.winRate + "%", `${f.wonCount} won · ${f.lostCount} lost`, "k-winrate")}
      </div>
      <div class="two"><div>
        <section class="panel"><h2>Next 3 months (weighted, by expected close)</h2><div class="bars" id="months">
          ${f.months.map(m => `<div class="bar"><span>${esc(m.label)}</span><span class="track"><span class="fill" style="width:${(100 * m.weighted / max).toFixed(1)}%"></span></span><span class="amt">${money(m.weighted)}</span></div>`).join("")}
        </div><p class="small muted" style="margin:12px 0 0">Deals past their expected close date are counted in the current month.</p></section>
        <section class="panel"><h2>By stage</h2><table class="t" id="bystage"><thead><tr><th>Stage</th><th class="n">Deals</th><th class="n">Value</th><th class="n">Weighted</th></tr></thead><tbody>
          ${f.byStage.map(r => `<tr><td>${esc(r.stage.name)} <span class="muted small">${r.stage.prob}%</span></td><td class="n">${r.count}</td><td class="n">${money(r.total)}</td><td class="n">${money(r.weighted)}</td></tr>`).join("")}
          <tr><td><b>Total</b></td><td class="n"><b>${f.openCount}</b></td><td class="n"><b>${money(f.pipeline)}</b></td><td class="n"><b>${money(f.weighted)}</b></td></tr></tbody></table></section>
        <section class="panel"><h2>Customers by lead source</h2><table class="t" id="bysource"><thead><tr><th>Lead source</th><th class="n">Contacts</th><th class="n">Customers</th><th class="n">Won</th></tr></thead><tbody>
          ${src.map(r => `<tr><td>${r.source ? esc(r.source) : `<span class="muted">Not set</span>`}</td><td class="n">${r.contacts}</td><td class="n">${r.customers}</td><td class="n">${money(r.won)}</td></tr>`).join("")}
          <tr><td><b>Total</b></td><td class="n"><b>${srcSum("contacts")}</b></td><td class="n"><b>${srcSum("customers")}</b></td><td class="n"><b>${money(srcSum("won"))}</b></td></tr></tbody></table>
          <p class="small muted" style="margin:12px 0 0">A customer is a contact with at least one won deal.</p></section>
      </div><div>
        <section class="panel" id="stale"><h2>Past expected close <span class="muted small">(${f.stale.length})</span></h2>
          ${f.stale.map(d => `<a class="deal-mini" href="#/deal/${esc(d.id)}"><span><b>${esc(d.title)}</b><br><span class="small muted">was due ${fmtDate(d.expectedClose)}</span></span><b>${money(dealValue(d))}</b></a>`).join("") || `<p class="muted">None. Nice.</p>`}</section>
        <section class="panel"><h2>Why deals were lost</h2>${lr.map(([r, n]) => `<div class="deal-mini"><span>${esc(r)}</span><b>${n}</b></div>`).join("") || `<p class="muted">No lost deals yet.</p>`}</section>
      </div></div>`;
  };

  V.settings = () => {
    const st = stages(); const src = source();
    const name = S.settings.businessName || C.businessName;
    return `<div class="page-head"><h1>Settings</h1></div>
      <form id="bizform" class="panel"><h2>Business</h2><div class="grid"><label class="f">Business name<input type="text" name="businessName" value="${esc(name)}"></label></div>
        <div class="actions" style="margin-top:12px"><button class="btn primary" type="submit">Save</button></div></form>
      ${demoTab ? `<section class="panel" id="datasrc"><h2>Demo mode</h2><p>Made-up sample data in this tab only. Your Google Sheet and Calendar aren't touched, and nothing here is saved past this tab. Close the tab to leave demo mode.</p></section>` : `<section class="panel" id="datasrc"><h2>Where your data lives</h2>
        <label class="f chk"><input type="radio" name="src" value="demo" ${src === "demo" ? "checked" : ""}> Sample data on this device (demo)</label>
        <label class="f chk"><input type="radio" name="src" value="google" ${src === "google" ? "checked" : ""}> My Google Workspace (Google Sheet + Calendar), syncs phone and desktop</label>
        <div id="gbox" ${src === "google" ? "" : "hidden"} style="margin-top:12px">
          <label class="f">Google OAuth Client ID<input type="text" id="clientId" value="${esc(clientId())}" placeholder="xxxxxxxx.apps.googleusercontent.com"></label>
          <div class="actions" style="margin-top:10px">
            ${googleReady ? `<span class="pill good">Connected</span><a class="btn small" href="${esc(G.sheetUrl())}" target="_blank" rel="noopener">Open my Google Sheet</a><button class="btn small" data-act="g-out">Disconnect</button>`
              : `<button class="btn cta" data-act="g-connect">Connect Google</button>${G.hasToken() ? `<button class="btn small" data-act="g-out">Disconnect</button>` : ""}`}
            ${G.isShared() ? `<button class="btn small" data-act="g-own">Use my own Sheet instead</button>` : `<button class="btn${googleReady ? " small" : ""}" data-act="g-shared">Use a Sheet someone shared with me</button>`}
          </div>
          ${G.isShared() ? `<p class="small" id="sharedNote" style="margin-bottom:0">You're using a CRM Sheet someone shared with you. Follow-up events go on your own Google Calendar.</p>` : ""}
          <p class="small muted">${G.isShared() ? "The contacts stay in the Google account of the person who shared the Sheet." : "Your data stays in your own Google account."} See SETUP-GOOGLE.md for the one-time setup.</p>
        </div>
      </section>`}
      <form id="stageform" class="panel"><h2>Pipeline stages</h2><p class="small muted" style="margin-top:-6px">Win chance is the default used by the forecast. Any deal can override it.</p>
        <table class="t"><thead><tr><th>Stage</th><th class="n" style="width:120px">Win chance %</th></tr></thead><tbody>
        ${st.map(s => `<tr><td><input type="text" name="name_${esc(s.id)}" value="${esc(s.name)}" aria-label="Stage name"></td><td class="n">${s.closed ? `<span class="muted">${s.prob}%</span>` : `<input type="number" min="0" max="100" name="prob_${esc(s.id)}" value="${s.prob}" aria-label="Win chance for ${esc(s.name)}">`}</td></tr>`).join("")}
        </tbody></table><div class="actions" style="margin-top:12px"><button class="btn primary" type="submit">Save stages</button></div></form>
      <section class="panel"><h2>Export (CSV)</h2><p class="small muted" style="margin-top:-6px">Opens in Excel or Google Sheets.</p>
        <div class="actions"><button class="btn" data-act="export-contacts">Contacts</button><button class="btn" data-act="export-deals">Deals</button><button class="btn" data-act="export-activities">Activity log</button></div></section>
      ${src === "demo" ? `<section class="panel"><h2>Demo data</h2><div class="actions"><button class="btn danger" data-act="reset-demo">Reset sample data</button></div></section>` : ""}
      <p class="small muted">${esc(C.appName)} · v1.0</p>`;
  };

  // ---------- router ----------
  function parseHash() { const p = (location.hash || "#/board").replace(/^#\/?/, "").split("/"); return { r: p[0] || "board", a: p[1], b: p[2] }; }
  function render() {
    showDemoBanner();   // another tab may have switched between sample data and Google
    const { r, a, b } = parseHash();
    const view = V[r] ? r : "board";
    let html;
    if (source() === "google" && !googleReady && view !== "settings") {
      html = `<div class="panel empty" id="needConnect"><h2>Connect Google to load your CRM</h2><p>Your contacts and deals live in your Google Sheet.</p><button class="btn cta" data-act="g-connect">Connect Google</button> <a class="btn" href="#/settings">Settings</a></div>`;
    } else html = V[view](a, b);
    $("#view").innerHTML = html;
    $$(".mainnav a").forEach(x => x.classList.toggle("active", x.dataset.nav === (view === "contact" ? "contacts" : view === "deal" ? "board" : view)));
    document.title = `${({ board: "Pipeline", contacts: "Contacts", contact: "Contact", deal: "Deal", followups: "Follow-ups", forecast: "Forecast", settings: "Settings" })[view]} · ${C.appName}`;
    updateBadge();
  }
  window.addEventListener("hashchange", () => { render(); window.scrollTo(0, 0); });

  // ---------- events ----------
  document.addEventListener("submit", async e => {
    const f = e.target; e.preventDefault();
    const data = Object.fromEntries(new FormData(f));
    const { r, a } = parseHash();
    if (f.id === "cform") {
      if (!data.name || !data.name.trim()) { toast("Name is required"); return; }
      data.optIn = f.optIn.checked ? "true" : "false";
      if (f.adFlag) data.adFlag = f.adFlag.checked ? "true" : "false";
      if (data.optIn === "true" && !data.optInDate) data.optInDate = today();
      if ("nextTime" in data) data.nextTime = data.nextStep && data.nextStep.trim() ? normTime(data.nextTime) : "";
      const addCal = calOn() && f.addCal && f.addCal.checked; delete data.addCal;
      if (a === "new") {
        const c = upsert("contacts", { ...data, id: uid(), calEventId: "" }); toast("Contact created"); location.hash = "#/contact/" + c.id;
        if (addCal && c.nextStep && isYmd(c.nextDue)) { await pushToCalendar(contactById(c.id)); render(); }
      }
      else { upsert("contacts", { id: a, ...data }); toast("Saved"); render(); }
    } else if (f.id === "nextform") {
      if (data.nextStep && !data.nextDue) { toast("Pick a due date"); return; }
      const before = contactById(a);
      data.nextTime = normTime(data.nextTime);
      const changed = before.nextStep !== data.nextStep || before.nextDue !== data.nextDue || normTime(before.nextTime) !== data.nextTime;
      const wantCal = calOn() && f.onCal && f.onCal.checked; delete data.onCal;
      const hasStep = !!data.nextStep.trim();
      const dropEvent = before.calEventId && (!hasStep || (calOn() && !wantCal));
      upsert("contacts", { id: a, nextStep: data.nextStep.trim(), nextDue: hasStep ? data.nextDue : "", nextTime: hasStep ? data.nextTime : "", ...(dropEvent ? { calEventId: "" } : {}) });
      if (dropEvent) removeCalEvent(before.calEventId);
      toast(dropEvent && hasStep ? "Next step saved, taken off your calendar" : "Next step saved"); render();
      if (hasStep && wantCal && (changed || !before.calEventId)) { await pushToCalendar(contactById(a)); render(); }
    } else if (f.id === "actform") {
      if (!data.text.trim()) return;
      logActivity(a, data.type, data.text.trim()); toast("Logged"); render();
    } else if (f.id === "dform") {
      if (!data.title.trim() || !data.contactId) { toast("Deal name and contact are required"); return; }
      const prev = a === "new" ? null : S.deals.find(x => x.id === a);
      const to = stageById(data.stage);
      if (to.closed === "lost" && !data.lostReason) { const rr = await askLostReason(); if (!rr) return; data.lostReason = rr.reason; }
      if (!to.closed) { data.lostReason = ""; data.closedDate = ""; }
      else if (!prev || prev.stage !== data.stage || !prev.closedDate) data.closedDate = today();
      if (to.closed === "won") data.lostReason = "";
      if (a === "new") { const d = upsert("deals", { ...data, id: uid() }); logActivity(d.contactId, "Note", `Deal created: "${d.title}" (${to.name})`); toast("Deal created"); location.hash = "#/board"; }
      else {
        upsert("deals", { id: a, ...data });
        if (prev && prev.stage !== data.stage) logActivity(data.contactId, "Note", `Moved "${data.title}" to ${to.name}${data.lostReason ? " (" + data.lostReason + ")" : ""}`);
        toast("Deal saved"); render();
      }
    } else if (f.id === "bizform") {
      S.settings.businessName = data.businessName.trim(); persist("settings"); toast("Saved");
    } else if (f.id === "stageform") {
      const out = stages().map(s => ({ id: s.id, name: (data["name_" + s.id] || s.name).trim() || s.name, prob: s.closed ? s.prob : Math.max(0, Math.min(100, +data["prob_" + s.id] || 0)) }));
      S.settings.stages = JSON.stringify(out); persist("settings"); toast("Stages saved"); render();
    }
  });

  document.addEventListener("click", async e => {
    const card = e.target.closest(".card");
    if (card && !e.target.closest("select, button, a") && !suppressClick) { location.hash = "#/deal/" + card.dataset.id; return; }
    const b = e.target.closest("[data-act]"); if (!b) return;
    const act = b.dataset.act; const { a } = parseHash();
    if (act === "export-contacts") exportContacts();
    else if (act === "export-deals") exportDeals();
    else if (act === "export-activities") exportActivities();
    else if (act === "next-done" || act === "fu-done") {
      const id = act === "fu-done" ? b.dataset.id : a; const c = contactById(id); if (!c || !c.nextStep) return;
      logActivity(id, "Note", "Done: " + c.nextStep);
      const evt = c.calEventId;
      upsert("contacts", { id, nextStep: "", nextDue: "", nextTime: "", calEventId: "" });
      removeCalEvent(evt);
      toast("Marked done. Set the next step when you're ready."); render();
    } else if (act === "cal" || act === "fu-cal") {
      const id = act === "fu-cal" ? b.dataset.id : a;
      if (act === "cal") { const f = $("#nextform"); const d = Object.fromEntries(new FormData(f)); const c = contactById(id); if (d.nextStep !== c.nextStep || d.nextDue !== c.nextDue || normTime(d.nextTime) !== normTime(c.nextTime)) { if (d.nextStep && !d.nextDue) { toast("Pick a due date"); return; } upsert("contacts", { id, nextStep: d.nextStep.trim(), nextDue: d.nextDue, nextTime: normTime(d.nextTime) }); } }
      await pushToCalendar(contactById(id)); if (act === "cal") render();
    } else if (act === "fu-bulk-clear") { fuSel.clear(); render();
    } else if (act === "fu-bulk-done") {
      const ids = [...fuSel].filter(id => { const c = contactById(id); return c && c.nextStep; }); if (!ids.length) return;
      const n = ids.length, what = n === 1 ? "1 follow-up" : `${n} follow-ups`;
      if (!(await confirmBox(`Mark ${what} done?`, `Each one is logged as done on its contact${source() === "google" ? " and taken off your Google Calendar" : ""}. The contacts stay.`, "Mark done"))) return;
      markFollowupsDone(ids); fuSel.clear(); toast(`Marked ${what} done`); render();
    } else if (act === "bulk-clear") { sel.clear(); $("#clist").innerHTML = contactRows($("#cq").value, $("#ctype").value); updateBulkBar();
    } else if (act === "bulk-del") {
      const ids = [...sel].filter(id => contactById(id)); if (!ids.length) return;
      const n = ids.length, what = n === 1 ? "1 contact" : `${n} contacts`;
      if (!(await confirmBox(`Delete ${what}?`, `This removes ${what}, their deals and activity log${source() === "google" ? " from your Google Sheet, and their follow-up calendar events" : ""}. It can't be undone.`))) return;
      deleteContacts(ids); sel.clear(); toast(`Deleted ${what}`); render();
    } else if (act === "del-contact") {
      const c = contactById(a); if (!(await confirmBox("Delete contact?", `This removes ${c.name}, their deals and activity log. It can't be undone.`))) return;
      S.deals = S.deals.filter(d => d.contactId !== a); S.activities = S.activities.filter(x => x.contactId !== a);
      removeCalEvent(c.calEventId);
      removeRow("contacts", a); persist("deals"); persist("activities"); toast("Contact deleted"); location.hash = "#/contacts";
    } else if (act === "del-deal") {
      if (!(await confirmBox("Delete deal?", "This deal will be removed. It can't be undone."))) return;
      removeRow("deals", a); toast("Deal deleted"); location.hash = "#/board";
    } else if (act === "reset-demo") {
      if (!(await confirmBox("Reset sample data?", "All demo contacts and deals on this device go back to the original samples.", "Reset"))) return;
      S = Demo.reset(); toast("Sample data restored"); render();
    } else if (act === "jump") { const col = $(`.col[data-stage="${b.dataset.stage}"]`); const bd = $("#board"); if (col && bd) bd.scrollTo({ left: col.offsetLeft - 14, behavior: "smooth" }); }
    else if (act === "g-connect") connectGoogle();
    else if (act === "g-shared") useShared();
    else if (act === "g-own") {
      if (G.isBusy()) { toast("Still saving. Try again in a moment."); return; }
      if (!(await confirmBox("Use your own Sheet?", "This CRM will stop using the shared Sheet on this device and open your own. Nothing in the shared Sheet changes.", "Use my own"))) return;
      dropGoogleData(); G.forgetSheet(); render(); connectGoogle();
    }
    else if (act === "g-out") { G.signOut(); googleReady = false; $("#banner").hidden = true; setSync("Google disconnected"); render(); }
  });

  document.addEventListener("change", e => {
    const t = e.target;
    if (t.matches("select.move")) { moveDeal(t.dataset.move, t.value); return; }
    if (t.matches("[data-sel]")) { t.checked ? sel.add(t.dataset.sel) : sel.delete(t.dataset.sel); updateBulkBar(); return; }
    if (t.matches("[data-fusel]")) { t.checked ? fuSel.add(t.dataset.fusel) : fuSel.delete(t.dataset.fusel); updateFuBar(); return; }
    if (t.id === "fuAll") { document.querySelectorAll("[data-fusel]").forEach(cb => { cb.checked = t.checked; t.checked ? fuSel.add(cb.dataset.fusel) : fuSel.delete(cb.dataset.fusel); }); updateFuBar(); return; }
    if (t.id === "selAll") { document.querySelectorAll("[data-sel]").forEach(cb => { cb.checked = t.checked; t.checked ? sel.add(cb.dataset.sel) : sel.delete(cb.dataset.sel); }); updateBulkBar(); return; }
    if (t.id === "ctype") { local.set("ctype", t.value); $("#clist").innerHTML = contactRows($("#cq").value, t.value); }
    if (t.name === "valueType" && t.form && t.form.id === "dform") {
      const r = t.value === "retainer"; $("#monthsWrap").hidden = !r; $("#amtLbl").textContent = r ? "Monthly amount ($)" : "Amount ($)";
    }
    if (t.name === "src") {
      local.set("source", t.value);
      if (t.value === "demo") { googleReady = false; S = Demo.load(); setSync("Saved on this device"); }
      else setSync(googleReady ? "Synced" : "Not connected", !googleReady);
      showDemoBanner();
      render();
    }
    if (t.id === "clientId") { local.set("clientId", t.value.trim()); toast("Client ID saved on this device"); }
  });
  document.addEventListener("input", e => {
    if (e.target.id === "cq") { local.set("cq", e.target.value); $("#clist").innerHTML = contactRows(e.target.value, $("#ctype").value); }
  });
  document.addEventListener("keydown", e => {
    if (e.key === "Enter" && e.target.classList && e.target.classList.contains("card")) location.hash = "#/deal/" + e.target.dataset.id;
  });

  // ---------- drag & drop (mouse anywhere on card; touch/pen via the ⠿ handle) ----------
  let drag = null, suppressClick = false;
  document.addEventListener("pointerdown", e => {
    const card = e.target.closest(".card"); if (!card || e.button !== 0) return;
    if (e.target.closest("select, button, a, input")) return;
    const onGrip = !!e.target.closest(".grip");
    if (e.pointerType !== "mouse" && !onGrip) return;
    if (onGrip) e.preventDefault();
    const r = card.getBoundingClientRect();
    drag = { card, id: card.dataset.id, x0: e.clientX, y0: e.clientY, dx: e.clientX - r.left, dy: e.clientY - r.top, w: r.width, started: false, over: null };
  });
  document.addEventListener("pointermove", e => {
    if (!drag) return;
    if (!drag.started) {
      if (Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) < 6) return;
      drag.started = true;
      drag.ghost = drag.card.cloneNode(true); drag.ghost.classList.add("ghost"); drag.ghost.style.width = drag.w + "px";
      document.body.appendChild(drag.ghost); drag.card.classList.add("placeholder"); document.body.classList.add("dragging");
    }
    e.preventDefault();
    drag.ghost.style.left = (e.clientX - drag.dx) + "px"; drag.ghost.style.top = (e.clientY - drag.dy) + "px";
    const el = document.elementFromPoint(e.clientX, e.clientY);
    const col = el && el.closest(".col");
    if (drag.over && drag.over !== col) drag.over.classList.remove("over");
    if (col) col.classList.add("over"); drag.over = col;
    const board = $("#board");
    if (board) {
      const br = board.getBoundingClientRect();
      if (e.clientX < br.left + 40) board.scrollLeft -= 14; else if (e.clientX > br.right - 40) board.scrollLeft += 14;
    }
  }, { passive: false });
  function endDrag() {
    if (!drag) return;
    const d = drag; drag = null;
    if (!d.started) return;
    d.ghost.remove(); d.card.classList.remove("placeholder"); document.body.classList.remove("dragging");
    if (d.over) d.over.classList.remove("over");
    suppressClick = true; setTimeout(() => { suppressClick = false; }, 50);
    if (d.over && d.over.dataset.stage) moveDeal(d.id, d.over.dataset.stage);
  }
  document.addEventListener("pointerup", endDrag);
  document.addEventListener("pointercancel", () => { if (drag && drag.started) { drag.over = null; } endDrag(); });

  // ---------- Google connection ----------
  async function connectGoogle() {
    const id = ($("#clientId") && $("#clientId").value.trim()) || clientId();
    if (!id) { toast("Paste your Google OAuth Client ID in Settings first"); location.hash = "#/settings"; return; }
    local.set("clientId", id);
    try {
      setSync("Signing in…");
      if (!G.hasToken()) await G.signIn(id);
      await loadGoogle(true);
    } catch (e) { setSync(e.noAccess ? "No access" : "Not connected", true); toast(e.message); }
  }
  // CRM-019: work in a Sheet another person shared. Must start from a click (may open the sign-in popup).
  async function useShared() {
    if (G.isBusy()) { toast("Still saving. Try again in a moment."); return; }
    const id = ($("#clientId") && $("#clientId").value.trim()) || clientId();
    if (!id) { toast("Paste your Google OAuth Client ID in Settings first"); return; }
    local.set("clientId", id);
    const back = () => googleReady ? setSync("Synced") : setSync("Not connected", true);
    try {
      if (!G.hasToken()) { setSync("Signing in…"); await G.signIn(id); }
      setSync("Pick a Sheet…");
      const picked = await G.pickSheet(id);
      if (!picked) return back();
      if (G.isBusy()) { back(); toast("Still saving. Try again in a moment."); return; }
      await G.useSharedSheet(picked);
      dropGoogleData(); render();
      await loadGoogle(false);
      toast("Connected to the shared Sheet");
    } catch (e) { back(); toast(e.message); }
  }
  // Clear the loaded contacts and stop saving until a Sheet is loaded again.
  function dropGoogleData() { googleReady = false; S = { contacts: [], deals: [], activities: [], settings: {} }; sel.clear(); fuSel.clear(); }
  async function loadGoogle(interactive) {
    setSync("Loading…");
    const data = await G.load(!!interactive);
    const wasDemo = local.get("data", null);
    S = { contacts: data.contacts, deals: data.deals, activities: data.activities, settings: data.settings || {} };
    googleReady = true; lastLoad = Date.now();
    fixSheetIds().forEach(persist);
    $("#banner").hidden = true;
    if (data.created && interactive && wasDemo && wasDemo.contacts && wasDemo.contacts.length) {
      const copy = await modal(`<h2>New Google Sheet created</h2><p>Start with an empty CRM, or copy what's on this device into it?</p><div class="actions"><button class="btn" data-m="cancel">Start empty</button><button class="btn primary" data-m="ok">Copy this device's data</button></div>`);
      if (copy) { S = { ...wasDemo, settings: wasDemo.settings || {} }; ["contacts", "deals", "activities", "settings"].forEach(persist); }
    }
    setSync("Synced"); render();
  }
  function onGoogleStatus(st, msg) {
    if (demoTab) return;
    if (st === "saving") setSync("Saving…");
    else if (st === "saved") setSync("Synced");
    else if (st === "error") { setSync("Not saved", true); toast("Couldn't save to Google: " + msg); }
    else if (st === "signedout") { googleReady = false; $("#banner").hidden = true; setSync("Google disconnected", true); render(); }
    else if (st === "sheet") { if (source() === "google") { dropGoogleData(); render(); if (G.hasToken()) loadGoogle(false).catch(e => { if (!e.noAccess) setSync("Not connected", true); }); } }
    else if (st === "noaccess") {
      dropGoogleData(); setSync("No access", true); render();
      const bn = $("#banner"); bn.innerHTML = `<span>You don't have access to the shared CRM Sheet any more. Ask its owner to share it with you again, or change Sheets in Settings.</span><a class="btn cta small" href="#/settings">Settings</a>`; bn.hidden = false;
    }
    else if (st === "token") { if (source() === "google" && !googleReady) loadGoogle(false).catch(e => { if (!e.noAccess) setSync("Not connected", true); }); }
    else if (st === "expired") {
      googleReady = false; setSync("Reconnect needed", true);
      const bn = $("#banner"); bn.innerHTML = `<span>Your Google session timed out. Changes since then aren't saved yet.</span><button class="btn cta small" data-act="g-connect">Reconnect</button>`; bn.hidden = false;
    }
  }
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible" || source() !== "google" || !googleReady) return;
    if (Date.now() - lastLoad < 60000 || G.isBusy()) return;
    const ae = document.activeElement; if (ae && /INPUT|TEXTAREA|SELECT/.test(ae.tagName)) return;
    loadGoogle(false).catch(() => {});
  });

  // ---------- boot ----------
  function applyTheme() {
    const t = C.theme || {}; const r = document.documentElement.style;
    const map = { bg: "--bg", surface: "--surface", ink: "--ink", inkDeep: "--ink-deep", accent: "--accent", cta: "--cta", success: "--success", danger: "--danger", muted: "--muted", fontDisplay: "--font-display", fontBody: "--font-body" };
    Object.entries(map).forEach(([k, v]) => { if (t[k]) r.setProperty(v, t[k]); });
    $("#brandName").textContent = C.appName;
    if (C.logo) { const img = $("#brandLogo"); img.src = C.logo; img.alt = C.businessName; img.hidden = false; $("#brandName").classList.add("sr-name"); }
    const mt = document.querySelector('meta[name="theme-color"]'); if (mt && t.ink) mt.content = t.ink;
  }
  // CRM-013: always-visible "Sample data" banner while the CRM runs on demo data.
  function showDemoBanner() {
    let el = document.getElementById("demoBanner");
    if (source() !== "demo") { if (el) el.remove(); return; }
    if (!el) { el = document.createElement("div"); el.id = "demoBanner"; el.className = "demo-banner"; el.setAttribute("role", "note"); document.querySelector(".topbar").after(el); }
    el.innerHTML = `<strong>Sample data</strong><span>${demoTab ? "Made-up contacts for this demo. Nothing here touches a real Google Sheet or Calendar." : "Made-up contacts stored on this device. Connect Google in Settings to use your own data."}</span>`;
  }
  async function boot() {
    applyTheme();
    showDemoBanner();
    G.init(C, SCHEMA, onGoogleStatus);
    if (source() === "google") {
      S = { contacts: [], deals: [], activities: [], settings: {} };
      if (G.hasToken()) { try { await loadGoogle(false); } catch (e) { setSync(e.noAccess ? "No access" : "Not connected", true); render(); } }
      else { setSync("Not connected", true); render(); }
    } else { S = Demo.load(); setSync(demoLabel()); render(); }
  }

  // test/automation hook (read-only helpers)
  window.CRM = { get state() { return S; }, forecast, bySource, followups, dealValue, dealProb, stages, weekRange, today, csvCell, icsText, moveDeal, render };
  boot();
})();
