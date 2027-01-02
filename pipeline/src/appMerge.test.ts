import { describe, expect, it } from "vitest";
import { mergeSquadEnrichment, enrichmentQuality, mergeAppData } from "./appMerge";
import type { SquadEnrichment } from "./squadEnrichment";
import type { AppData } from "./types";

/**
 * The regression this suite pins (measured 2026-10-12): the nightly's squad
 * enrichment degraded silently because Wikimedia 429'd User-Agent-less
 * requests, the fetch wrappers swallowed the 429 into null, and the old
 * `{ ...prev, ...next }` merge let the DEGRADED result overwrite the GOOD
 * one. Rygaard flapped 11 career rows -> 2 -> 11 -> 2 across four runs;
 * Wembangomo went 7 rows + wiki -> 1 row, no wiki.
 */
function enrichment(overrides: Partial<SquadEnrichment> = {}): SquadEnrichment {
  return {
    playerId: "fogis:1",
    queryName: "Test Player",
    qid: "Q1",
    name: "Test Player",
    citizenship: ["Sverige"],
    pageUrl: "https://www.wikidata.org/wiki/Special:EntityPage/Q1",
    career: [],
    nationalTeams: [],
    usedInfobox: false,
    candidate: {
      qid: "Q1",
      name: "Test Player",
      alsoKnownAs: [],
      citizenship: [],
      clubs: [],
      career: [],
      nationalTeams: [],
      sitelinks: {},
      hackenClub: false,
      hackenTeam: null,
      pageUrl: "https://www.wikidata.org/wiki/Special:EntityPage/Q1",
      matchScore: 1,
    },
    ...overrides,
  };
}

describe("enrichmentQuality", () => {
  it("scores career rows, wiki presence and national teams", () => {
    const e = enrichment({ career: [{ team: "A", years: "2020", loan: false }, { team: "B", years: "2021", loan: false }], wiki: { lang: "sv", extract: "x", pageUrl: "u" }, nationalTeams: [{ team: "Sverige", years: "2019", loan: false }] });
    expect(enrichmentQuality(e)).toBe(4);
  });

  it("scores an empty stub at 0", () => {
    expect(enrichmentQuality(enrichment())).toBe(0);
  });

  it("scores a missing entry at -1 so a real result always beats absence", () => {
    expect(enrichmentQuality(undefined)).toBe(-1);
  });
});

describe("mergeSquadEnrichment", () => {
  const good = enrichment({
    career: [
      { team: "BK Häcken", years: "2022–", loan: false, apps: 117, goals: 26 },
      { team: "ŁKS Łódź", years: "2021", loan: false, apps: 29, goals: 2 },
      { team: "Nordsjælland", years: "2018–2020", loan: false, apps: 86, goals: 12 },
    ],
    wiki: { lang: "sv", extract: "Mikkel Rygaard Jensen…", pageUrl: "u" },
    usedInfobox: true,
  });
  const degraded = enrichment({ career: [{ team: "BK Häcken", years: "????–????", loan: false }], usedInfobox: false });

  it("a degraded next result does NOT overwrite a richer previous one", () => {
    const { merged, keptPrev } = mergeSquadEnrichment({ "fogis:1": good }, { "fogis:1": degraded });
    expect(merged["fogis:1"].career).toHaveLength(3);
    expect(merged["fogis:1"].wiki).toBeDefined();
    expect(keptPrev).toBe(1);
  });

  it("a richer next result DOES replace the previous one (fresh data flows)", () => {
    const better = enrichment({ career: [{ team: "A", years: "1", loan: false }, { team: "B", years: "2", loan: false }, { team: "C", years: "3", loan: false }, { team: "D", years: "4", loan: false }] });
    const { merged, keptPrev } = mergeSquadEnrichment({ "fogis:1": good }, { "fogis:1": better });
    expect(merged["fogis:1"].career).toHaveLength(4);
    expect(keptPrev).toBe(0);
  });

  it("an equal-score next result wins (upstream corrections still flow)", () => {
    const corrected = enrichment({
      career: [
        { team: "BK Häcken", years: "2022–", loan: false },
        { team: "ŁKS Łódź", years: "2021", loan: false },
        { team: "Nordsjælland", years: "2018–2020", loan: false },
      ],
      wiki: { lang: "sv", extract: "uppdaterad", pageUrl: "u" },
    });
    const { merged } = mergeSquadEnrichment({ "fogis:1": good }, { "fogis:1": corrected });
    expect(merged["fogis:1"].wiki?.extract).toBe("uppdaterad");
  });

  it("a NEW player in next is added even when other players were kept", () => {
    const { merged } = mergeSquadEnrichment({ "fogis:1": good }, { "fogis:2": degraded });
    expect(merged["fogis:1"].career).toHaveLength(3);
    expect(merged["fogis:2"].career).toHaveLength(1);
  });

  it("an empty next map keeps the whole previous map", () => {
    // keptPrev counts only entries where a DEGRADED next result lost to a
    // better previous one. With an empty next there is no comparison at all,
    // so the count is 0 even though the previous map is carried over.
    const { merged, keptPrev } = mergeSquadEnrichment({ "fogis:1": good }, {});
    expect(Object.keys(merged)).toEqual(["fogis:1"]);
    expect(keptPrev).toBe(0);
  });

  it("a stored banned-language narrative is stripped even when next is empty", () => {
    // User, 2026-10-14: a Russian stub narrative must never be served. The
    // strip applies to carried-over previous data too, so the last-known-good
    // guard cannot resurrect it.
    const ru = { ...good, wiki: { lang: "ru", extract: "Сабри…", pageUrl: "https://ru.wikipedia.org/wiki/x" } };
    const { merged } = mergeSquadEnrichment({ "fogis:1": ru }, {});
    expect(merged["fogis:1"].wiki).toBeUndefined();
    expect(merged["fogis:1"].career).toHaveLength(3);
  });

  it("a banned-language narrative in NEXT is stripped before the quality guard", () => {
    // The ru wiki would otherwise score 1 point and beat a wiki-less previous
    // entry; stripping first means the honest "no narrative" result wins.
    // The previous entry here has NO wiki, so the stripped next (equal score)
    // still wins on freshness — but without the ru narrative.
    const ru = enrichment({ ...good, wiki: { lang: "ru", extract: "Сабри…", pageUrl: "https://ru.wikipedia.org/wiki/x" } });
    const prevNoWiki = enrichment({ career: good.career, usedInfobox: true });
    const { merged } = mergeSquadEnrichment({ "fogis:1": prevNoWiki }, { "fogis:1": ru });
    expect(merged["fogis:1"].wiki).toBeUndefined();
    expect(merged["fogis:1"].career).toHaveLength(3);
  });

  it("a missing previous map just takes next", () => {
    const { merged } = mergeSquadEnrichment(undefined, { "fogis:1": degraded });
    expect(merged["fogis:1"].career).toHaveLength(1);
  });

  it("a missing next map keeps the whole previous map", () => {
    const { merged } = mergeSquadEnrichment({ "fogis:1": good }, undefined);
    expect(Object.keys(merged)).toEqual(["fogis:1"]);
  });
});

describe("mergeAppData", () => {
  const base = (): AppData =>
    ({
      freshness: { generatedAt: "2026-10-12T04:00:00Z", sourceStatus: {} },
      news: [],
      newsEvents: [],
      upcoming: [],
      recent: [],
      table: [],
      discipline: [],
      cardMatchesInspected: 0,
    }) as unknown as AppData;

  it("routes squadEnrichment through the quality guard", () => {
    const prev = base();
    prev.squadEnrichment = { "fogis:1": enrichment({ career: [{ team: "A", years: "1", loan: false }, { team: "B", years: "2", loan: false }], wiki: { lang: "sv", extract: "x", pageUrl: "u" } }) };
    const next = base();
    next.squadEnrichment = { "fogis:1": enrichment({ career: [{ team: "A", years: "????", loan: false }] }) };
    const merged = mergeAppData(prev, next);
    expect(merged.squadEnrichment!["fogis:1"].career).toHaveLength(2);
    // freshness still comes from next — the run timestamp must advance.
    expect(merged.freshness.generatedAt).toBe("2026-10-12T04:00:00Z");
  });

  it("empty next fields fall back to previous (unchanged behaviour)", () => {
    const prev = base();
    prev.table = [{ position: 1, team: "BK Häcken", played: 10, points: 20 }] as never;
    const merged = mergeAppData(prev, base());
    expect(merged.table).toHaveLength(1);
  });

  // B-020 (2026-10-13): the unavailability flag must describe the CURRENT run.
  it("clears a stale unavailability flag when the new run has football data", () => {
    const prev = base();
    prev.currentDataUnavailable = {
      reason: "Fixtures ej tillgängliga: INTERNAL_SERVER_ERROR",
      checkedAt: "2026-10-11T03:50:32.080Z",
    };
    const next = base();
    next.nextMatch = { id: 1, date: "2026-10-18", homeTeam: "Malmö FF", awayTeam: "Häcken" } as never;
    const merged = mergeAppData(prev, next);
    expect(merged.currentDataUnavailable).toBeUndefined();
  });

  it("keeps the flag when the new run itself failed (no football data)", () => {
    const prev = base();
    prev.currentDataUnavailable = {
      reason: "Fixtures ej tillgängliga: INTERNAL_SERVER_ERROR",
      checkedAt: "2026-10-11T03:50:32.080Z",
    };
    const merged = mergeAppData(prev, base());
    expect(merged.currentDataUnavailable?.checkedAt).toBe("2026-10-11T03:50:32.080Z");
  });

  it("carries a fresh flag from a run that itself failed", () => {
    const next = base();
    next.currentDataUnavailable = {
      reason: "Fixtures ej tillgängliga: timeout",
      checkedAt: "2026-10-13T03:50:00.000Z",
    };
    const merged = mergeAppData(base(), next);
    expect(merged.currentDataUnavailable?.reason).toBe("Fixtures ej tillgängliga: timeout");
  });

  // seasonMatches (2026-10-14): the full season fixture list feeds the team
  // sheet's head-to-head. Same last-known-good rule as recent/upcoming — an
  // empty fetch must not erase the season.
  it("empty next seasonMatches falls back to previous", () => {
    const prev = base();
    prev.seasonMatches = [
      { id: 1, competition: "allsvenskan", season: "2026", date: "2026-07-11T17:30:00Z", homeAway: "away", opponent: "Örgryte IS", status: "finished", scoreHome: 4, scoreAway: 3 },
    ] as never;
    const merged = mergeAppData(prev, base());
    expect(merged.seasonMatches).toHaveLength(1);
  });

  it("fresh next seasonMatches replace previous", () => {
    const next = base();
    next.seasonMatches = [
      { id: 2, competition: "allsvenskan", season: "2026", date: "2026-10-11T16:30:00Z", homeAway: "home", opponent: "Örgryte IS", status: "finished", scoreHome: 3, scoreAway: 0 },
    ] as never;
    const merged = mergeAppData(base(), next);
    expect(merged.seasonMatches).toHaveLength(1);
    expect(merged.seasonMatches![0].id).toBe(2);
  });

  // leagueMatches (2027-01-01): the table modes read the league-wide match
  // list. The fetch is additive, so a failed run must not erase the previous
  // list and leave the app on the legacy standings-only table.
  it("empty next leagueMatches falls back to previous", () => {
    const prev = base();
    prev.leagueMatches = [
      { id: 1, date: "2026-04-04T13:00:00.000Z", home: "Hammarby", away: "Mjällby AIF", homeAbbrv: "HAM", awayAbbrv: "MAIF", homeScore: 3, awayScore: 0, status: "finished" },
    ] as never;
    const merged = mergeAppData(prev, base());
    expect(merged.leagueMatches).toHaveLength(1);
  });

  it("fresh next leagueMatches replace previous", () => {
    const next = base();
    next.leagueMatches = [
      { id: 2, date: "2026-04-04T15:00:00.000Z", home: "AIK", away: "GAIS", homeAbbrv: "AIK", awayAbbrv: "GAIS", homeScore: 1, awayScore: 0, status: "finished" },
    ] as never;
    const merged = mergeAppData(base(), next);
    expect(merged.leagueMatches).toHaveLength(1);
    expect(merged.leagueMatches![0].id).toBe(2);
  });

  // nextMatch/upcoming (2027-01-02): empty is a LEGITIMATE state when the
  // season is over, not a failed fetch. `next.nextMatch ?? prev.nextMatch`
  // resurrected the final match as "next" for a month (29 Nov Djurgården was
  // served as both nextMatch and lastResult). A run with fresh football data
  // is authoritative — including when it has no upcoming match.
  const match = (id: number, status: "scheduled" | "finished", date = "2026-11-29T14:00:00.000Z") =>
    ({ id, competition: "allsvenskan", season: "2026", date, homeAway: "away", opponent: "Djurgårdens IF", status }) as never;

  it("a finished season does NOT keep the last match as nextMatch", () => {
    const prev = base();
    prev.nextMatch = match(6530061, "scheduled");
    prev.upcoming = [match(6530061, "scheduled")];
    prev.lastResult = match(6530061, "finished");
    prev.seasonMatches = [match(6530061, "finished")];
    prev.recent = [match(6530061, "finished")];

    const next = base();
    next.nextMatch = null;
    next.upcoming = [];
    next.lastResult = match(6530061, "finished");
    next.seasonMatches = [match(6530061, "finished")];
    next.recent = [match(6530061, "finished")];

    const merged = mergeAppData(prev, next);
    expect(merged.nextMatch).toBeNull();
    expect(merged.upcoming).toEqual([]);
    expect(merged.lastResult?.id).toBe(6530061);
  });

  it("fresh next-season fixtures replace an empty previous upcoming", () => {
    const prev = base();
    prev.nextMatch = null;
    prev.upcoming = [];
    prev.lastResult = match(6530061, "finished");

    const nextSeason = {
      id: -2027001,
      competition: "allsvenskan",
      season: "2027",
      date: "2027-04-03T12:00:00.000Z",
      homeAway: "away",
      opponent: "Mjällby AIF",
      status: "scheduled",
      dateWindow: { start: "2027-04-03", end: "2027-04-04" },
    } as never;
    const next = base();
    next.nextMatch = nextSeason;
    next.upcoming = [nextSeason];
    next.lastResult = match(6530061, "finished");

    const merged = mergeAppData(prev, next);
    expect(merged.nextMatch?.id).toBe(-2027001);
    expect(merged.upcoming).toHaveLength(1);
    expect(merged.upcoming[0].dateWindow).toEqual({ start: "2027-04-03", end: "2027-04-04" });
  });

  it("a failed run keeps the previous upcoming match", () => {
    const prev = base();
    const future = match(7000001, "scheduled", "2027-04-03T12:00:00.000Z");
    prev.nextMatch = future;
    prev.upcoming = [future];
    prev.lastResult = match(6530061, "finished");

    const merged = mergeAppData(prev, base());
    expect(merged.nextMatch?.id).toBe(7000001);
    expect(merged.upcoming.map((m) => m.id)).toEqual([7000001]);
  });

  it("a failed run does not resurrect a finished match as next", () => {
    const prev = base();
    prev.nextMatch = match(6530061, "scheduled");
    prev.upcoming = [match(6530061, "scheduled")];
    prev.lastResult = match(6530061, "finished");
    prev.seasonMatches = [match(6530061, "finished")];

    const merged = mergeAppData(prev, base());
    expect(merged.nextMatch).toBeNull();
    expect(merged.upcoming).toEqual([]);
  });
});
