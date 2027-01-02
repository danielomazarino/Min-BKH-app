/**
 * LeagueTable — the Allsvenskan table, with the same functions as
 * xzt.se/sport/allsvenskan/#tabell:
 *
 *   - Totalt / Hemma / Borta / Senaste 5 / Senaste 10 modes
 *   - "Efter speldag" date filter + "Senaste" reset (table as it stood then)
 *   - Full columns on a computer: #, Lag, M, V, O, F, Mål, MS, Form, P
 *   - Condensed columns on a phone: #, Lag, M, MS, Form, P (V/O/F/Mål are
 *     hidden below 560px; the same figures stay in the team sheet and in the
 *     row's accessible name)
 *   - Form strip: last five results (V/O/F); tapping one opens the match —
 *     the full match sheet for Häcken's matches, a compact facts sheet for
 *     every other match
 *
 * Everything is computed from `leagueMatches` (the league's full match list)
 * by the pure functions in leagueTable.ts. If the payload predates
 * `leagueMatches`, the component falls back to the old standings-only list so
 * an old cached payload never renders an empty table.
 */
import { useMemo, useState } from "react";
import { ChevronDown, History } from "lucide-react";
import type { LeagueMatch, LeagueTableRow, MatchDetail } from "../../pipeline/src/types";
import { Sheet } from "./Sheet";
import { fmtDateTime, fmtDay } from "./format";
import {
  computeLeagueTable,
  hasPlayedMatches,
  leagueTeams,
  TABLE_MODES,
  tableDateBounds,
  tableSummary,
  type TableFormEntry,
  type TableMode,
  type TableTeam,
} from "./leagueTable";

const RESULT_WORD: Record<TableFormEntry["result"], string> = {
  V: "Vinst",
  O: "Oavgjort",
  F: "Förlust",
};

/** Stable empty list so the memos below do not recompute on every render. */
const NO_MATCHES: LeagueMatch[] = [];

export function LeagueTable({
  table,
  leagueMatches,
  matchDetails,
  onTeamOpen,
  onOpenMatch,
}: {
  table: LeagueTableRow[];
  leagueMatches?: LeagueMatch[];
  matchDetails?: Record<string, MatchDetail>;
  onTeamOpen: (teamName: string) => void;
  /** Opens the full match sheet for a match whose detail is in `matchDetails`. */
  onOpenMatch?: (matchId: number) => void;
}) {
  const [mode, setMode] = useState<TableMode>("all");
  // null means "latest" — the default, and what "Senaste" restores.
  const [pickedDay, setPickedDay] = useState<string | null>(null);
  const [dateFilterOpen, setDateFilterOpen] = useState(false);
  const [selectedMatch, setSelectedMatch] = useState<LeagueMatch | null>(null);

  const matches = leagueMatches ?? NO_MATCHES;
  const hasMatches = matches.length > 0;
  const teams = useMemo<TableTeam[]>(() => leagueTeams(table, matches), [table, matches]);
  const bounds = useMemo(() => tableDateBounds(matches), [matches]);
  const played = useMemo(() => hasPlayedMatches(matches), [matches]);
  const asOf = pickedDay && bounds && pickedDay >= bounds.min && pickedDay <= bounds.max ? pickedDay : bounds?.max ?? "";
  const rows = useMemo(() => computeLeagueTable(teams, matches, asOf, mode), [teams, matches, asOf, mode]);
  const summary = useMemo(() => tableSummary(matches, asOf), [matches, asOf]);

  const teamName = useMemo(() => {
    const map = new Map(teams.map((t) => [t.abbrv, t.name]));
    return (abbrv: string) => map.get(abbrv) ?? abbrv;
  }, [teams]);

  const openFormMatch = (m: LeagueMatch) => {
    if (matchDetails?.[String(m.id)] && onOpenMatch) {
      onOpenMatch(m.id);
      return;
    }
    setSelectedMatch(m);
  };

  return (
    <section aria-labelledby="table-h" data-testid="league-table">
      <h2 className="mod-label" id="table-h">
        Tabell
      </h2>

      {!hasMatches ? (
        <LegacyTable table={table} onTeamOpen={onTeamOpen} />
      ) : (
        <>
          <div className="lt-controls">
            <div className="lt-modes" role="group" aria-label="Tabellvy">
              {TABLE_MODES.map(({ key, label }) => {
                // Senaste 5/10 use a history symbol + the number so all five
                // modes stay on one line at 390px; the full wording stays the
                // accessible name and the hover title.
                const recent = key === "5" || key === "10";
                return (
                  <button
                    key={key}
                    type="button"
                    className="lt-pill"
                    aria-pressed={mode === key}
                    aria-label={recent ? label : undefined}
                    title={recent ? label : undefined}
                    onClick={() => setMode(key)}
                    data-testid={`table-mode-${key}`}
                  >
                    {recent ? (
                      <>
                        <History aria-hidden width={13} height={13} strokeWidth={2.1} />
                        {key}
                      </>
                    ) : (
                      label
                    )}
                  </button>
                );
              })}
              {bounds && played && (
                <button
                  type="button"
                  className="lt-pill lt-date-toggle"
                  aria-label={dateFilterOpen ? "Dölj datumval" : "Visa datumval"}
                  aria-expanded={dateFilterOpen}
                  aria-controls={dateFilterOpen ? "table-asof" : undefined}
                  onClick={() => setDateFilterOpen((open) => !open)}
                  data-testid="table-date-toggle"
                >
                  <ChevronDown aria-hidden width={16} height={16} />
                </button>
              )}
            </div>
            {bounds && played && dateFilterOpen && (
              <div className="lt-asof">
                <label htmlFor="table-asof">Efter speldag</label>
                <input
                  id="table-asof"
                  type="date"
                  min={bounds.min}
                  max={bounds.max}
                  value={asOf}
                  onChange={(e) => setPickedDay(e.target.value || null)}
                  data-testid="table-asof"
                />
                <button
                  type="button"
                  className="lt-pill lt-latest"
                  disabled={asOf === bounds.max}
                  onClick={() => setPickedDay(null)}
                  data-testid="table-latest"
                >
                  Senaste
                </button>
              </div>
            )}
          </div>

          {!played && (
            <p className="small dim" style={{ margin: "0 0 8px" }} data-testid="table-not-started">
              Inga matcher spelade ännu. Lagen visas i bokstavsordning.
            </p>
          )}

          <div
            className="ltable-wrap"
            tabIndex={0}
            role="region"
            aria-label="Allsvenskan tabell"
            data-testid="table-scroll"
          >
            <table className="ltable">
              <thead>
                <tr>
                  <th scope="col" className="lt-c-rank" data-col="rank">
                    #
                  </th>
                  <th scope="col" className="lt-c-team" data-col="team">
                    Lag
                  </th>
                  <th scope="col" className="lt-c-num" data-col="played">
                    M
                  </th>
                  <th scope="col" className="lt-c-num lt-col-wide" data-col="wins">
                    V
                  </th>
                  <th scope="col" className="lt-c-num lt-col-wide" data-col="draws">
                    O
                  </th>
                  <th scope="col" className="lt-c-num lt-col-wide" data-col="losses">
                    F
                  </th>
                  <th scope="col" className="lt-c-goals lt-col-wide" data-col="goals">
                    Mål
                  </th>
                  <th scope="col" className="lt-c-num lt-c-diff" data-col="goalDiff">
                    MS
                  </th>
                  <th scope="col" className="lt-c-form lt-col-form" data-col="form">
                    Form
                  </th>
                  <th scope="col" className="lt-c-num lt-c-points" data-col="points">
                    P
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const self = row.team === "BK Häcken";
                  return (
                    <tr key={row.teamAbbrv} data-testid="table-row" className={self ? "lt-self" : undefined}>
                      <td className="lt-c-rank" data-col="rank">
                        {row.rank}
                      </td>
                      <td className="lt-c-team" data-col="team">
                        <button
                          type="button"
                          className="lt-team-btn"
                          onClick={() => onTeamOpen(row.team)}
                          aria-label={`${row.team}, ${row.rank}. plats, ${row.points} poäng, ${row.played} matcher, ${row.wins} vinster, ${row.draws} oavgjort, ${row.losses} förluster, mål ${row.goalsFor}–${row.goalsAgainst}. Visa lagets uppgifter.`}
                        >
                          {row.team}
                        </button>
                      </td>
                      <td className="lt-c-num" data-col="played">
                        {row.played}
                      </td>
                      <td className="lt-c-num lt-col-wide" data-col="wins">
                        {row.wins}
                      </td>
                      <td className="lt-c-num lt-col-wide" data-col="draws">
                        {row.draws}
                      </td>
                      <td className="lt-c-num lt-col-wide" data-col="losses">
                        {row.losses}
                      </td>
                      <td className="lt-c-goals lt-col-wide" data-col="goals">
                        {row.goalsFor}–{row.goalsAgainst}
                      </td>
                      <td className="lt-c-num lt-c-diff" data-col="goalDiff">
                        {row.goalDiff > 0 ? "+" : ""}
                        {row.goalDiff}
                      </td>
                      <td className="lt-c-form lt-col-form" data-col="form">
                        <span className="lt-form">
                          {row.form.map((f) => {
                            const isHome = f.match.homeAbbrv === row.teamAbbrv;
                            const opponent = teamName(isHome ? f.match.awayAbbrv : f.match.homeAbbrv);
                            const score = `${f.match.homeScore}–${f.match.awayScore}`;
                            return (
                              <button
                                key={f.match.id}
                                type="button"
                                className={`lt-form-btn lt-form-${f.result.toLowerCase()}`}
                                aria-label={`${RESULT_WORD[f.result]} mot ${opponent}, ${score}, ${fmtDay(f.match.date)}. Visa matchfakta.`}
                                onClick={() => openFormMatch(f.match)}
                                data-testid="table-form-badge"
                              >
                                {f.result}
                              </button>
                            );
                          })}
                        </span>
                      </td>
                      <td className="lt-c-num lt-c-points" data-col="points">
                        {row.points}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <p className="lt-key">
            <b>M</b> Matcher · <b>V</b> Vinster · <b>O</b> Oavgjorda · <b>F</b> Förluster · <b>MS</b> Målskillnad ·{" "}
            <b>P</b> Poäng
          </p>

          <div className="lt-summary" data-testid="table-summary">
            <span>
              <b>{summary.played}</b> spelade matcher
            </span>
            <span>
              <b>{summary.goals}</b> gjorda mål
            </span>
            <span>
              <b>{summary.teams}</b> lag
            </span>
          </div>
        </>
      )}

      {selectedMatch && (
        <Sheet
          title={`${teamName(selectedMatch.homeAbbrv)} – ${teamName(selectedMatch.awayAbbrv)}`}
          subtitle={`${selectedMatch.homeScore}–${selectedMatch.awayScore}`}
          onClose={() => setSelectedMatch(null)}
          testId="league-match-sheet"
        >
          <div className="stack-3">
            <div>
              <div className="mod-label">Matchfakta</div>
              <p className="small dim" style={{ margin: "4px 0 0" }} data-testid="league-match-meta">
                {fmtDateTime(selectedMatch.date)}
                {selectedMatch.round != null ? ` · Omgång ${selectedMatch.round}` : ""}
                {selectedMatch.arena ? ` · ${selectedMatch.arena}` : ""}
              </p>
            </div>
            <div>
              <div className="mod-label">Resultat</div>
              <p className="small" style={{ margin: "4px 0 0" }}>
                <b>
                  {teamName(selectedMatch.homeAbbrv)} {selectedMatch.homeScore}–
                  {selectedMatch.awayScore} {teamName(selectedMatch.awayAbbrv)}
                </b>
              </p>
            </div>
          </div>
        </Sheet>
      )}
    </section>
  );
}

/**
 * The pre-leagueMatches table — standings totals only.
 *
 * Kept as the fallback for a payload generated before `leagueMatches` existed
 * (or a run where the additive league fetch failed and there is no previous
 * list). It is the exact markup the app shipped before the interactive table.
 */
function LegacyTable({ table, onTeamOpen }: { table: LeagueTableRow[]; onTeamOpen: (teamName: string) => void }) {
  if (table.length === 0) {
    return <p className="empty">Tabellen är inte tillgänglig just nu.</p>;
  }
  return (
    <>
      {table.map((t) => {
        const self = t.team === "BK Häcken";
        return (
          <button
            type="button"
            className="mrow"
            key={t.team}
            style={self ? { color: "var(--text)" } : undefined}
            data-testid="table-row"
            onClick={() => onTeamOpen(t.team)}
            aria-label={`${t.team}, ${t.rank}. plats, ${t.points} poäng. Visa lagets uppgifter.`}
          >
            {/* --accent-ink, NOT --yellow. Yellow is a FILL token:
                as text on the light theme's white row it measures
                1.45:1, which is unreadable. --accent-ink is the
                text/icon role and resolves to #6b5900 (6.9:1) on
                white while staying #ffd200 (14.5:1) on black. */}
            <span className="score" style={{ fontSize: 13, color: self ? "var(--accent-ink)" : "var(--text-3)" }}>
              {t.rank}
            </span>
            <span className="body">
              <span className="opponent" style={self ? { color: "var(--accent-ink)" } : undefined}>
                {t.team}
              </span>
              <span className="meta">
                {t.played} matcher · {t.goalDiff > 0 ? "+" : ""}
                {t.goalDiff}
              </span>
            </span>
            <span className="res">{t.points} p</span>
          </button>
        );
      })}
    </>
  );
}
