/**
 * League table computation — the xzt.se table's functions, computed from the
 * league's full match list.
 *
 * WHY CLIENT-SIDE
 * The pipeline stores every Allsvenskan match (`leagueMatches`). The table
 * modes (Totalt/Hemma/Borta/Senaste 5/Senaste 10), the "Efter speldag" date
 * filter and the per-team form strip are all pure aggregations over that
 * list, so computing them in the app keeps `app.json` one fixed size instead
 * of one variant per mode and date.
 *
 * RULES (matching xzt.se, verified against its football.js 2027-01-01)
 *   - Only FINISHED matches with a score count.
 *   - as-of: a match counts when its Swedish calendar day is <= the chosen
 *     day. "Efter speldag" therefore reproduces the table as it stood then.
 *   - Hemma/Borta: only the team's home/away matches.
 *   - Senaste 5 / Senaste 10: the team's last N matches, chronological.
 *   - Form: the last 5 results (V/O/F) OF THE FILTERED SET, so Hemma shows
 *     home form and Senaste 5 shows those five.
 *   - Sort: points, goal difference, goals for, then team name (sv).
 */
import type { LeagueMatch, LeagueTableRow } from "../../pipeline/src/types";

export type TableMode = "all" | "home" | "away" | "5" | "10";

export const TABLE_MODES: Array<{ key: TableMode; label: string }> = [
  { key: "all", label: "Totalt" },
  { key: "home", label: "Hemma" },
  { key: "away", label: "Borta" },
  { key: "5", label: "Senaste 5" },
  { key: "10", label: "Senaste 10" },
];

export interface TableTeam {
  /** SportoMedia canonical abbreviation — the join key with the matches. */
  abbrv: string;
  /** Display name (standings name preferred: "BP", "Djurgården"). */
  name: string;
}

export interface TableFormEntry {
  match: LeagueMatch;
  result: "V" | "O" | "F";
}

export interface ComputedTableRow {
  rank: number;
  team: string;
  teamAbbrv: string;
  played: number;
  wins: number;
  draws: number;
  losses: number;
  goalsFor: number;
  goalsAgainst: number;
  goalDiff: number;
  points: number;
  form: TableFormEntry[];
}

const DAY_FMT = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Europe/Stockholm",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/**
 * The Swedish calendar day (YYYY-MM-DD) of an ISO timestamp.
 *
 * Match times are stored in UTC; a late kick-off can fall on the next day in
 * Stockholm. Using the Swedish day is what "Efter speldag" means to a
 * supporter, and it matches the fixtures' own display dates.
 */
export function stockholmDay(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  const parts = DAY_FMT.formatToParts(d);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

/** A match counts in the table only when it has been played and has a score. */
export function isPlayed(m: LeagueMatch): boolean {
  return m.status === "finished" && m.homeScore != null && m.awayScore != null;
}

/**
 * The teams to show, with display names.
 *
 * Standings names win over fixture names because the app's existing table and
 * team sheet use them ("BP", "Djurgården"). Fixture names are the fallback and
 * also supply any team the standings list is missing.
 */
export function leagueTeams(table: LeagueTableRow[], matches: LeagueMatch[]): TableTeam[] {
  const names = new Map<string, string>();
  for (const m of matches) {
    if (m.homeAbbrv) names.set(m.homeAbbrv, m.home);
    if (m.awayAbbrv) names.set(m.awayAbbrv, m.away);
  }
  for (const r of table) {
    if (r.teamAbbrv) names.set(r.teamAbbrv, r.team);
  }
  return [...names].map(([abbrv, name]) => ({ abbrv, name }));
}

/** Earliest fixture day and latest finished day — the date picker's bounds. */
export function tableDateBounds(matches: LeagueMatch[]): { min: string; max: string } | null {
  if (matches.length === 0) return null;
  const allDays = matches.map((m) => stockholmDay(m.date)).sort();
  const playedDays = matches.filter(isPlayed).map((m) => stockholmDay(m.date)).sort();
  return {
    min: allDays[0],
    max: playedDays.length ? playedDays[playedDays.length - 1] : allDays[allDays.length - 1],
  };
}

/** True when at least one match has been played (the date filter is usable). */
export function hasPlayedMatches(matches: LeagueMatch[]): boolean {
  return matches.some(isPlayed);
}

/**
 * The table as of `asOfDay` (YYYY-MM-DD) in mode `mode`.
 *
 * `teams` is the universe of teams; every team gets a row, even with no
 * matches (0 played, 0 points), sorted alphabetically as the last tie-breaker
 * — the same behaviour as xzt.se before a season starts.
 */
export function computeLeagueTable(
  teams: TableTeam[],
  matches: LeagueMatch[],
  asOfDay: string,
  mode: TableMode,
): ComputedTableRow[] {
  const limit = mode === "5" ? 5 : mode === "10" ? 10 : 0;
  const played = matches
    .filter((m) => isPlayed(m) && (!asOfDay || stockholmDay(m.date) <= asOfDay))
    .slice()
    .sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id);

  const rows: ComputedTableRow[] = teams.map((team) => {
    let set = played.filter((m) => m.homeAbbrv === team.abbrv || m.awayAbbrv === team.abbrv);
    if (mode === "home") set = set.filter((m) => m.homeAbbrv === team.abbrv);
    if (mode === "away") set = set.filter((m) => m.awayAbbrv === team.abbrv);
    if (limit > 0) set = set.slice(-limit);

    let wins = 0;
    let draws = 0;
    let losses = 0;
    let goalsFor = 0;
    let goalsAgainst = 0;
    const form: TableFormEntry[] = [];

    for (const m of set) {
      const isHome = m.homeAbbrv === team.abbrv;
      const mine = (isHome ? m.homeScore : m.awayScore) ?? 0;
      const theirs = (isHome ? m.awayScore : m.homeScore) ?? 0;
      goalsFor += mine;
      goalsAgainst += theirs;
      if (mine > theirs) {
        wins++;
        form.push({ match: m, result: "V" });
      } else if (mine < theirs) {
        losses++;
        form.push({ match: m, result: "F" });
      } else {
        draws++;
        form.push({ match: m, result: "O" });
      }
    }

    return {
      rank: 0,
      team: team.name,
      teamAbbrv: team.abbrv,
      played: set.length,
      wins,
      draws,
      losses,
      goalsFor,
      goalsAgainst,
      goalDiff: goalsFor - goalsAgainst,
      points: wins * 3 + draws,
      form: form.slice(-5),
    };
  });

  rows.sort(
    (a, b) =>
      b.points - a.points ||
      b.goalDiff - a.goalDiff ||
      b.goalsFor - a.goalsFor ||
      a.team.localeCompare(b.team, "sv"),
  );
  return rows.map((r, i) => ({ ...r, rank: i + 1 }));
}

/** Totals shown under the table (as xzt.se does): played, goals, teams. */
export function tableSummary(
  matches: LeagueMatch[],
  asOfDay: string,
): { played: number; goals: number; teams: number } {
  const teams = new Set<string>();
  let played = 0;
  let goals = 0;
  for (const m of matches) {
    if (m.homeAbbrv) teams.add(m.homeAbbrv);
    if (m.awayAbbrv) teams.add(m.awayAbbrv);
    if (!isPlayed(m)) continue;
    if (asOfDay && stockholmDay(m.date) > asOfDay) continue;
    played++;
    goals += (m.homeScore ?? 0) + (m.awayScore ?? 0);
  }
  return { played, goals, teams: teams.size };
}
