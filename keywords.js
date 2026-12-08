// The headline terms send.js and connect.js decide by. With CHECK_HEADLINES on
// (the default, see .env), both scripts only invite or message people whose
// headline has one of the HEADLINE_KEYWORDS and none of the EXCLUDE_KEYWORDS.
// profile.js does the matching.

// ─── Headline filters ────────────────────────────────────────────────────────
// Terms match as whole words, case-insensitive: "HR" won't match "Shriram" and
// "TA" won't match "Data". A space inside a term also matches "-", "_", "." or
// no space, so "talent acquisition" catches "#TalentAcquisition" too.
// Add your own terms anywhere in the list, e.g. "software development".

const HEADLINE_KEYWORDS = [
  // Talent acquisition
  "talent acquisition",
  "TA", // also short for "Teaching Assistant" on some student profiles
  "talent partner",
  "talent advisor",
  "talent specialist",
  "talent consultant",
  "talent sourcer",
  "talent sourcing",
  "talent scout",
  "talent hunter",
  "talent researcher",
  "talent lead",
  "talent team",
  "talent manager",
  "talent management",
  "head of talent",
  "connecting talent",

  // Recruiting & staffing
  "recruiter",
  "recruiters",
  "recruiting",
  "recruitment",
  "recruit",
  "sourcer",
  "head hunter",
  "head hunting",
  "executive search",
  "staffing",
  "manpower",
  "placement",
  "placements",
  "RPO",
  "bench sales",

  // Also catches hiring managers and founders who put "#hiring" in a headline
  "hiring",

  // HR
  "HR",
  "human resources",
  "human resource",
  "HRBP",
  "HRIS",
  "HRMS",
  "HRM",
  "HRD",
  "HRO",
  "CHRO",
  "chief people officer",
  "head of people",
  "vp people",
  "vp of people",
  "people operations",
  "people ops",
  "people partner",
  "people business partner",
  "people and culture",
  "people & culture",
  "people team",
  "people experience",
  "people analytics",
  "employee experience",
  "employee relations",
  "employee engagement",
  "employer brand",
  "employer branding",
  "human capital",
  "personnel",
  "workforce planning",
  "industrial relations",
  "organizational development",
  "organisational development",
  "global mobility",

  // HR specialisms
  "total rewards",
  "compensation and benefits",
  "compensation & benefits",
  "C&B",
  "payroll",
  "learning and development",
  "learning & development",
  "L&D",
  "DEI",
  "DEIB",
  "diversity and inclusion",
  "diversity & inclusion",
];

// Headlines with these belong to people who aren't working in HR yet
const EXCLUDE_KEYWORDS = ["aspiring", "open to work"];

module.exports = { HEADLINE_KEYWORDS, EXCLUDE_KEYWORDS };
