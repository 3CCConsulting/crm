"""CRM QA suite: 45 test cases, each run at desktop (1280x800) and phone (390x844, touch)."""
import asyncio, json, re, sys, time, traceback
from datetime import date, timedelta
from playwright.async_api import async_playwright

BASE = "http://localhost:8765/"
WIDTHS = {"desktop": dict(viewport={"width": 1280, "height": 800}), "phone": dict(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True, device_scale_factor=2)}
TESTS = []
def test(tid, name):
    def deco(fn): TESTS.append((tid, name, fn)); return fn
    return deco

class Fail(Exception): pass
NOTES = []
def note(x): NOTES.append(str(x))
def check(cond, msg):
    if not cond: raise Fail(msg)

async def go(pg, route="board", query=""):
    await pg.goto(BASE + query + "#/" + route)
    await pg.wait_for_selector("#view h1, #view .empty", timeout=6000)
async def nav(pg, route):
    await pg.evaluate(f"location.hash = '#/{route}'")
    await pg.wait_for_timeout(120)
async def state(pg): return await pg.evaluate("JSON.parse(JSON.stringify(CRM.state))")
def today(): return date.today().isoformat()
async def click(pg, sel, w):
    loc = pg.locator(sel).first
    await loc.scroll_into_view_if_needed()
    if w == "phone": await loc.tap()
    else: await loc.click()
    await pg.wait_for_timeout(120)

async def mouse_drag(pg, src_sel, dst_sel):
    s = await pg.locator(src_sel).bounding_box(); d = await pg.locator(dst_sel).bounding_box()
    sx, sy = s["x"] + s["width"] / 2, s["y"] + 18
    dx, dy = d["x"] + d["width"] / 2, d["y"] + 60
    await pg.mouse.move(sx, sy); await pg.mouse.down()
    for i in range(1, 16): await pg.mouse.move(sx + (dx - sx) * i / 15, sy + (dy - sy) * i / 15)
    await pg.mouse.up(); await pg.wait_for_timeout(200)

async def touch_drag(pg, deal_id, stage):
    """Touch-pointer drag from a card's grip handle to a column (target clipped into the viewport)."""
    await pg.evaluate("""([id, stage]) => {
      const grip = document.querySelector(`.card[data-id="${id}"] .grip`);
      grip.scrollIntoView({block: 'center', inline: 'nearest'});
      const r = grip.getBoundingClientRect(); const x = r.left + r.width / 2, y = r.top + r.height / 2;
      const c = document.querySelector(`.col[data-stage="${stage}"]`).getBoundingClientRect();
      const tx = Math.max(c.left + 10, Math.min(c.right - 10, innerWidth - 8)), ty = Math.min(c.top + 40, innerHeight - 80);
      const ev = (type, px, py, t) => t.dispatchEvent(new PointerEvent(type, {bubbles: true, cancelable: true, pointerType: 'touch', pointerId: 7, isPrimary: true, button: 0, buttons: 1, clientX: px, clientY: py}));
      ev('pointerdown', x, y, grip);
      for (let i = 1; i <= 12; i++) ev('pointermove', x + (tx - x) * i / 12, y + (ty - y) * i / 12, document);
      ev('pointerup', tx, ty, document);
    }""", [deal_id, stage])
    await pg.wait_for_timeout(250)

async def drag(pg, w, deal_id, stage):
    if w == "phone": await touch_drag(pg, deal_id, stage)
    else: await mouse_drag(pg, f'.card[data-id="{deal_id}"]', f'.col[data-stage="{stage}"]')

async def read_download(pg, trigger):
    async with pg.expect_download() as dl:
        await trigger()
    d = await dl.value
    with open(await d.path(), "rb") as f: data = f.read()
    return d.suggested_filename, data.decode("utf-8")

# ------------------------------------------------------------------ tests
@test(1, "App loads with no errors; pipeline shows 5 stage columns")
async def t1(pg, w, errs):
    await go(pg)
    cols = await pg.locator(".col").count()
    names = await pg.locator(".col-head h2").all_inner_texts()
    check(cols == 5, f"expected 5 columns, got {cols}")
    check([n.split(" (")[0] for n in names] == ["Lead", "Discovery Call", "Proposal Sent", "Won", "Lost"], f"column names {names}")
    check(not errs, f"console errors: {errs}")
    note(f"{cols} columns: " + ", ".join(n.split(" (")[0] for n in names) + f"; console errors: {len(errs)}")

@test(2, "CCC branding: logo shown, Archivo headings, brand navy")
async def t2(pg, w, errs):
    await go(pg)
    check(await pg.locator("#brandLogo").is_visible(), "logo not visible")
    nat = await pg.evaluate("document.querySelector('#brandLogo').naturalWidth")
    check(nat > 0, "logo image failed to load")
    ff = await pg.evaluate("getComputedStyle(document.querySelector('h1')).fontFamily")
    check("Archivo" in ff, f"h1 font {ff}")
    await pg.evaluate("document.fonts.ready")
    check(await pg.evaluate("document.fonts.check('800 20px Archivo')"), "Archivo font not loaded")
    ink = await pg.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--ink').trim()")
    check(ink.upper() == "#1B3A5C", f"--ink {ink}")
    note(f"logo loaded ({nat}px source width); heading font {ff.split(',')[0]}; brand navy {ink}")

@test(3, "Neutral template config: no logo, own name and colors, no A&D field")
async def t3(pg, w, errs):
    await go(pg, "board", "?config=example")
    check(await pg.locator("#brandLogo").is_hidden(), "logo should be hidden")
    check((await pg.locator("#brandName").inner_text()) == "CRM", "app name")
    acc = await pg.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--accent').trim()")
    check(acc.upper() == "#2563EB", f"accent {acc}")
    await nav(pg, "contact/c8")
    check(await pg.locator("input[name=adFlag]").count() == 0, "A&D checkbox present in template")
    check(await pg.locator("#adAlert").count() == 0, "A&D alert present in template")
    check(not errs, f"console errors: {errs}")
    note(f"name 'CRM'; no logo; accent {acc}; A&D checkbox 0; X1b alert 0")

@test(4, "Navigation reaches every page; no sideways page overflow")
async def t4(pg, w, errs):
    await go(pg)
    for key, h1 in [("contacts", "Contacts"), ("followups", "Follow-ups"), ("forecast", "Revenue forecast"), ("settings", "Settings"), ("board", "Pipeline")]:
        await click(pg, f'.mainnav a[data-nav="{key}"]', w)
        got = await pg.locator("#view h1").first.inner_text()
        check(got == h1, f"{key}: h1 {got}")
        check(await pg.locator(f'.mainnav a[data-nav="{key}"].active').count() == 1, f"{key} not active")
        over = await pg.evaluate("document.documentElement.scrollWidth - innerWidth")
        check(over <= 1, f"{key}: page overflows by {over}px")
        note(f"{key}: ok, overflow {over}px")
    pos = await pg.evaluate("getComputedStyle(document.querySelector('.mainnav')).position")
    check(pos == ("fixed" if w == "phone" else "static"), f"nav position {pos}")
    note(f"nav bar {'bottom (fixed)' if pos == 'fixed' else 'top'}")

@test(5, "Column counts and totals match the data")
async def t5(pg, w, errs):
    await go(pg)
    s = await state(pg)
    for st in ["lead", "call", "proposal", "won", "lost"]:
        ds = [d for d in s["deals"] if d["stage"] == st]
        tot = sum(float(d["amount"] or 0) * (float(d["months"] or 12) if d["valueType"] == "retainer" else 1) for d in ds)
        head = await pg.locator(f'.col[data-stage="{st}"] .col-head').inner_text()
        check(f"({len(ds)})" in head, f"{st}: count not in '{head}'")
        check(f"${tot:,.0f}" in head, f"{st}: total ${tot:,.0f} not in '{head}'")
        note(f"{st}: {len(ds)} deals ${tot:,.0f}")

@test(6, "Drag a deal from Lead to Discovery Call")
async def t6(pg, w, errs):
    await go(pg)
    await drag(pg, w, "d3", "call")
    s = await state(pg)
    check(next(d for d in s["deals"] if d["id"] == "d3")["stage"] == "call", "d3 not moved to call")
    check(await pg.locator('.col[data-stage="call"] .card[data-id="d3"]').count() == 1, "card not in Discovery Call column")
    note("d3 saved as Discovery Call; card in that column" + (" (finger drag on grip)" if w == "phone" else " (mouse drag)"))

@test(7, "Dropping on Lost asks for a reason and records it")
async def t7(pg, w, errs):
    await go(pg)
    if w == "phone": await pg.evaluate("document.querySelector('#board').scrollLeft = 99999"); await pg.wait_for_timeout(150)
    await drag(pg, w, "d4", "lost")
    check(await pg.locator("#modal:not([hidden]) #lostReason").count() == 1, "lost-reason dialog did not open")
    await pg.select_option("#lostReason", "Price")
    await click(pg, '#modal [data-m="ok"]', w)
    d = next(d for d in (await state(pg))["deals"] if d["id"] == "d4")
    check(d["stage"] == "lost" and d["lostReason"] == "Price" and d["closedDate"] == today(), f"d4 {d['stage']} {d['lostReason']} {d['closedDate']}")
    note(f"dialog opened; d4 stage={d['stage']}, reason={d['lostReason']}, closed={d['closedDate']}")

@test(8, "Cancelling the lost-reason dialog leaves the deal where it was")
async def t8(pg, w, errs):
    await go(pg)
    await pg.select_option('select[data-move="d1"]', "lost")
    await pg.wait_for_timeout(150)
    check(await pg.locator("#modal:not([hidden])").count() == 1, "dialog did not open")
    await click(pg, '#modal [data-m="cancel"]', w)
    d = next(d for d in (await state(pg))["deals"] if d["id"] == "d1")
    check(d["stage"] == "proposal", f"d1 stage {d['stage']}")
    check(await pg.locator('.col[data-stage="proposal"] .card[data-id="d1"]').count() == 1, "card left its column")
    note(f"dialog opened, cancelled; d1 stage={d['stage']}")

@test(9, "Stage menu on a card moves it to Won and stamps the close date")
async def t9(pg, w, errs):
    await go(pg)
    before = await pg.locator('.col[data-stage="won"] .card').count()
    await pg.select_option('select[data-move="d10"]', "won"); await pg.wait_for_timeout(200)
    d = next(d for d in (await state(pg))["deals"] if d["id"] == "d10")
    check(d["stage"] == "won" and d["closedDate"] == today(), f"d10 {d['stage']} {d['closedDate']}")
    check(await pg.locator('.col[data-stage="won"] .card').count() == before + 1, "Won column count did not go up")
    note(f"d10 stage={d['stage']}, closed={d['closedDate']}; Won cards {before} -> {before + 1}")

@test(10, "Moving a deal writes an entry to the contact's activity log")
async def t10(pg, w, errs):
    await go(pg)
    await pg.select_option('select[data-move="d9"]', "proposal"); await pg.wait_for_timeout(150)
    await nav(pg, "contact/c10")
    first = await pg.locator(".log li").first.inner_text()
    check("Moved" in first and "Proposal Sent" in first, f"latest log entry: {first}")
    note("latest log: " + " ".join(first.split()))

@test(11, "Tapping or clicking a card opens the deal page")
async def t11(pg, w, errs):
    await go(pg)
    await click(pg, '.card[data-id="d2"] .t', w)
    check((await pg.evaluate("location.hash")) == "#/deal/d2", "did not navigate to deal")
    check("Bluegrass" in await pg.locator("#view h1").inner_text(), "wrong deal page")
    note("opened #/deal/d2: " + await pg.locator("#view h1").inner_text())

@test(12, "New deal form validates, then creates the deal on the board")
async def t12(pg, w, errs):
    await go(pg, "deal/new")
    n0 = len((await state(pg))["deals"])
    await click(pg, '#dform button[type=submit]', w)
    check(len((await state(pg))["deals"]) == n0, "created a deal with empty form")
    await pg.fill("#dform [name=title]", "Test Co: Starter package")
    await pg.select_option("#dform [name=contactId]", "c6")
    await pg.select_option("#dform [name=stage]", "call")
    await pg.fill("#dform [name=amount]", "1234")
    await click(pg, '#dform button[type=submit]', w)
    s = await state(pg)
    d = [x for x in s["deals"] if x["title"] == "Test Co: Starter package"]
    check(len(d) == 1 and d[0]["stage"] == "call" and d[0]["amount"] == "1234", "deal not saved correctly")
    check((await pg.evaluate("location.hash")) == "#/board", "did not return to board")
    check(await pg.locator(f'.col[data-stage="call"] .card[data-id="{d[0]["id"]}"]').count() == 1, "not shown in column")
    note(f"empty submit: {n0} -> {n0} deals; saved: stage={d[0]['stage']}, amount={d[0]['amount']}; shown in Discovery Call")

@test(13, "Retainer deal: months field appears and value = monthly x months")
async def t13(pg, w, errs):
    await go(pg, "deal/new/c5")
    check(await pg.locator("#monthsWrap").is_hidden(), "months visible for one-time")
    await pg.select_option("#dform [name=valueType]", "retainer")
    check(await pg.locator("#monthsWrap").is_visible(), "months hidden for retainer")
    await pg.fill("#dform [name=title]", "Retainer test"); await pg.fill("#dform [name=amount]", "250"); await pg.fill("#dform [name=months]", "6")
    await click(pg, '#dform button[type=submit]', w)
    d = next(x for x in (await state(pg))["deals"] if x["title"] == "Retainer test")
    v = await pg.evaluate(f"CRM.dealValue(CRM.state.deals.find(x => x.id === '{d['id']}'))")
    check(v == 1500, f"value {v}")
    check("$1,500" in await pg.locator(f'.card[data-id="{d["id"]}"]').inner_text(), "card does not show $1,500")
    note(f"months field shown for retainer only; value ${v:,.0f}; card shows $1,500")

@test(14, "Win-chance override on a deal changes the weighted forecast")
async def t14(pg, w, errs):
    await go(pg)
    w0 = await pg.evaluate("CRM.forecast().weighted")
    await nav(pg, "deal/d7")
    await pg.fill("#dform [name=probability]", "90")
    await click(pg, '#dform button[type=submit]', w)
    w1 = await pg.evaluate("CRM.forecast().weighted")
    check(abs((w1 - w0) - 3500 * 0.40) < 0.01, f"weighted moved {w1 - w0}, expected 1400")
    await nav(pg, "forecast")
    check(f"${round(w1):,}" in await pg.locator("#k-weighted").inner_text(), "forecast tile not updated")
    note(f"weighted ${w0:,.2f} -> ${w1:,.2f} (change ${w1 - w0:,.2f}, expected $1,400.00)")

@test(15, "Google mode (mocked APIs): connect, create Sheet, save, push Calendar event")
async def t15(pg, w, errs):
    await pg.add_init_script("""
      window.__calls = [];
      window.google = { accounts: { oauth2: { initTokenClient: (o) => ({ requestAccessToken: () => setTimeout(() => o.callback({access_token: 'tok', expires_in: 3600}), 10) }), revoke: () => {} } } };
      const realFetch = window.fetch;
      window.fetch = async (url, opts = {}) => {
        url = String(url);
        if (!/googleapis\\.com/.test(url)) return realFetch(url, opts);
        window.__calls.push({url, method: opts.method || 'GET', body: opts.body || '', auth: (opts.headers || {}).Authorization});
        const J = (o) => new Response(JSON.stringify(o), {status: 200, headers: {'Content-Type': 'application/json'}});
        if (url.includes('/drive/v3/files')) return J({files: []});
        if (url.endsWith('/v4/spreadsheets')) return J({spreadsheetId: 'SHEET1'});
        if (url.includes('values:batchGet')) return J({valueRanges: [{values: [['id','name']]}, {values: []}, {values: []}, {values: []}]});
        if (url.includes('/calendar/v3/')) return J({id: 'EVT1'});
        return J({});
      };
    """)
    await pg.goto(BASE + "#/settings"); await pg.wait_for_selector("#view h1")
    await pg.evaluate("localStorage.setItem('ccc-crm.clientId', JSON.stringify('test.apps.googleusercontent.com'))")
    await pg.check("input[name=src][value=google]"); await pg.wait_for_timeout(100)
    # avoid loading the real GSI script: mark it present
    await pg.evaluate("const s=document.createElement('script'); s.src='https://accounts.google.com/gsi/client'; document.head.appendChild(s)")
    await click(pg, '[data-act="g-connect"]', w)
    await pg.wait_for_selector("#modal:not([hidden])", timeout=4000)  # copy-or-empty prompt (device has demo data)
    await click(pg, '#modal [data-m="cancel"]', w)                   # start empty
    await pg.wait_for_timeout(200)
    check("Connected" in await pg.locator("#datasrc").inner_text(), "not shown as connected")
    calls = await pg.evaluate("window.__calls")
    check(any(c["url"].endswith("/v4/spreadsheets") and c["method"] == "POST" for c in calls), "sheet not created")
    check(all(c["auth"] == "Bearer tok" for c in calls), "missing auth header")
    await nav(pg, "contact/new")
    await pg.fill("#cform [name=name]", "Sheet Person"); await pg.fill("#cform [name=nextStep]", "Call"); await pg.fill("#cform [name=nextDue]", "2030-01-15")
    await click(pg, '#cform button[type=submit]', w)
    await pg.wait_for_timeout(900)
    calls = await pg.evaluate("window.__calls")
    put = [c for c in calls if c["method"] == "PUT" and "Contacts" in c["url"]]
    check(put, "no write to Contacts tab")
    body = json.loads(put[-1]["body"])
    check(body["values"][0][0] == "id" and any("Sheet Person" in r for r in body["values"][1:]), "Contacts write missing header or row")
    calls = await pg.evaluate("window.__calls")
    ev = [c for c in calls if "/calendar/v3/" in c["url"] and c["method"] == "POST"]
    check(ev, "no calendar POST")
    e = json.loads(ev[-1]["body"])
    check(e["start"]["dateTime"] == "2030-01-15T09:00:00" and e["end"]["dateTime"] == "2030-01-15T09:15:00", f"times {e['start']} {e['end']}")
    check(e["reminders"]["overrides"][0] == {"method": "popup", "minutes": 15}, "reminder wrong")
    s = await state(pg)
    check(any(c.get("calEventId") == "EVT1" for c in s["contacts"]), "event id not stored")
    note(f"{len(calls)} API calls, all with token; sheet created; Contacts write {len(body['values']) - 1} row(s) + header; event {e['start']['dateTime']} to {e['end']['dateTime']}, popup 15 min; event id saved")

@test(16, "Contacts list: all shown, search and type filter work")
async def t16(pg, w, errs):
    await go(pg, "contacts")
    check(await pg.locator("#clist a.row").count() == 13, "not 13 contacts")
    await pg.fill("#cq", "riverbend")
    check(await pg.locator("#clist a.row").count() == 1, "search 'riverbend' should match 1")
    await pg.fill("#cq", "plumbing")  # matches company names and the HVAC / plumbing / electrical industry
    s = await state(pg)
    exp = sum(1 for c in s["contacts"] if "plumbing" in " ".join([c["name"], c["company"], c["email"], c["tags"], c["industry"], c["phone"]]).lower())
    check(exp >= 2 and await pg.locator("#clist a.row").count() == exp, f"search 'plumbing' should match {exp} (company + industry)")
    await pg.fill("#cq", "")
    await pg.select_option("#ctype", "Referral partner")
    n = await pg.locator("#clist a.row").count()
    check(n == 2, f"referral partners {n}")
    note(f"13 shown; 'riverbend' 1; 'plumbing' {exp}; Referral partner filter {n}")

@test(17, "New contact: name required; text is escaped (no script injection)")
async def t17(pg, w, errs):
    await go(pg, "contact/new")
    await click(pg, '#cform button[type=submit]', w)
    check((await pg.evaluate("location.hash")) == "#/contact/new", "saved without a name")
    evil = '<img src=x onerror="window.__xss=1">Evil'
    await pg.fill("#cform [name=name]", evil); await pg.fill("#cform [name=company]", "Acme & Sons")
    await pg.select_option("#cform [name=source]", "LinkedIn"); await pg.select_option("#cform [name=industry]", "Retail")
    await click(pg, '#cform button[type=submit]', w)
    check(re.match(r"#/contact/\w+", await pg.evaluate("location.hash")) and "new" not in await pg.evaluate("location.hash"), "did not open new contact")
    check((await pg.locator("#view h1").inner_text()) == evil, "name not shown as plain text")
    check(await pg.evaluate("window.__xss") is None, "script executed")
    await nav(pg, "contacts")
    check(await pg.evaluate("window.__xss") is None, "script executed on list")
    note("empty name blocked; HTML name shown as plain text; script never ran (page and list)")

@test(18, "Contact page shows lead source, industry, last contact and A&D warning")
async def t18(pg, w, errs):
    await go(pg, "contact/c8")
    check((await pg.input_value("#cform [name=source]")) == "Cold outreach", "lead source")
    check((await pg.input_value("#cform [name=industry]")) == "Aerospace & defense", "industry")
    check("Last contacted" in await pg.locator("#view .page-head").inner_text(), "last contacted missing")
    check(await pg.locator("#adAlert").is_visible(), "A&D alert missing")
    check("X1b" in await pg.locator("#adAlert").inner_text(), "alert text")
    await nav(pg, "deal/d7")
    check("X1b" in await pg.locator("#view .alert").inner_text(), "A&D alert missing on proposal-stage deal")
    note("source=Cold outreach; industry=Aerospace & defense; last contacted shown; X1b alert on contact and deal")

@test(19, "Edits to a contact persist after reload")
async def t19(pg, w, errs):
    await go(pg, "contact/c2")
    await pg.fill("#cform [name=title]", "Plant Manager"); await pg.fill("#cform [name=tags]", "weld, hot lead")
    await pg.check("#cform [name=optIn]")
    await click(pg, '#cform button[type=submit]', w)
    await pg.reload(); await pg.wait_for_selector("#view h1")
    check((await pg.input_value("#cform [name=title]")) == "Plant Manager", "title not persisted")
    check((await pg.input_value("#cform [name=tags]")) == "weld, hot lead", "tags not persisted")
    check(await pg.is_checked("#cform [name=optIn]"), "opt-in not persisted")
    check((await pg.input_value("#cform [name=optInDate]")) != "", "opt-in date not auto-filled")
    note("after reload: title=Plant Manager; tags=weld, hot lead; opt-in on; opt-in date " + await pg.input_value("#cform [name=optInDate]"))

@test(20, "Logging an activity shows it first and updates last contacted")
async def t20(pg, w, errs):
    await go(pg, "contact/c6")
    check("No activity" in await pg.locator("#view .page-head").inner_text(), "precondition")
    nw = await pg.locator("#actform [name=text]").evaluate("e => e.getBoundingClientRect().width")
    check(nw >= 180, f"note box too narrow to type in: {nw}px")
    await pg.select_option("#actform [name=type]", "Call"); await pg.fill("#actform [name=text]", "Left voicemail, will try Friday")
    await click(pg, '#actform button[type=submit]', w)
    first = await pg.locator(".log li").first.inner_text()
    check("Left voicemail" in first and first.startswith("Call"), f"first entry {first}")
    check("Last contacted" in await pg.locator("#view .page-head").inner_text(), "last contacted not updated")
    note(f"note box {nw:.0f}px; first entry: " + " ".join(first.split())[:60])

@test(21, "Next step saves; a past due date shows as overdue")
async def t21(pg, w, errs):
    await go(pg, "contact/c12")
    past = (date.today() - timedelta(days=3)).isoformat()
    await pg.fill("#nextform [name=nextStep]", "Send referral thank-you"); await pg.fill("#nextform [name=nextDue]", past)
    await click(pg, '#nextform button[type=submit]', w)
    c = next(x for x in (await state(pg))["contacts"] if x["id"] == "c12")
    check(c["nextStep"] == "Send referral thank-you" and c["nextDue"] == past, "next step not saved")
    check(await pg.locator("#nextform .pill.bad").count() == 1, "overdue badge missing")
    note(f"saved due {past}; overdue badge shown")

@test(22, "Marking a next step done logs it and clears it from follow-ups")
async def t22(pg, w, errs):
    await go(pg, "followups")
    check(await pg.locator('#fu-overdue [data-cid="c3"]').count() == 1, "precondition: c3 overdue")
    await click(pg, '#fu-overdue [data-act="fu-done"][data-id="c3"]', w)
    check(await pg.locator('[data-cid="c3"]').count() == 0, "c3 still listed")
    s = await state(pg)
    c = next(x for x in s["contacts"] if x["id"] == "c3")
    check(c["nextStep"] == "" and c["nextDue"] == "", "next step not cleared")
    check(any(a["contactId"] == "c3" and a["text"].startswith("Done:") for a in s["activities"]), "done not logged")
    note("c3 removed from list; next step cleared; 'Done:' logged")

@test(23, "Calendar file (.ics) has the right date, 9:00 start and 15-min reminder")
async def t23(pg, w, errs):
    await go(pg, "contact/c1")
    due = (await state(pg))["contacts"][0]["nextDue"]
    name, text = await read_download(pg, lambda: click(pg, '[data-act="cal"]', w))
    check(name.endswith(".ics"), f"file {name}")
    check(f"DTSTART:{due.replace('-', '')}T090000" in text, "DTSTART wrong")
    check(f"DTEND:{due.replace('-', '')}T091500" in text, "DTEND wrong")
    check("TRIGGER:-PT15M" in text and "SUMMARY:Follow up: Dana Whitfield (Ridgeline Roofing)" in text, "alarm/summary wrong")
    check(text.startswith("BEGIN:VCALENDAR") and "\r\n" in text, "not a valid iCalendar file")
    note(f"{name}: DTSTART {due.replace('-', '')}T090000, DTEND T091500, TRIGGER -PT15M")

@test(24, "Follow-ups: overdue / this-week buckets and badge count are right")
async def t24(pg, w, errs):
    await go(pg, "followups")
    ws, we = await pg.evaluate("CRM.weekRange()")
    t = today()
    s = await state(pg)
    od = {c["id"] for c in s["contacts"] if c["nextStep"] and c["nextDue"] and c["nextDue"] < t}
    wk = {c["id"] for c in s["contacts"] if c["nextStep"] and c["nextDue"] and t <= c["nextDue"] <= we}
    got_od = set(await pg.locator("#fu-overdue [data-cid]").evaluate_all("els => els.map(e => e.dataset.cid)"))
    got_wk = set(await pg.locator("#fu-week [data-cid]").evaluate_all("els => els.map(e => e.dataset.cid)"))
    check(got_od == od, f"overdue {got_od} vs {od}")
    check(got_wk == wk, f"week {got_wk} vs {wk}")
    badge = await pg.locator("#fuBadge").inner_text()
    check(badge == str(len(od) + len(wk)), f"badge {badge}")
    check(date.fromisoformat(ws).weekday() == 0 and (date.fromisoformat(we) - date.fromisoformat(ws)).days == 6, "week not Mon-Sun")
    note(f"week {ws} to {we}; overdue {sorted(od)}; this week {sorted(wk)}; badge {badge}")

@test(25, "Follow-ups flags open deals that have no next step")
async def t25(pg, w, errs):
    await go(pg, "followups")
    txt = await pg.locator("#fu-none").inner_text()
    check("Jorge Alvarez" in txt, "Copperleaf contact with open deal and no next step not flagged")
    check("Sam Porter" not in txt, "contact without open deal wrongly flagged")
    note("Jorge Alvarez flagged; Sam Porter (no open deal) not flagged")

@test(26, "Forecast tiles match an independent calculation")
async def t26(pg, w, errs):
    await go(pg, "forecast")
    s = await state(pg)
    probs = {"lead": 10, "call": 25, "proposal": 50}
    val = lambda d: float(d["amount"] or 0) * (float(d["months"] or 12) if d["valueType"] == "retainer" else 1)
    open_ = [d for d in s["deals"] if d["stage"] in probs]
    pipe = sum(val(d) for d in open_)
    wtd = sum(val(d) * (float(d["probability"]) if d["probability"] else probs[d["stage"]]) / 100 for d in open_)
    won = sum(1 for d in s["deals"] if d["stage"] == "won"); lost = sum(1 for d in s["deals"] if d["stage"] == "lost")
    check(f"${round(pipe):,}" in await pg.locator("#k-pipeline").inner_text(), f"pipeline expected ${pipe:,.0f}")
    check(f"${round(wtd):,}" in await pg.locator("#k-weighted").inner_text(), f"weighted expected ${wtd:,.0f}")
    check(f"{round(100 * won / (won + lost))}%" in await pg.locator("#k-winrate").inner_text(), "win rate")
    m = date.today().strftime("%Y-%m")
    wm = sum(val(d) for d in s["deals"] if d["stage"] == "won" and d["closedDate"][:7] == m)
    check(f"${round(wm):,}" in await pg.locator("#k-wonmonth").inner_text(), f"won this month expected ${wm:,.0f}")
    note(f"pipeline ${pipe:,.0f}; weighted ${wtd:,.0f}; win rate {round(100 * won / (won + lost))}%; won this month ${wm:,.0f}: all match tiles")

@test(27, "Next-3-months forecast: past-due deals land in the current month")
async def t27(pg, w, errs):
    await go(pg, "forecast")
    f = await pg.evaluate("CRM.forecast()")
    s = await state(pg)
    probs = {"lead": 10, "call": 25, "proposal": 50}
    val = lambda d: float(d["amount"] or 0) * (float(d["months"] or 12) if d["valueType"] == "retainer" else 1)
    cur = date.today().strftime("%Y-%m")
    exp_cur = sum(val(d) * (float(d["probability"]) if d["probability"] else probs[d["stage"]]) / 100 for d in s["deals"] if d["stage"] in probs and d["expectedClose"][:7] <= cur)
    check(abs(f["months"][0]["weighted"] - exp_cur) < 0.01, f"current month {f['months'][0]['weighted']} vs {exp_cur}")
    check(await pg.locator("#months .bar").count() == 3, "not 3 month bars")
    fw = max(await pg.locator("#months .fill").evaluate_all("es => es.map(e => e.getBoundingClientRect().width)"))   # which month is largest depends on today's date
    tw = await pg.locator("#months .track").first.evaluate("e => e.getBoundingClientRect().width")
    check(fw > 0 and abs(fw - tw) < 2, f"largest month bar should fill its track: {fw} of {tw}px")
    stale = await pg.locator("#stale").inner_text()
    check("Ironwood" in stale, "past-due Ironwood deal not listed")
    note(f"current month ${f['months'][0]['weighted']:,.2f} (expected ${exp_cur:,.2f}); largest bar {fw:.0f}/{tw:.0f}px; Ironwood listed past due")

@test(28, "Contacts CSV: all rows, proper quoting, formula guard")
async def t28(pg, w, errs):
    await go(pg, "contact/new")
    await pg.fill("#cform [name=name]", '=HYPERLINK("http://x","click")'); await pg.fill("#cform [name=company]", 'Smith, "Jr" & Co')
    await click(pg, '#cform button[type=submit]', w)
    await nav(pg, "contacts")
    name, text = await read_download(pg, lambda: click(pg, '[data-act="export-contacts"]', w))
    check(name.startswith("contacts-") and name.endswith(".csv"), name)
    check(text.startswith("﻿Name,Company,Title,Email"), "header/BOM wrong")
    import csv, io
    rows = list(csv.reader(io.StringIO(text.lstrip("﻿"))))
    check(len(rows) == 1 + 14, f"rows {len(rows)}")
    evil = [r for r in rows if "HYPERLINK" in r[0]][0]
    check(evil[0].startswith("'="), f"formula not guarded: {evil[0]}")
    check(evil[1] == 'Smith, "Jr" & Co', f"quoting broken: {evil[1]}")
    check(any(r[0] == "Dana Whitfield" and r[8] == "Referral" and r[9] == "Roofing" for r in rows), "lead source/industry columns")
    note(f"{name}: {len(rows) - 1} rows; formula cell exported as {evil[0][:14]}...; company kept as {evil[1]}")

@test(29, "Deals and activity CSVs export with the right rows")
async def t29(pg, w, errs):
    await go(pg, "settings")
    s = await state(pg)
    import csv, io
    name, text = await read_download(pg, lambda: click(pg, '[data-act="export-deals"]', w))
    rows = list(csv.reader(io.StringIO(text.lstrip("﻿"))))
    check(name.startswith("deals-") and len(rows) == 1 + len(s["deals"]), f"deals rows {len(rows)}")
    check(rows[0][:4] == ["Deal", "Contact", "Company", "Stage"] and "Weighted value" in rows[0], "deals header")
    r4 = [r for r in rows if r[0] == "Tri-State: Monthly retainer"][0]
    check(r4[rows[0].index("Total value")] == "4800", "retainer total in CSV")
    name, text = await read_download(pg, lambda: click(pg, '[data-act="export-activities"]', w))
    rows = list(csv.reader(io.StringIO(text.lstrip("﻿"))))
    check(name.startswith("activity-") and len(rows) == 1 + len(s["activities"]), f"activity rows {len(rows)}")
    note(f"deals CSV {len(s['deals'])} rows, retainer total 4800; activity CSV {len(rows) - 1} rows")

@test(30, "Stage names and win chances are editable and drive the forecast")
async def t30(pg, w, errs):
    await go(pg, "settings")
    await pg.fill("#stageform [name=name_call]", "Intro Call"); await pg.fill("#stageform [name=prob_lead]", "20")
    w0 = await pg.evaluate("CRM.forecast().weighted")
    await click(pg, '#stageform button[type=submit]', w)
    await pg.reload(); await pg.wait_for_selector("#view h1")
    check((await pg.input_value("#stageform [name=name_call]")) == "Intro Call", "stage name not persisted")
    s = await state(pg)
    lead = sum(float(d["amount"]) * (float(d["months"] or 12) if d["valueType"] == "retainer" else 1) for d in s["deals"] if d["stage"] == "lead" and not d["probability"])
    w1 = await pg.evaluate("CRM.forecast().weighted")
    check(abs((w1 - w0) - lead * 0.10) < 0.01, f"weighted change {w1 - w0} vs {lead * 0.1}")
    await nav(pg, "board")
    check("Intro Call" in await pg.locator('.col[data-stage="call"] .col-head').inner_text(), "board header not renamed")
    note(f"'Intro Call' kept after reload and on board; weighted change ${w1 - w0:,.2f} (expected ${lead * 0.1:,.2f})")

@test(31, "Google mode (mocked APIs): rows typed into the Sheet with blank or repeated ids get unique ids")
async def t31(pg, w, errs):
    await pg.add_init_script("""
      window.__calls = [];
      window.google = { accounts: { oauth2: { initTokenClient: (o) => ({ requestAccessToken: () => setTimeout(() => o.callback({access_token: 'tok', expires_in: 3600}), 10) }), revoke: () => {} } } };
      const realFetch = window.fetch;
      window.fetch = async (url, opts = {}) => {
        url = String(url);
        if (!/googleapis\\.com/.test(url)) return realFetch(url, opts);
        window.__calls.push({url, method: opts.method || 'GET', body: opts.body || ''});
        const J = (o) => new Response(JSON.stringify(o), {status: 200, headers: {'Content-Type': 'application/json'}});
        if (url.includes('/drive/v3/files')) return J({files: [{id: 'SHEET1'}]});
        if (url.includes('values:batchGet')) return J({valueRanges: [
          {values: [['id','name','company','createdAt','updatedAt'], ['', 'Blank Id', 'Hand Co', '', ''], ['dup1', 'First Dup', 'A Co', '2026-12-01T00:00:00Z', '2026-12-01T00:00:00Z'], ['dup1', 'Second Dup', 'B Co', '', ''], ['ok1', 'Good Row', 'C Co', '2026-12-01T00:00:00Z', '2026-12-01T00:00:00Z']]},
          {values: []}, {values: []}, {values: []}]});
        return J({});
      };
    """)
    await pg.goto(BASE + "#/settings"); await pg.wait_for_selector("#view h1")
    await pg.evaluate("localStorage.setItem('ccc-crm.clientId', JSON.stringify('test.apps.googleusercontent.com')); localStorage.removeItem('ccc-crm.data')")
    await pg.check("input[name=src][value=google]"); await pg.wait_for_timeout(100)
    await pg.evaluate("const s=document.createElement('script'); s.src='https://accounts.google.com/gsi/client'; document.head.appendChild(s)")
    await click(pg, '[data-act="g-connect"]', w)
    await pg.wait_for_timeout(1200)
    s = await state(pg)
    ids = [c["id"] for c in s["contacts"]]
    check(len(s["contacts"]) == 4, f"expected 4 contacts, got {len(s['contacts'])}")
    check(all(ids) and len(set(ids)) == 4, f"ids not unique/non-blank: {ids}")
    byname = {c["name"]: c for c in s["contacts"]}
    check(byname["First Dup"]["id"] == "dup1" and byname["Good Row"]["id"] == "ok1", "existing good ids were changed")
    check(byname["Good Row"]["createdAt"] == "2026-12-01T00:00:00Z", "good row timestamp changed")
    check(all(c["createdAt"] and c["updatedAt"] for c in s["contacts"]), "blank timestamps not filled")
    for name in ("Blank Id", "Second Dup"):
        await nav(pg, "contact/" + byname[name]["id"]); await pg.wait_for_timeout(150)
        check(name in await pg.locator("#view h1").inner_text(), f"{name} page did not open")
    calls = await pg.evaluate("window.__calls")
    put = [c for c in calls if c["method"] == "PUT" and "Contacts" in c["url"]]
    check(len(put) == 1, f"expected 1 write-back to Contacts, got {len(put)}")
    rows = json.loads(put[0]["body"])["values"]
    sheet_ids = [r[0] for r in rows[1:]]
    check(sorted(sheet_ids) == sorted(ids), "sheet write-back ids differ from app")
    check(not any(c["method"] == "PUT" and ("Deals" in c["url"] or "Activities" in c["url"]) for c in calls), "unchanged tabs were rewritten")
    note(f"4 rows loaded (1 blank id, 2 sharing 'dup1', 1 good); ids after load {ids}; good ids and timestamps kept; both fixed rows opened; 1 write-back to Contacts, none to Deals/Activities")

@test(32, "Google mode (mocked APIs): Done, clearing the next step, or deleting a contact removes its calendar event")
async def t32(pg, w, errs):
    await pg.add_init_script("""
      window.__calls = [];
      window.google = { accounts: { oauth2: { initTokenClient: (o) => ({ requestAccessToken: () => setTimeout(() => o.callback({access_token: 'tok', expires_in: 3600}), 10) }), revoke: () => {} } } };
      const realFetch = window.fetch;
      window.fetch = async (url, opts = {}) => {
        url = String(url);
        if (!/googleapis\\.com/.test(url)) return realFetch(url, opts);
        const method = opts.method || 'GET';
        window.__calls.push({url, method});
        const J = (o, st = 200) => new Response(JSON.stringify(o), {status: st, headers: {'Content-Type': 'application/json'}});
        if (url.includes('/calendar/v3/') && method === 'DELETE') {
          if (url.endsWith('/E3')) return J({error: {message: 'Resource has been deleted'}}, 410);
          if (url.endsWith('/E4')) return J({error: {message: 'Backend Error'}}, 500);
          return new Response(null, {status: 204});
        }
        if (url.includes('/drive/v3/files')) return J({files: [{id: 'SHEET1'}]});
        if (url.includes('values:batchGet')) return J({valueRanges: [
          {values: [['id','name','company','nextStep','nextDue','calEventId','createdAt','updatedAt'],
                    ['g1','Done Here','A Co','Call','2030-01-10','E1','2026-12-01T00:00:00Z','2026-12-01T00:00:00Z'],
                    ['g2','Clear Me','B Co','Email','2030-01-11','E2','2026-12-01T00:00:00Z','2026-12-01T00:00:00Z'],
                    ['g3','Delete Me','C Co','Visit','2030-01-12','E3','2026-12-01T00:00:00Z','2026-12-01T00:00:00Z'],
                    ['g4','Fail Delete','D Co','Quote','2030-01-15','E4','2026-12-01T00:00:00Z','2026-12-01T00:00:00Z']]},
          {values: []}, {values: []}, {values: []}]});
        return J({});
      };
    """)
    await pg.goto(BASE + "#/settings"); await pg.wait_for_selector("#view h1")
    await pg.evaluate("localStorage.setItem('ccc-crm.clientId', JSON.stringify('test.apps.googleusercontent.com')); localStorage.removeItem('ccc-crm.data')")
    await pg.check("input[name=src][value=google]"); await pg.wait_for_timeout(100)
    await pg.evaluate("const s=document.createElement('script'); s.src='https://accounts.google.com/gsi/client'; document.head.appendChild(s)")
    await click(pg, '[data-act="g-connect"]', w); await pg.wait_for_timeout(800)
    dels = lambda calls: [c["url"].rsplit("/", 1)[-1] for c in calls if c["method"] == "DELETE" and "/calendar/v3/" in c["url"]]
    # 1. Done on the contact page
    await nav(pg, "contact/g1"); await pg.wait_for_timeout(150)
    await click(pg, '[data-act="next-done"]', w); await pg.wait_for_timeout(300)
    # 2. Clear the next step and save
    await nav(pg, "contact/g2"); await pg.wait_for_timeout(150)
    await pg.fill("#nextform [name=nextStep]", ""); await click(pg, '#nextform button[type=submit]', w); await pg.wait_for_timeout(300)
    # 3. Delete the contact (event already gone: 410)
    await nav(pg, "contact/g3"); await pg.wait_for_timeout(150)
    await click(pg, '[data-act="del-contact"]', w); await click(pg, '#modal [data-m="ok"]', w); await pg.wait_for_timeout(300)
    toasts_ok = await pg.locator("#toasts").inner_text()
    # 4. Done on the Follow-ups page (calendar delete fails: 500)
    await nav(pg, "followups"); await pg.wait_for_timeout(150)
    await click(pg, '[data-act="fu-done"][data-id="g4"]', w); await pg.wait_for_timeout(300)
    toasts_fail = await pg.locator("#toasts").inner_text()
    calls = await pg.evaluate("window.__calls")
    d = dels(calls)
    check(sorted(d) == ["E1", "E2", "E3", "E4"], f"calendar deletes {d}")
    s = await state(pg); by = {c["id"]: c for c in s["contacts"]}
    check(by["g1"]["calEventId"] == "" and by["g1"]["nextStep"] == "", "g1 not cleared")
    check(by["g2"]["calEventId"] == "" and by["g2"]["nextStep"] == "", "g2 not cleared")
    check("g3" not in by, "g3 not deleted")
    check(by["g4"]["calEventId"] == "" and by["g4"]["nextStep"] == "", "g4 Done did not go through after failed delete")
    check("Couldn't remove" not in toasts_ok, f"error shown for already-deleted event: {toasts_ok!r}")
    check("Couldn't remove the calendar event" in toasts_fail, "no message when the calendar delete failed")
    note(f"calendar DELETEs {sorted(d)}; g1/g2/g4 next step and event id cleared, g3 deleted; 410 silent; 500 shows message and Done still applied")

@test(33, "Google mode (mocked APIs): a new tab stays connected; Disconnect and expiry reach every tab")
async def t33(pg, w, errs):
    init = """
      window.__calls = []; window.__fail401 = false;
      window.google = { accounts: { oauth2: { initTokenClient: (o) => ({ requestAccessToken: () => setTimeout(() => o.callback({access_token: 'tok', expires_in: 3600}), 10) }), revoke: () => {} } } };
      const realFetch = window.fetch;
      window.fetch = async (url, opts = {}) => {
        url = String(url);
        if (!/googleapis\\.com/.test(url)) return realFetch(url, opts);
        window.__calls.push({url, method: opts.method || 'GET'});
        const J = (o, st = 200) => new Response(JSON.stringify(o), {status: st, headers: {'Content-Type': 'application/json'}});
        if (window.__fail401) return J({error: {message: 'Invalid Credentials'}}, 401);
        if (url.includes('/drive/v3/files')) return J({files: [{id: 'SHEET1'}]});
        if (url.includes('values:batchGet')) return J({valueRanges: [
          {values: [['id','name','company','createdAt','updatedAt'], ['t1','Tab Person','Tab Co','2026-12-01T00:00:00Z','2026-12-01T00:00:00Z']]},
          {values: []}, {values: []}, {values: []}]});
        return J({});
      };
    """
    ctx = pg.context
    await ctx.add_init_script(init)
    await pg.goto(BASE + "#/settings"); await pg.wait_for_selector("#view h1")
    await pg.evaluate("localStorage.setItem('ccc-crm.clientId', JSON.stringify('test.apps.googleusercontent.com')); localStorage.removeItem('ccc-crm.data')")
    await pg.check("input[name=src][value=google]"); await pg.wait_for_timeout(100)
    await pg.evaluate("const s=document.createElement('script'); s.src='https://accounts.google.com/gsi/client'; document.head.appendChild(s)")
    await click(pg, '[data-act="g-connect"]', w); await pg.wait_for_timeout(800)
    check(await pg.evaluate("CRM.state.contacts.length") == 1, "first tab did not load")
    # 1. New tab, same browser: loads without Connect
    pg2 = await ctx.new_page()
    await pg2.goto(BASE + "#/contacts"); await pg2.wait_for_timeout(1000)
    check(await pg2.locator("#needConnect").count() == 0, "new tab asked to Connect")
    check("Tab Person" in await pg2.locator("#view").inner_text(), "new tab did not show the Sheet's contact")
    # 2. Disconnect in the first tab signs out the second
    await nav(pg, "settings"); await click(pg, '[data-act="g-out"]', w); await pg.wait_for_timeout(500)
    check(await pg2.locator("#needConnect").count() == 1, "second tab still connected after Disconnect")
    sync2 = await pg2.locator("#sync").inner_text() if await pg2.locator("#sync").count() else ""
    # 3. Reconnect in the first tab: second tab picks it up
    await click(pg, '[data-act="g-connect"]', w); await pg.wait_for_timeout(1000)
    check(await pg2.locator("#needConnect").count() == 0 and await pg2.evaluate("CRM.state.contacts.length") == 1, "second tab did not pick up the reconnect")
    # 4. Session expires (Google answers 401) in the second tab: Reconnect banner in both tabs
    await pg.evaluate("window.__fail401 = true"); await pg2.evaluate("window.__fail401 = true")
    await nav(pg2, "contact/t1"); await pg2.wait_for_timeout(150)
    await pg2.fill("#nextform [name=nextStep]", "Call"); await pg2.fill("#nextform [name=nextDue]", "2030-01-15")
    await click(pg2, '#nextform button[type=submit]', w); await pg2.wait_for_timeout(1200)
    b2 = await pg2.locator("#banner").inner_text(); b1 = await pg.locator("#banner").inner_text()
    check("timed out" in b2 and await pg2.locator("#banner").is_visible(), f"no Reconnect banner in the tab that hit the expiry: {b2!r}")
    check("timed out" in b1 and await pg.locator("#banner").is_visible(), f"no Reconnect banner in the other tab: {b1!r}")
    await pg2.close()
    note(f"new tab loaded 1 contact with no Connect; Disconnect in tab 1 -> tab 2 shows Connect{(' (' + sync2.strip() + ')') if sync2 else ''}; reconnect in tab 1 -> tab 2 reloaded; 401 in tab 2 -> Reconnect banner in both tabs")

@test(34, "Demo link (?demo): sample data in one tab, no Google calls, saved Google setup untouched, fresh in each new tab")
async def t34(pg, w, errs):
    ctx = pg.context
    await ctx.add_init_script("""
      window.__calls = [];
      window.google = { accounts: { oauth2: { initTokenClient: (o) => ({ requestAccessToken: () => setTimeout(() => o.callback({access_token: 'tok', expires_in: 3600}), 10) }), revoke: () => {} } } };
      const realFetch = window.fetch;
      window.fetch = async (url, opts = {}) => {
        url = String(url);
        if (!/googleapis\\.com/.test(url)) return realFetch(url, opts);
        window.__calls.push({url, method: opts.method || 'GET'});
        const J = (o) => new Response(JSON.stringify(o), {status: 200, headers: {'Content-Type': 'application/json'}});
        if (url.includes('/drive/v3/files')) return J({files: [{id: 'SHEET1'}]});
        if (url.includes('values:batchGet')) return J({valueRanges: [
          {values: [['id','name','createdAt','updatedAt'], ['live1','Live Person','2026-12-01T00:00:00Z','2026-12-01T00:00:00Z']]}, {values: []}, {values: []}, {values: []}]});
        return J({});
      };
    """)
    # Live tab: connected to (mocked) Google
    await pg.goto(BASE + "#/settings"); await pg.wait_for_selector("#view h1")
    await pg.evaluate("localStorage.setItem('ccc-crm.clientId', JSON.stringify('test.apps.googleusercontent.com')); localStorage.removeItem('ccc-crm.data')")
    await pg.check("input[name=src][value=google]"); await pg.wait_for_timeout(100)
    await pg.evaluate("const s=document.createElement('script'); s.src='https://accounts.google.com/gsi/client'; document.head.appendChild(s)")
    await click(pg, '[data-act="g-connect"]', w); await pg.wait_for_timeout(800)
    check(await pg.evaluate("CRM.state.contacts.length") == 1, "live tab did not load")
    # Demo tab
    d = await ctx.new_page(); await d.goto(BASE + "?demo#/board"); await d.wait_for_selector("#view h1")
    s = await state(d)
    stages_used = {x["stage"] for x in s["deals"]}
    check(stages_used >= {"lead", "call", "proposal", "won", "lost"}, f"stages {stages_used}")
    check(12 <= len(s["contacts"]) <= 15, f"{len(s['contacts'])} contacts")
    check(len({c["source"] for c in s["contacts"]}) >= 5 and len({c["industry"] for c in s["contacts"]}) >= 5, "lead source/industry mix too narrow")
    fu = await d.evaluate("CRM.followups()")
    check(len(fu["week"]) >= 3 and len(fu["overdue"]) >= 1 and len(fu["later"]) >= 1, f"follow-ups week {len(fu['week'])} overdue {len(fu['overdue'])} later {len(fu['later'])}")
    check("Demo" in await d.locator("#sync").inner_text(), "no demo label")
    await nav(d, "settings")
    check(await d.locator('input[name=src]').count() == 0 and await d.locator('[data-act="g-connect"]').count() == 0, "Google controls shown in demo tab")
    await nav(d, "contact/new"); await d.fill("#cform [name=name]", "Demo Added"); await click(d, '#cform button[type=submit]', w); await d.wait_for_timeout(300)
    check(any(c["name"] == "Demo Added" for c in (await state(d))["contacts"]), "demo edit not applied")
    check(await d.evaluate("window.__calls.length") == 0, "demo tab called Google")
    await d.reload(); await d.wait_for_selector("#view h1")
    check(any(c["name"] == "Demo Added" for c in (await state(d))["contacts"]), "demo edit lost on reload")
    await d.close()
    # Saved setup and live tab untouched
    src = await pg.evaluate("localStorage.getItem('ccc-crm.source')"); data = await pg.evaluate("localStorage.getItem('ccc-crm.data')")
    check(src == '"google"' and data is None, f"saved setup changed: source={src} data={'set' if data else None}")
    check([c["name"] for c in (await state(pg))["contacts"]] == ["Live Person"], "live tab data changed")
    writes = [c for c in await pg.evaluate("window.__calls") if c["method"] in ("PUT", "POST", "DELETE")]
    check(not writes, f"live Google writes during demo: {writes}")
    # New demo tab starts fresh
    d2 = await ctx.new_page(); await d2.goto(BASE + "?demo#/contacts"); await d2.wait_for_selector("#view h1")
    check(not any(c["name"] == "Demo Added" for c in (await state(d2))["contacts"]), "new demo tab not fresh")
    await d2.close()
    note(f"{len(s['contacts'])} contacts, {len(s['deals'])} deals in all 5 stages; follow-ups {len(fu['overdue'])} overdue / {len(fu['week'])} this week / {len(fu['later'])} later; "
         f"{len({c['source'] for c in s['contacts']})} lead sources, {len({c['industry'] for c in s['contacts']})} industries; 0 Google calls from demo tab; saved source still google; live tab unchanged; new demo tab fresh")

@test(35, "Contacts page bulk delete: tick rows or select all shown, confirm, deals and activity go too")
async def t35(pg, w, errs):
    await pg.goto(BASE + "?demo#/contacts"); await pg.wait_for_selector("#view h1")
    s0 = await state(pg); n0 = len(s0["contacts"])
    check(await pg.locator("#bulkbar").is_hidden(), "bulk bar showing before anything is ticked")
    # 1. Tick two rows (checkboxes, not the row links)
    await click(pg, '[data-sel="c1"]', w); await click(pg, '[data-sel="c4"]', w)
    check(pg.url.endswith("#/contacts"), "ticking a box opened the contact")
    check("2 selected" in await pg.locator("#selCount").inner_text(), "count not shown")
    await click(pg, '[data-act="bulk-del"]', w)
    check("Delete 2 contacts?" in await pg.locator("#modal").inner_text(), "confirm does not name the count")
    await click(pg, '#modal [data-m="ok"]', w); await pg.wait_for_timeout(200)
    s1 = await state(pg); ids1 = {c["id"] for c in s1["contacts"]}
    check(len(s1["contacts"]) == n0 - 2 and not ({"c1", "c4"} & ids1), "c1/c4 not deleted")
    check(not any(d["contactId"] in ("c1", "c4") for d in s1["deals"]) and not any(a["contactId"] in ("c1", "c4") for a in s1["activities"]), "deals/activity left behind")
    check(await pg.locator("#clist a.row").count() == n0 - 2, "list not refreshed")
    # 2. Cancel keeps everything
    await click(pg, '[data-sel="c2"]', w); await click(pg, '[data-act="bulk-del"]', w); await click(pg, '#modal [data-m="cancel"]', w); await pg.wait_for_timeout(150)
    check(len((await state(pg))["contacts"]) == n0 - 2, "cancel deleted something")
    await click(pg, '[data-act="bulk-clear"]', w)
    check(await pg.locator("#bulkbar").is_hidden() and await pg.locator('[data-sel]:checked').count() == 0, "clear did not untick")
    # 3. Select all applies to the filtered list only
    await pg.fill("#cq", "plumbing"); await pg.wait_for_timeout(150)
    shown = await pg.locator("[data-sel]").evaluate_all("els => els.map(e => e.dataset.sel)")
    await click(pg, '#selAll', w)
    check(f"{len(shown)} selected" in await pg.locator("#selCount").inner_text(), "select all count wrong")
    await click(pg, '[data-act="bulk-del"]', w); await click(pg, '#modal [data-m="ok"]', w); await pg.wait_for_timeout(200)
    s2 = await state(pg)
    check(len(s2["contacts"]) == n0 - 2 - len(shown) and not (set(shown) & {c["id"] for c in s2["contacts"]}), "select-all deleted the wrong set")
    note(f"ticked c1+c4 -> confirm 'Delete 2 contacts?' -> {n0}->{n0 - 2} contacts, their deals/activity gone; cancel kept all; clear unticked; filter 'plumbing' + select all -> {len(shown)} more deleted ({', '.join(shown)})")

@test(36, "Follow-up time: optional time shows on lists, drives the calendar event, blank means 9:00; Sheet gets a nextTime column at the end")
async def t36(pg, w, errs):
    # A. Demo data: set a time, check lists and .ics; clear it, back to 9:00
    await pg.goto(BASE + "?demo#/contact/c1"); await pg.wait_for_selector("#view h1")
    due = next(c for c in (await state(pg))["contacts"] if c["id"] == "c1")["nextDue"]
    await pg.fill("#nextform [name=nextTime]", "14:30"); await click(pg, '#nextform button[type=submit]', w); await pg.wait_for_timeout(200)
    c1 = next(c for c in (await state(pg))["contacts"] if c["id"] == "c1")
    check(c1["nextTime"] == "14:30" and c1["nextDue"] == due, f"saved {c1['nextDue']} {c1['nextTime']}")
    _, ics = await read_download(pg, lambda: click(pg, '[data-act="cal"]', w))
    check(f"DTSTART:{due.replace('-', '')}T143000" in ics and f"DTEND:{due.replace('-', '')}T144500" in ics, "ics not at 2:30 PM")
    await nav(pg, "contacts")
    pill = await pg.locator('#clist [data-cid="c1"] .pill.warn, #clist [data-cid="c1"] .pill.bad').first.inner_text()
    check("2:30" in pill, f"contacts list pill {pill!r}")
    await nav(pg, "followups")
    fpill = await pg.locator('.fu-row[data-cid="c1"] .pill').first.inner_text()
    check("2:30" in fpill, f"follow-ups pill {fpill!r}")
    await nav(pg, "contact/c1"); await pg.wait_for_timeout(100)
    await pg.fill("#nextform [name=nextTime]", ""); await click(pg, '#nextform button[type=submit]', w); await pg.wait_for_timeout(200)
    _, ics2 = await read_download(pg, lambda: click(pg, '[data-act="cal"]', w))
    check(f"DTSTART:{due.replace('-', '')}T090000" in ics2, "blank time is not 9:00")
    await click(pg, '[data-act="next-done"]', w); await pg.wait_for_timeout(150)
    check(next(c for c in (await state(pg))["contacts"] if c["id"] == "c1")["nextTime"] == "", "Done did not clear the time")
    # B. Google (mocked): old Sheet without the column; times typed into the Sheet are read
    await pg.context.add_init_script("""
      window.__calls = [];
      window.google = { accounts: { oauth2: { initTokenClient: (o) => ({ requestAccessToken: () => setTimeout(() => o.callback({access_token: 'tok', expires_in: 3600}), 10) }), revoke: () => {} } } };
      const realFetch = window.fetch;
      window.fetch = async (url, opts = {}) => {
        url = String(url);
        if (!/googleapis\\.com/.test(url)) return realFetch(url, opts);
        window.__calls.push({url, method: opts.method || 'GET', body: opts.body || ''});
        const J = (o) => new Response(JSON.stringify(o), {status: 200, headers: {'Content-Type': 'application/json'}});
        if (url.includes('/drive/v3/files')) return J({files: [{id: 'SHEET1'}]});
        if (url.includes('values:batchGet')) return J({valueRanges: [
          {values: [['id','name','company','title','email','phone','city','website','source','industry','referredBy','type','tags','preferred','optIn','optInDate','adFlag','nextStep','nextDue','calEventId','createdAt','updatedAt'],
                    ['k1','Kept Row','Keep Co','','k@x.test','','','','Referral','Roofing','','Prospect','','','false','','false','Call','2030-01-15','','2026-12-01T00:00:00Z','2026-12-01T00:00:00Z']]},
          {values: []}, {values: []}, {values: []}]});
        if (url.includes('/calendar/v3/')) return J({id: 'EVT9'});
        return J({});
      };
    """)
    await pg.goto(BASE + "#/settings"); await pg.wait_for_selector("#view h1")
    await pg.evaluate("localStorage.setItem('ccc-crm.clientId', JSON.stringify('test.apps.googleusercontent.com')); localStorage.removeItem('ccc-crm.data')")
    await pg.check("input[name=src][value=google]"); await pg.wait_for_timeout(100)
    await pg.evaluate("const s=document.createElement('script'); s.src='https://accounts.google.com/gsi/client'; document.head.appendChild(s)")
    await click(pg, '[data-act="g-connect"]', w); await pg.wait_for_timeout(800)
    k = (await state(pg))["contacts"][0]
    check(k["name"] == "Kept Row" and k["nextTime"] == "", "old Sheet row not read")
    await nav(pg, "contact/k1"); await pg.wait_for_timeout(150)
    await pg.fill("#nextform [name=nextTime]", "15:45"); await pg.check("#nextform [name=onCal]")
    await click(pg, '#nextform button[type=submit]', w); await pg.wait_for_timeout(1200)
    calls = await pg.evaluate("window.__calls")
    ev = json.loads([c for c in calls if "/calendar/v3/" in c["url"] and c["method"] == "POST"][-1]["body"])
    check(ev["start"]["dateTime"] == "2030-01-15T15:45:00" and ev["end"]["dateTime"] == "2030-01-15T16:00:00", f"event {ev['start']} {ev['end']}")
    put = [c for c in calls if c["method"] == "PUT" and "Contacts" in c["url"]][-1]
    vals = json.loads(put["body"])["values"]; head = vals[0]
    old = ['id','name','company','title','email','phone','city','website','source','industry','referredBy','type','tags','preferred','optIn','optInDate','adFlag','nextStep','nextDue','calEventId','createdAt','updatedAt']
    check(head[:len(old)] == old and head[-1] == "nextTime", f"header {head}")
    row = dict(zip(head, vals[1]))
    check(row["email"] == "k@x.test" and row["industry"] == "Roofing" and row["nextTime"] == "15:45", "row values moved or lost")
    # Times typed into the Sheet by hand
    norm = await pg.evaluate("""(() => { const out = {}; for (const v of ["0.65625", "2:30 PM", "9:05", "25:00", "bad", ""]) { CRM.state.contacts[0].nextTime = v; out[v] = CRM.icsText(CRM.state.contacts[0]).match(/DTSTART:\\d{8}T(\\d{4})/)[1]; } return out; })()""")
    check(norm == {"0.65625": "1545", "2:30 PM": "1430", "9:05": "0905", "25:00": "0900", "bad": "0900", "": "0900"}, f"typed times {norm}")
    note(f"demo: 14:30 saved, .ics 14:30-14:45, lists show '{pill}' / '{fpill}'; blank -> 09:00; Done clears time. Google: old 22-column Sheet read; event 15:45-16:00; header keeps old order + nextTime at the end; typed times {norm}")

@test(37, "Google mode (mocked APIs): bulk delete removes the rows from the Sheet in one write per tab and deletes their calendar events")
async def t37(pg, w, errs):
    await pg.add_init_script("""
      window.__calls = [];
      window.google = { accounts: { oauth2: { initTokenClient: (o) => ({ requestAccessToken: () => setTimeout(() => o.callback({access_token: 'tok', expires_in: 3600}), 10) }), revoke: () => {} } } };
      const realFetch = window.fetch;
      window.fetch = async (url, opts = {}) => {
        url = String(url);
        if (!/googleapis\\.com/.test(url)) return realFetch(url, opts);
        window.__calls.push({url, method: opts.method || 'GET', body: opts.body || ''});
        const J = (o) => new Response(JSON.stringify(o), {status: 200, headers: {'Content-Type': 'application/json'}});
        if (url.includes('/calendar/v3/') && (opts.method || 'GET') === 'DELETE') return new Response(null, {status: 204});
        if (url.includes('/drive/v3/files')) return J({files: [{id: 'SHEET1'}]});
        if (url.includes('values:batchGet')) return J({valueRanges: [
          {values: [['id','name','nextStep','nextDue','calEventId','createdAt','updatedAt'],
                    ['b1','Bulk One','Call','2030-01-10','E1','2026-12-01T00:00:00Z','2026-12-01T00:00:00Z'],
                    ['b2','Bulk Two','','','','2026-12-01T00:00:00Z','2026-12-01T00:00:00Z'],
                    ['b3','Keep Three','Email','2030-01-11','E3','2026-12-01T00:00:00Z','2026-12-01T00:00:00Z']]},
          {values: [['id','contactId','title','stage','createdAt','updatedAt'], ['d1','b1','Deal One','lead','x','x'], ['d3','b3','Deal Three','call','x','x']]},
          {values: [['id','contactId','date','type','text'], ['a1','b2','2026-12-01T10:00:00Z','Call','Hi'], ['a3','b3','2026-12-01T10:00:00Z','Call','Hey']]},
          {values: []}]});
        return J({});
      };
    """)
    await pg.goto(BASE + "#/settings"); await pg.wait_for_selector("#view h1")
    await pg.evaluate("localStorage.setItem('ccc-crm.clientId', JSON.stringify('test.apps.googleusercontent.com')); localStorage.removeItem('ccc-crm.data')")
    await pg.check("input[name=src][value=google]"); await pg.wait_for_timeout(100)
    await pg.evaluate("const s=document.createElement('script'); s.src='https://accounts.google.com/gsi/client'; document.head.appendChild(s)")
    await click(pg, '[data-act="g-connect"]', w); await pg.wait_for_timeout(800)
    await nav(pg, "contacts"); await pg.wait_for_timeout(150)
    await click(pg, '[data-sel="b1"]', w); await click(pg, '[data-sel="b2"]', w)
    await click(pg, '[data-act="bulk-del"]', w)
    msg = await pg.locator("#modal").inner_text()
    check("Delete 2 contacts?" in msg and "Google Sheet" in msg and "calendar" in msg, f"confirm text {msg!r}")
    await pg.evaluate("window.__calls = []")
    await click(pg, '#modal [data-m="ok"]', w); await pg.wait_for_timeout(1200)
    calls = await pg.evaluate("window.__calls")
    dels = [c["url"].rsplit("/", 1)[-1] for c in calls if c["method"] == "DELETE"]
    check(dels == ["E1"], f"calendar deletes {dels}")
    puts = {t: [c for c in calls if c["method"] == "PUT" and f"/{t}!A1" in c["url"].replace("%21", "!")] for t in ("Contacts", "Deals", "Activities")}
    check(all(len(v) == 1 for v in puts.values()), f"writes per tab {[(k, len(v)) for k, v in puts.items()]}")
    ids = {t: [r[0] for r in json.loads(v[0]["body"])["values"][1:]] for t, v in puts.items()}
    check(ids == {"Contacts": ["b3"], "Deals": ["d3"], "Activities": ["a3"]}, f"Sheet rows left {ids}")
    check(await pg.locator("#clist a.row").count() == 1, "list not refreshed")
    note(f"confirm names the Sheet and calendar; DELETE {dels}; one write each to Contacts/Deals/Activities leaving {ids}")

@test(38, "Follow-ups page: tick follow-ups or select all, Mark selected done; contacts stay, done is logged, calendar events removed")
async def t38(pg, w, errs):
    # A. Demo data
    await pg.goto(BASE + "?demo#/followups"); await pg.wait_for_selector("#view h1")
    shown = await pg.locator("[data-fusel]").evaluate_all("els => els.map(e => e.dataset.fusel)")
    n0 = len((await state(pg))["contacts"])
    check(len(shown) >= 5 and await pg.locator('[data-act="fu-bulk-done"]').is_hidden(), "bar not ready")
    await click(pg, f'[data-fusel="{shown[0]}"]', w); await click(pg, f'[data-fusel="{shown[1]}"]', w)
    check(pg.url.endswith("#/followups"), "ticking opened a contact")
    check("2 selected" in await pg.locator("#fuCount").inner_text(), "count not shown")
    await click(pg, '[data-act="fu-bulk-done"]', w)
    check("Mark 2 follow-ups done?" in await pg.locator("#modal").inner_text(), "confirm text")
    await click(pg, '#modal [data-m="ok"]', w); await pg.wait_for_timeout(200)
    s = await state(pg); by = {c["id"]: c for c in s["contacts"]}
    check(len(s["contacts"]) == n0, "contacts were deleted")
    for cid in shown[:2]:
        check(by[cid]["nextStep"] == "" and by[cid]["nextDue"] == "" and by[cid]["nextTime"] == "", f"{cid} not cleared")
        check(any(a["contactId"] == cid and a["text"].startswith("Done:") for a in s["activities"]), f"{cid} done not logged")
    check(await pg.locator(f'[data-fusel="{shown[0]}"]').count() == 0, "row still listed")
    # Select all
    left = await pg.locator("[data-fusel]").count()
    await click(pg, '#fuAll', w)
    check(f"{left} selected" in await pg.locator("#fuCount").inner_text(), "select all count")
    await click(pg, '[data-act="fu-bulk-done"]', w); await click(pg, '#modal [data-m="ok"]', w); await pg.wait_for_timeout(200)
    check(await pg.locator("[data-fusel]").count() == 0 and len((await state(pg))["contacts"]) == n0, "select all did not clear the list, or deleted contacts")
    # B. Google (mocked): calendar events removed, one write per tab
    await pg.context.add_init_script("""
      window.__calls = [];
      window.google = { accounts: { oauth2: { initTokenClient: (o) => ({ requestAccessToken: () => setTimeout(() => o.callback({access_token: 'tok', expires_in: 3600}), 10) }), revoke: () => {} } } };
      const realFetch = window.fetch;
      window.fetch = async (url, opts = {}) => {
        url = String(url);
        if (!/googleapis\\.com/.test(url)) return realFetch(url, opts);
        window.__calls.push({url, method: opts.method || 'GET', body: opts.body || ''});
        const J = (o) => new Response(JSON.stringify(o), {status: 200, headers: {'Content-Type': 'application/json'}});
        if (url.includes('/calendar/v3/') && (opts.method || 'GET') === 'DELETE') return new Response(null, {status: 204});
        if (url.includes('/drive/v3/files')) return J({files: [{id: 'SHEET1'}]});
        if (url.includes('values:batchGet')) return J({valueRanges: [
          {values: [['id','name','nextStep','nextDue','calEventId','createdAt','updatedAt','nextTime'],
                    ['f1','Fu One','Call','2030-01-10','E1','x','x','10:00'], ['f2','Fu Two','Email','2030-01-11','','x','x',''], ['f3','Fu Keep','Visit','2030-01-12','E3','x','x','']]},
          {values: []}, {values: [['id','contactId','date','type','text']]}, {values: []}]});
        return J({});
      };
    """)
    await pg.goto(BASE + "#/settings"); await pg.wait_for_selector("#view h1")
    await pg.evaluate("localStorage.setItem('ccc-crm.clientId', JSON.stringify('test.apps.googleusercontent.com')); localStorage.removeItem('ccc-crm.data')")
    await pg.check("input[name=src][value=google]"); await pg.wait_for_timeout(100)
    await pg.evaluate("const s=document.createElement('script'); s.src='https://accounts.google.com/gsi/client'; document.head.appendChild(s)")
    await click(pg, '[data-act="g-connect"]', w); await pg.wait_for_timeout(800)
    await nav(pg, "followups"); await pg.wait_for_timeout(150)
    await click(pg, '[data-fusel="f1"]', w); await click(pg, '[data-fusel="f2"]', w)
    await click(pg, '[data-act="fu-bulk-done"]', w)
    check("Google Calendar" in await pg.locator("#modal").inner_text(), "confirm does not mention the calendar")
    await pg.evaluate("window.__calls = []")
    await click(pg, '#modal [data-m="ok"]', w); await pg.wait_for_timeout(1200)
    calls = await pg.evaluate("window.__calls")
    dels = [c["url"].rsplit("/", 1)[-1] for c in calls if c["method"] == "DELETE"]
    check(dels == ["E1"], f"calendar deletes {dels}")
    puts = {t: [c for c in calls if c["method"] == "PUT" and f"/{t}!A1" in c["url"].replace("%21", "!")] for t in ("Contacts", "Activities")}
    check(all(len(v) == 1 for v in puts.values()), f"writes per tab {[(k, len(v)) for k, v in puts.items()]}")
    rows = json.loads(puts["Contacts"][0]["body"])["values"]; head = rows[0]
    left = {r[0]: r[head.index("nextStep")] for r in rows[1:]}
    check(left == {"f1": "", "f2": "", "f3": "Visit"}, f"Sheet next steps {left}")
    acts = json.loads(puts["Activities"][0]["body"])["values"][1:]
    check(sorted(r[1] for r in acts) == ["f1", "f2"], f"activity rows {acts}")
    note(f"demo: ticked 2 -> 'Mark 2 follow-ups done?' -> cleared + 'Done:' logged, contacts kept ({n0}); select all cleared the rest. Google: DELETE {dels}; one write each to Contacts/Activities; Sheet next steps {left}")

@test(39, "Sample data banner: shown on every page with demo data (demo link and demo source), gone on a Google-connected CRM")
async def t39(pg, w, errs):
    await pg.goto(BASE + "?demo#/board"); await pg.wait_for_selector("#view h1")
    for r in ("board", "contacts", "followups", "forecast", "settings"):
        await nav(pg, r)
        b = pg.locator("#demoBanner")
        check(await b.count() == 1 and await b.is_visible() and "sample data" in (await b.inner_text()).lower(), f"banner missing on {r}")
    demo_txt = await pg.locator("#demoBanner").inner_text()
    check("Google Sheet" in demo_txt, "demo-link banner text")
    box = await pg.locator("#demoBanner").bounding_box(); top = await pg.locator(".topbar").bounding_box()
    check(box["y"] >= top["y"] + top["height"] - 1, "banner not under the header")
    # Device demo source (no ?demo), then switch to Google and back
    await pg.goto(BASE + "#/settings"); await pg.wait_for_selector("#view h1")
    check(await pg.locator("#demoBanner").is_visible() and "this device" in await pg.locator("#demoBanner").inner_text(), "banner missing in demo source")
    await pg.check("input[name=src][value=google]"); await pg.wait_for_timeout(150)
    check(await pg.locator("#demoBanner").count() == 0, "banner still shown in Google mode")
    await pg.reload(); await pg.wait_for_selector("#view h1, #view .empty")
    check(await pg.locator("#demoBanner").count() == 0, "banner shown after reload in Google mode")
    await nav(pg, "settings"); await pg.check("input[name=src][value=demo]"); await pg.wait_for_timeout(150)
    check(await pg.locator("#demoBanner").is_visible(), "banner not back after switching to demo")
    note(f"?demo: banner on all 5 pages, under the header ('{demo_txt.splitlines()[0]}'); demo source: shown; Google: hidden (also after reload); back to demo: shown")

@test(40, "Next step boxes opt out of browser autofill and stay empty after Done (CRM-015)")
async def t40(pg, w, errs):
    await pg.goto(BASE + "?demo#/contact/c1"); await pg.wait_for_selector("#view h1")
    ac = await pg.evaluate("""[document.querySelector('#nextform').getAttribute('autocomplete'),
      ...[...document.querySelectorAll('#nextform input')].map(i => i.getAttribute('autocomplete'))]""")
    check(ac and all(v == "off" for v in ac), f"nextform autocomplete {ac}")
    await click(pg, '[data-act="next-done"]', w); await pg.wait_for_timeout(700)
    vals = await pg.evaluate("[...document.querySelectorAll('#nextform input')].map(i => i.value)")
    check(all(v == "" for v in vals), f"boxes not empty after Done: {vals}")
    check(await pg.locator('[data-act="next-done"]').is_disabled(), "Done still enabled with no next step")
    await nav(pg, "contact/new"); await pg.wait_for_timeout(100)
    nac = await pg.evaluate("[...document.querySelectorAll('#cform input:not([type=checkbox])')].map(i => i.getAttribute('autocomplete'))")
    check(nac and all(v == "off" for v in nac), f"new contact autocomplete {nac}")
    note(f"nextform + {len(ac) - 1} inputs autocomplete=off; after Done boxes {vals}, Done disabled; New contact {len(nac)} inputs autocomplete=off")

@test(41, "Google mode (mocked APIs): one-click calendar from New contact and the contact page (CRM-012)")
async def t41(pg, w, errs):
    await pg.add_init_script("""
      window.__calls = []; window.__n = 0;
      window.google = { accounts: { oauth2: { initTokenClient: (o) => ({ requestAccessToken: () => setTimeout(() => o.callback({access_token: 'tok', expires_in: 3600}), 10) }), revoke: () => {} } } };
      const realFetch = window.fetch;
      window.fetch = async (url, opts = {}) => {
        url = String(url);
        if (!/googleapis\\.com/.test(url)) return realFetch(url, opts);
        const m = opts.method || 'GET';
        window.__calls.push({url, method: m, body: opts.body || ''});
        const J = (o) => new Response(JSON.stringify(o), {status: 200, headers: {'Content-Type': 'application/json'}});
        if (url.includes('/calendar/v3/')) { if (m === 'DELETE') return new Response(null, {status: 204}); if (m === 'PATCH') return J({id: url.split('/').pop()}); return J({id: 'EV' + (++window.__n)}); }
        if (url.includes('/drive/v3/files')) return J({files: [{id: 'SHEET1'}]});
        if (url.includes('values:batchGet')) return J({valueRanges: [{values: [['id','name']]}, {values: []}, {values: []}, {values: []}]});
        return J({});
      };
    """)
    await pg.goto(BASE + "#/settings"); await pg.wait_for_selector("#view h1")
    await pg.evaluate("localStorage.setItem('ccc-crm.clientId', JSON.stringify('test.apps.googleusercontent.com')); localStorage.removeItem('ccc-crm.data')")
    await pg.check("input[name=src][value=google]"); await pg.wait_for_timeout(100)
    await pg.evaluate("const s=document.createElement('script'); s.src='https://accounts.google.com/gsi/client'; document.head.appendChild(s)")
    await click(pg, '[data-act="g-connect"]', w); await pg.wait_for_timeout(800)
    cal = lambda calls, m: [c for c in calls if "/calendar/v3/" in c["url"] and c["method"] == m]
    # 1. New contact, box ticked by default: one click creates contact + event at the chosen time
    await nav(pg, "contact/new")
    check(await pg.locator("#cform [name=addCal]").is_checked(), "Add to Google Calendar not ticked by default")
    await pg.fill("#cform [name=name]", "One Click"); await pg.fill("#cform [name=nextStep]", "Call"); await pg.fill("#cform [name=nextDue]", "2030-02-03"); await pg.fill("#cform [name=nextTime]", "13:15")
    await click(pg, '#cform button[type=submit]', w); await pg.wait_for_timeout(900)
    posts = cal(await pg.evaluate("window.__calls"), "POST")
    check(len(posts) == 1 and json.loads(posts[0]["body"])["start"]["dateTime"] == "2030-02-03T13:15:00", "no event from Create contact")
    c1 = next(c for c in (await state(pg))["contacts"] if c["name"] == "One Click")
    check(c1["calEventId"] == "EV1", "event id not saved")
    check(await pg.locator('[data-act="cal"]').count() == 0, "separate calendar button still shown when connected")
    check(await pg.locator("#nextform [name=onCal]").is_checked() and "On your calendar" in await pg.locator("#nextform").inner_text(), "contact page does not show it on the calendar")
    # 2. Change the time and Save: event updated in place
    await pg.fill("#nextform [name=nextTime]", "16:00"); await click(pg, '#nextform button[type=submit]', w); await pg.wait_for_timeout(900)
    calls = await pg.evaluate("window.__calls")
    patches = cal(calls, "PATCH")
    check(len(patches) == 1 and patches[0]["url"].endswith("/EV1") and json.loads(patches[0]["body"])["start"]["dateTime"] == "2030-02-03T16:00:00", "event not updated")
    check(len(cal(calls, "POST")) == 1, "a second event was created")
    # 3. Untick and Save: event removed, step kept
    await pg.uncheck("#nextform [name=onCal]"); await click(pg, '#nextform button[type=submit]', w); await pg.wait_for_timeout(700)
    calls = await pg.evaluate("window.__calls")
    check([c["url"].rsplit("/", 1)[-1] for c in cal(calls, "DELETE")] == ["EV1"], "event not removed when unticked")
    c1 = next(c for c in (await state(pg))["contacts"] if c["name"] == "One Click")
    check(c1["calEventId"] == "" and c1["nextStep"] == "Call", f"after untick {c1['calEventId']!r} {c1['nextStep']!r}")
    # 4. New contact with the box unticked: no event
    await nav(pg, "contact/new"); await pg.fill("#cform [name=name]", "No Cal"); await pg.fill("#cform [name=nextStep]", "Email"); await pg.fill("#cform [name=nextDue]", "2030-02-04")
    await pg.uncheck("#cform [name=addCal]"); await click(pg, '#cform button[type=submit]', w); await pg.wait_for_timeout(700)
    check(len(cal(await pg.evaluate("window.__calls"), "POST")) == 1, "event created with the box unticked")
    check(not await pg.locator("#nextform [name=onCal]").is_checked(), "box ticked for a step that is not on the calendar")
    # 5. Demo data: no checkbox, .ics button kept
    await pg.goto(BASE + "?demo#/contact/c1"); await pg.wait_for_selector("#view h1")
    check(await pg.locator("[name=onCal]").count() == 0 and await pg.locator('[data-act="cal"]').count() == 1, "demo should keep the .ics button and no checkbox")
    note("new contact: box ticked by default -> 1 event at 13:15, id saved, no separate calendar button; time change -> PATCH same event to 16:00; untick -> event deleted, step kept; unticked on create -> no event; demo keeps .ics button")

@test(42, "Template package: builds clean, no CCC text, loads on its own with demo data")
async def t42(pg, w, errs):
    import subprocess, pathlib, zipfile
    root = pathlib.Path(__file__).resolve().parent.parent
    r = subprocess.run([sys.executable, str(root / "tools" / "build_template.py")], capture_output=True, text=True)
    check(r.returncode == 0, f"build failed: {(r.stdout + r.stderr)[-200:]}")
    files = sorted(p.name for p in (root / "dist" / "crm-template").iterdir())
    check(files == ["README.md", "SETUP.md", "app.js", "config.js", "google.js", "index.html", "sample-data.js", "styles.css"], f"files {files}")
    zips = list((root / "dist").glob("crm-template-*.zip"))
    check(zips and len(zipfile.ZipFile(zips[0]).namelist()) == 8, "zip missing or incomplete")
    reqs, bad = [], []
    pg.on("request", lambda q: reqs.append(q.url))
    pg.on("response", lambda q: bad.append(f"{q.status} {q.url}") if q.status >= 400 else None)
    await pg.goto(BASE + "dist/crm-template/?demo#/board")
    await pg.wait_for_selector("#view h1", timeout=6000)
    check((await pg.locator("#brandName").inner_text()) == "CRM", "app name")
    check(await pg.locator("#brandLogo").is_hidden(), "logo should be hidden")
    check(await pg.locator(".card").count() > 0, "no sample deals on the board")
    for key in ["contacts", "followups", "forecast", "settings", "board"]:
        await click(pg, f'.mainnav a[data-nav="{key}"]', w)
    check(not [u for u in reqs if "/crm-template/" not in u and u.startswith(BASE)], "template loaded files from outside its folder")
    check(not [u for u in reqs if ".woff" in u or "assets/" in u], "template requested CCC fonts or assets")
    check(not bad, f"failed requests: {bad}")
    check(await pg.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"), "sideways overflow")
    check(not errs, f"console errors: {errs}")
    note(f"build clean; 8 files + zip; loads from its own folder; name CRM, no logo, {await pg.locator('.card').count()} demo cards; 0 failed requests; no fonts/assets")

@test(43, "Customers by lead source: counts, won money, Not set row and total")
async def t43(pg, w, errs):
    await go(pg, "forecast")
    async def rows():
        out = []
        for tr in await pg.locator("#bysource tbody tr").all():
            out.append([x.strip() for x in await tr.locator("td").all_inner_texts()])
        return out
    def expected(s):
        val = lambda d: float(d["amount"] or 0) * (float(d["months"] or 12) if d["valueType"] == "retainer" else 1)
        won = [d for d in s["deals"] if d["stage"] == "won"]; ids = {d["contactId"] for d in won}
        src = {c["id"]: c["source"].strip() or "Not set" for c in s["contacts"]}; e = {}
        for c in s["contacts"]:
            r = e.setdefault(src[c["id"]], [0, 0, 0]); r[0] += 1; r[1] += c["id"] in ids
        for d in won: e[src[d["contactId"]]][2] += val(d)
        return {k: [str(a), str(b), f"${round(v):,}"] for k, (a, b, v) in e.items()}, [str(len(s["contacts"])), str(len(ids)), f"${round(sum(map(val, won))):,}"]
    async def verify(label):
        exp, tot = expected(await state(pg)); got = await rows()
        check({r[0]: r[1:] for r in got[:-1]} == exp and len(got) - 1 == len(exp), f"{label}: {got} vs {exp}")
        check(got[-1] == ["Total"] + tot, f"{label} total {got[-1]} vs {tot}")
        return got
    await verify("sample data")
    # The demo shows a useful mix: several customers, from more than one source
    cust = [r for r in (await rows())[:-1] if int(r[2]) > 0]
    check(len(cust) >= 2 and max(int(r[2]) for r in cust) >= 2, f"demo mix too thin {cust}")
    # Two won deals on one contact count as one customer (Tri-State has two)
    s = await state(pg)
    check(sum(1 for d in s["deals"] if d["contactId"] == "c4" and d["stage"] == "won") == 2, "sample c4 should have 2 won deals")
    check(next(r for r in await rows() if r[0] == "Event / networking")[2] == "1", "two won deals counted as two customers")
    # A contact with no source goes to Not set, listed last; a source not in the list shows as text, not HTML
    await nav(pg, "contact/new"); await pg.fill("#cform [name=name]", "No Source"); await click(pg, '#cform button[type=submit]', w); await pg.wait_for_timeout(300)
    await pg.evaluate("CRM.state.contacts.find(c => c.id === 'c6').source = '<b>Trade show</b>'")
    # Winning a deal turns its contact into a customer
    await pg.evaluate("CRM.moveDeal('d5', 'won')"); await pg.wait_for_timeout(200)
    await nav(pg, "forecast"); got = await verify("after changes")
    check(got[-2][0] == "Not set" and got[-2][1] == "1", f"Not set row {got[-2]}")
    check(next(r for r in got if r[0] == "<b>Trade show</b>")[2] == "1", "won deal did not make a customer")
    check(await pg.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"), "sideways overflow")
    note(f"matches an independent count; {got[-1][1]} contacts, {got[-1][2]} customers, {got[-1][3]} won; 2 won deals = 1 customer; Not set last; odd source text escaped")

@test(44, "Dropdown values not on the CRM's lists survive saving a contact")
async def t44(pg, w, errs):
    await go(pg, "contacts")
    odd = {"source": "Trade show <2026>", "type": "customer", "industry": "Plumbing", "preferred": "Carrier pigeon"}
    await pg.evaluate("o => Object.assign(CRM.state.contacts.find(c => c.id === 'c1'), o)", odd)
    await nav(pg, "contact/c1")
    for k, v in odd.items(): check(await pg.locator(f"#cform [name={k}]").input_value() == v, f"{k} not shown")
    await pg.fill("#cform [name=title]", "Boss"); await click(pg, '#cform button[type=submit]', w); await pg.wait_for_timeout(200)
    c = next(x for x in (await state(pg))["contacts"] if x["id"] == "c1")
    check(c["title"] == "Boss" and all(c[k] == v for k, v in odd.items()), f"values lost: { {k: c[k] for k in odd} }")
    await nav(pg, "contacts"); await nav(pg, "contact/c1")
    await pg.select_option("#cform [name=source]", "Referral"); await pg.select_option("#cform [name=industry]", ""); await click(pg, '#cform button[type=submit]', w); await pg.wait_for_timeout(200)
    c = next(x for x in (await state(pg))["contacts"] if x["id"] == "c1")
    check(c["source"] == "Referral" and c["industry"] == "" and c["type"] == "customer", "could not change or clear a value")
    note("4 off-list values shown and kept after saving another box; source changed to Referral and industry cleared when picked")

@test(45, "Google mode (mocked APIs): use a Sheet someone shared; losing access locks the person out and never makes a blank Sheet")
async def t45(pg, w, errs):
    init = """
      window.__calls = []; window.__picker = null;
      const flag = k => localStorage.getItem('mock.' + k);
      window.google = { accounts: { oauth2: { initTokenClient: (o) => ({ requestAccessToken: () => setTimeout(() => o.callback({access_token: 'tok', expires_in: 3600}), 10) }), revoke: () => {} } },
        picker: { ViewId: {SPREADSHEETS: 'spreadsheets'}, DocsViewMode: {LIST: 'list'}, Action: {PICKED: 'picked', CANCEL: 'cancel'}, Response: {ACTION: 'action', DOCUMENTS: 'docs'}, Document: {ID: 'id'},
          DocsView: class { constructor(id) { this.id = id; } setOwnedByMe(v) { this.owned = v; return this; } setMode() { return this; } },
          PickerBuilder: class { setTitle() { return this; } setAppId(v) { this.app = v; return this; } setOAuthToken(v) { this.tok = v; return this; } addView(v) { this.view = v; return this; } setCallback(f) { this.cb = f; return this; }
            build() { const b = this; return { dispose() { window.__disposed = (window.__disposed || 0) + 1; }, setVisible(on) { if (!on) return; window.__picker = {app: b.app, tok: b.tok, view: b.view.id, owned: b.view.owned}; b.cb({action: 'loaded'});
              if (flag('stuck')) return; setTimeout(() => { const p = flag('pick'); b.cb(p ? {action: 'picked', docs: [{id: p}]} : {action: 'cancel'}); }, 20); } }; } } } };
      window.gapi = { load: (n, o) => setTimeout(o.callback, 5) };
      const realFetch = window.fetch;
      window.fetch = async (url, opts = {}) => {
        url = String(url);
        if (!/googleapis\\.com/.test(url)) return realFetch(url, opts);
        const method = opts.method || 'GET'; window.__calls.push({url, method, body: opts.body || ''});
        const J = (o, st = 200) => new Response(JSON.stringify(o), {status: st, headers: {'Content-Type': 'application/json'}});
        const deny = () => J({error: {message: 'The caller does not have permission'}}, 403);
        if (url.includes('/drive/v3/files')) return J({files: [{id: 'SHARED', ownedByMe: false}].concat(flag('own') ? [{id: 'OWN', ownedByMe: true}] : [])});
        if (url.endsWith('/v4/spreadsheets')) return J({spreadsheetId: 'BLANK'});
        if (url.includes('/SHARED')) { if (flag('removed')) return deny(); if (flag('viewer') && method !== 'GET') return deny(); }
        if (url.includes('fields=sheets.properties.title')) return J({sheets: (url.includes('/SHARED') ? ['Contacts','Deals','Activities','Settings'] : ['Sheet1']).map(t => ({properties: {title: t}}))});
        if (url.includes('values:batchGet')) return J({valueRanges: [
          {values: [['id','name','company','createdAt','updatedAt']].concat(url.includes('/SHARED') ? [['s1','Shared Person','Shared Co','2026-12-01T00:00:00Z','2026-12-01T00:00:00Z']] : url.includes('/OWN') ? [['o1','Own Person','Own Co','2026-12-01T00:00:00Z','2026-12-01T00:00:00Z']] : [])},
          {values: []}, {values: []}, {values: []}]});
        return J({});
      };
      document.addEventListener('DOMContentLoaded', () => ['https://accounts.google.com/gsi/client', 'https://apis.google.com/js/api.js'].forEach(u => { const s = document.createElement('script'); s.type = 'text/plain'; s.setAttribute('src', u); document.head.appendChild(s); }));
    """
    ctx = pg.context; await ctx.add_init_script(init)
    setf = lambda k, v: pg.evaluate("([k, v]) => v ? localStorage.setItem('mock.' + k, v) : localStorage.removeItem('mock.' + k)", [k, v])
    names = lambda p: p.evaluate("CRM.state.contacts.map(c => c.name)")
    calls = lambda p: p.evaluate("window.__calls")
    made = lambda cs: [c for c in cs if c["url"].endswith("/v4/spreadsheets")]
    writes = lambda cs: [c for c in cs if "/spreadsheets/" in c["url"] and c["method"] != "GET"]
    SH = '[data-act="g-shared"]'
    await pg.goto(BASE + "#/settings"); await pg.wait_for_selector("#view h1")
    await pg.evaluate("localStorage.setItem('ccc-crm.clientId', JSON.stringify('12345-abc.apps.googleusercontent.com'))")
    demo2 = await ctx.new_page(); await demo2.goto(BASE + "#/contacts"); await demo2.wait_for_selector("#demoBanner")   # a second tab, still on sample data
    await pg.bring_to_front()
    await pg.check("input[name=src][value=google]"); await pg.wait_for_timeout(100)
    check(await pg.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"), "sideways overflow")
    # 1. Closing the picker, or picking a file that isn't a CRM Sheet, changes nothing
    await click(pg, SH, w); await pg.wait_for_timeout(300)
    check(await pg.evaluate("window.__picker") == {"app": "12345", "tok": "tok", "view": "spreadsheets", "owned": False}, "picker set up wrong")
    check(await pg.locator("#pickerBar").count() == 0, "picker bar left behind")
    # Google's page inside the picker is an error with no way out (blocked cookies): Close and Escape both get out
    await setf("stuck", "1")
    for how in ("close", "escape"):
        await click(pg, SH, w); await pg.wait_for_timeout(200)
        check(await pg.locator("#pickerBar button").is_visible(), "no Close button while the picker is stuck")
        check(await pg.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"), "picker bar overflows")
        n0 = await pg.evaluate("window.__disposed || 0")
        if how == "close": await click(pg, "#pickerBar button", w)
        else: await pg.keyboard.press("Escape")
        await pg.wait_for_timeout(200)
        check(await pg.locator("#pickerBar").count() == 0 and await pg.evaluate("window.__disposed") == n0 + 1, f"{how} did not close the picker")
        check(await pg.locator("#sync").inner_text() == "Not connected", "status stuck after closing")
    await setf("stuck", "")
    await setf("pick", "OTHER"); await click(pg, SH, w); await pg.wait_for_timeout(300)
    check(await demo2.locator("#sync").inner_text() == "Not connected" and not [c for c in await calls(demo2) if "/drive/" in c["url"] or c["method"] != "GET"], "signing in here made the other tab look for or create a Sheet")
    check("isn't a CRM Sheet" in await pg.locator("#toasts").inner_text(), "no message for a non-CRM file")
    cs = await calls(pg); check(not made(cs) and not writes(cs), "something was created or written")
    check(await pg.evaluate("localStorage.getItem('ccc-crm.sheetId')") is None, "a Sheet was remembered")
    # 2. Pick the shared Sheet: its contacts load, nothing is created, edits go to it; it sticks after a reload
    await setf("pick", "SHARED"); await click(pg, SH, w); await pg.wait_for_timeout(400)
    check(await names(pg) == ["Shared Person"], f"shared contacts not loaded: {await names(pg)}")
    check(await names(demo2) == ["Shared Person"] and await demo2.locator("#demoBanner").count() == 0, "second tab shows real contacts under the Sample data bar")
    await demo2.close()
    check("stays in your own" not in await pg.locator("#datasrc").inner_text(), "Settings says shared data is in the person's own account")
    check(await pg.locator("#sharedNote").count() == 1 and await pg.locator('[data-act="g-own"]').count() == 1, "Settings doesn't show the shared Sheet")
    check(await pg.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"), "sideways overflow when connected")
    await nav(pg, "contact/s1"); await pg.fill("#cform [name=title]", "Boss"); await click(pg, '#cform button[type=submit]', w); await pg.wait_for_timeout(900)
    cs = await calls(pg); wr = writes(cs)
    check(not made(cs), "a blank Sheet was made")
    check(wr and all("/SHARED/" in c["url"] for c in wr) and any("Boss" in c["body"] for c in wr), "edit not saved to the shared Sheet")
    await pg.reload(); await pg.wait_for_timeout(600)
    check(await names(pg) == ["Shared Person"], "shared Sheet not remembered after a reload")
    # 3. View only: the save fails with a plain message and the CRM stays open
    await setf("viewer", "1"); await nav(pg, "contact/s1"); await pg.fill("#cform [name=title]", "X"); await click(pg, '#cform button[type=submit]', w); await pg.wait_for_timeout(900)
    check("not change it" in await pg.locator("#toasts").inner_text() and await names(pg) == ["Shared Person"], "view-only message wrong")
    await setf("viewer", "")
    # 4. Access taken away while the CRM is open: the next save clears the contacts off the screen
    await pg.reload(); await pg.wait_for_timeout(600); await setf("removed", "1")
    await nav(pg, "contact/s1"); await pg.fill("#cform [name=title]", "Y"); await click(pg, '#cform button[type=submit]', w); await pg.wait_for_timeout(900)
    check(await names(pg) == [] and "Shared Person" not in await pg.locator("body").inner_text(), "contacts still showing after access was removed")
    check("don't have access" in await pg.locator("#banner").inner_text() and await pg.locator("#banner").is_visible(), "no message about lost access")
    # ...and after a reload: still locked out, no blank Sheet
    await pg.reload(); await pg.wait_for_timeout(600); await nav(pg, "contacts")
    check(await names(pg) == [] and "don't have access" in await pg.locator("#banner").inner_text(), "not locked out after a reload")
    check(not made(await calls(pg)) and not writes(await calls(pg)), "a blank Sheet was made after access was removed")
    # ...and they can sign out, so the owner (or anyone else) can sign in on this device
    await nav(pg, "settings"); check(await pg.locator('[data-act="g-out"]').count() == 1, "locked out with no Disconnect button")
    await click(pg, '[data-act="g-out"]', w); await pg.wait_for_timeout(100)
    check(await pg.evaluate("localStorage.getItem('ccc-crm.gtoken')") is None and not await pg.locator("#banner").is_visible(), "Disconnect didn't sign out cleanly")
    await setf("removed", ""); await click(pg, '[data-act="g-connect"]', w); await pg.wait_for_timeout(500)
    check(await names(pg) == ["Shared Person"], "signing in with an account that has access didn't load the Sheet")
    # 5. Shared again; a second tab follows when the first switches to the person's own Sheet
    await setf("removed", ""); await setf("own", "1"); await pg.reload(); await pg.wait_for_timeout(600)
    pg2 = await ctx.new_page(); await pg2.goto(BASE + "#/contacts"); await pg2.wait_for_timeout(700)
    check(await names(pg2) == ["Shared Person"], "second tab not on the shared Sheet")
    await nav(pg, "settings"); await click(pg, '[data-act="g-own"]', w); await click(pg, '#modal [data-m="ok"]', w); await pg.wait_for_timeout(700)
    check(await names(pg) == ["Own Person"] and await names(pg2) == ["Own Person"], f"tabs {await names(pg)} {await names(pg2)}")
    check(not writes(await calls(pg)) and not writes(await calls(pg2)), "switching wrote to a Sheet")
    await pg2.close()
    # 6. "Use my own Sheet" with none yet makes one, instead of finding the shared one again
    await setf("own", ""); await click(pg, SH, w); await pg.wait_for_timeout(500)
    check(await names(pg) == ["Shared Person"], "could not go back to the shared Sheet")
    await click(pg, '[data-act="g-own"]', w); await click(pg, '#modal [data-m="ok"]', w); await pg.wait_for_timeout(700)
    check(len(made(await calls(pg))) == 1 and "Shared Person" not in await names(pg), "own Sheet not used")
    note("cancel and wrong file change nothing; a stuck picker closes with Close or Escape; shared contacts load, edits save to the shared Sheet, kept after reload; view only explained; access removed = contacts cleared, message, no blank Sheet; tabs follow a switch")

# ------------------------------------------------------------------ runner
async def main():
    only = set(int(x) for x in sys.argv[1:]) if len(sys.argv) > 1 else None
    results = []
    async with async_playwright() as p:
        browser = await p.chromium.launch()
        for tid, name, fn in TESTS:
            if only and tid not in only: continue
            row = {"id": tid, "name": name}
            for wname, opts in WIDTHS.items():
                ctx = await browser.new_context(accept_downloads=True, **opts)
                pg = await ctx.new_page()
                errs = []
                pg.on("pageerror", lambda e: errs.append(str(e)))
                pg.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
                NOTES.clear(); t0 = time.time()
                try:
                    await fn(pg, wname, errs)
                    row[wname] = "PASS"
                except Exception as e:
                    row[wname] = "FAIL: " + (str(e) if isinstance(e, Fail) else traceback.format_exc(limit=2).strip().splitlines()[-1])[:300]
                if errs and row[wname] == "PASS" and tid not in (15, 31, 32, 33, 34, 36, 37, 38, 41, 45):  # Google-mock tests load a stand-in GSI script tag that 404s
                    row[wname] = "FAIL: console errors " + "; ".join(errs)[:200]
                row[wname + "_actual"] = "; ".join(NOTES); row[wname + "_secs"] = round(time.time() - t0, 1)
                await ctx.close()
            results.append(row)
            print(f"{tid:>2} {row['desktop'][:60]:<60} | {row['phone'][:60]:<60} {name}")
        await browser.close()
    json.dump(results, open("/home/claude/qa/results.json", "w"), indent=1)
    n = sum(1 for r in results if r["desktop"] == "PASS" and r["phone"] == "PASS")
    print(f"\n{n}/{len(results)} passing at both widths")
asyncio.run(main())
