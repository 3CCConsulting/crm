// Made-up sample data for demo mode. Dates are set relative to today so the
// follow-up and forecast views always have something to show.
window.CRM_SAMPLE = function () {
  const pad = n => String(n).padStart(2, "0");
  const day = n => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  const iso = n => { const d = new Date(); d.setDate(d.getDate() + n); d.setHours(10, 0, 0, 0); return d.toISOString(); };
  const now = new Date().toISOString();
  // Due "this week" (Monday-Sunday) whatever day the demo is opened: n days out, but never past Sunday.
  const wk = n => Math.min(n, (7 - new Date().getDay()) % 7);

  const contacts = [
    ["c1", "Dana Whitfield", "Ridgeline Roofing", "Owner", "Roofing", "Referral", "Prospect", "Send proposal follow-up email", wk(1)],
    ["c2", "Marcus Bell", "Bluegrass Fab & Weld", "Operations Manager", "Welding / fabrication", "LinkedIn", "Prospect", "Book discovery call", wk(3)],
    ["c3", "Priya Raman", "Maple Street Bakery", "Co-owner", "Food service", "Website form", "Prospect", "Call back about health-inspection checklist", -2],
    ["c4", "Tom Okafor", "Tri-State HVAC Services", "President", "HVAC / plumbing / electrical", "Event / networking", "Client", "Monthly check-in", 8],
    ["c5", "Lena Fischer", "Harbor Bookkeeping", "CPA, Partner", "Professional services", "Referral partner", "Referral partner", "Coffee: swap referral lists", 9],
    ["c6", "Jorge Alvarez", "Copperleaf Landscaping", "Owner", "Construction / trades", "Facebook", "Prospect", "", 0],
    ["c7", "Hannah Cole", "Summit Kids Learning Center", "Director", "Childcare", "Lead magnet", "Prospect", "Send compliance checklist results", 0],
    ["c8", "Raj Mehta", "Ironwood Precision Machining", "Quality Manager", "Aerospace & defense", "Cold outreach", "Prospect", "Answer AS9100 scope questions", wk(2)],
    ["c9", "Beth Sorensen", "Riverbend Plumbing Co.", "Owner", "HVAC / plumbing / electrical", "Referral", "Past client", "", 0],
    ["c10", "Andre Thomas", "Keystone Electric", "General Manager", "HVAC / plumbing / electrical", "Referral partner", "Prospect", "Confirm on-site walkthrough date", 11],
    ["c11", "Grace Kim", "Northside Family Dental", "Practice Manager", "Healthcare", "Website form", "Prospect", "Check if budget got approved", -5],
    ["c12", "Sam Porter", "Oakmont Business Law", "Attorney", "Professional services", "Event / networking", "Referral partner", "", 0],
    ["c13", "Nora Ellison", "Cedar Grove Cabinets", "Owner", "Manufacturing", "Referral", "Client", "Quarterly check-in", 16]
  ].map(([id, name, company, title, industry, source, type, nextStep, due], i) => ({
    id, name, company, title, industry, source, type,
    email: name.toLowerCase().split(" ")[0] + "@" + company.toLowerCase().replace(/[^a-z]/g, "").slice(0, 14) + ".example",
    phone: `(513) 555-01${pad(10 + i)}`,
    city: ["Cincinnati, OH", "Dayton, OH", "Florence, KY", "Mason, OH", "Covington, KY"][i % 5],
    website: "", referredBy: id === "c1" ? "Lena Fischer" : "", tags: "", preferred: ["Phone", "Email", "Text"][i % 3],
    optIn: i % 2 === 0 ? "true" : "false", optInDate: i % 2 === 0 ? day(-30) : "",
    adFlag: id === "c8" ? "true" : "false",
    nextStep, nextDue: nextStep ? day(due) : "", calEventId: "",
    createdAt: now, updatedAt: now, nextTime: ""
  }));
  // A couple of follow-ups at a set time (the rest default to 9:00 AM).
  contacts.find(c => c.id === "c2").nextTime = "10:30";
  contacts.find(c => c.id === "c8").nextTime = "14:00";

  const deals = [
    ["d1", "c1", "Ridgeline: Readiness Assessment", "proposal", "one-time", 750, "", "", 6],
    ["d2", "c2", "Bluegrass: Weld procedure records cleanup", "call", "one-time", 2500, "", "", 21],
    ["d3", "c3", "Maple Street: Compliance kit", "lead", "one-time", 1200, "", "", 30],
    ["d4", "c4", "Tri-State: Monthly retainer", "won", "retainer", 400, 12, "", -12],
    ["d5", "c6", "Copperleaf: Ops flow assessment", "lead", "one-time", 900, "", "", 45],
    ["d6", "c7", "Summit Kids: Licensing readiness", "call", "one-time", 1500, "", 40, 14],
    ["d7", "c8", "Ironwood: AS9100 gap check", "proposal", "one-time", 3500, "", "", -3],
    ["d8", "c9", "Riverbend: Safety program refresh", "lost", "one-time", 1800, "", "", -20],
    ["d9", "c10", "Keystone: Readiness Assessment", "call", "one-time", 750, "", "", 10],
    ["d10", "c11", "Northside Dental: Policy binder", "proposal", "one-time", 2200, "", "", 2],
    ["d11", "c4", "Tri-State: Prequal packet", "won", "one-time", 1500, "", "", -40],
    ["d12", "c2", "Bluegrass: Quarterly check retainer", "lead", "retainer", 300, 6, "", 60],
    ["d13", "c13", "Cedar Grove: Shop procedures set", "won", "one-time", 2400, "", "", -55],
    ["d14", "c9", "Riverbend: Toolbox talk kit", "won", "one-time", 1200, "", "", -200]
  ].map(([id, contactId, title, stage, valueType, amount, months, probability, close]) => ({
    id, contactId, title, stage, valueType, amount: String(amount), months: String(months), probability: String(probability),
    expectedClose: day(close),
    closedDate: stage === "won" || stage === "lost" ? day(close) : "",
    lostReason: stage === "lost" ? "Timing" : "",
    createdAt: now, updatedAt: now
  }));

  const activities = [
    ["c1", -6, "Call", "Discovery call. Their GC wants a documented safety program before spring bids."],
    ["c1", -3, "Email", "Sent proposal for the Readiness Assessment."],
    ["c2", -8, "Email", "Connected on LinkedIn; asked about weld procedure records."],
    ["c3", -10, "Meeting", "Stopped by the bakery; owner worried about next inspection."],
    ["c4", -14, "Meeting", "Retainer kickoff."],
    ["c5", -20, "Meeting", "Lunch. She has 3 contractor clients who need help."],
    ["c7", -1, "Note", "Took the compliance checklist: scored in the gaps band."],
    ["c8", -4, "Call", "Wants an AS9100 gap check before a prime's supplier audit."],
    ["c9", -21, "Call", "Decided to wait until next year."],
    ["c10", -2, "Email", "Referred by Lena. Interested in the assessment."],
    ["c11", -9, "Call", "Sent pricing; waiting on budget."]
  ].map(([contactId, d, type, text], i) => ({ id: "a" + (i + 1), contactId, date: iso(d), type, text }));

  return { contacts, deals, activities, settings: {} };
};
