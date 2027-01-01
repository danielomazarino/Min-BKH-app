import { describe, expect, it } from "vitest";
import {
  computeLeagueTable,
  hasPlayedMatches,
  isPlayed,
  leagueTeams,
  stockholmDay,
  tableDateBounds,
  tableSummary,
  type TableTeam,
} from "./leagueTable";
import type { LeagueMatch, LeagueTableRow } from "../../pipeline/src/types";

const TEAMS: TableTeam[] = [
  { abbrv: "AAA", name: "Alfa" },
  { abbrv: "BBB", name: "Beta" },
  { abbrv: "CCC", name: "Gamma" },
];

let nextId = 1;
function match(
  date: string,
  homeAbbrv: string,
  awayAbbrv: string,
  homeScore: number | null,
  awayScore: number | null,
  status: LeagueMatch["status"] = "finished",
): LeagueMatch {
  return {
    id: nextId++,
    date,
    home: homeAbbrv,
    away: awayAbbrv,
    homeAbbrv,
    awayAbbrv,
    homeScore,
    awayScore,
    status,
    round: null,
  };
}

/**
 * A deliberately asymmetric 3-team mini-league. Expected values below are
 * computed by hand from the scores, not from the implementation.
 *
 *   Day 1: A–B 2–1, B–C 0–0
 *   Day 2: C–A 3–0, A–B 1–1
 *   Day 3: B–A 4–2, C–B 0–1
 *
 * Totals: B 8p (GD +2), C 4p (GD +2), A 4p (GD -4)
 */
const FIXTURES: LeagueMatch[] = [
  match("2026-04-04T13:00:00.000Z", "AAA", "BBB", 2, 1),
  match("2026-04-04T15:00:00.000Z", "BBB", "CCC", 0, 0),
  match("2026-04-11T13:00:00.000Z", "CCC", "AAA", 3, 0),
  match("2026-04-11T15:00:00.000Z", "AAA", "BBB", 1, 1),
  match("2026-04-18T13:00:00.000Z", "BBB", "AAA", 4, 2),
  match("2026-04-18T15:00:00.000Z", "CCC", "BBB", 0, 1),
];

describe("stockholmDay", () => {
  it("uses the Swedish calendar day, not the UTC day", () => {
    // 23:30 UTC on 29 Nov is 00:30 on 30 Nov in Stockholm (CET, UTC+1).
    expect(stockholmDay("2026-11-29T23:30:00.000Z")).toBe("2026-11-30");
    expect(stockholmDay("2026-11-29T14:00:00.000Z")).toBe("2026-11-29");
  });

  it("falls back to the ISO date prefix for an invalid timestamp", () => {
    expect(stockholmDay("not-a-date")).toBe("not-a-date");
  });
});

describe("isPlayed", () => {
  it("counts only finished matches with both scores", () => {
    expect(isPlayed(match("2026-04-04T13:00:00.000Z", "AAA", "BBB", 1, 0))).toBe(true);
    expect(isPlayed(match("2026-04-04T13:00:00.000Z", "AAA", "BBB", null, null, "scheduled"))).toBe(false);
    // A finished row without a score must not be counted as a 0–0.
    expect(isPlayed(match("2026-04-04T13:00:00.000Z", "AAA", "BBB", null, null, "finished"))).toBe(false);
  });
});

describe("computeLeagueTable — Totalt", () => {
  const rows = computeLeagueTable(TEAMS, FIXTURES, "2026-04-18", "all");

  it("sums points, W/D/L and goals for every team", () => {
    const byTeam = Object.fromEntries(rows.map((r) => [r.team, r]));
    expect(byTeam.Beta).toMatchObject({ played: 5, wins: 2, draws: 2, losses: 1, goalsFor: 7, goalsAgainst: 5, goalDiff: 2, points: 8 });
    expect(byTeam.Gamma).toMatchObject({ played: 3, wins: 1, draws: 1, losses: 1, goalsFor: 3, goalsAgainst: 1, goalDiff: 2, points: 4 });
    expect(byTeam.Alfa).toMatchObject({ played: 4, wins: 1, draws: 1, losses: 2, goalsFor: 5, goalsAgainst: 9, goalDiff: -4, points: 4 });
  });

  it("sorts by points, then goal difference, then goals for", () => {
    expect(rows.map((r) => r.team)).toEqual(["Beta", "Gamma", "Alfa"]);
    expect(rows.map((r) => r.rank)).toEqual([1, 2, 3]);
  });

  it("builds form chronologically and takes the last five", () => {
    const byTeam = Object.fromEntries(rows.map((r) => [r.team, r]));
    expect(byTeam.Alfa.form.map((f) => f.result)).toEqual(["V", "F", "O", "F"]);
    expect(byTeam.Beta.form.map((f) => f.result)).toEqual(["F", "O", "O", "V", "V"]);
    expect(byTeam.Gamma.form.map((f) => f.result)).toEqual(["O", "V", "F"]);
    // Form entries point at the actual match so the UI can open it.
    expect(byTeam.Beta.form[4].match.homeAbbrv).toBe("CCC");
    expect(byTeam.Beta.form[4].match.awayAbbrv).toBe("BBB");
  });
});

describe("computeLeagueTable — Hemma/Borta", () => {
  it("Hemma counts only home matches and sorts them on their own record", () => {
    const rows = computeLeagueTable(TEAMS, FIXTURES, "2026-04-18", "home");
    // B home: 0–0 D, 4–2 W => 4p, GD +2, GF 4.
    // A home: 2–1 W, 1–1 D => 4p, GD +1.
    // C home: 3–0 W, 0–1 L => 3p.
    expect(rows.map((r) => r.team)).toEqual(["Beta", "Alfa", "Gamma"]);
    const byTeam = Object.fromEntries(rows.map((r) => [r.team, r]));
    expect(byTeam.Alfa).toMatchObject({ played: 2, wins: 1, draws: 1, losses: 0, goalsFor: 3, goalsAgainst: 2, points: 4 });
    expect(byTeam.Alfa.form.map((f) => f.result)).toEqual(["V", "O"]);
    expect(byTeam.Gamma).toMatchObject({ played: 2, wins: 1, draws: 0, losses: 1, goalsFor: 3, goalsAgainst: 1, points: 3 });
  });

  it("Borta counts only away matches", () => {
    const rows = computeLeagueTable(TEAMS, FIXTURES, "2026-04-18", "away");
    const byTeam = Object.fromEntries(rows.map((r) => [r.team, r]));
    // B away: 1–2 L, 1–1 D, 1–0 W => 4p. C away: 0–0 D => 1p.
    // A away: 0–3 L, 2–4 L => 0p.
    expect(byTeam.Beta).toMatchObject({ played: 3, wins: 1, draws: 1, losses: 1, goalsFor: 3, goalsAgainst: 3, points: 4 });
    expect(byTeam.Alfa).toMatchObject({ played: 2, wins: 0, draws: 0, losses: 2, points: 0 });
    expect(byTeam.Gamma).toMatchObject({ played: 1, wins: 0, draws: 1, losses: 0, points: 1 });
    expect(byTeam.Beta.form.map((f) => f.result)).toEqual(["F", "O", "V"]);
  });
});

describe("computeLeagueTable — Senaste 5 / Senaste 10", () => {
  it("Senaste 5 keeps only the team's last five matches", () => {
    const six: LeagueMatch[] = [
      match("2026-04-01T13:00:00.000Z", "AAA", "BBB", 1, 0),
      match("2026-04-02T13:00:00.000Z", "AAA", "BBB", 1, 0),
      match("2026-04-03T13:00:00.000Z", "AAA", "BBB", 1, 0),
      match("2026-04-04T13:00:00.000Z", "AAA", "BBB", 1, 0),
      match("2026-04-05T13:00:00.000Z", "AAA", "BBB", 1, 0),
      match("2026-04-06T13:00:00.000Z", "AAA", "BBB", 0, 1),
    ];
    const teams: TableTeam[] = [
      { abbrv: "AAA", name: "Alfa" },
      { abbrv: "BBB", name: "Beta" },
    ];
    const last5 = computeLeagueTable(teams, six, "2026-04-06", "5");
    const alfa = last5.find((r) => r.team === "Alfa")!;
    // Last five = four wins and the final loss. The first win is excluded.
    expect(alfa).toMatchObject({ played: 5, wins: 4, draws: 0, losses: 1, points: 12 });
    expect(alfa.form.map((f) => f.result)).toEqual(["V", "V", "V", "V", "F"]);
    // Beta's last five are the same five matches: one win, four losses.
    const beta = last5.find((r) => r.team === "Beta")!;
    expect(beta).toMatchObject({ played: 5, wins: 1, draws: 0, losses: 4, points: 3 });

    const last10 = computeLeagueTable(teams, six, "2026-04-06", "10");
    expect(last10.find((r) => r.team === "Alfa")).toMatchObject({ played: 6, points: 15 });
    expect(last10.find((r) => r.team === "Beta")).toMatchObject({ played: 6, points: 3 });
  });
});

describe("computeLeagueTable — Efter speldag", () => {
  it("excludes matches after the chosen day", () => {
    const rows = computeLeagueTable(TEAMS, FIXTURES, "2026-04-11", "all");
    const byTeam = Object.fromEntries(rows.map((r) => [r.team, r]));
    // Through day 2: Gamma 4p (GD +3), Alfa 4p (GD -2), Beta 2p.
    expect(byTeam.Gamma).toMatchObject({ played: 2, points: 4, goalDiff: 3 });
    expect(byTeam.Alfa).toMatchObject({ played: 3, points: 4, goalDiff: -2 });
    expect(byTeam.Beta).toMatchObject({ played: 3, points: 2 });
    expect(rows.map((r) => r.team)).toEqual(["Gamma", "Alfa", "Beta"]);
  });

  it("ignores scheduled matches even when the feed carries 0–0", () => {
    const withScheduled = [
      ...FIXTURES,
      match("2026-05-01T13:00:00.000Z", "AAA", "CCC", 0, 0, "scheduled"),
    ];
    const rows = computeLeagueTable(TEAMS, withScheduled, "2026-12-31", "all");
    const alfa = rows.find((r) => r.team === "Alfa")!;
    expect(alfa.played).toBe(4);
    expect(alfa.points).toBe(4);
  });

  it("sorts equal points/GD/GF alphabetically (sv)", () => {
    const teams: TableTeam[] = [
      { abbrv: "A", name: "Örgryte" },
      { abbrv: "B", name: "AIK" },
      { abbrv: "C", name: "Malmö" },
    ];
    // No played matches: all zeros, so the name tie-breaker decides.
    const rows = computeLeagueTable(teams, [], "", "all");
    expect(rows.map((r) => r.team)).toEqual(["AIK", "Malmö", "Örgryte"]);
  });
});

describe("tableDateBounds", () => {
  it("min is the first fixture day and max the latest finished day", () => {
    const withFuture = [
      ...FIXTURES,
      match("2026-05-01T13:00:00.000Z", "AAA", "CCC", null, null, "scheduled"),
    ];
    expect(tableDateBounds(withFuture)).toEqual({ min: "2026-04-04", max: "2026-04-18" });
  });

  it("returns null with no matches", () => {
    expect(tableDateBounds([])).toBeNull();
  });
});

describe("hasPlayedMatches", () => {
  it("is false before the season starts and true once a match is finished", () => {
    expect(hasPlayedMatches([])).toBe(false);
    expect(hasPlayedMatches([match("2026-04-04T13:00:00.000Z", "AAA", "BBB", null, null, "scheduled")])).toBe(false);
    expect(hasPlayedMatches(FIXTURES)).toBe(true);
  });
});

describe("leagueTeams", () => {
  const standings: LeagueTableRow[] = [
    { rank: 1, team: "BP", teamAbbrv: "BBB", played: 5, points: 8, goalDiff: 2 },
    { rank: 2, team: "Gamma", teamAbbrv: "CCC", played: 3, points: 4, goalDiff: 2 },
  ];
  const matches = [match("2026-04-04T13:00:00.000Z", "AAA", "BBB", 2, 1)];

  it("prefers the standings display name and adds teams only present in the matches", () => {
    const teams = leagueTeams(standings, matches);
    const byAbbrv = Object.fromEntries(teams.map((t) => [t.abbrv, t.name]));
    expect(byAbbrv.BBB).toBe("BP"); // standings name wins over match name
    expect(byAbbrv.CCC).toBe("Gamma");
    expect(byAbbrv.AAA).toBe("AAA"); // from the match list (no standings row)
    expect(teams).toHaveLength(3);
  });
});

describe("tableSummary", () => {
  it("counts played matches, goals and teams up to the chosen day", () => {
    expect(tableSummary(FIXTURES, "2026-04-18")).toEqual({ played: 6, goals: 15, teams: 3 });
    // Through day 1: 2 matches, 2–1 and 0–0 => 3 goals.
    expect(tableSummary(FIXTURES, "2026-04-04")).toEqual({ played: 2, goals: 3, teams: 3 });
  });
});
