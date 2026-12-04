// Your copy: Cornett Consulting Company branding.
// Template users: start from config.example.js instead.
window.CRM_CONFIG = {
  appName: "CCC Pipeline",
  businessName: "Cornett Consulting Company",
  storageKey: "ccc-crm",            // keeps this copy's local data separate from other copies
  logo: "assets/ccc-logo.png",      // "" for no logo
  theme: {
    bg: "#F5F6F8", surface: "#FFFFFF",
    ink: "#1B3A5C", inkDeep: "#122740",
    accent: "#2E75B6",              // links, primary buttons
    cta: "#E07B1E",                 // calls to action
    success: "#2E9E4C", danger: "#C0392B", muted: "#6B7280",
    fontDisplay: "'Archivo', system-ui, sans-serif",
    fontBody: "'Lato', system-ui, sans-serif"
  },
  currency: "USD",

  // Pipeline. "prob" is the default win chance (%) used by the forecast; each deal can override it.
  // Exactly one stage should be closed:"won" and one closed:"lost".
  stages: [
    { id: "lead",     name: "Lead",           prob: 10 },
    { id: "call",     name: "Discovery Call", prob: 25 },
    { id: "proposal", name: "Proposal Sent",  prob: 50 },
    { id: "won",      name: "Won",            prob: 100, closed: "won" },
    { id: "lost",     name: "Lost",           prob: 0,   closed: "lost" }
  ],

  contactTypes: ["Prospect", "Client", "Past client", "Referral partner"],
  leadSources: ["Referral", "Referral partner", "LinkedIn", "Facebook", "Website form", "Lead magnet", "Event / networking", "Cold outreach", "Other"],
  industries: ["Construction / trades", "Roofing", "HVAC / plumbing / electrical", "Welding / fabrication", "Manufacturing", "Aerospace & defense", "Food service", "Healthcare", "Childcare", "Professional services", "Retail", "Other"],
  lostReasons: ["Price", "Timing", "Went with a competitor", "No decision", "Not a fit", "Other"],
  activityTypes: ["Call", "Email", "Meeting", "Note"],
  preferredContact: ["Phone", "Text", "Email"],

  features: {
    adFlag: true,
    adFlagLabel: "Aerospace & defense contact",
    adFlagNote: "A&D contact: run the X1b written conflict screen before any proposal goes out."
  },

  // Follow-up calendar events
  calendar: { eventTime: "09:00", durationMin: 15, reminderMin: 15 },

  // Google Workspace connection. Paste the OAuth Client ID from SETUP-GOOGLE.md here
  // (or in Settings inside the app).
  google: {
    clientId: "431209583588-4bmmbdk5lbb5l6dnsi41u51gh9snkfa6.apps.googleusercontent.com",
    sheetName: "CCC CRM Data"
  }
};
