// Decides who send.js and connect.js invite or message, in two steps:
//   1. The headline shown in the list: it mustn't name a SKIP_COMPANIES
//      company. For connect.js, with CHECK_HEADLINES on (the default), it also
//      needs a HEADLINE_KEYWORDS term (see keywords.js). send.js passes
//      useKeywords: false, so it messages people whatever their headline says.
//   2. Their profile (current job and education), only if .env says
//      CHECK_PROFILES=true.
//
// Profile checks are off by default because LinkedIn restricted the account on
// 5 December 2026 for accessing "an unusually high volume of LinkedIn profile
// data", three days after the scripts began reading profiles.
const fs = require("fs");
const path = require("path");
const { HEADLINE_KEYWORDS, EXCLUDE_KEYWORDS } = require("./keywords");

// ─── Settings ────────────────────────────────────────────────────────────────

// Settings from the .env file next to this one, if there is one
try {
  process.loadEnvFile(path.join(__dirname, ".env"));
} catch (err) {
  if (err.code !== "ENOENT") throw err;
}

// A switch's value, lowercased. Node keeps some "# comments" that follow a
// value in .env, so anything after "#" is dropped here.
function envSwitch(name) {
  return (process.env[name] || "").split("#")[0].trim().toLowerCase();
}

// The headline needs a HEADLINE_KEYWORDS term and no EXCLUDE_KEYWORDS term
// (connect.js only). Only "false" turns this off. Any other value, or no .env,
// leaves it on.
const CHECK_HEADLINES = envSwitch("CHECK_HEADLINES") !== "false";

// Only "true" turns profile checks on. Any other value, or no .env, is off.
const CHECK_PROFILES = envSwitch("CHECK_PROFILES") === "true";

// People at one of these companies are skipped by send.js and connect.js: if
// their headline names it, and (with CHECK_PROFILES on) if their current job on
// their profile is there. termRegex() below explains how names match.
const SKIP_COMPANIES = ["WSP", "SmartConnect"];

// A profile is read once, then reused for this many days (people change jobs)
const PROFILE_CACHE_DAYS = 30;
const PROFILE_CACHE_FILE = path.join(__dirname, "profile_cache.json");
// This many unreadable profiles in a row stops the run — LinkedIn probably
// changed its profile page or logged you out
const MAX_FAILED_READS_IN_A_ROW = 3;
const MAX_PROFILE_SCROLLS = 20;

// LinkedIn's profile sections, followed by "_<their profile id>"
const EXPERIENCE_TESTID = "profile_ExperienceTopLevelSection";
const EDUCATION_TESTID = "profile_EducationTopLevelSection";
const LOGIN_URL_REGEX = /linkedin\.com\/(login|authwall|checkpoint|uas)/;
const PAGE_CLOSED_REGEX = /Target page, context or browser has been closed/i;

// ─── Matching ────────────────────────────────────────────────────────────────

function escapeRegex(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// Whole words, ignoring case: "WSP" matches "WSP in India" but not "WSPN", and
// "intern" doesn't match "international". A space or a capital letter inside a
// term marks a word break, which can also be "-", "_", "." or nothing, so
// "SmartConnect" matches "smart-connect" and "final year" matches "Final-Year".
function termRegex(term) {
  const words = term.trim().replace(/([a-z])([A-Z])/g, "$1 $2").split(/\s+/);
  const pattern = words.map(escapeRegex).join("[\\s\\-_.]*");
  return new RegExp(`(?<![a-z0-9])${pattern}(?![a-z0-9])`, "i");
}

// The first term from the list that appears in the text, or null
function findTerm(text, terms) {
  if (!text) return null;
  return terms.find((term) => termRegex(term).test(text)) || null;
}

// ─── Skip by headline ────────────────────────────────────────────────────────
// Checked first, for everyone. The headline is already on screen, so this
// never opens anything.

/**
 * Decides from the headline alone. With useKeywords, it must have a
 * HEADLINE_KEYWORDS term and no EXCLUDE_KEYWORDS term; a missing headline has
 * neither, so it's skipped. SKIP_COMPANIES applies either way.
 *
 * @param {string|null} headline  as shown in the list
 * @param {boolean} [useKeywords]  apply the keyword lists (CHECK_HEADLINES by
 *   default)
 * @returns {{ skipReason: string|null, keyword: string|null }}  skipReason is
 *   printed in the log; keyword is the HEADLINE_KEYWORDS term that matched,
 *   or null when the keywords aren't used
 */
function checkHeadline(headline, useKeywords = CHECK_HEADLINES) {
  let keyword = null;
  if (useKeywords) {
    keyword = findTerm(headline, HEADLINE_KEYWORDS);
    if (!keyword) {
      return { skipReason: "no HEADLINE_KEYWORDS term in headline", keyword };
    }
    const excluded = findTerm(headline, EXCLUDE_KEYWORDS);
    if (excluded) return { skipReason: `headline says "${excluded}"`, keyword };
  }
  const company = findTerm(headline, SKIP_COMPANIES);
  if (company) {
    return { skipReason: `headline mentions "${company}" (skip list)`, keyword };
  }
  return { skipReason: null, keyword };
}

// ─── Skip by profile ─────────────────────────────────────────────────────────
// Only with CHECK_PROFILES=true in .env.

// The first SKIP_COMPANIES entry that one of their current jobs is at, or null
function findSkippedCompany(currentJobs) {
  for (const term of SKIP_COMPANIES) {
    const regex = termRegex(term);
    const job = currentJobs.find((j) => j.company && regex.test(j.company));
    if (job) return { term, company: job.company };
  }
  return null;
}

// Current "roles" some people add while between jobs
const NOT_A_JOB_REGEX =
  /career break|job search|job seeker|open to work|(looking for|seeking) (new )?(opportunit|role|job)/i;

/**
 * Skips people who aren't working at any company, or who are studying (even
 * if they also work). Returns the reason, printed in the log, or null to keep
 * them. The headline isn't used: campus recruiters often have "student" in it.
 *
 * @param {Object} person
 * @param {{ title: string|null, company: string|null }[]} person.currentJobs
 *   roles whose dates end in "Present", e.g. { title: "HR Manager", company: "Acme" }
 * @param {{ school: string|null, startYear: number, endYear: number|null, current: boolean }[]} person.education
 *   in the order the profile lists them (usually most recent first). current is
 *   true for "2023 – Present"; a future endYear ("2022 – 2027") means they
 *   haven't graduated yet
 * @param {boolean} person.experienceListed  false when the profile has no Experience section at all
 * @param {string|null} person.headline  the headline shown in the list
 * @param {Date} [now]  today, can be changed for testing
 * @returns {string|null}
 */
function getNotWorkingReason(person, now = new Date()) {
  const year = now.getFullYear();
  // a course ending this year counts as studying until the end of June
  const studying = person.education.find(
    (e) => e.current || e.endYear > year || (e.endYear === year && now.getMonth() < 6),
  );
  if (studying) {
    const until = studying.current ? "Present" : studying.endYear;
    return `studying at ${studying.school || "a school"} (${studying.startYear} – ${until})`;
  }

  // any current role counts as working, even self-employed with no company name
  const jobs = person.currentJobs.filter(
    (job) => !NOT_A_JOB_REGEX.test(`${job.title || ""} ${job.company || ""}`),
  );
  if (jobs.length > 0) return null;
  if (!person.experienceListed) return "no Experience section on their profile";
  return person.currentJobs.length > 0
    ? "their current role is a career break or job search"
    : "no current job on their profile";
}

function getSkipReason(profile, headline) {
  const hit = findSkippedCompany(profile.currentJobs);
  if (hit) return `works at ${hit.company} (skip list: "${hit.term}")`;
  return getNotWorkingReason({ ...profile, headline: headline || null });
}

// One line for the log, e.g. "HR Manager at Acme · Some University (2019 – 2023)"
function describeProfile(profile) {
  const jobs = profile.currentJobs.length
    ? profile.currentJobs
        .map((job) => [job.title, job.company].filter(Boolean).join(" at "))
        .join("; ")
    : profile.experienceListed
      ? "no current job"
      : "no Experience section";
  const edu = profile.education[0];
  const eduText = edu
    ? `${edu.school || "school"} (${edu.startYear} – ${edu.current ? "Present" : edu.endYear || "?"})`
    : "no education listed";
  return `${jobs} · ${eduText}`;
}

// ─── Reading a profile ───────────────────────────────────────────────────────

/**
 * Runs inside the profile page. Reads every dated entry of the Experience and
 * Education sections from their text, the same way the page shows them:
 *   one role:   "Title" / "Company · Full-time" / "Aug 2025 - Present · 4 mos"
 *   roles at one company: "Company" / "Full-time · 3 yrs" / "Title" / "Jan 2024 - Present"
 *   education:  "School" / "Degree" / "2023 – Present"
 * Returns { error } when a section is on the page but its layout changed.
 */
function parseProfileSections({ experienceTestId, educationTestId }) {
  const DATE_RANGE =
    /^(?:[a-z]{3,9}\.?\s+)?(\d{4})\s*[-–—]\s*(?:(?:[a-z]{3,9}\.?\s+)?(\d{4})|(present))(?:\s*·.*)?$/i;
  const EMPLOYMENT_TYPE =
    /^(full-time|part-time|self-employed|freelance|contract|internship|apprenticeship|seasonal|trainee)$/i;
  const textOf = (el) => (el.innerText || "").trim();
  const linesOf = (el) =>
    textOf(el)
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean)
      .filter((line, i, all) => line !== all[i - 1]); // screen-reader repeats

  const readEntries = (box) => {
    // the innermost elements whose whole text is a date range
    const dateEls = [...box.querySelectorAll("*")].filter(
      (el) =>
        DATE_RANGE.test(textOf(el)) &&
        ![...el.children].some((child) => DATE_RANGE.test(textOf(child))),
    );
    const datesIn = (el) => dateEls.filter((d) => el.contains(d)).length;

    const entries = dateEls.map((dateEl) => {
      // an entry is the biggest block around its date that holds no other date
      let el = dateEl;
      while (el.parentElement !== box && datesIn(el.parentElement) === 1) {
        el = el.parentElement;
      }
      let top = el;
      while (top.parentElement !== box) top = top.parentElement;
      const [, start, end, present] = textOf(dateEl).match(DATE_RANGE);
      return {
        top,
        lines: linesOf(el),
        startYear: Number(start),
        endYear: end ? Number(end) : null,
        current: Boolean(present),
      };
    });

    // several roles at one company share a block that starts with lines of its
    // own ("Company", "Full-time · 3 yrs") before the first role
    for (const entry of entries) {
      const first = entries.find((e) => e.top === entry.top);
      const topLines = linesOf(entry.top);
      const firstRoleAt = topLines.indexOf(first.lines[0]);
      entry.header = firstRoleAt > 0 ? topLines.slice(0, firstRoleAt) : [];
    }
    return entries;
  };

  const experienceBox = document.querySelector(`[data-testid^="${experienceTestId}"]`);
  const educationBox = document.querySelector(`[data-testid^="${educationTestId}"]`);
  const headings = [...document.querySelectorAll("h2")].map((h) =>
    textOf(h).toLowerCase(),
  );
  if (!experienceBox && headings.includes("experience")) {
    return { error: "its Experience section has a layout this script doesn't know" };
  }
  if (!educationBox && headings.includes("education")) {
    return { error: "its Education section has a layout this script doesn't know" };
  }

  const currentJobs = experienceBox
    ? readEntries(experienceBox)
        .filter((entry) => entry.current)
        .map((entry) => {
          const dateAt = entry.lines.findIndex((line) => DATE_RANGE.test(line));
          const raw = entry.lines.slice(0, dateAt);
          const before = raw.filter((line) => !EMPLOYMENT_TYPE.test(line));
          if (entry.header.length) {
            return { title: before[0] || null, company: entry.header[0] };
          }
          // "Founder" / "Self-employed": an employment type but no company
          if (EMPLOYMENT_TYPE.test(raw[raw.length - 1] || "")) {
            return { title: before[before.length - 1] || null, company: null };
          }
          const companyLine = before[before.length - 1];
          return {
            title: before.length >= 2 ? before[before.length - 2] : null,
            company: companyLine ? companyLine.split(" · ")[0].trim() : null,
          };
        })
    : [];

  const education = educationBox
    ? readEntries(educationBox).map((entry) => ({
        school: entry.lines[0] || null,
        startYear: entry.startYear,
        endYear: entry.endYear,
        current: entry.current,
      }))
    : [];

  return { experienceListed: Boolean(experienceBox), currentJobs, education };
}

// The sections load as you scroll. Stops once both are on the page, or at the
// bottom once the page stops growing (a section it doesn't have never shows up)
async function scrollUntilLoaded(tab) {
  let lastHeight = -1;
  let stableAtBottom = 0;
  for (let step = 0; step < MAX_PROFILE_SCROLLS; step++) {
    const state = await tab.evaluate(
      ({ experienceTestId, educationTestId }) => {
        const main = document.querySelector("main#workspace");
        const scroller =
          main && main.scrollHeight > main.clientHeight + 5
            ? main
            : document.scrollingElement;
        const has = (id) => Boolean(document.querySelector(`[data-testid^="${id}"]`));
        return {
          done: has(experienceTestId) && has(educationTestId),
          atBottom:
            scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 10,
          height: scroller.scrollHeight,
        };
      },
      { experienceTestId: EXPERIENCE_TESTID, educationTestId: EDUCATION_TESTID },
    );
    if (state.done) return;
    stableAtBottom =
      state.atBottom && state.height === lastHeight ? stableAtBottom + 1 : 0;
    if (stableAtBottom >= 2) return;
    lastHeight = state.height;

    await tab.evaluate(() => {
      document.querySelector("main#workspace")?.scrollBy({ top: 900 });
      window.scrollBy({ top: 900 });
    });
    await tab.waitForTimeout(700);
  }
  throw new Error("the profile didn't finish loading");
}

async function readProfile(tab, url) {
  await tab.goto(url, { waitUntil: "domcontentloaded", timeout: 30000 });
  if (LOGIN_URL_REGEX.test(tab.url())) {
    throw new Error("LinkedIn asked to log in again — run `node login.js`");
  }
  const loaded = await tab
    .locator('[id$="Topcard"]')
    .first()
    .waitFor({ state: "attached", timeout: 20000 })
    .then(() => true)
    .catch(() => false);
  if (!loaded) throw new Error("the profile page didn't load");

  await scrollUntilLoaded(tab);
  const result = await tab.evaluate(parseProfileSections, {
    experienceTestId: EXPERIENCE_TESTID,
    educationTestId: EDUCATION_TESTID,
  });
  if (result.error) throw new Error(result.error);
  return result;
}

// ─── Cache ───────────────────────────────────────────────────────────────────

function loadCache() {
  if (!fs.existsSync(PROFILE_CACHE_FILE)) return {};
  try {
    const content = fs.readFileSync(PROFILE_CACHE_FILE, "utf-8").trim();
    const cache = content ? JSON.parse(content) : {};
    if (!cache || typeof cache !== "object" || Array.isArray(cache)) {
      throw new Error("not an object");
    }
    return cache;
  } catch {
    console.warn("⚠️  profile_cache.json was corrupted, reading profiles again...");
    return {};
  }
}

function isFresh(entry) {
  const age = Date.now() - Date.parse(entry?.checkedAt);
  return (
    age < PROFILE_CACHE_DAYS * 24 * 60 * 60 * 1000 &&
    Array.isArray(entry.currentJobs) &&
    Array.isArray(entry.education)
  );
}

// ─── Checker ─────────────────────────────────────────────────────────────────

/**
 * Returns check(), which answers for one person:
 *   skipReason  why to skip them (also when their profile couldn't be read), or null
 *   stopReason  why the whole run should stop, or null
 *   summary     what their profile says, for the log, or null if it wasn't read
 *   keyword     the HEADLINE_KEYWORDS term their headline matched, or null
 * The headline is checked first. With CHECK_PROFILES on, people who pass have
 * their profile read in a second tab, so the list in `listPage` keeps its place.
 * useKeywords: false leaves out HEADLINE_KEYWORDS and EXCLUDE_KEYWORDS whatever
 * CHECK_HEADLINES says (send.js uses this).
 */
async function openProfileChecker(
  context,
  listPage,
  { saveCache = true, useKeywords = true } = {},
) {
  const keywordsOn = useKeywords && CHECK_HEADLINES;
  if (useKeywords) {
    console.log(
      CHECK_HEADLINES
        ? "🔤 Headline keywords ON (CHECK_HEADLINES in .env): only people whose headline has a HEADLINE_KEYWORDS term"
        : "🔤 Headline keywords off (CHECK_HEADLINES=false in .env): headlines don't need a HEADLINE_KEYWORDS term",
    );
  } else {
    console.log("🔤 Headline keywords not used here: headlines don't need a HEADLINE_KEYWORDS term, whatever CHECK_HEADLINES says");
  }
  console.log(
    CHECK_PROFILES
      ? "🔎 Profile checks ON (CHECK_PROFILES=true in .env): people who pass the headline checks get a profile visit"
      : "🔎 Profile checks off (CHECK_PROFILES in .env): no profile visits",
  );

  const cache = CHECK_PROFILES ? loadCache() : {};
  let tab = null;
  if (CHECK_PROFILES) {
    tab = await context.newPage();
    await listPage.bringToFront();
  }

  const failedThisRun = new Set();
  const stats = { read: 0, cached: 0, unreadable: 0, skipped: 0 };
  let failedInARow = 0;

  // Reads their profile (or the cache) and applies the profile rules
  async function checkProfile(profileUrl, headline) {
    let profile = isFresh(cache[profileUrl]) ? cache[profileUrl] : null;

    if (profile) {
      stats.cached++;
    } else if (failedThisRun.has(profileUrl)) {
      return {
        skipReason: "couldn't read their profile earlier in this run",
        stopReason: null,
        summary: null,
      };
    } else {
      try {
        // a tab in the background doesn't load the lazy sections
        await tab.bringToFront();
        profile = {
          ...(await readProfile(tab, profileUrl)),
          checkedAt: new Date().toISOString(),
        };
      } catch (err) {
        if (PAGE_CLOSED_REGEX.test(err.message || "")) throw err;
        stats.unreadable++;
        failedInARow++;
        failedThisRun.add(profileUrl);
        return {
          skipReason: `couldn't read their profile: ${err.message}`,
          stopReason:
            failedInARow >= MAX_FAILED_READS_IN_A_ROW
              ? `couldn't read ${failedInARow} profiles in a row (${err.message}) — LinkedIn may have changed its profile page or logged you out`
              : null,
          summary: null,
        };
      } finally {
        await listPage.bringToFront().catch(() => {});
      }
      stats.read++;
      failedInARow = 0;
      cache[profileUrl] = profile;
      if (saveCache) {
        fs.writeFileSync(PROFILE_CACHE_FILE, JSON.stringify(cache, null, 2));
      }
    }

    const skipReason = getSkipReason(profile, headline);
    if (skipReason) stats.skipped++;
    return { skipReason, stopReason: null, summary: describeProfile(profile) };
  }

  async function check(profileUrl, headline) {
    const { skipReason, keyword } = checkHeadline(headline, keywordsOn);
    if (skipReason) {
      stats.skipped++;
      return { skipReason, stopReason: null, summary: null, keyword };
    }
    if (!CHECK_PROFILES) {
      return { skipReason: null, stopReason: null, summary: null, keyword };
    }
    return { ...(await checkProfile(profileUrl, headline)), keyword };
  }

  const summary = () =>
    CHECK_PROFILES
      ? `${stats.read} read, ${stats.cached} from cache, ${stats.unreadable} unreadable, ${stats.skipped} skipped`
      : `checks off, none opened, ${stats.skipped} skipped by headline`;

  return { check, summary };
}

module.exports = {
  SKIP_COMPANIES,
  CHECK_HEADLINES,
  CHECK_PROFILES,
  openProfileChecker,
  // exported for testing
  findTerm,
  checkHeadline,
  parseProfileSections,
  findSkippedCompany,
  getNotWorkingReason,
  getSkipReason,
  describeProfile,
};
