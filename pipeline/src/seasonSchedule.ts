/**
 * Next season's fixtures, when SportoMedia has not published them yet.
 *
 * WHY THIS EXISTS (measured 2027-01-02)
 * -------------------------------------
 * The 2027 Allsvenskan schedule was published on allsvenskan.se on
 * 2026-12-22 ("Spelordningen klar för Allsvenskan 2027"), but SportoMedia's
 * GraphQL still returns `matchesForTeam(2027) = []` and
 * `matchesForLeague(2027) = []`, and the official site's own matcher page is
 * still on `currentSeason = "2026"`. So between the end of one season and the
 * moment the fixtures land in SportoMedia, the app had no next match at all —
 * and the old merge then kept the LAST match of the finished season as
 * "next" (see appMerge.ts).
 *
 * The published schedule is the official source (Svensk Elitfotboll's own
 * site, the same organisation that runs SportoMedia). Its WordPress REST API
 * lists the post; robots.txt allows everything except /wp-admin/, and this
 * reads two requests per nightly at most (search + the chosen post's content
 * is already included in the search response — one request).
 *
 * WHAT IT GIVES AND WHAT IT DOES NOT
 * ----------------------------------
 * The schedule lists each round with a date RANGE ("3–4 april",
 * "31 juli–1 augusti", "28 november") and the fixtures — no kickoff times:
 * exact days and times are fixed later at the January schedule meeting and
 * published on svenskfotboll.se. So the fixtures built here carry
 * `dateWindow` (ISO start/end dates) and `date` = the window start at midday
 * UTC; the app renders the range and never invents a clock time.
 *
 * The ids are negative and deterministic (`-(seasonYear * 1000 + round)`) so
 * they can never collide with a SportoMedia match id and the UI can tell a
 * provisional fixture (no lineup lookup) from a real one.
 *
 * SportoMedia is tried FIRST by the caller; this is only the fallback until
 * the fixtures are in the match data.
 */
import type { MatchRef } from "./types";
import { trackedFetch } from "./apiMetrics";

/** How BK Häcken is written in the published schedule. */
const HACKEN_NAME = "BK Häcken";

/** Swedish month names → month number (1-12). */
const MONTHS: Record<string, number> = {
  januari: 1,
  februari: 2,
  mars: 3,
  april: 4,
  maj: 5,
  juni: 6,
  juli: 7,
  augusti: 8,
  september: 9,
  oktober: 10,
  november: 11,
  december: 12,
};

/** WordPress REST search for the schedule post ("spelordning" / "spelschema"). */
export const SCHEDULE_POSTS_URL =
  "https://allsvenskan.se/wp-json/wp/v2/posts?search=spelordning&per_page=20&_fields=id,date,link,title,content";

export interface WpPost {
  id: number;
  date: string;
  link: string;
  title: { rendered: string };
  content: { rendered: string };
}

function decodeEntities(s: string): string {
  return s
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&#8211;|&ndash;/g, "–")
    .replace(/&#8212;|&mdash;/g, "—")
    .replace(/&#8217;|&rsquo;/g, "’")
    .replace(/&#8220;|&ldquo;/g, "“")
    .replace(/&#8221;|&rdquo;/g, "”")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)));
}

/** HTML → plain text lines: <br> and block ends become newlines, tags stripped. */
export function scheduleLines(html: string): string[] {
  const withBreaks = html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|h[1-6]|li|div)>/gi, "\n");
  const text = decodeEntities(withBreaks.replace(/<[^>]+>/g, ""));
  return text
    .split("\n")
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter(Boolean);
}

interface DayMonth {
  day: number;
  month: number;
}

function parseDayMonth(part: string): DayMonth | null {
  const m = part.trim().match(/^(\d{1,2})\s+([a-zåäö]+)$/i);
  if (!m) return null;
  const month = MONTHS[m[2].toLowerCase()];
  if (!month) return null;
  return { day: Number(m[1]), month };
}

function isoDate(seasonYear: number, d: DayMonth): string {
  return `${seasonYear}-${String(d.month).padStart(2, "0")}-${String(d.day).padStart(2, "0")}`;
}

/**
 * "3–4 april" / "31 juli–1 augusti" / "28 november" → ISO date window.
 * Returns null for anything that is not a readable day or day range.
 */
export function parseRoundWindow(
  text: string,
  seasonYear: number,
): { start: string; end: string } | null {
  const parts = text
    .split(/[–—]/)
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length === 0 || parts.length > 2) return null;

  if (parts.length === 1) {
    const one = parseDayMonth(parts[0]);
    if (!one) return null;
    return { start: isoDate(seasonYear, one), end: isoDate(seasonYear, one) };
  }

  // The end always carries the month ("4 april", "1 augusti"); the start may
  // be day-only ("3–4 april") or carry its own month ("31 juli–1 augusti").
  const end = parseDayMonth(parts[1]);
  if (!end) return null;
  let start: DayMonth | null = parseDayMonth(parts[0]);
  if (!start) {
    const dayOnly = parts[0].match(/^(\d{1,2})$/);
    if (!dayOnly) return null;
    start = { day: Number(dayOnly[1]), month: end.month };
  }
  return { start: isoDate(seasonYear, start), end: isoDate(seasonYear, end) };
}

/** Negative, deterministic id for a provisional fixture (never a SportoMedia id). */
export function provisionalId(seasonYear: number, round: number): number {
  return -(seasonYear * 1000 + round);
}

/**
 * Parse the published schedule HTML into BK Häcken's fixtures for one season.
 *
 * Recognises the schedule's own shape:
 *   Omgång 1: 3–4 april
 *   AIK – Falkenbergs FF
 *   ...
 *   Mjällby AIF – BK Häcken
 *
 * Non-Häcken fixtures are skipped; every Häcken fixture keeps its round's
 * date window. If the page has no "Omgång" lines (an article that is not the
 * schedule) the result is empty — callers must treat that as "no schedule
 * available", never as an empty season.
 */
export function parseScheduleArticle(html: string, seasonYear: number): MatchRef[] {
  const lines = scheduleLines(html);
  const fixtures: MatchRef[] = [];
  let round: number | null = null;
  let window: { start: string; end: string } | null = null;

  for (const line of lines) {
    const roundMatch = line.match(/^Omgång\s+(\d+)\s*:\s*(.+)$/i);
    if (roundMatch) {
      round = Number(roundMatch[1]);
      window = parseRoundWindow(roundMatch[2], seasonYear);
      continue;
    }
    if (round == null || !window) continue;

    // Fixture lines are "Home – Away" with spaced dashes. A line with more
    // than two parts is prose, not a fixture.
    const parts = line.split(/\s+[–—]\s+|\s+-\s+/);
    if (parts.length !== 2) continue;
    const home = parts[0].trim();
    const away = parts[1].trim();
    if (!home || !away) continue;

    const hackenHome = home === HACKEN_NAME;
    const hackenAway = away === HACKEN_NAME;
    if (!hackenHome && !hackenAway) continue;

    fixtures.push({
      id: provisionalId(seasonYear, round),
      competition: "allsvenskan",
      season: String(seasonYear),
      // Midday UTC: the same calendar day in every Swedish timezone. The UI
      // shows `dateWindow` instead of a clock time.
      date: `${window.start}T12:00:00.000Z`,
      homeAway: hackenHome ? "home" : "away",
      opponent: hackenHome ? away : home,
      status: "scheduled",
      dateWindow: window,
    });
  }

  return fixtures.sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id);
}

/** Pick the schedule post for a season from the WordPress search response. */
export function pickSchedulePost(posts: WpPost[], seasonYear: number): WpPost | null {
  const year = String(seasonYear);
  const matches = posts
    .filter((p) => {
      const title = decodeEntities(p.title?.rendered ?? "");
      return title.includes(year) && /spelordning|spelschema/i.test(title);
    })
    .sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""));
  return matches[0] ?? null;
}

export interface PublishedSchedule {
  fixtures: MatchRef[];
  /** Link to the article the fixtures came from, when found. */
  source: string | null;
  error?: string;
}

/**
 * Fetch the published schedule for a season from allsvenskan.se.
 *
 * One WordPress REST request: the search returns the post content too. A
 * failure or an unparseable page yields `fixtures: []` and an error string;
 * the caller keeps whatever it had.
 */
export async function fetchPublishedSchedule(seasonYear: number): Promise<PublishedSchedule> {
  try {
    const res = await trackedFetch("allsvenskan-schedule", SCHEDULE_POSTS_URL, {
      signal: AbortSignal.timeout(20000),
    });
    if (!res.ok) return { fixtures: [], source: null, error: `HTTP ${res.status}` };
    const posts = (await res.json()) as WpPost[];
    const post = pickSchedulePost(Array.isArray(posts) ? posts : [], seasonYear);
    if (!post) return { fixtures: [], source: null, error: `no schedule post for ${seasonYear}` };
    const fixtures = parseScheduleArticle(post.content?.rendered ?? "", seasonYear);
    if (fixtures.length === 0) {
      return { fixtures: [], source: post.link ?? null, error: `schedule post for ${seasonYear} had no Häcken fixtures` };
    }
    return { fixtures, source: post.link ?? null };
  } catch (e) {
    return { fixtures: [], source: null, error: e instanceof Error ? e.message : String(e) };
  }
}
