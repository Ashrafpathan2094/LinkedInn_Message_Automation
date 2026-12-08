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

  // ─── Optional keyword sets, off by default ─────────────────────────────────
  // Remove the leading "// " from any line below to start matching it.

  // Software engineers and developers, every specialty. Words only developers
  // use ("front end", "DevOps") stand alone. Languages and frameworks only
  // count as part of a title ("React developer"): students list them as skills.

  // Software, any specialty
  // "software engineer", // also "Senior/Embedded Software Engineer"
  // "software engineering", // "Software Engineering Manager"
  // "software developer",
  // "software development", // "Software Development Engineer", "... Manager"
  // "SDE", // Software Development Engineer: "SDE-2", "SDE II", "SDE @ Amazon"
  // "SDE1",
  // "SDE2",
  // "SDE3",
  // "SWE", // Software Engineer: "SWE @ Google", "SWE II"
  // "member of technical staff",
  // "MTS", // Member of Technical Staff, and its levels below
  // "AMTS",
  // "SMTS",
  // "LMTS",
  // "PMTS",
  // "application developer",
  // "applications developer",
  // "application development",
  // "app developer", // also "Mobile App Developer", "Android App Developer"
  // "web developer",
  // "web dev",
  // "web engineer",

  // Frontend
  // "front end", // "Frontend Developer", "Front-End Engineer", "Front End Dev"
  // "client side developer",
  // "JavaScript developer",
  // "TypeScript developer",
  // "React developer",
  // "React js developer", // "ReactJS", "React.js"
  // "Angular developer",
  // "Angular js developer",
  // "Vue developer",
  // "Vue js developer",
  // "Next js developer",

  // Backend
  // "back end", // "Backend Developer", "Back-End Engineer", "Back End Dev"
  // "server side developer",
  // "API developer",
  // "Node developer",
  // "Node js developer", // "NodeJS", "Node.js"
  // "Java developer", // doesn't match "JavaScript Developer"
  // "Python developer",
  // "Django developer",
  // "Go developer",
  // "Golang developer",
  // "Golang engineer",
  // "Rust developer",
  // "PHP developer",
  // "Laravel developer",
  // "Ruby developer",
  // "Rails developer", // "Ruby on Rails Developer"
  // ".NET developer",
  // "ASP.NET developer",
  // "dot net developer", // "DotNet", "Dot Net"
  // "C# developer",
  // "C++ developer",
  // "Scala developer",

  // Full stack
  // "full stack", // "Fullstack Developer", "Full-Stack Engineer", "Full Stack Dev"
  // "MERN stack developer",
  // "MERN developer",
  // "MEAN stack developer",

  // Mobile
  // "mobile developer",
  // "mobile engineer",
  // "iOS developer",
  // "iOS engineer",
  // "Android developer",
  // "Android engineer",
  // "Flutter developer",
  // "React Native developer",
  // "Swift developer",
  // "Kotlin developer",

  // AI & machine learning
  // "AI engineer", // also "Applied AI Engineer", "Gen AI Engineer"
  // "AI engineering",
  // "AI developer",
  // "AI dev",
  // "GenAI engineer", // "GenAI" as one word
  // "GenAI developer",
  // "AIML engineer", // "AI/ML Engineer" and "AI ML Engineer" match "ML engineer"
  // "AIML developer",
  // "ML engineer",
  // "ML developer",
  // "machine learning engineer",
  // "machine learning developer",
  // "ML Ops", // "MLOps"
  // "LLM engineer",
  // "LLM developer",
  // "LLM Ops", // "LLMOps"
  // "RAG engineer",
  // "prompt engineer",
  // "AI agent developer",
  // "AI agent engineer",
  // "AI architect",
  // "AI research engineer",
  // "AI infrastructure engineer",
  // "applied scientist", // Amazon's ML title
  // "forward deployed engineer",
  // "deep learning engineer",
  // "NLP engineer",
  // "computer vision engineer",

  // Data engineering
  // "data engineer", // also "Big Data Engineer"
  // "data engineering",
  // "big data developer",
  // "ETL developer",
  // "analytics engineer",
  // "database developer",
  // "SQL developer", // also "PL/SQL Developer"
  // "BI developer", // also "Power BI Developer"

  // DevOps, cloud & reliability
  // "DevOps", // "DevOps", "Dev-Ops", "DevOps Engineer"
  // "DevSecOps",
  // "SRE", // Site Reliability Engineer
  // "site reliability",
  // "platform engineer",
  // "platform engineering",
  // "cloud engineer",
  // "cloud developer",
  // "cloud architect",

  // QA & test automation
  // "SDET", // Software Development Engineer in Test
  // "QA engineer", // not "QA/QC Engineer", a construction title
  // "QA automation",
  // "test automation",
  // "automation test engineer",
  // "automation tester",
  // "software tester",
  // "software test engineer",

  // Embedded, games & blockchain
  // "embedded engineer",
  // "embedded developer",
  // "embedded systems engineer",
  // "firmware engineer",
  // "firmware developer",
  // "game developer",
  // "game dev",
  // "Unity developer",
  // "Unreal developer",
  // "Unreal engine developer",
  // "blockchain developer",
  // "blockchain engineer",
  // "Web3 developer",
  // "smart contract developer",
  // "Solidity developer",

  // Enterprise platforms
  // "Salesforce developer",
  // "ABAP developer", // SAP's language
  // "ABAP consultant",
  // "ServiceNow developer",
  // "Pega developer",
  // "RPA developer",
  // "UiPath developer",
  // "mainframe developer",
  // "Shopify developer",
  // "WordPress developer",

  // Architects, leads & developer relations
  // "software architect",
  // "tech lead",
  // "CTO",
  // "chief technology officer",
  // "developer advocate",
  // "developer relations",
  // "DevRel",

  // Common developer titles that also match people outside software: CNC
  // programmers, rail systems engineers, building architects, civil
  // engineering managers, pre-sales. Delete any your dry runs show inviting
  // the wrong people.
  // "programmer", // Cognizant's "Programmer Analyst"
  // "system engineer", // Infosys and TCS entry-level titles
  // "systems engineer",
  // "technology analyst", // Infosys
  // "technology lead", // Infosys
  // "technology architect", // Infosys
  // "technical lead",
  // "technical architect",
  // "solution architect",
  // "solutions architect",
  // "engineering manager",
  // "head of engineering",
  // "director of engineering",
  // "VP engineering",
  // "VP of engineering",

  // UI/UX & Product Design
  // "UI designer",
  // "UX designer",
  // "UI/UX designer",
  // "UI UX designer",
  // "UX/UI designer",
  // "UI and UX designer",
  // "user interface designer",
  // "user experience designer",
  // "product designer",
  // "product design",
  // "digital product designer",
  // "web designer",
  // "website designer",
  // "mobile app designer",
  // "app designer",
  // "interaction designer",
  // "visual designer",
  // "visual design",
  // "graphic designer",
  // "graphic design",
  // "interface designer",
  // "experience designer",
  // "service designer",
  // "design lead",
  // "design manager",
  // "head of design",
  // "design director",
  // "creative designer",
  // "creative director",
  // "creative lead",
  // "design specialist",
  // "design consultant",
  // "design strategist",
  // "design researcher",
  // "UX researcher",
  // "user researcher",
  // "UX research",
  // "user research",
  // "UX architect",
  // "information architect",
  // "design systems",
  // "design system designer",
  // "accessibility designer",
  // "usability specialist",
  // "usability expert",
  // "human-computer interaction",
  // "HCI",
  // "human centered design",
  // "human-centred design",
  // "user centered design",
  // "user-centred design",
  // "interaction design",
  // "interface design",
  // "experience design",
  // "product experience",
  // "Figma designer",
  // "wireframing",
  // "prototyping",
  // "UX/UI",
  // "UI/UX",
  // "UX",
  // "UI",
];

// Headlines with these belong to people who aren't working in HR yet
const EXCLUDE_KEYWORDS = ["aspiring", "open to work"];

module.exports = { HEADLINE_KEYWORDS, EXCLUDE_KEYWORDS };
