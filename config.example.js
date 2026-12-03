// Neutral template config. To make your own copy: rename this file to config.js
// (replacing the existing one), then change the name, colors and lists below.
window.CRM_CONFIG = {
  appName: "Tack CRM",
  businessName: "Your Business",
  storageKey: "tack-crm",
  logo: "",
  theme: {
    bg: "#F4F5F7", surface: "#FFFFFF",
    ink: "#1F2937", inkDeep: "#111827",
    accent: "#2563EB",
    cta: "#2563EB",
    success: "#16A34A", danger: "#DC2626", muted: "#6B7280",
    fontDisplay: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
    fontBody: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif"
  },
  currency: "USD",
  stages: [
    { id: "lead",     name: "Lead",           prob: 10 },
    { id: "call",     name: "Discovery Call", prob: 25 },
    { id: "proposal", name: "Proposal Sent",  prob: 50 },
    { id: "won",      name: "Won",            prob: 100, closed: "won" },
    { id: "lost",     name: "Lost",           prob: 0,   closed: "lost" }
  ],
  contactTypes: ["Prospect", "Client", "Past client", "Referral partner"],
  leadSources: ["Referral", "Referral partner", "LinkedIn", "Facebook", "Website form", "Event / networking", "Cold outreach", "Other"],
  industries: ["Construction / trades", "Manufacturing", "Food service", "Healthcare", "Professional services", "Retail", "Technology", "Other"],
  lostReasons: ["Price", "Timing", "Went with a competitor", "No decision", "Not a fit", "Other"],
  activityTypes: ["Call", "Email", "Meeting", "Note"],
  preferredContact: ["Phone", "Text", "Email"],
  features: { adFlag: false },
  calendar: { eventTime: "09:00", durationMin: 15, reminderMin: 15 },
  google: { clientId: "", sheetName: "CRM Data" }
};
