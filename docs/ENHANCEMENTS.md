# Min BKH-app — Enhancement Log

**What this is:** every known improvement, defect and open question for the
supporters' app, written in plain language. What the item is, what a supporter
sees, why it matters, and what it would take to close it.

**Read this file when:** you want to know what is broken, what is planned, or
what is still unproven. You do **not** need to read it to build or deploy.

> **Full technical history is preserved verbatim** in
> `docs/archive/ENHANCEMENTS-history-2026-09-30.md` — all 3,279 original lines,
> byte-identical, including superseded conclusions and run-by-run evidence.
>
> Sections that used to live here and now live **only in the archive**:
> `START HERE` (superseded state blocks), `SUPERSEDED 2026-09-29`,
> `OPEN DECISION — do not describe Gemini as validated`, the `L-0xx` lessons,
> the `P-0xx` product decisions, the `N-001` post-pass findings, and the
> per-run Gemini evidence tables. Search the archive for them by heading.
>
> Current state is summarised at the top of this file and in **Engineering
> status** at the bottom. If a prompt or note tells you to read a section that
> is not here, it is in the archive.

Status keys: `OPEN` · `IN PROGRESS` · `DONE` · `BLOCKED` · `NEEDS DECISION`

---

## E-032 · Next match no longer shows the last game; the 2027 schedule is in the app — DONE

**Status: DONE — deployed and verified 2027-01-02.** App code commit `a9fdf8a`,
data commit `05e9205` (on top of the 2027-01-02 nightly `4be071b`). CI run
`53288005580` green (Chromium and WebKit); deploy run `53288005664` green.
Served build `05e9205.0d58a54`; served `app.json` is byte-identical to the
committed data (`6b26f136…`) and serves `nextMatch` Mjällby AIF – BK Häcken
(away, 3–4 apr. 2027) with 30 upcoming fixtures; served JS and CSS are
byte-identical to the local build (`34bf9c9b…` / `c59c639d…`). **Not yet
confirmed on the iPhone** (AGENTS.md §12).

### What a supporter saw

The next-match card on Hem and Matcher showed the LAST match of 2026 —
Djurgårdens IF – Häcken, 29 Nov, 1–0 — the same game as the result right
below it. The Kommande list contained that one finished match, and the
published 2027 schedule was nowhere in the app.

### Why the card showed the last game

`mergeAppData` carried `nextMatch` and `upcoming` over from the previous
`app.json` whenever the new run had none (`next.nextMatch ?? prev.nextMatch`).
Every other field being empty means "the fetch failed", so that fallback is
right for them — but for `nextMatch`/`upcoming`, empty is also the LEGITIMATE
state when the season is over. The 29 Nov match was the last fixture of 2026;
the first run after it had `nextMatch: null`, and the merge resurrected the
previous run's "scheduled" copy of that same match. It was served as both
`nextMatch` and `lastResult` in every data commit from 2026-12-22 through
2027-01-02.

### Fix

- **Merge (pipeline/src/appMerge.ts)**: when a run produced fresh football
  data (a last result, recent matches or a next match), its `nextMatch` and
  `upcoming` are authoritative — including when they are `null`/empty. Only a
  run with NO football data falls back to the previous values, and even then a
  match already recorded as finished is dropped.
- **Kommande is the whole remaining schedule**: `pickNextAndLast` no longer
  caps `upcoming` at 10; the list is the rest of the season (30 fixtures for
  2027).
- **Next season's fixtures (pipeline/src/seasonSchedule.ts)**: when the
  current season has no upcoming match, the pipeline asks SportoMedia for the
  next season first. SportoMedia has the 2027 season record
  (`allsvenskan-2027`) but no matches or standings yet
  (`matchesForTeam(2027) = []`, `matchesForLeague(2027) = []`, measured
  2027-01-02), so it falls back to the official published schedule: the
  allsvenskan.se post "Spelordningen klar för Allsvenskan 2027" (published
  2026-12-22), read through the site's WordPress REST API (one request,
  robots.txt allows it). The parser takes each round's date range and
  BK Häcken's fixture from it — 30 fixtures, verified against the live post.
  When SportoMedia later publishes 2027 fixtures with real ids and kickoff
  times, they take precedence automatically and the fallback is not used.
- **Round dates, never invented kickoff times**: the schedule gives each round
  a weekend range ("3–4 april", "31 juli–1 augusti", "28 november"), not a
  kickoff time. Provisional fixtures carry `dateWindow { start, end }` (ISO
  dates) and a negative deterministic id (`-(year * 1000 + round)`, never a
  SportoMedia id). `date` is the window start at midday UTC so the calendar
  day is the same in every Swedish timezone.
- **App**: the next-match banner shows the window ("3–4 apr.") and counts
  days to it — no clock time, no match-day claim until the date is fixed.
  Kommande rows show the same window. The upcoming-match sheet says
  "3–4 apr. · tid ej fastställd" and, because a provisional fixture has no
  SportoMedia id, shows "Startelva ej tillgänglig — speldag och tid är inte
  fastställda än" instead of querying lineups. `LineupSection` now passes the
  match's season to the lineup query, so 2027 fixtures use 2027 when real ones
  arrive.
- The Data & källor sheet describes the new source (`allsvenskan-schedule`).

### The update routine — checked 2027-01-02

The nightly data routine itself is healthy; its SCHEDULE is late, not broken.
`data-update.yml` asks for 03:30 UTC, but GitHub ran the scheduled job at
11:41, 11:27, 11:08, 11:29 and 12:12 UTC on 28 Dec–1 Jan and 10:43 UTC on
2 Jan — a 7–8.7 hour delay from GitHub's scheduler (a known behaviour for
scheduled workflows, outside our control). Every run completed successfully,
committed its data, dispatched `deploy.yml` pinned to that data commit, and
the guard verified the served `app.json` bytes. So data updates once a day,
around late morning UTC, not at 03:30.

### Verification

- `npm test`: 797/797 (20 new tests: schedule parsing incl. cross-month and
  single-day rounds, post selection, provisional ids, the merge cases, the
  date-window formatter).
- `npm run lint`, `npm run typecheck`, `npm run build`,
  `npm run pipeline:validate`: clean.
- Regenerated data locally with the fixed pipeline on top of the 2027-01-02
  nightly: `nextMatch` is Mjällby AIF – BK Häcken (away, 3–4 apr. 2027),
  `lastResult` is the finished 29 Nov game, `upcoming` has all 30 fixtures,
  `seasonMatches` 63, table/leagueMatches/news/squad unchanged in count.
- e2e (Chromium 73 passed / 2 skipped, WebKit 51 passed / 2 skipped) across
  brief, matches, a11y and layout; the Matcher banner test now checks the
  round window and "tid ej fastställd" and that no clock time is shown.
- Rendered check at 390×844: banner "Om 91 dagar · 3–4 apr. · Allsvenskan ·
  Mjällby AIF – Häcken"; Kommande lists 30 rows from 3–4 apr. to 28 nov.;
  the upcoming sheet shows "Allsvenskan · 3–4 apr. · tid ej fastställd" and
  the provisional lineup note.
- Not verified on the device yet (iPhone check owed, AGENTS.md §12).

---

## E-031 · Medelålders Häckenpodd: one-tap latest episode, mini-player and seek slider — DONE

**Status: DONE — deployed and verified 2027-01-02.** App code commits
`c6ff9e7` (search clear, E-030), `7cd3931` (podcast feature), `15066f8` and
`f5e2bd7` (WebKit fixes), plus `ee5675b` and `1f03fe8` (CI diagnostics and the
axe animation wait). CI run `53282068747` green (Chromium and WebKit); deploy
run `53282068777` green. Served build `1f03fe8.6206811`; served JS and CSS are
byte-identical to the local build (`6fa0b47…` / `c59c639…`); served `app.json`
is unchanged (`826d5ad9…`). **Not yet confirmed on the iPhone**: the device
check is still owed (AGENTS.md §12).

### What a supporter saw

Under the last played game on Hem there was nothing to listen to. The club's
podcast, Medelålders Häckenpodd, had to be found in a separate podcast app.

### What was built

- **A podcast row under "Senast"**, inside the same module as the last result.
  It shows the show name, the latest episode's title, date and length, and one
  yellow play button: one tap starts the latest episode. It renders nothing
  until the feed has loaded, so a failed fetch leaves the brief untouched.
- **A floating mini-player** above the tab bar on every page once playback has
  started: cover, title, show name, −15 s, play/pause, +15 s, close, and a seek
  row with current time, slider and total time. It uses the same glass tokens
  and the same width/centring as the tab bar, so the two read as one chrome
  family. While it is visible the scroll layer reserves its height and the
  update banner moves above it.
- **The seek slider** is a port of the Min Radio app's episode seek bar (same
  owner): 22px strip with an invisible 12px hit overlay above and below (46px
  total), 4px track, 14px dot. Horizontal drag previews and commits on release;
  a vertical gesture cancels and lets the page scroll (`touch-action: pan-y`);
  a tap seeks; keyboard Home/End and arrows seek (Shift = 15 s steps). The fill
  and dot share the track's box by construction (absolute positioning), so
  they cannot drift apart.
- **Playback plumbing**: one `<audio>` element attached to `document.body`,
  `preload="none"` (the episode is 50+ MB; metadata only up front), the `src`
  set when the feed arrives so the first tap calls `play()` inside the gesture
  (iOS refuses play after an async fetch), Media Session metadata and
  play/pause/±15 s handlers, and the playback position remembered per episode
  in `localStorage` (resumed unless it is near the end).

### Source, and why the app fetches it directly

The episode comes from the show's own RSS feed
(`https://anchor.fm/s/101d2e180/podcast/rss`), verified 2027-01-01: 200
episodes, CORS `*`, ~40 KB gzipped, ~280 ms to fetch and parse in the browser.
The Apple iTunes lookup Min Radio uses for external podcasts was blocked by
CORS from the deployed origin in the same test, so the feed is the reliable
source. The show publishes around 03:30–05:11 UTC, after the 03:30 nightly, so
fetching it in the app keeps the latest episode fresh instead of up to a day
late through the pipeline. The feed is loaded lazily when the podcast row
mounts (Hem) — no other page fetches it — and cached 30 minutes per session; a
failed fetch is not cached, so a later load retries.

### Verification

- `npm run lint`, `npm run typecheck`, `npm run build`: clean.
- `npm test`: 777/777, including 15 new tests for the feed parser, duration
  parsing, clock/length formatting and saved-position storage.
- `e2e/podcast.spec.ts`: 8/8 in Chromium and 8/8 in WebKit (three consecutive
  WebKit runs) — the row under the last result, one tap starting playback and
  showing the player, pause/resume/±15 s/close (including a tap on the bottom
  edge of play/pause, which the slider's invisible hit overlay used to cover),
  the player surviving navigation, slider tap + drag preview/commit + vertical
  cancel, keyboard Home/End/arrows (End must stop at the end and stay there),
  resume after reload, feed failure hiding the row, and axe (no
  serious/critical) with the player open in both kits.
- Full Chromium e2e: 253 passed, 2 skipped (after all fixes). One layout test
  failed first: Hem grows asynchronously when the podcast row arrives (77px
  with margin), and the test's scroll-to-bottom raced that insertion. The test
  now re-scrolls until `scrollHeight` is stable.
- WebKit was made to run locally by supplying Playwright's missing older
  system libraries (libicu74, libxml2, libevent, libavif16, libmanette and
  their deps) from the Ubuntu 24.04 archive into the WebKit bundle's own
  `sys/lib`. That found four real WebKit behaviours, all fixed:
  1. Seeking to exactly the episode duration while playing fired
     `seeking 90 → seeked 0.00 → pause → ended → play 0.00`, restarting the
     episode from the beginning. `seekTo`/Media Session seek now pause first
     when the target is the end.
  2. After a vertical gesture that cancels the drag, WebKit still dispatched a
     click to the pointer-captured slider, seeking to where the gesture
     started. A cancelled gesture now suppresses the following click.
  3. axe on Hem flagged `aria-prohibited-attr` on the loading skeleton
     (`aria-label` on a plain `div`), caught when the scan lands while
     `app.json` is still loading. All four loading skeletons now carry
     `role="status"`.
  4. The podcast feed was fetched on every page load, delaying first paint on
     pages with no podcast UI (the News layout e2e timed out in WebKit). The
     feed now loads lazily from the row.
  WebKit specs run locally after the fixes: podcast 8/8, a11y 16/16, news 23
  passed / 3 skipped, plus layout, brief, touch, squad, navigation,
  former-players, pwa, offline, matches and sourceCounts all passing.
- CI diagnostics: the E2E step now writes the Playwright JSON report and a
  failure step turns each failed test into a check-run annotation (project,
  title, file:line, expect diff) — the job log itself is not downloadable
  without admin rights, and annotations are public. The podcast axe scan waits
  for running animations before scanning (the light-kit scan once landed
  mid-fade and reported a contrast failure that did not exist).
- Measured in the rendered app at 390×844 and 1280×900: the player is 82×374
  at x=8 and the tab bar is 78×374 at x=8 (8px gap between them); on desktop
  both are 480 wide at x=400. `--podcast-player-h: 82px` matches the real
  height, so the layer padding and banner offset agree with the control.
- Not verified: real playback of the real 50+ MB CloudFront MP3 on an iPhone,
  lock-screen controls and background audio need the device.

---

## E-030 · Search clear control is inline, not a floating header button — DONE

**Status: DONE — deployed and verified 2027-01-02.** App code commit `c6ff9e7`;
deploy run `53282068777` and CI run `53282068747` green. Served build
`1f03fe8.6206811`; served CSS byte-identical to the local build.

### What a supporter saw

On Spelare, the clear (×) control in the search field used `.icon-btn` — the
48px glass circle from the header. It overflowed the 38px field above and
below and read as another header button sitting on top of the search box.

### Fix

The clear control is now `.search-clear`: a 36px transparent inline glyph
(16px icon) inside the field's inner height, pulled flush to the field's inner
right edge with a negative margin so it does not squeeze the input. The bar
itself stays full width, matching the results column.

### Verification

- `npm run lint`, `npm run typecheck`, `npm run build`: clean.
- e2e former-players + a11y + layout: 79 passed.

---

## E-029 · Selected-tab corners match the bar; Tabell is a standalone page; Spelade/Kommande scroll with the page — DONE

**Status: DONE — deployed and verified 2027-01-01.** App code commit `0324376`;
deploy run `53197943951` and CI run `53197943930` are green (Chromium and
WebKit). Served build id `0324376.c3c0a86`; the served CSS is byte-identical to
the local build and the served `app.json` remains byte-identical (`826d5ad9…`).
**Not yet confirmed on the iPhone**: the device check is still owed
(AGENTS.md §12).

### What a supporter saw

1. The selected nav pill's rounding did not match the bar's ends. E-028 raised
   the bar radius to 39px and the pill radius to 35px, but the pill is one tab
   wide (56px), so CSS caps its corner radius at 28px: the selected choice
   looked flatter than the bar's rounded ends.
2. The Tabell page still showed the Matcher chrome (next-match banner and the
   Spelade/Kommande/Tabell switch).
3. On Matcher, the Spelade/Kommande switch was `position: sticky; top: 0`, so it
   stayed pinned below the header while the page content scrolled up above it.

### Fix

- Restored `--fabnav-radius: 32px` and `--fabnav-pill-radius: 28px`
  (32 - 4px inset = 28): the selected pill and the bar are concentric again
  (bar 374×78 radius 32; pill 56×70 radius 28, 4px inset all round). The 8px
  lower gap from E-028 stays.
- `/tabell` is now a standalone page: only the LeagueTable (heading, modes,
  date filter, table, legend, summary), no next-match banner and no
  Spelade/Kommande switch. `/matcher` keeps only Spelade and Kommande; Brief's
  "Hela tabellen" goes to `/tabell` and `?section=tabellen` redirects there.
- `.match-tabs` no longer sticks: removed `position: sticky; top: 0; z-index;
  background`, so the Spelade/Kommande switch scrolls up with the page.

### Verification

- Measured in the rendered app: bar 374×78 radius 32; selected pill 56×70
  radius 28 inset 4px (concentric); `.match-tabs` top moves 156.6 → 42.6 when
  the layer scrolls (no longer pinned); `/tabell` has no `.match-tabs` and no
  next-match banner.
- `npm run lint`, `npm run typecheck`, `npm run build`: clean.
- `npm test`: 762/762.
- Full Chromium e2e: 245 passed, 2 skipped, including "Matcher has only
  Spelade and Kommande; the table is its own page", "the Spelade/Kommande
  switch scrolls with the page" and updated Tabell destination tests.
- Deployed and verified in production 2027-01-01 (`0324376.c3c0a86`); the
  served CSS matches the local build. The device check is still owed: the
  selected pill should follow the bar's corners, Tabell should show only the
  table, and Spelade/Kommande should scroll away with the page.

---

## E-028 · Closing a sheet no longer scrolls the table; Tabell is its own nav destination — DONE

**Status: DONE — deployed and verified 2027-01-01.** App code commit `551149f`;
deploy run `53152698240` and CI run `53152698199` are green (Chromium and
WebKit). Served build id `551149f.92cdb11`; the served CSS is byte-identical to
the local build and the served `app.json` remains byte-identical (`826d5ad9…`).
**Not yet confirmed on the iPhone**: the device check is still owed
(AGENTS.md §12).

### Bug: the table moved up after closing a team sheet

Tapping a team row in the table and closing the sheet left the table shifted up
behind the header: the TABELL heading and mode pills appeared above the sticky
Spelade/Kommande/Tabell bar, partly behind the header buttons.

Root cause: `Sheet` restored focus with `el.focus()` on the row button that
opened it. That button is inside `.layer`, the scroll container, and browsers
scroll a focused element into view. Reproduced in Chromium: with the layer
scrolled to 374 behind an open team sheet, closing the sheet scrolled it back
to 359; on iOS the shift was much larger (~237pt), which is what exposed the
table heading above the sticky tabs.

Fix: both focus moves in `app/shared/Sheet.tsx` now use
`focus({ preventScroll: true })` (the initial focus into the sheet and the
restore to the opener). Regression test: "closing a team sheet does not scroll
the table" in `e2e/matches.spec.ts` (fails before the fix, passes after).

### Enhancements

- **Tabell nav destination:** a sixth icon (lucide `Table2`) to the right of
  Matcher, at `/tabell`; tapping it shows the table directly. The internal
  Spelade/Kommande/Tabell tabs now move between `/matcher` and `/tabell`, so
  the active nav icon always agrees with the content. Brief's "Hela tabellen"
  links to `/tabell`; the old `?section=tabellen` shape redirects there.
- **Nav bar position and radius:** `--fabnav-gap` 16 → 8px (the bar sits 8px
  lower), `--fabnav-radius` 32 → 39px (half the 78px height, a full pill) and
  `--fabnav-pill-radius` 28 → 35px, so the rounded ends match the iPhone's
  rounded screen corners. Six tabs are 62px wide at 390px and 50px at 320px,
  with no label truncation.

### Verification

- `npm run lint`, `npm run typecheck`, `npm run build`: clean.
- `npm test`: 762/762.
- Full Chromium e2e: 243 passed, 3 skipped, including the updated six-tab
  navigation tests, the new Tabell destination test and the sheet-scroll
  regression test.
- Measured in the rendered app: nav bottom 8px, radius 39px, six 62px tabs at
  390px (50px at 320px), no label overflow; `.layer.scrollTop` stays 300 after
  closing a team sheet opened from the table (the before-fix run moved
  374 → 359).
- Deployed and verified in production 2027-01-01 (`551149f.92cdb11`); the
  served CSS matches the local build. The device check is still owed: closing a
  sheet on the iPhone should leave the table where it was, the Tabell icon
  should open the table directly, and the nav should sit lower with the rounder
  corners.

---

## E-027 · The installed iOS app showed a white/black band at the bottom and the nav sat too high — DONE

**Status: DONE — deployed and verified 2027-01-01.** App code commit `29d22d0`;
deploy run `53146707366` and CI run `53146707341` are green (Chromium and
WebKit). Served build id `29d22d0.2a97c8a`; the served CSS is byte-identical to
the local build and carries the standalone rule; the served `app.json` remains
byte-identical (`826d5ad9…`). **Not yet confirmed on the iPhone**: the device
check is still owed (AGENTS.md §12).

### What a supporter saw

On the iPhone Home Screen app (iOS 27), the bottom ~47pt of the screen was a
solid white band in the light kit and solid black in the dark kit. Article text
was clipped at the band's top edge. The floating nav sat ~98pt above the
bottom edge, about 50pt above the band.

Measured on the screenshot (1170px wide at 3× = 390pt): band = 143px =
**47.7pt**, exactly the status-bar height; nav bottom = 293px from the screen
bottom; the gap between nav bottom and the band = 152px = **50.7pt** =
`--fabnav-gap` 16px + `env(safe-area-inset-bottom)` 34px.

### Root cause

Known WebKit bug for installed iOS 26/27 web apps with `viewport-fit=cover` and
`black-translucent` (the E-025 top-edge setup): the layout viewport starts one
**status-bar height short at the bottom** — WebKit 301994 (reopened for iOS 27)
and WebKit 313800. The missing strip is drawn by the system in the page
background colour (`html`/`body`), and no DOM element can be placed there. The
page cannot paint content into it, so the only way to remove the band is to make
the viewport grow to the full screen.

Because the layout viewport ends above the home indicator, the home indicator
is outside it, yet `env(safe-area-inset-bottom)` still reports 34pt. The nav
therefore reserved 16px + 34px above the already-short viewport, which is why
it sat ~48pt too high.

### Fix

A page-level rule in `app/theme.css`:

```css
@media (display-mode: standalone), (display-mode: fullscreen) {
  html { min-height: min(100lvh, calc(100% + env(safe-area-inset-top, 0px))); }
}
```

A document at least as tall as the screen makes iOS grow the viewport to the
full screen (the same approach as frappe-ui #1289, verified there on the iOS
26.2 simulator, and the LivingSparks 100vh fix). Making the shell taller does
not work: WebKit stops drawing fixed content at the short edge. Once the
viewport grows, `#root`'s `100dvh` reaches the bottom edge, content scrolls
behind the home indicator, and the nav's existing safe-area offset lands it at
its designed 16pt above the home indicator. The `min()` cap keeps the page from
scrolling when the top inset is 0 (opaque status bar). Browser tabs and Android
are unchanged because the rule is scoped to installed display modes.

### Verification

- `e2e/layout.spec.ts` → "the installed-app viewport rule makes the page
  screen-tall" checks the rule exists, is scoped to `display-mode`, and does
  not apply in a browser tab.
- The declaration resolves to `min(844px, 100% + 0px)` at a 390×844 viewport
  with no page scroll in Chromium.
- Deployed and verified in production 2027-01-01 (`29d22d0.2a97c8a`); the
  served CSS matches the local build. The iOS 27 standalone viewport growth
  cannot be reproduced locally, so the final confirmation is a real iPhone
  check: the band should disappear and the nav should sit just above the home
  indicator.

---

## E-026 · The table now works like a real league table, on phone and computer — DONE

**Status: DONE — deployed and verified 2027-01-01.** App code commit `c81ec4b`;
deploy run `53140383432` and CI run `53140383429` are green (Chromium and
WebKit e2e included). The served build id was `c81ec4b.019cac1`, and the served
`app.json` is sha256-identical to the committed file (`826d5ad9…`), carrying
all 240 `leagueMatches`. Typecheck, lint, **762/762** unit tests, matches e2e
7/7, axe on the Tabell tab (0 serious violations in light and dark, 390 and
1024px) and rendered checks at 320/390/1024px all pass. The `leagueMatches`
field is populated from SportoMedia's `matchesForLeague` through the pipeline's
new fetcher/normalizer.

**Refinement 2027-01-01 (deployed with E-027, build `29d22d0.2a97c8a`):**
Senaste 5/10 now show a history icon + number so all five mode buttons fit one
line at phone width; the form squares use the kit palette instead of green/red
(yellow win, neutral draw, outlined loss) with 2px gaps between them, and there
is an ~8px gap between the MS numbers and the first square.

### What a supporter sees

The Tabell tab is now the same kind of table as xzt.se/sport/allsvenskan/#tabell,
on a phone and on a computer:

- **Five views:** Totalt, Hemma, Borta, Senaste 5, Senaste 10. Senaste 5/10
  use a history icon + number so all five fit on one line; the full wording is
  the accessible name and hover title. The table is recomputed from the
  matches in that view — points, goal difference, goals for, then team name
  (sv).
- **Efter speldag:** pick any match day to see the table as it stood then;
  **Senaste** returns to the latest table and disables itself when already
  there.
- **Columns:** #, Lag, M, V, O, F, Mål, MS, Form, P. On a phone the condensed
  set is #, Lag, M, MS, Form, P (V/O/F/Mål stay in the team sheet and the
  row's accessible name); from 560px the full record appears.
- **Form:** the last five results as V/O/F badges in the kit palette (yellow
  win, neutral draw, outlined loss) with a small gap from the MS numbers.
  Tapping a badge opens the match — the full match sheet for Häcken's matches,
  a compact facts sheet (score, date, round, arena) for every other team's.
- **Footer:** the M/V/O/F/MS/P legend plus played matches, goals and team count
  as of the chosen day.

### What changed

- `pipeline/src/sportomedia.ts` — `fetchLeagueMatchesSm` queries
  `matchesForLeague` (verified 2027-01-01: 240 matches, 16 teams, 30 rounds).
- `pipeline/src/smNormalize.ts` — `normalizeSmLeagueMatch` (scores nulled unless
  FINISHED).
- `pipeline/src/run.ts`, `appMerge.ts`, `validate.ts`, `types.ts` —
  `leagueMatches` is fetched additively, merged last-known-good, validated, and
  optional in `AppData`.
- `app/shared/leagueTable.ts` — pure computation (`computeLeagueTable`,
  `tableDateBounds`, `tableSummary`, `leagueTeams`, `stockholmDay`), unit-tested
  with an asymmetric mini-league.
- `app/shared/LeagueTable.tsx` + `app/theme.css` — the table UI. Form badges are
  24×24px (WCAG 2.5.8 target size; 18×22 failed axe). Falls back to the old
  standings-only list when `leagueMatches` is absent.
- `app/pages/Matches.tsx` — renders `LeagueTable`.

### Verification

- The 240 league matches reproduce the served 2026 standings exactly (points,
  goal difference, W/D/L and order for all 16 teams).
- `e2e/matches.spec.ts` derives its expected values from the committed
  `app.json` (B-032 lesson), checks every mode, the date filter + Senaste, form
  badges opening both sheets, and column visibility/overflow at 320 and 1024px.
- The table fits 320px without horizontal overflow (inner and document).

### Not included

- **Season selector** (xzt.se has one): the app serves only the current season;
  historical seasons are not ingested.
- **Noticed, not changed:** `seasonMatches` contains 3 Svenska Cupen matches
  (2026-02-22 IK Oddevold, 2026-03-01 Västerås SK, 2026-03-09 AIK) labelled
  `allsvenskan` because `normalizeSmMatch` hardcodes the competition. The table
  uses `matchesForLeague`, which correctly excludes them; the team sheet's
  head-to-head and the match archive still see those 3 as Allsvenskan.

---

## E-025 · The top of the app looked flatter than the bottom — DONE

**Status: DONE, verified on the device (2026-11-30).** Both parts work: the
header controls cast the same shadow as the tab bar, and the iOS status-bar area
shows the native Liquid Glass blur instead of a solid black or white band.

The status bar came down to **one meta attribute** —
`apple-mobile-web-app-status-bar-style=black-translucent` — plus painting *nothing*
in that strip, and a measured `--header-top-gap` so the controls are not buried in
the blur. Six attempts and five wrong conclusions preceded it; the full trail is
below because each wrong turn is instructive.

The app must be **deleted from the Home Screen and re-added** for the meta to take
effect, since it is read at install time.

### What a supporter saw

The floating menu at the bottom of the app is a translucent pane that casts a
soft shadow, so it reads as something hovering over the page. The three buttons
at the top — the app mark, the jersey toggle and the cog — had the same
translucency and the same hairline, but **no shadow**. The top of the app
therefore looked flat while the bottom looked lifted: two different design
idioms in one screen.

### What changed

1. **One shadow token** (`--glass-shadow`) now feeds the tab bar, the app mark,
   the jersey toggle and the cog. The tab bar's own values were moved into the
   token rather than duplicated, so the two can never drift apart.
   **Verified on device: the user confirmed "the buttons are as expected".**
2. **The shadow is scoped to the floating chrome.** `.icon-btn` is also the
   sheet's close button and its in-sheet refresh/clear buttons, which sit on an
   opaque sheet surface. A drop shadow there reads as a rendering artefact, so
   the rule targets `.app-header .icon-btn` / `.app-header .mark-btn` only.
3. **The status-bar shelf was REMOVED**, and
   `apple-mobile-web-app-status-bar-style` went from `black-translucent` to
   `default`. The status band is now drawn by iOS and themed by `theme-color`,
   which `kitTheme.ts` keeps in sync with the page (`#000000` home /
   `#ffffff` away). See below.

### Attempt 1 — a page-painted glass shelf

The first attempt painted a translucent shelf (`.app-header::before`) behind the
iOS clock, gated on `height: env(safe-area-inset-top)`. On the device the user
reported a **solid line**, then **solid black**, then **solid white** at the top.
Measuring their screenshots settled what happened:

- The band above the boundary was **pure `#ffffff` in both kits**. Our shelf at
  `rgba(16,16,18,.85)` composites to `rgb(14,14,15)` over black and
  `rgb(52,52,54)` over white — **neither is white**. So the shelf background
  **never painted at all.**
- The boundary sat at logical **47pt in both kits**, i.e. the top of the web
  viewport. So `env(safe-area-inset-top)` was **0**, not 47.
- The "line" was exactly **1pt at 3x DPR = 3 device px**: our `border-bottom`. A
  zero-height box still paints its border, so the hairline was the *only* part of
  the shelf that ever rendered.

That much is solid measurement. The **conclusion drawn from it was wrong**: that
iOS 26.1+ draws an opaque system band above the web layer which no DOM element
can reach, so the page could never paint there. The inset really is 0, and the
shelf really never painted — but the reason is that the shelf was gated on a
zero-height inset, not that the strip is unreachable. Content *does* reach the
top edge; the system simply blurs it (see below).

The WebKit reports cited at the time are real and worth keeping, but they
describe the **system's** band, not a prohibition on page content:

- **WebKit 301994** (reopened): installed PWAs lost fullscreen on iOS 26.1; the
  status bar stays visible and the inset returns 0 where it was ~44pt.
- **WebKit 317153**: `black-translucent` "has been deprecated for multiple
  releases because it semantically can't work with dark mode and across
  different webpage styles".
- **WebKit 325807**: the system band "is always one solid colour", and changing
  `theme-color` at runtime does not recolour it.

### Attempts 3 and 4 — both wrong, and both made it worse

**Attempt 3 — a sampled band.** [WebKit 325807](https://bugs.webkit.org/show_bug.cgi?id=325807)
(reported against iOS 27.0.1 with exactly our meta setup) says the system
"appears to sample the colour of an element at the top edge of the page", and
that an element "roughly 12 pixels tall or more" is tracked live. So an opaque
12px `#statusbar-sampler-band` in `var(--bg)` was added at `z-index: 200`.

It did change the band — the user confirmed "the band changes directly with the
press of the light/dark mode button" — but it was **completely solid**. That
report was the correct diagnosis of the wrong problem: the band was solid
*because* of the sampler, not despite it.

**Attempt 4 — a fade under the band.** Reading 325807's "the band is always one
solid colour; gradients or translucency behind the status bar are no longer
possible", a 24px gradient was added below the band to soften the edge. Still
solid. The quote is about the *system's* band, and it was taken as a statement
about what the page may render — which is not what it says.

### What actually works: paint nothing at all

The user's screenshot of the sibling **Min Radio** app settled it, and it
contradicted the conclusion above. In that screenshot the app's own P1–P4
channel tiles are **visibly blurred behind the clock**. Measured on the image,
the top row is not a flat colour at all: it varies across the width
(`rgb(20,22,34)` → `rgb(35,36,31)` → `rgb(80,75,71)`) and changes smoothly
downward. That is a **blur of the tiles below**, not a band.

So iOS 26's status bar is **Liquid Glass**: it blurs whatever the web layer
renders in that strip, and derives the clock colour from the luminance behind
it. It is not a flat colour the page has to match.

**Min Radio does nothing to achieve this.** Its deployed `styles.921a375c.css`
contains **zero** `backdrop-filter` and **zero** `blur()`. It works because
nothing opaque is painted over the top edge: `body` is an opaque page colour and
the tiles simply scroll underneath.

We had it exactly backwards. The opaque sampler band was handing iOS a flat
colour to blur, and a blur of a flat colour is that flat colour. **The overlay
was the defect.**

### The fix

Remove the overlay. There is now no `#statusbar-sampler`, no band, no fade and
no shelf:

- `body` stays opaque `var(--bg)` — it stops rubber-band white and gives the
  system a stable luminance to read the clock against.
- `.app-header` is a transparent overlay at `top: 0` (`background: none`).
- `.layer` keeps its clearance as top **padding**, so it scrolls away and the
  page then runs edge to edge under the controls.
- `--chrome-top` is now `calc(var(--header-h) + env(safe-area-inset-top, 0px))`
  — the sampler term is gone.

### Verification

- `npm run build`, `npm run typecheck`, `npm run lint` — clean.
- `npm test` — 741 unit tests pass.
- `npx playwright test e2e/header.spec.ts` — **32 pass** (both engines). The two
  obsolete sampler tests were replaced with assertions of the new invariant:
  **no** element owns the top edge (no sampler, header at `top: 0`, transparent,
  no border, no `::before`), `body` is opaque, and content reaches `y = 0` while
  scrolled so the system blur has something to blur.
- **Pixels, not computed styles.** Screenshots at 3× DPR of the production build
  were decoded. At rest the top strip is the flat page colour (correct — content
  starts below the header band). Scrolled, the strip contains **29 distinct
  colours** across the top 40 logical px, i.e. real content is present at the top
  edge for the system to blur.

### Attempt 6 — SOLVED: the meta was the fix

The user's screenshots showed the truth plainly: the blur was rendering correctly,
but **underneath** the white/black band. Measuring the light-mode capture settled
it — the solid band occupied **y 0..127px of a 1068px-wide image**, which at
393pt logical (scale 2.649) is **~47pt, exactly the iOS status bar**. So with
`status-bar-style=default` the web view starts BELOW the bar, and a page-painted
strip necessarily lands *under* the system band rather than inside it.

**The fix is two lines:**

1. `apple-mobile-web-app-status-bar-style` = **`black-translucent`**. The web view
   then extends UNDER the status bar, and iOS draws its own Liquid Glass over our
   content: a real native blur, with the clock choosing black/white from the
   luminance behind it.
2. **Paint nothing there** — no band, shelf, fade or tint, and deliberately **no
   `backdrop-filter` of our own** (the system is already blurring; ours would blur
   the blur into mush).

Why the earlier `black-translucent` attempt (attempt 1) does not contradict this:
it *also* painted a translucent shelf across that strip, so even if the web view
extended underneath, the overlay covered the area with a flat colour. Meta plus
"paint nothing" had never been tried together.

### The gap: the glass band is taller than the inset

With the blur working, the controls sat **inside** it. Measured on the same
screenshot: the yellow nav band under the status bar ends at y=210 device px
= **~79pt**, while `env(safe-area-inset-top)` reports only **~57pt**. The glass
band is therefore ~22pt taller than the inset, which is exactly why
`top: env(safe-area-inset-top)` buried the buttons.

New `--header-top-gap: 12px` token added to the inset, used by both the header's
`top` and `--chrome-top`. The inset was also removed from the header's `height`
and `padding-top`, where it had been double-counted.

**Outcome: confirmed working on the device** for an app saved to the Home Screen —
"for the first time it works for the pwa app saved to the home screen".

### Attempt 5 — removing the overlay without the meta. FAILED.

Kept for the record. The theory was that the opaque sampler band was itself the
defect. Device result: "the solid bands are still there and this time the
automatic switch to black in darkmode is gone."

Two findings, both still valid:

1. Removing the overlay alone did NOT produce translucency, because the meta was
   still `default` — the web view was not under the bar at all.
2. Removing it LOST the theme-following, which proved the sampler band had been
   driving the band's colour.

The mistake was treating "the sampler controls the colour" and "the band is
painted solid" as alternatives. They were both true; the missing piece was the
meta. **The lesson: fix the platform switch before tuning the paint.**

### Lesson

**A meta attribute beat five rounds of CSS.** Four attempts tuned colours, alphas,
gradients, content placement and DOM structure. The lever was a single
`<meta>` value that decides whether the web view extends under the bar at all.
When a platform effect is missing entirely, question whether you are *allowed* to
produce it before asking *how*.

**And measure the screenshot.** The decisive fact — 47pt of solid band, exactly
the status bar — was available in the very first screenshot and would have pointed
straight at the meta. Two of my earlier conclusions ("translucency is impossible",
"paint nothing is enough") were both wrong, and both would have been caught by
decoding the image instead of reasoning about the CSS.

### Update: verified

- Meta is `black-translucent` in the built and served artifact.
- No status-bar element exists; `.app-header` is `top: calc(inset + gap)` with no
  background, gradient, border or filter.
- Header spec 28/28 (both engines), 741 unit tests, lint and typecheck clean.
- **Confirmed on the device** by the user, after reinstalling the Home Screen icon.

### Follow-on: a data-dependent test went red on the same night

The first CI run after this change failed on
`e2e/news.spec.ts › a readable story opens with its full text in-app`. It was
**not** caused by this change. The test took the *first* event in the feed that
had a body and asserted it was over 200 characters, so it depended on feed
order:

| data commit | first readable body | result |
|---|---|---|
| `762b56e` (before the nightly) | 1982 chars | passed |
| `bc7be69` (nightly 2026-11-29) | 174 chars | failed |

The 174-character body is a legitimate match preview, so the app was working as
designed. The test now picks the **longest** body instead of the first, which is
deterministic and still fails loudly if the pipeline stops producing full text
at all. Verified green on both Chromium and WebKit.

---

## E-024 · Five days of green pipelines, stale production — FIXED 2026-11-26

**Status:** DONE — deployed and verified in production 2026-11-26 (`786a342`,
build `786a342.4e9b0ce`) · **Affects:** every supporter, for five days

### What a supporter saw

The app kept showing the same news and the same match data from **21 November**
while the club kept publishing. Nothing looked broken — no error, no banner.
The feed was simply frozen.

### What was actually wrong

Data generation was never broken. The nightly pipeline ran and committed fresh
data every day, including 2026-11-26. **Every deploy from 2026-11-22 onward
failed**, so none of that data ever reached the site.

The cause was a test, not a data source. `prefilterNews` drops news older than
45 days, and `pipeline/src/formerPlayers.test.ts` used a fixture dated
`2026-10-08` without pinning `now`. That assertion was only true until:

$$2026\text{-}10\text{-}08 + 45\text{ days} = 2026\text{-}11\text{-}22\text{T}10{:}00\text{Z}$$

The first deploy after that instant (run `45019471479`) failed on this single
test. `deploy.yml` gates `build` on `npm test`, so the deploy stopped there.
The same assertion failed identically in runs `45019471479`, `45411746188` and
`45825801113`.

### The fix

Pass an explicit `now`, matching the convention `gemini.test.ts` already uses.
Full suite: **741/741** (was 1 failed | 740 passed).

### Verification (served artifact, not workflow status)

| Check | Result |
| --- | --- |
| Deploy run `45896098278` | SUCCESS — first green deploy since 2026-11-22 |
| Served build id | `786a342.4e9b0ce` |
| Served `freshness.generatedAt` | `2026-11-26T13:05:39Z` (was `2026-11-21T11:42Z`) |
| Committed vs served `app.json` | sha256 identical (`447243d3…`) |

### Source connections, probed live 2026-11-26

All 8 RSS feeds returned HTTP 200 with items — BK Häcken, Sportbladet,
Expressen, SVT Sport, Bollsvenskan, Allsvenskan, Fotbolltransfers,
Göteborgs-Posten — and SportoMedia GraphQL returned 200 with
`dataStatus: current`. `sourceStatus.gemini = "failed"` is **expected**:
`data-update.yml` deliberately withholds `GEMINI_API_KEY` (AGENTS.md §6).

### Lesson

A date-dependent assertion inside a gating test is an outage scheduled for a
future date. It passes in review, passes in CI on the day it is written, and
fails silently months later — while the pipeline that depends on it keeps
reporting success. Pin the clock in any test that touches a time window.

---

## Current state — 2026-10-09 (14:50 CEST / 12:50 UTC)

> This snapshot can lag reality by hours. Before relying on it, check the live
> state yourself: `git log -1` for the current commit, `curl -s
> https://danielomazarino.github.io/Min-BKH-app/data/app.json | sha256sum` for
> the served data. Nothing below goes stale *on its own* — only this header's
> "as of" date does.

| | |
| --- | --- |
| App | Live at `danielomazarino.github.io/Min-BKH-app` |
| Current commit | `git log -1` — deliberately not hardcoded, because a hash here is stale the moment the next commit lands |
| Tests | **610 unit tests passing** (29 files, verified locally 2026-10-09). E2E: full two-engine suite green after the `/matcher` hooks fix (see below) |
| Data last generated | **2026-10-08 03:52 UTC** — nightly run succeeded, **24/27 squad players enriched**; served `app.json` carries `squadEnrichment` |
| News | **B-015 DEPLOYED + VERIFIED 2026-10-09 (`1539f98`)** — Häcken news is no longer dropped when the player name is only in the URL slug or the article body (7/20 → 20/20 on the live Fotbolltransfers club feed). Served data is byte-identical to the commit; served feed shows 14 news / 21 events, 0 women's, 0 false positives. See **B-015**. Accumulation from B-014 also now re-validates archived items, so a fixed filter can withdraw a wrong item. **B-017 also shipped 2026-10-09 (`564eb31`)** — the women's leak is closed (a club item must also clear the relevance engine) and stories can be read in-app with images. See **B-016**, **B-017** |
| Classifier | **Multi-part surnames fixed 2026-10-08 (B-012)** — "Mikkel Rygaard Jensen" now matches "Rygaard" headlines. The opponent-context widening is still OPEN |
| Settings | **REBUILT 2026-10-07 (`73222f0`, deployed)** — one page, no duplicated counts. New **article audit** subpage: every fetched headline per source, marked with the pipeline's verdict ("Häcken herr" / "Ej herrlag" / drop reason), each linking to the original article. OpenRouter failures now show WHY (shared-pool diagnosis, status-code meanings) under the "N fel" pill |
| Player cards | **REBUILT 2026-10-08** — the squad is now enriched ONCE per nightly (`squadEnrichment` in `app.json`), so Trupp cards open with career, photo and narrative already present. Career is the **union** of Wikidata and the Wikipedia infobox (was: pick one, which dropped real clubs). Home-country Wikipedia is tried (Norwegian for Wembangomo). Non-Swedish narratives are machine-translated and labelled. See **E-020**. **2026-10-12: the "stale card" reports (Helander, Rygaard, Wembangomo) were RESOLVED — the nightly's requests to Wikipedia were being rate-limited for a missing User-Agent, silently degrading the stored data. Fixed and verified; squad and search now agree. See B-018** |
| Updates | **NEW 2026-10-08** — an update banner appears when a new version is waiting, plus a manual "Sök efter uppdatering" in settings. Fixes the "I don't see your change" report caused by a stale service worker. See **E-021** |
| Visitors | **NEW 2026-10-24 (`9e2e7b8`, deployed, verified in production)** — cookieless visitor counting via Umami Cloud's free tier, so the number of people opening the app over time is now knowable. Each destination is counted separately. See **E-022** for what was added and **E-023** for the two manual follow-ups (exclude our own visits; 6-month retention on the free tier) |
| Gemini | **Disabled in the nightly** (key not injected). Free tier measured: reachable ~48%, real-work probe 0/15. B-004 unvalidated |
| OpenRouter | **Measurement-only nightly, still never reaches the app.** The pinned free model (`qwen/qwen3.8-27b:free`) was **DELISTED** by OpenRouter — the 2026-10-06 nightly got HTTP 404 while the key was healthy (0/1000 used). Fixed 2026-10-06: the model is now **resolved dynamically from the live free catalog** (`dd8bedb`); a delisted pin fails BEFORE the request instead of burning it. Verified live: resolver picks `google/gemma-4-31b-it:free`, but both verification requests got **HTTP 429 from the shared upstream pool** — the structural limit, unchanged. **All 16 current free models are single-provider** (measured from the endpoints API), so there is no routing resilience anywhere in the free catalog. See **B-008**, **B-012**, **B-013** |
| Next event | **03:30 UTC** nightly — one run, now including the OpenRouter measurement, the squad enrichment, AND news accumulation |

### Fixed 2026-10-08 — the `/matcher` blank page (React error #310)

`Matches.tsx` called `useRef`/`useEffect` **after** its loading/error early
returns, so the loading render registered 3 hooks and the ready render 5 — React
error #310 ("rendered more hooks than during the previous render"). The whole
`/matcher` page rendered blank the moment data arrived, which failed **54 e2e
tests** across both engines and left CI red for four consecutive commits
(`dea4be8` → `37bff88`). The hooks now sit above the returns. A hook may never
sit behind a conditional return.

### The Gemini availability probe was STOPPED on 2026-10-04

Its schedule had a self-imposed deadline ("remove on Sunday 2026-10-05"); it was
met one day early. **Nothing was deleted** — both probe scripts, the workflow and
the repository secret all remain, and the schedule is one uncommented line. To
take a single measurement by hand:

```bash
gh workflow run gemini-overnight-availability.yml   # exactly ONE request
```

That is also the supported way to run the decisive experiment in **B-004**. If
you later go to a **paid** Gemini tier, or want another go at the free one, the
restore steps are written out at the top of
`.github/workflows/gemini-overnight-availability.yml`.

**What the 35 runs actually showed** (1 request per firing, never retried):

| Probe | Input | Result |
| --- | --- | --- |
| availability ping | 144 B | **10 / 21 succeeded (48%)** |
| chat question | 586 B | **0 / 15 succeeded (0%)** |

Gemini is **not down**. But the probe that resembles real work has never once
worked, so the experiment could not answer the question it existed to answer —
and 11 requests a day cannot answer it either.

> **One caveat that must not be forgotten.** The two probes fired at *disjoint
> hours*: chat only at 05/09/13/17/21 UTC, ping only at 03/07/11/15/19/23. So
> "chat always fails" and "those hours always fail" were **indistinguishable**.
> That was a design flaw, not a finding. The five ways the two payloads differ
> are input size, output tokens (2048 vs 1024), temperature (0.5 vs 0.1),
> `responseMimeType`/`response_format` JSON mode, and the system message. Which
> of those matters is **still untested**.

### The previous overnight checkpoint (2026-10-01 to 10-04) — now historical

### Historical: the previous overnight checkpoint

Five probes fire at **02:00, 04:00, 06:00, 08:00, 10:00 UTC**. Each run makes
**2 requests** (availability at production settings + one small chat question),
so **10 requests across the night**. No retries, nothing written.

| Pattern across the 10 samples | Conclusion |
| --- | --- |
| All 503 | Sustained outage, not a blip. Stop treating Gemini as available. |
| All 200 | The afternoon was transient. B-004 can finally be validated. |
| Mixed | A capacity window opens at night — the original hypothesis. |

**Limits to hold onto:** GitHub Actions cron can be delayed up to ~15 minutes,
and scheduled workflows are *skipped entirely* under high platform load. **An
absent run is not evidence.** Always check `gh run list --workflow=
gemini-overnight-availability.yml` for the runs that actually happened.

**The 03:30 nightly is the first live run of the Göteborgs-Posten feed**, and
the first run using the new per-source diagnostics. Its log should now contain a
block like:

```
    BK Häcken         fetched  23  kept   6  dropped  17  (no Häcken relation 17)
    Göteborgs-Posten  fetched  45  kept   0  dropped  45  (...)  <-- ZERO CONTRIBUTED
    news ingest by source: 8 sources, N fetched, M kept — 1 source(s) returned items but contributed NOTHING: ...
```

If Gemini is still 503 at 03:30, the nightly uses the **deterministic
fallback**. That is the expected state, not a new fault — and it means GP's
first exercise happens *without* the Gemini path, so we still will not learn
how it behaves when Gemini works. That question stays open either way.

Commit hashes **are** used further down this file, but only for past events —
*"fixed in `c73b820`"*, *"run `36747767583` returned 503"*. Those are permanent
anchors to a specific change or a specific run, not live values, so they do not
rot. If a hash here ever appears as a *current* value rather than a past one,
treat it as suspect and re-check with `git log`.

---

## The three things that matter right now

> **New since this list was written:** the app now SHOWS what the per-source
> diagnostics measure. Settings → Nyhetskällor lists each feed with how many
> articles it actually contributed ("3 av 20 behölls"), an info button
> explaining in plain Swedish what the source does and what breaks without it,
> and a table in the technical section showing those counts across the last
> eight nightly runs. This makes the six-zero-contribution finding below
> visible to anyone, not only to whoever reads the nightly log. See
> **B-006** for the details.

> **Also new:** the player sheet now shows a photo, a dated career timeline and
> national-team caps for any player Wikidata records them for — read from
> claims the app already fetches, at zero extra requests. The OpenRouter route
> for this was evaluated and deliberately rejected; see **"Player enrichment —
> why not the AI"** below.

**1. ~~A player who has left the club still appears in the "watch out for cards" list.~~ RESOLVED — verified in production 2026-10-01.** See **E-005**.

**2. News stories never combine sources.**
Every one of the 6 current news cards is a **single link**. When BK Häcken beat
Kalmar 5–0, five different outlets reported it, but a supporter scrolling the
news layer sees five separate cards instead of one card saying "Häcken won 5–0
— as reported by BK Häcken, SVT, Sportbladet, FotbollDirekt". The app already
supports the combined display (source labels, one written summary). The data
pipeline simply never produces it. See **B-003**.

**3. A layout problem on iPhone was reported but could not be reproduced.**
A supporter reported the player search field shifting the page sideways on an
iPhone 13. Automated testing on a desktop browser could **not** reproduce it. That
does **not** mean it is fixed — it means the only place it was ever seen has not
been checked. Only the person holding the phone can confirm. See **N-001b**.

---

## Closed since the last update (2026-10-03 → 2026-10-04)

All three were found by **testing on a real iPhone**, not by automated tests. Each
one is invisible in desktop Chromium, which is the central lesson of this round.

### E-015 · The menu was too small for a thumb, and the indicator poked out of the bar

**Status:** FIXED · **Deployed** · **Affects:** the one piece of navigation every
supporter uses

**What the phone showed.** The five destinations were hard to hit with a thumb,
and — clearest at the right-most tab, **Spelare** — the selected glass indicator
visibly stuck out past the menu's rounded border.

**Two separate causes, and neither was the gesture code.**

1. **Too small.** Each tab was about 66×58px on a 390px phone. That is above the
   44px accessibility minimum, but it is not a comfortable thumb target. The bar
   is now ~358×78px with 71px-wide tabs: the width roughly doubled in usable
   terms while the height was deliberately kept moderate, since a taller bar was
   also reported as too big.
2. **The indicator protruded.** The tab positions were computed across
   `offsetWidth`, which is the **border** box, so the last position overshot the
   usable area by twice the border width and the indicator's corners reached
   outside the bar's rounded edge. Clipping the overflow would have hidden the
   symptom and left the geometry wrong, so the positions are now measured on the
   padding box and inset from the edges by the smallest distance that still
   reads as a gap.

**Measured result, all five tabs:** the indicator protrudes by 0.00px on every
edge and sits within 0.10px of its tab's centre.

**One further correction, from the same screenshot.** The indicator's corners did
not follow the bar's curve — it read as a lozenge inside a differently-shaped
frame. It is now a **concentric band**: its corner radius equals the bar's radius
minus the inset, so both curves share a centre and the gap is identical on every
side.

### B-007 · The news list showed the same date twice

**Status:** FIXED · **Deployed**

**What supporters saw.** In the news archive a day heading was immediately
followed by the same date on its first row:

```
2 SEP.
2 sep.   Officiellt: BK Häcken lånar ut Sanders Ngabo
```

**Why it happened.** For anything older than two weeks the day heading fell back
to the same date format the row already prints, so the date appeared twice, in
two different casings. Measured over 60 days: it happened on **47 of them**.

**The fix keeps the useful part.** Recent days keep their relative heading
("I dag", "I går", "För 3 dagar sedan", "Förra veckan") because that tells a
supporter how current something is, which a bare date does not. Older days drop
the heading and the row's own date carries it — so each day now shows its date
**once**, never zero.

---

## E-018 · Data & källor rebuilt as one page, with an article audit

**Status:** DONE — deployed 2026-10-07 (`73222f0`, build `73222f0.c05b88d`) · **Affects:** the settings sheet behind the cog wheel

**What was wrong.** The settings sheet had a supporter-facing source list AND a
"Teknisk information och proveniens" disclosure that repeated the same article
counts with slightly different labels. The counts also said only HOW MANY
articles a source contributed — never WHICH, so a wrong filter verdict (B-012)
could only be found by writing probe scripts. And when OpenRouter failed, the
panel showed a bare "1 fel" with no way to tell OUR quota from the shared pool.

**What shipped.**

1. **One page.** The duplicated counts are gone; texts shortened throughout;
   freshness and squad facts merged into one "Data" section.
2. **Article audit** — the headlines behind the counts. A link ("Granska alla N
   hämtade artiklar →") opens a subpage listing EVERY article the feeds
   delivered, grouped per source, newest first. Each headline links to the
   original article and carries the pipeline's verdict as a pill:
   - **Häcken herr** (green) — survived both the prefilter and the men's filter
   - **Ej herrlag** (amber) — passed the prefilter, removed as not men's-team
   - the prefilter drop reason verbatim ("För gammal", "Reklam", "Ingen
     Häcken-koppling", …)
   A summary line states how many were considered relevant ("2 av 5 bedömdes
   som Häcken herr"), and filter buttons narrow the list to either group.
3. **Error detail.** OpenRouter failures now show WHY under the "N fel" pill:
   the error body's diagnosis ("Delad gratis-pool hos Google AI Studio är
   upptagen — inte vår kvot"), fixed meanings per status code (402 = billing,
   404 = delisted model, 5xx = routing failure), and OpenRouter's remedy hint.

**How the audit data flows.** `buildArticleAudit()` in `ingestDiagnostics.ts`
(a pure function, same file as the per-source counts for the same reason —
`run.ts` executes the pipeline at module scope) derives the verdicts from the
SAME inputs as the counts, so the two can never disagree. The result ships in
`app.json` as `freshness.articleAudit`, capped at 250 entries.

**Honest timing note.** The audit link and error details appear only after the
**2026-10-08 03:30 UTC nightly** runs with the new pipeline. Until then the
live site shows the new one-page layout WITHOUT the audit link — correct
behaviour (no audit data exists yet), verified.

**Tests:** 523 unit (was 505) — `noteErrorDetail`/`errorReasons` (5),
`describeOpenRouterError` (6), `buildArticleAudit` (7) — plus 4 new e2e in
`articleAudit.spec.ts` pinning the link, the verdicts, the filter and the
no-data notice. `sourceCounts.spec.ts` updated for the shortened count label
("N av M behölls").

---

## E-019 · One shared player card for squad AND former players

**Status:** IN PROGRESS — code complete, tests green locally, NOT yet committed/deployed · **Affects:** the Trupp and Spelare player sheets

**What was wrong.** The redesigned player card (photo top-right, facts left,
records below) shipped for the Spelare search, but Trupp still opened its own
minimal sheet with only season numbers. Two different cards for the same kind
of question.

**What was built.** `app/shared/PlayerCard.tsx` — ONE card component that both
pages use:

- **Spelare (search path)** passes a full Wikidata `candidate`, as before.
- **Trupp (squad path)** passes the player's NAME plus `squadFacts` (position
  group, season stats, kortläge) — data only the squad has, shown in the top
  area. The card resolves the Wikidata candidate from the name once per open;
  if nothing trustworthy is found, the card still renders with the squad data
  alone and the wiki layers stay absent, exactly like a former player with no
  sitelinks.
- A name match is a HINT, not an identity proof: the lookup requires a person
  AND a footballer, and the card shows the Wikidata description beside the
  title so a wrong namesake is visible at a glance. The squad block is labelled
  with the squad name, the wiki block with the Wikidata name — stats are never
  merged into the wrong person silently.

**State at documentation time.** `FormerPlayers.tsx` shrank by ~300 lines (its
sheet is now the shared card); `Squad.tsx` wires `squadFacts` through. Tests
all green locally: unit 523/523, squad e2e 20/20, former-players + a11y e2e
110/110. **Not yet committed, not deployed** — the served build `73222f0`
does NOT contain this change.

---

## E-020 · Squad cards get real data — resolved once, in the pipeline

**Status:** DONE — code complete, tests green, pending deploy · **Affects:** the Trupp player cards

**What was wrong (user, 2026-10-07).** Three separate defects, all reported by
the user against real players:

1. **"no Häcken records for Etrit Berisha"** — the card PICKED one career
   source instead of merging them. `careerIsInfobox = infobox.length >=
   wikidata.length` chose Wikidata (10 rows) over the infobox (9 rows), and
   Wikidata's Häcken stint has NO year qualifiers, so it rendered
   "????–???? BK Häcken" sorted to the bottom. The infobox had "2025– BK
   Häcken" the whole time.
2. **"Adam Lundqvist didn't get any data"** — the squad spells him
   **"Adam Lundkvist"** (k); Wikidata has **"Adam Lundqvist"** (q). The prefix
   index returns ZERO hits for the k-spelling, and the code returned
   `not-found` BEFORE the cirrus full-text fallback that *does* find him
   (verified live). An early return skipped the very rescue that exists.
3. **"Brice Wembangomo has stats on Norwegian Wikipedia"** — the app only
   tried sv/en. His nowiki infobox carries his whole career (7 clubs with
   years and apps); sv has no infobox at all.

**What was built.**

- **`app/players/careerMerge.ts`** — the career is now the **union** of
  Wikidata and the infobox, matched by a normalized club key (so "BK Häcken"
  and "Häcken", "Atalanta BC" and "Atalanta", "Albaniens herrlandslag i
  fotboll" and "Albanien" collapse to one row). Deduped by (club, years), so
  two genuine spells at one club both survive.
- **`app/players/wikipedia.ts`** — `candidateLangs()` tries sv, en, then the
  player's home-country languages from the entity's own sitelinks (capped at
  4). The identity guard still applies to every language.
- **`app/players/infobox.ts`** — reads the Norwegian/Danish `Infoboks
  lagspiller` shape (`år`/`klubb`/`kamper`/`mål`) and expands the `{{Fk|…}}`
  club templates that were previously stripped to nothing.
- **`app/players/translate.ts`** — machine translation (MyMemory, CORS-open,
  verified) of a non-Swedish narrative, LABELLED as machine output. A failed
  translation shows the original with a note, never a fabricated sentence.
- **`pipeline/src/squadEnrichment.ts`** — resolves the whole squad ONCE per
  nightly and stores it in `app.json` as `squadEnrichment`, keyed by player id.
  Bounded concurrency (2) with a 12s batch delay to respect Wikidata's ~10
  req/min limit. Per-player failure is tolerated: an unresolved player is
  absent and the app falls back to its own live search for that one.
- **`PlayerCard.tsx`** — consumes the pre-resolved enrichment, so a Trupp card
  opens with career, photo and narrative already present, no spinner. A
  "no data found" message is now shown explicitly when Wikidata has nothing
  (previously the card rendered silently).

**Verified live 2026-10-08** (real Wikidata/Wikipedia, not fixtures):

| Player | Before | After |
| --- | --- | --- |
| Etrit Berisha | Häcken missing / "????–????" | 9 clean rows, `2025– BK Häcken` at top, no duplicates |
| Brice Wembangomo | 1 stale Wikidata stint | 7 clubs from the Norwegian infobox, incl. `2025– Häcken` |
| Adam Lundkvist | "no data" | resolves to Q18196418 via cirrus, 5 dated clubs |

**Payload cost.** The stored candidate is trimmed (sitelinks reduced to the
languages the card would try) — measured 5.5 KB → 2.3 KB per player, ~62 KB
for the 27-player squad.

---

## E-021 · The app now tells you when a new version is ready

**Status:** DONE — code complete, tests green, pending deploy · **Affects:** the whole app

**What was wrong (user, 2026-10-07).** "I don't see the changed Data & källor
on GitHub Pages even if you wrote E-018 DONE." The change WAS deployed — the
served bundle contained the new strings — but the user's browser was running a
**stale service worker**. `registerType: "autoUpdate"` precaches the bundle, so
a new deploy can sit invisible until the cache is cleared. This is the exact
"I don't see your change" report the user does not want to be called about.

**What was built.**

- **`app/shared/useAppUpdate.ts`** — registers the service worker and reacts to
  a waiting update. Polls hourly and on tab-visible; a manual `checkNow()` is
  raced against an 8s timeout so a stalled network can never freeze the button.
- **`app/shared/UpdateBanner.tsx`** — a small, dismissible banner above the tab
  bar: "En ny version finns" with a one-tap **Uppdatera**. Non-blocking, so it
  never interrupts a supporter mid-read.
- **Settings → "Sök efter uppdatering"** — a manual check that reports either
  "Du har senaste versionen" or an update button.
- `main.tsx` no longer registers the SW separately (the hook owns it), so there
  is exactly one registration.

**Why a banner and not a forced reload.** A forced reload can drop a supporter
into a blank screen on a slow connection. The banner lets them choose, and it
returns on the next check because a stale app is the thing to avoid.

---

## E-022 · We can finally tell how many people use the app

**Status:** DONE — deployed and verified in production 2026-10-24 (`9e2e7b8`)
· **Affects:** nothing a supporter sees; no visual change

**What was wrong.** The public GitHub Pages URL spread on its own,
without any way to say **how many people open the app**, whether that number
is rising, or which of the five destinations they actually use. Every other
question about the app could be answered from data; this one could not be
answered at all.

**What was added — one file, 15 lines, in `<head>` of `index.html`:**

```html
<script defer src="https://cloud.umami.is/script.js"
        data-website-id="5574b261-86be-4d1f-852d-4bce3e23a141"
        data-domains="danielomazarino.github.io"></script>
```

- **Umami Cloud, Hobby plan — free**, 100k events/month, 1 website. Chosen
  because it is **cookieless and collects no personal data**, so no consent
  banner is needed and nothing changes for the supporter.
- **In `<head>` on purpose.** The installed PWA serves this same document, so a
  Home Screen launch is a real visit and is counted. Putting the tag in a React
  component would have counted only browser visits.
- **`data-domains` pins it to production.** The tag loads everywhere, but the
  tracker ignores any other hostname — `npm run dev`, `npm run preview` and the
  Playwright suite cannot inflate the real numbers. To see local traffic, add
  `localhost` to that list temporarily.
- **Each destination is counted separately.** Umami hooks `history.pushState`,
  which is what `HashRouter` uses, so `/nyheter`, `/matcher`, `/trupp` and
  `/spelare` become distinct pageviews. Verified by clicking a tab, not
  assumed from the docs.

**What was verified, precisely.**

- Build green, 738 unit tests pass, 40 e2e tests pass (offline / PWA /
  navigation), lint clean — including the assertion that no new service-worker
  scope or console error appears.
- On a hostname-mapped build of `dist/`: the dev and preview hostnames load the
  tag but send **nothing** (the `data-domains` gate works).
- On the **live public URL**, after the deploy run completed: the served
  document carries `data-build="9e2e7b8.1d34420"`, `window.umami` is defined,
  and a launch plus one tab click produced **two `POST gateway.umami.is/api/send`
  → HTTP 200**. Bytes and behaviour were checked on the served site, not
  inferred from a green Actions run.

**Not changed:** no new npm dependency, no `vite.config.ts` change, no
Workbox precache change (the tag is a cross-origin `<script>`, so offline
behaviour is identical), no UI.

---

## E-023 · Two things a human must do for E-022 — OPEN

**Status:** OPEN — both are manual, neither blocks the app · **Affects:** the
honesty of the visitor numbers

Both items below are **outside what code can do**. Until they are done the
numbers are either polluted or not durable — the app itself is unaffected.

### 1. Exclude our own visits

The people who build and test the app open it constantly. With the tracker
live, those opens are counted as supporters. Umami's documented mechanism is a
per-browser flag, set once in the console **on the deployed site**:

```js
localStorage.setItem('umami.disabled', 1);   // exclude this browser
localStorage.removeItem('umami.disabled');   // undo
```

It applies per website, and must be set again in each browser and on each
device. This is a dashboard-accuracy chore, not a defect.

### 2. Know the retention limit before relying on the trend

The free Hobby plan keeps analytics for **6 months** (Pro: 2 years; Business: 5).
So "users over time" is answerable for roughly half a year on the free tier;
after that the oldest data ages out. If the long-term trend matters, either
export periodically (**all data is exportable**), or move to self-hosting later —
Umami is open source, and the tracking tag would not need to change.

**What would make this item observable-done.** A week of data with our own
visits excluded, and a dated export of the first month stored somewhere
durable. Until then the visitor count exists, but its long-term meaning is
limited by the free retention window.

---

## B-012 · The deterministic news filter drops real men's-team articles

**Status:** PARTLY FIXED 2026-10-08 — multi-part surname matching shipped; the
opponent-context widening is still OPEN · **Affects:** how complete the news feed is

### ⚠️ IN PROGRESS 2026-10-09 — the two-gate mismatch (read this first if resuming)

**The user's requirement (2026-10-09):** *"The whole app is about sharing
relevant news about current and former players in the men's team of BK Häcken
and the current team as such, so just fix the filters and implement, test and
deploy. No maintained lists allowed, and add tag 'Former player'."*

**Root cause measured 2026-10-09.** The pipeline filters news in TWO stages that
use TWO DIFFERENT classifiers:

| Stage | Function | Knows player names? |
| --- | --- | --- |
| Gate 1 — prefilter | `prefilterNews` → `classifyRelevance` (`newsRelevance.ts`) | **Yes** — current squad |
| Gate 2 — men's gate | `menRelevantNews` → `classifyNews` (`classify.ts`) | **No** — keyword list only |

**Gate 2 undoes Gate 1.** An article Gate 1 correctly rescues by player name
gets `category: "unknown"` from the keyword classifier, and Gate 2 drops it.
Measured against the live audit (2026-10-08 run):

- "Rygaards gläds över transfern" → Gate 1 `CURRENT_HACKEN` (Mikkel Rygaard
  Jensen) → Gate 2 `unknown` → **DROPPED**
- "Harun Ibrahim: Man hoppades på något annat" → same → **DROPPED**
- "Officiellt: Zeidane Inoussa lånas ut av Swansea" → Gate 1 `UNRELATED` →
  **DROPPED** (former player: `known.formerPlayers` is never populated)

**Former players have no signal at all.** `known.formerPlayers` is declared in
`KnownPersons` but **never populated** in `run.ts` — only `currentPlayers` and
`womenPlayers` are. The hand-curated registry was retired 2026-09-26, which left
no former-player path. `classifyRelevance` can return `FORMER_PLAYER`, but
nothing downstream uses it, and `NewsCategory` has no `former` value.

**The fix (planned, no maintained lists):**
1. **Dynamic former-player source.** Derive former men's-team players from
   Wikidata (P54 "member of sports team" = BK Häcken men's QID), excluding the
   current squad — the same mechanism `app/players/wikidata.ts` already uses.
   No hand-maintained list.
2. **Unify the gates.** Gate 2 must reuse the entity-aware `classifyRelevance`
   (or accept `known`), so a name match at Gate 1 is not undone at Gate 2.
3. **Add a `former` category** to `NewsCategory`/`NewsEvent` and a
   **"Former player"** tag in `News.tsx` (which today renders only `· Dam`).
4. **Tests both directions:** current-squad article kept; former-player article
   kept and tagged; women's still excluded; ambiguous surname still excluded.
5. **Deploy** and verify the served build id.

**IMPLEMENTED 2026-10-09 (pending deploy).** All five steps are done:

- **`pipeline/src/formerPlayers.ts` (new).** `fetchFormerPlayers` runs one SPARQL
  query — every human with P54 = Q639723 (BK Häcken men's) and P106 = Q937857
  (footballer). Measured: **305 players, ~6 s, one request**. `subtractCurrentSquad`
  removes the current squad by normalized name (Wikidata says "Mikkel Rygaard",
  the squad says "Mikkel Rygaard Jensen"). Failure is non-fatal: an outage
  returns `[]` and the run simply has no former-player signal.
- **Gate 2 is now entity-aware.** `menRelevantNews(items, known?)` reuses
  `classifyRelevance`; a named current/former man is admitted regardless of
  keywords, and a former player is tagged `category: "former"`. Omitting `known`
  preserves the old behaviour exactly.
- **`classifyRelevance`** returns `FORMER_PLAYER` (not `CURRENT_HACKEN`) for a
  former player, in both the Häcken-mention and no-mention branches.
- **`NewsCategory`** gains `"former"`; `validate.ts` accepts it; `gemini.ts`
  preserves it through the synthesis path; `News.tsx` renders **"· Tidigare
  spelare"** on the card and in the sheet.
- **Tests:** `formerPlayers.test.ts` (16) + an e2e tag test. 586 unit tests pass.

**A false-positive class found and fixed during verification.** With ~294
former names, surname-only matching let unrelated news in — measured in a live
run: *"VM 94-hjälten Roger Ljung skiljer sig"* matched former player **Jesper
Ljung**; *"Britt-Marie Mattsson: Trump bjuder in Putin…"* matched **Jesper
Mattsson**; *"Silas Andersen: Jag skulle älska det"* matched **Niklas
Andersen**. Fix: `mentionsKnownPerson` now takes `surnameOnly`, and
`matchKnownMan` runs a **full-name pass across BOTH lists first**, then a
surname-only pass over the **current squad only** (27 club-verified names are
safe; 294 Wikidata names are not). A former player must be named in full — the
conservative trade-off, because showing hockey and celebrity news is worse than
missing an occasional surname-only headline.

**Session notes:** `/memories/session/former-player-news-plan.md` and
`/memories/repo/news-filtering-analysis-2026-10-09.md`.

---

**Fixed 2026-10-08 (measured, unit-tested).** The classifier took the LAST token
of a player's name as the surname. The squad lists **"Mikkel Rygaard Jensen"**,
but the press — and Wikidata, and the player himself — use **"Mikkel Rygaard"**.
So every "Rygaard …" headline matched nothing and was dropped as "no Häcken
relation" (confirmed on Fotbollstidningar/GP: *"Rygaard om Häckens väntan"*,
*"Rygaards gläds över transfern"*). The same failure hit **"Sabri Dahari Kondo"**
(Kondo), **"Bamir Fierza Sadiku"** (Sadiku) and **"Wilson Lindberg Uhrström"**
(Uhrström).

`mentionsKnownPerson` now tries **every token after the first** as a surname
candidate, with a possessive `s?` so "Rygaards" matches. Middle tokens need 5+
chars (vs 4 for the final token) so a middle *given* name cannot match — "Christ
Ivan Wawa" must not make every "Ivan" article a Häcken article. Ambiguous
surnames (common Swedish words and the most common Nordic surnames, now
including `jensen`) stay excluded. Pinned by 6 unit tests in
`newsRelevance.test.ts` (both directions).

**Still OPEN — the opponent-context widening** (the original finding below).

**What was measured.** The 2026-10-06 nightly kept **6 of 173** fetched articles
(4 events served). The club feed is currently dominated by women's-team
coverage (Champions League + Damallsvenskan), and most of those drops are
correct — this app is men's-only by design. But item-checking the live
`bkhacken.se/feed` against the classifier found at least one genuine men's
article being dropped:

> **"Inför biljettsläppet hemma mot IFK Göteborg"** — description: *"I dag
> klockan 13.00 öppnar förturen till hemmaderbyt mot IFK Göteborg."*

That is the men's Allsvenskan derby — the app's own next match. It was dropped
because the keyword classifier has no men's signal in the text: no
`allsvenskan`, no `herr`, no `matchtruppen`. "Hemmaderbyt mot IFK Göteborg" is
semantic knowledge a keyword list does not have.

**Related brittleness found in the same pass:** the keyword list has
`allsvenskan` but not the adjective form `allsvenska` ("inför den allsvenska
återstarten" survives only via a different path). Secondary feeds
(Sportbladet 39 fetched / 0 kept, Expressen 20/0, SVT 20/0, GP 43/0) reported
zero contribution — consistent with "nothing Häcken-related right now", but
**not item-checked**; the same class of miss could be hiding there.

**Why the classifier is conservative on purpose.** The strictness is what fixed
the women's-news defect (B-004's production incident). Any widening must be
asymmetric: add men's evidence, never weaken women's exclusion.

**Candidate fix (deterministic, no provider dependency):**
1. Add men's-opponent context: current Allsvenskan opponents (IFK Göteborg,
   Mjällby, Norrköping…) as men's signals — but ONLY for the men's
   competition context, since some opponents (Eskilstuna United, Vittsjö,
   Norrköping) also field Damallsvenskan teams. Needs care: "Truppen mot
   Eskilstuna United" is women's and must stay excluded.
2. Add word forms: `allsvenska`, `derbyt`, `hemmaderbyt`.
3. Item-check the four zero-contribution secondary feeds once, to bound the
   real loss.
4. Add regression tests: the IFK Göteborg ticket article must classify as
   men's; the Eskilstuna trupp article must stay women's.

**Acceptance:** the derby-preview class of article survives the filter; zero
women's articles regress into the feed; both pinned by unit tests.

**The deeper alternative** is the semantic layer (B-004/B-008) — which is
exactly what keeps 429ing. Until a provider works, the deterministic fix above
is the only path.

---

## B-031 · Search submitted a stale value — FIXED

**Status:** FIXED 2026-10-23. Lint, typecheck and 738/738 unit tests green.
**Not yet deployed.** Found while diagnosing CI, not from a user report.

### What a supporter saw

Type a name and press Enter quickly — especially on a slow phone — and the
search box **empties itself** and nothing happens. The text they just typed is
gone. Pressing Enter again does nothing, because the box is now empty.

### Root cause

`app/pages/FormerPlayers.tsx` submitted the value from the last **committed**
React render:

```tsx
onSubmit={(e) => { e.preventDefault(); submit(draft); }}
```

`draft` is state. If the keystroke that filled the field and the Enter that
submitted it land in the same tick — or React simply has not committed yet —
`draft` is still the *previous* value. On the first search that is `""`, so
`submit("")` ran, which calls `setDraft("")` (wiping the field) and
`runSearch("")`, which sets the page to `idle`.

### Evidence

A Playwright failure snapshot showed exactly this end state: the search box
empty, the page idle, and the two idle hints rendered. Reproduced at **1 in 8
runs** of the session-cache e2e test. After the fix, **12/12**.

### Fix

Read the value from the DOM, which is always current:

```tsx
submit(inputRef.current?.value ?? draft);
```

### Why this matters beyond the test

The test was the messenger. A real user typing on a phone with a slow main
thread hits the same window. This is a user-facing defect that happened to be
detected by an automated test.

---

## B-032 · CI red for 8 runs on two rotting e2e fixtures — FIXED

**Status:** FIXED 2026-10-23. Lint, typecheck, 738/738 unit, and the two
affected specs green (99 passed). **Not yet deployed.**

CI had been red for **8 consecutive runs**. The failures had nothing to do with
the code under test: both were assertions pinned to data the nightly
regenerates.

### (1) `brief.spec.ts` — a hard-coded match

The test asserted `Kalmar FF` / `0–5` against the real committed `app.json`.
That was true for one specific match. The current last result is
`Malmö FF` / `0–1`, so the test failed for a reason unrelated to the convention
it exists to guard.

The invariant is the **order** (home on the left, score in home–away order),
not the fixture. The expectation now derives from the same committed data the
app renders, so it cannot rot.

**Mutation-tested:** deliberately reversing `matchTeams()` to render
Häcken-first makes the rewritten test fail, as it must. A test that cannot fail
is not a guard.

The same class of defect was fixed in the goalscorer assertion, which
hard-coded `"Lindgren"` (the current scorer is Svanbäck).

### (2) `news.spec.ts` — a real layout defect, not a tight threshold

The test capped card height at 220px. CI measured **222.1px**. This was not a
font-metric quirk: the first card in CI's data was a `former`-category card,
and `.ncard-meta` had **151px** of content box while
`"21 okt. · Tidigare spelare"` measures **159px** in Chromium. The label wrapped
to two lines, adding exactly 14px.

So card height depended on **which category happened to sort first** — a real
defect a supporter would see as an uneven grid.

Fix: the grid card uses the standard Swedish abbreviation `F.d. spelare`
(127px), and `.ncard-meta` is `nowrap` with ellipsis so a future label can never
reflow the grid. The list row and the story sheet keep the full wording.

**Verified:** every card is **208.1px** in both Chromium and WebKit, for
`men`, `women` and `former` categories, at 359/390/430px viewports.

---

## B-033 · WebKit `former-players.spec.ts` is load-dependent flaky — RESOLVED

**Status:** **RESOLVED 2026-11-28.** Verified on CI, not only locally.

| Where | Result |
| --- | --- |
| CI run `46199801854` (`79e7267`) | **452 passed, 12 skipped, 0 failed, 0 flaky** |
| Local full suite, both engines | 454 passed, 10 skipped, 0 failed |
| Unit tests | 741 passed |
| Deploy | success; served `data-build="79e7267.40985c0"` |

The two runs reconcile exactly: 452 + 12 = 464 and 454 + 10 = 464, the collected
total. The difference is **two extra conditional skips on CI, not failures** —
`test.skip(true, …)` guards for data that happens to be absent, so no test is
unaccounted for.

**App code unchanged.** Both defects were in the tests, not the product. Nothing
in `app/`, `pipeline/`, `public/` or config was touched for this.

It took three passes to get here, and the first two were wrong in an instructive
way, so the order is preserved below rather than rewritten.

**Original symptom.** Pre-existing; not caused by B-031 or B-032. A *different*
subset of this spec failed on each full-spec run. Observed across runs: lines
359, 367, 396, 428, 474, 517, 524, 552, 625, 644, 655, 686, 708, 717, 735. Every
one of them passed **10/10 in isolation**. CI reported them as **flaky**, not
failed, because `retries: 1` absorbed them.

### Root cause — `search()` waited for an absent element

The shared helper waited for the end of the pending state only:

```ts
await page.locator(PENDING).first().waitFor({ state: "hidden", timeout: 15_000 });
```

Playwright's `state: "hidden"` is satisfied by an element that is **not in the
DOM yet**. The helper therefore returned before the search had started, and each
caller then raced the app for its own remaining budget. This is a fifth variant
of the same mistake the helper's own doc comment already documented four times
("enumerating what the answer might be instead of asking whether the question is
still in flight"). The comment described waiting for the pending state to
*begin* and then *end*; the code only did the second half.

**Evidence** (instrumented full WebKit run, all 41 searches):

```
[SEARCH] q=Jeremejeff     attachedAtStart=0  helperMs=137  rows=1
[SEARCH] q=Mats Hedén     attachedAtStart=0  helperMs=23   rows=1
[SEARCH] q=Martin Ericsson attachedAtStart=0 helperMs=71   rows=0
```

`attachedAtStart=0` on **every** call, `helperMs` as low as **16 ms**. That is
the signature of a wait that proved nothing. It was load-dependent because on a
loaded runner the app's state commit landed later than the caller's assertion
budget, not because the assertions were wrong.

### Fix

`search()` now awaits entry into the pending state explicitly, tolerating the
two paths that legitimately never go pending (a cache hit, and a query under
`MIN_QUERY`), then waits for it to detach.

**Measured on the same full WebKit spec, single worker:** 9 failures → 2.

### Also fixed — the header test, a separate cause

`header.spec.ts` "content scrolls under the floating controls" used a blind
`waitForTimeout(300)` after setting `scrollTop`. WebKit had sometimes not
repainted the wordmark's `visibility: hidden`, so hit-testing still returned it
and the header was reported as covering the point. Replaced the sleep with the
app's own signal, `await expect(brand).toHaveCSS("visibility", "hidden")` —
deterministic, and it asserts more rather than less. **8/8 consecutive passes**
after the change.

### The third pass — what actually fixed it

The first two passes addressed real defects but CI did not improve (1 failed /
5 flaky before and after). That is recorded here because it is the honest state
of those attempts: **a plausible cause and a fixed cause are different things.**
What finally worked came from instrumenting the app against the **full** spec —
the only context in which it reproduces — not from isolated probes.

#### former-players: the input was being clobbered

`FormerPlayers` is a controlled input. The shell is still booting when a test
types: `loadAppData()` resolves and re-commits `<input value="">`, which React
writes over the DOM value a native `fill` had just set. Breadcrumb from a
failing full-spec run:

```
effect arm draft=""          <- a commit carrying the stale state
setDraft("") from onSubmit   <- submit read "" from the DOM
runSearch("")                <- no request; page returns to idle
```

No `onChange` at all, so React never saw the fill. That is the exact signature
an earlier probe caught 2/12 times: empty box, `idle-hint`, no network. The
helper now verifies the fill stuck and re-fills if it did not. **No amount of
waiting for a signal could have fixed this** — passes 1 and 2 both tried that.

Also: the pending marker is not a usable dispatch signal here. The stubbed
`fetch` answers before React paints `searching`, so entering the pending state
was `false` on every call measured. `idle-hint` is used instead — it is the
app's own "nothing has been asked" state.

Spec runtime fell from 5.9m to 1.6m, because the helper no longer waits out a
5s bound for a state that never appears.

#### matches: a null dereference, not a spacing regression

`next-match` renders from the data payload, so it does not exist until
`loadAppData()` resolves — but `-page` is attached before that, because it is
the page shell, not the banner. The test read the rect immediately:

```
TypeError: null is not an object (evaluating
  'document.querySelector('[data-testid="next-match"]')...')
```

The measured gap is identical on both pages (**24px**), so the assertion was
never wrong — only premature. It now waits for what it measures.

### Residual — measured on CI during the second pass, since superseded

This is stated plainly because the local numbers were better and CI is what
gates the repo.

| Run | Failed | Flaky | Passed |
| --- | --- | --- | --- |
| `1fb7449` (before the fix) | 1 | 5 | 447 |
| `eb73ce0` (after the fix) | 1 | 5 | 444 |

**The aggregate outcome did not change.** The fix removed one proven defect —
that `search()` waited for an element that was not present — and the local
full-WebKit failure count fell from 9 to 2. But the same *family* of failures
appears in CI before and after, so the flake is **reduced in cause, not
eliminated in effect.** `retries: 1` still absorbs it.

### What the residual was (evidence that produced the final fix)

A 12-iteration probe alternating an exact miss (`"Zzzz nonexistent"`) and a hit
(`"Martin Ericsson"`) on WebKit, polling the DOM every 100 ms, caught the
failure signature directly **2 times out of 12**:

```
I0  q="Zzzz nonexistent"  final={"input":"","idle":true,...,"rows":0}  calls=[]
I7  q="Martin Ericsson"   final={"input":"","idle":true,...,"rows":0}  calls=[]
```

Read it precisely: the search box is **empty**, the page is back at
`idle-hint`, and **no network request was ever issued**. That is not a slow
search and not a missing assertion — the app ended up in a state where the user
had typed nothing.

Two follow-up probes narrowed the shape of the problem:

- **Not a remount.** Stamping the live `.searchbar` and `#player-search` nodes
  and checking the stamp 1.2 s after typing: `stampOk=true`, `formStampOk=true`,
  one `.layer`, in **12/12** navigations.
- **Rare outside the suite.** A further 30 attempts (15 `reload()`, 15
  `goto()`) with `input`/`submit` logging did not reproduce it once, so it needs
  the full-spec context — several preceding tests, cache writes, persisted
  favourites — to appear.

`setDraft("")` exists in exactly two places: the clear-search button, and a
`submit("")` path guarded by `?` on `inputRef.current`. Neither is reachable by
the click, so the reset is not yet explained. **Not root-caused.**

**Next step, concrete:** instrument `setDraft` and `runSearch` with a
`console.trace`-style breadcrumb, then run the *full* spec (not an isolated
probe) and read the breadcrumb from the failing test's page. The isolated probe
is the wrong instrument — it does not reproduce.

### Why this mattered beyond the flake

`retries: 1` was absorbing these as "flaky", which meant a *real* regression in
the search path would also have been swallowed. That is the actual cost of
leaving this open, and it is now largely removed: the suite is green without
relying on a retry to mask it.

**What is still masked, honestly:** `retries: 1` remains set in CI. It is worth
keeping for genuine infrastructure noise, but it can still hide a rarely-firing
regression. Removing it was not part of this fix and was not attempted.

**No product behaviour changed.** The commits for this work touch only
`.github/skills/fix-nightly-deploy-gap/SKILL.md`, `docs/ENHANCEMENTS.md`,
`e2e/former-players.spec.ts`, `e2e/matches.spec.ts` and `e2e/header.spec.ts`.
No `app/`, `pipeline/`, `public/` or config code. Verified in production:
`data-build="79e7267.40985c0"`.

**Not verified on a real device.** These are test-harness fixes; no device
behaviour was under test, so none was claimed.

---

## B-029 · Wikidata identity gate for homonym false positives — OPEN, not started

**Status:** OPEN. **Zero lines of code written.** The full handoff — ground
truth, the proof that no text rule works, the measured solution and a 7-step
plan — is in `continuation.md` at the repo root.

This section exists because the session that produced that handoff **died with
`session.error`** ("400 The requested model is not supported") before it could
persist anything. Its findings lived only in session checkpoints. They are
recorded here so they cannot be lost again.

### The false positive

Expressen, "Kalmar bröt den tunga sviten – slog Degerfors". The summary quotes
"Sebastian Ohlsson i TV4 Play". It was classified `FORMER_PLAYER` / category
`former` — i.e. published as Häcken news.

### Ground truth — two footballers, one Swedish label

| | **Ours** | **The twin** |
| --- | --- | --- |
| QID | `Q17461659` | `Q16633334` |
| Born | 1992-12-31 | 1993-05-26 |
| BK Häcken | **2014–2015** | none |
| Clubs | — | Örgryte, IFK Göteborg, St. Pauli, Degerfors |
| Position | mittfältare (`Q193592`) | anfallare / försvarare |
| Shirt | #7 | #16 |
| Fogis | 370608 | 367391 |
| Transfermarkt | 205436 | 217357 |
| Height / weight | 186cm / 73kg | 184cm / 76kg |
| Youth | Hova IF | Qviding FIF |

**The original premise was inverted.** The 1992 player is the *former Häcken*
player; the 1993 player has no Häcken background at all.

Forza Football lineups for Degerfors 1–2 Kalmar (2026-10-19, match
`1219499965`): **#16 (b. 1993) started**; #7 (b. 1992) was an unused
substitute. So the quoted player is the twin.

### Why no text rule can fix this

Both players share the identical Swedish label. Nothing in the article text
distinguishes them — the name is the same string. Any rule that keys on the
name alone will be wrong for one of them.

### The measured solution

A computed **"shadow set"**: one SPARQL `SELECT DISTINCT` self-join on
`rdfs:label`, restricted to `P106 = Q937857` (footballer) on the twin side.
When a known person's label has a footballer namesake, the name alone is no
longer sufficient evidence.

Measured cost:

| Variant | Genuine articles lost |
| --- | --- |
| Footballer-twin only | **0** |
| All-human twins | **5** (all Julius Lindberg) |

**The gate must therefore be restricted to footballer twins.** The all-human
variant is not acceptable.

### Non-negotiable constraints

- **Failure must be non-fatal.** An empty shadow set means no gate, i.e. the
  old behaviour. A Wikidata outage must never silently drop the news feed.
- **The gate belongs in PASS 1** of `mentionsKnownPerson`
  (`pipeline/src/newsRelevance.ts`), which is where the Ohlsson false positive
  originates.
- **`SELECT DISTINCT` only.** The `GROUP_CONCAT` variant times out.
- **`VALUES ?label { … }` binds only `?label`** — `?label` must be selected
  explicitly.

### Ordering constraint

B-029 must land **before** B-030. Today the false positive is invisible because
it is in `news` but not in `newsEvents`. Fixing the display gap first would make
it visible.

---

## B-030 · The display gap — accumulated news that no event shows — OPEN

**Status:** OPEN. Measured, not fixed.

### What a supporter sees

Nothing — which is the problem. Articles the pipeline fetched, classified and
kept are silently absent from the app.

### Measured on the served artifact, 2026-10-23

```
news: 41   newsEvents: 31   articles in news but in no event: 10
events with more than one source: 0
```

The 10 invisible articles include real Häcken stories: "Mikkel Rygaard lämnar
Häcken", "Häcken körde över Örgryte i derbyt – Lindberg hjälte", "Julius
Lindberg tvåmålsskytt när Häcken vann".

### Root cause — two independent defects

**(a) Events are rebuilt from this run only.** `run.ts` builds `newsEvents` from
`menRelevantNews(candidates.filter(...))` — *this run's* candidates — and then
accumulates `news` across runs separately. The app renders `newsEvents`
(`News.tsx`, `Brief.tsx`), never `news`. So anything that entered `news` on an
earlier run and is not in today's candidate set is invisible.

**(b) `dedupeKey` is dead code.** `pipeline/src/rss.ts` sets `dedupeKey: link`
on every item, so `pipeline/src/dedupe.ts`'s `item.dedupeKey ?? key` never
fires. Every article keeps its own URL as its event key, so `buildNewsEvents`
can never group two articles into one event. That is why **0 events have more
than one source** — the multi-source UI exists but the pipeline cannot produce
the data for it.

### Fix shape

- **(b) is one line** — remove the `dedupeKey: link` assignment in `rss.ts`.
  Restores same-run grouping. Needs tests, because it changes grouping
  behaviour.
- **(a) is moderate** — rebuild events from the accumulated `news` array rather
  than from this run's candidates. `buildNewsEvents` is reusable as-is and needs
  no new grouping rule. **Caveat:** `run.ts` deletes `bodyText` from accumulated
  news after events are built, so archived items have no body text. Any fix that
  needs to read text from an archived item must either persist bodies
  (+2.3KB gzip measured) or merge the previous run's events in.

### Explicitly out of scope

True **cross-run story merging** (deciding that today's article and last week's
article are the same story) is **unsolved**. The best prototype scored
TP=16 / FN=6 / **FP=25**. No lexical rule separates "same story" from "related
story". Do not attempt it as part of this fix.

---

## B-028 · Surname false positives — structural fix, no more per-case patches — FIXED

**Status:** FIXED 2026-10-20. Unit 738/738, typecheck and lint green. ·
**Source:** user requirement — *"several times surnames of actual squad players
have caused false positives, and I have multiple times said we should have a
robust solution so we don't have to develop code for this problem each time a
new problem occurs … investigate for a robust solution once for all based on
the full name of players so last name false positives are avoided"*

### The problem with what we had

B-021 through B-027 were all the same defect wearing different clothes: a
squad player's **surname** is also an ordinary Swedish word, or a common
surname, or a name belonging to someone else. Each fix added a guard tuned to
the case in front of us:

| Incident | Guard added |
|---|---|
| "7-3-seger" (score compound) | digit-dash-dash pattern |
| "3–1-seger" (EN DASH) | widened the dash class |
| "Marcus Samuelsson" (chef) | different-person pair regex |
| "Kennet Anderssons son" (possessive) | `s?` in the pair regex |

Every one of those is a heuristic that recognises a *competing* name. It only
fires when the competing name appears in the exact shape the guard expects. A
new squad player with a common surname, or a new way of writing the competing
name, defeats it again. That is why the same class kept returning.

### The structural rule

A surname is **not evidence on its own**. It counts only when the article also
names the person's **given name** next to it — "David Andersson", "Mikkel
Rygaard". A different person who merely shares the surname can never satisfy
that, because they have a different given name. The whole class is excluded by
construction, with no list of surnames, first names or exceptions.

Two supporting rules make it work in real Swedish prose:

1. **Capitalization decides whether a preceding token is a name.** `norm()`
   lowercases everything, which destroys the only reliable distinction between
   the surname "Seger" and the noun "seger" (a win). Swedish writes
   `<verb> <surname>` constantly — "då hyllas Rygaard" ("then Rygaard is
   praised") — and in lowercased text a verb is indistinguishable from a first
   name. A first name is always capitalized in Swedish prose; a verb in that
   position never is. Measured across all 54 snapshots: every genuine surname
   occurrence is capitalized, every noun collision is lowercase.
2. **The slug is checked without the capitalization rule.** Publishers
   lowercase slugs, so they carry no case information — but a slug naming a
   different person (`…/kennet-anderssons-son-liam-…`) is the publisher's own
   statement of who the article is about and must still conflict.

Capitalization is used in **two** places, and both are needed:

- **The surname itself must be capitalized.** "utan seger" ("without a win") is
  a noun; "David Seger" is a person. This was found in the served feed on
  2026-10-20, *after* the first version of this fix shipped: four articles
  ("Femte raka utan seger för United", "Fortsatt utan seger", "Åtta raka utan
  seger i allsvenskan", "Vi firade honom efteråt") were published as Häcken
  news on the strength of the noun alone. The slug is exempt, because
  publishers lowercase it.
- **A preceding token must be capitalized to count as a first name** — see
  above.

Capitalization is never used to decide whether a *capitalized* surname is a
person: "Seger i Alexander Ovetjkins sista hemmapremiär" is capitalized and is
still a hockey false positive, caught by the non-football sport veto.

### Measured cost — zero

Replayed against all 54 committed `app.json` snapshots (86 unique headlines):

| | before | after |
|---|---|---|
| CURRENT_HACKEN | 54 | **54** |
| UNRELATED | 21 | **23** |
| FORMER_PLAYER | 4 | **4** |
| UNKNOWN | 3 | **3** |
| GENERAL_ALLSVENSKAN | 4 | **6** |

No genuine article lost. The two false positives the old guard still let
through — Smilla Sundell/UFC and the Ovetjkin hockey item — are now rejected,
and so are the four noun-"seger" articles that the first version of this fix
still published (they move to UNRELATED / GENERAL_ALLSVENSKAN).

A stricter variant (require the full name, no surname fallback) was measured
and **rejected**: it dropped 10 genuine articles, 7 of which are found only
through the URL slug ("Öppnar för flytt inom Allsvenskan" names Rygaard in the
slug alone). The slug is load-bearing and must stay.

### Regression net

`newsRelevance.test.ts` now carries a single table of every surname false
positive this project has shipped or nearly shipped — Samuelsson, Lundkvist,
Lindgren, Andersson/Kennet, Seger, Ljung, Mattsson, Andersen, Sundell,
Ovetjkin, Kulusevski — alongside the true positives that must survive (bare
surname headlines, possessives, lowercase verbs, middle surnames, club-noun
possessives). It is a net, not a rule: a new squad player with a common surname
needs no new entry.

---

## B-027 · Örgryte article published as Häcken news (possessive surname collision) — FIXED

**Status:** FIXED 2026-10-20. Unit 710/710, typecheck and lint green. ·
**Source:** user report — "check if attached article is a false positive"

### Verdict: yes, a false positive

The article is **"Sonens succé framför ikonen"** (Sportbladet, 18 Oct):

> GÖTEBORG. Allsvensk startdebut. Då gjorde **Liam Andersson** 1–0 till
> **Örgryte** – framför ögonen på pappa **Kennet Andersson**.

It is Örgryte's Liam Andersson (23) scoring in a derby against Gais, watched by
his father Kennet — the former Sweden striker. **Neither has any BK Häcken
connection.** Verified against Wikidata: Kennet Andersson's P54 lists Lazio,
IFK Göteborg, Lille, Mechelen, Norrköping, Caen, Bari, Gårda BK, Fenerbahçe,
IFK Eskilstuna, Bologna and the Sweden national team — **no Häcken**. Liam
Andersson has no Wikidata football entity at all.

The only "Häcken" in the page is the site's **Allsvenskan league table**
sidebar ("4 BK Häcken 24 11 9 4 43 - 30 42").

### Root cause

The article matched squad player **David Andersson** on the bare surname. The
different-person guard should have rejected it — the text names a different
Andersson — but the two regexes disagreed:

| Regex | Allows possessive `s`? |
| --- | --- |
| Surname match: `` \b${surname}s?\b `` | **yes** |
| Guard pair: `` \b([a-z…]+) ${surname}\b `` | **no** |

So `kennet anderssons` matched the surname regex, but the guard's pair regex
found **no** `<first> <surname>` pair — it required `andersson` immediately
after the first token, and the text has `anderssons`. The guard saw nothing to
conflict with, and the article was admitted.

Measured directly: with the URL → `CURRENT_HACKEN / David Andersson`; without
the URL → `UNRELATED`. The slug (`kennet anderssons son liam malskytt for
orgryte`) is what carried the possessive.

### Fix

The guard's pair regex now accepts the same optional possessive `s`:

```ts
const pairRe = new RegExp(`\\b([a-zåäöéü0-9]+) ${surname}s?\\b`, "g");
```

A possessive different person is now evidence of a different person, exactly
like the plain form. Verified both directions:

| Case | Result |
| --- | --- |
| Kennet Anderssons son (real FP) | `UNRELATED` ✅ |
| Bare surname headline ("Andersson stark i försvaret") | `CURRENT_HACKEN` ✅ |
| Full name ("David Andersson förlänger") | `CURRENT_HACKEN` ✅ |
| "Häckens Rygaard" (club possessive) | `CURRENT_HACKEN` ✅ |
| "Rygaards gläds över transfern" (own possessive) | `CURRENT_HACKEN` ✅ |
| "Marcus Samuelsson" (name ending in s) | `UNRELATED` ✅ |

Two regression tests added, including the verbatim served article.

---

## B-026 · Stale navigation handover archived — DONE

**Status:** DONE 2026-10-20. · **Source:** user question — "what is in the
liquid-glass-navigation-handover.md that is not in the code"

`liquid-glass-navigation-handover.md` sat untracked in the repo root. It is a
technical review package describing the working tree as it stood on
**2026-10-04 23:24**, and it had drifted from the shipped code in three ways:

1. **It described uncommitted work that is now committed.** Its `git status`
   listed 8 modified + 4 untracked files; all are now committed and clean. Its
   warning *"checking out `1eefb71` will not reproduce this code"* is obsolete.
2. **Its quoted code is the pre-fix state.** 589 lines vs 616 today, and it
   contains neither fix from `c109164`: no `a.inset`/`pillInset` (the
   pill-overshoot fix) and no 24-unit icon (the blurry-icon fix).
3. **Its CSS values are from an older design.** `--fabnav-h` 58px → 78px,
   `--fabnav-w` 260px → 480px, `--fabnav-top` removed entirely. It also
   contains an unfilled placeholder: *"NaN of 2466 lines extracted"*.

**Action:** moved to `docs/archive/liquid-glass-navigation-handover-2026-10-04.md`
with a staleness banner at the top listing exactly what changed, so a reviewer
cannot mistake it for current code. The banner also records the findings that
**are** still accurate (verified against current code): `isSwipeCommit` and its
constants are exported but never called by the component; `.fabnav[data-lifted]`
is dead CSS; no `prefers-reduced-transparency` handling exists; `d.dx` is
written and never read.

The archive is a frozen record — do not edit the body, only the banner if the
drift list needs extending.

---

## B-025 · Article body shown twice, second copy cut off mid-sentence — FIXED

**Status:** FIXED 2026-10-20. Unit 708/708, typecheck and lint green. · **Source:**
user report with a screenshot of the Rygaard article sheet

### What the supporter saw

Opening a news article showed the full story, then the **same story again**,
ending abruptly mid-sentence ("– Det är fantastiskt att få den uppbackningen
från f"). The second copy was cut at exactly 2000 characters — the
`MAX_BODY_CHARS` cap.

### Root cause (measured on the live page)

fotbolltransfers renders the article body **twice in the same document**, once
per responsive breakpoint:

| Copy | Ancestor chain |
| --- | --- |
| 1st | `fresnel-container fresnel-greaterThanOrEqual-md` → `mx-4` → `container` → … |
| 2nd | `fresnel-container fresnel-lessThan-md` → `mx-4` → `container` → `mt-5` |

Both copies are in the DOM; CSS hides one. `extractContainer` collected **every**
`div.article-text` match and joined them, so the body became
`copy1 + "\n\n" + copy2`, and the 2000-char cap then sliced the second copy
mid-sentence. Reproduced locally: 25 paragraphs, where 0–12 and 13–24 were
identical.

### Fix

`dropRepeatedCopy` in `articleText.ts`: if the paragraph list is an exact
repetition of an earlier run, keep the first run. Two properties make it safe:

- It compares **paragraph runs**, not characters, so a story that legitimately
  repeats a sentence is untouched.
- The second copy may be **shorter** than the first (the cap truncates it), so
  the remainder only has to be a *prefix* of the first run.

It runs inside `extractContainer` (after boilerplate removal — a house-promo
line appears in only one copy and would otherwise make them look different), so
the invariant holds for the exported raw extractors too, not just
`extractArticleBody`.

**Verified on the live pages:** fotbolltransfers 25 → 12 paragraphs, one copy,
ends on the real last line. bkhacken.se still yields its lead + body pair
(2 paragraphs, 2148 chars) — those two containers are *different* text, not
duplicates, and are correctly preserved.

---

## B-024 · Two news defects found by verifying the served feed (raw HTML entities + en-dash score collision) — FIXED, NOT YET DEPLOYED

**Status:** FIXED 2026-10-20, **not deployed** — both fixes are in the generation
path, so they reach production only after the next nightly run. Unit 705/705,
typecheck and lint green locally. · **Source:** user request — "open the
production site and check if the latest news are correctly shown"

### What was verified first (the deployment chain was healthy)

| Check | Result |
| --- | --- |
| Served `data/app.json` sha256 | `494c41b6…` — **identical** to `origin/main` |
| `freshness.generatedAt` | `2026-10-20T03:49:09Z` (today's nightly) |
| Deploy pinning | public build `03dc392.a519739` = data commit `03dc392` |
| Workflow lineage | Data update `03dc392` → Deploy `03dc392`, both success |

So this was **not** a stale-deployment incident. The data was fresh and
correctly published; the defects were in the content the pipeline produced.

### 1. Raw HTML entities rendered to the supporter

The news list showed, literally:

> `Det blev Månadens Mål i september: &#8221;En delikat chipp&#8221;`

`stripHtml` in `rss.ts` stripped only NAMED entities (`&[a-z]+;`) and replaced
them with a **space**, so numeric entities passed through untouched — and any
named entity it did recognise was silently deleted rather than decoded.

Fix: `decodeEntities` in `articleText.ts` is now exported and used by the RSS
path. It decodes numeric (decimal and hex) and a closed set of named entities,
and **leaves an unknown entity verbatim** instead of eating it. Decoding runs
after tag stripping, so a decoded `<` cannot be mistaken for markup.

### 2. A Premier League article published as Häcken news (B-022 regression)

The top item in the feed was:

> `Dejan Kulusevski tillbaka i spel – efter 526 dagar` (Tottenham)

It matched squad player **David Seger** through the Swedish word *seger*
("win") in `Tottenhams 3–1-seger`. The score-compound guard added in B-022
matched only an **ASCII hyphen**:

```ts
new RegExp(`\\b\\d+-\\d+-${surname}s?\\b`)   // misses U+2013 en dash
```

Measured directly: `3-1-seger` → `UNRELATED`, `3–1-seger` → `CURRENT_HACKEN /
David Seger`. Swedish feeds typeset scores with an en dash, so the guard was
inert on exactly the feeds it was written for.

Fix: the separator is now a dash class (ASCII hyphen, non-breaking hyphen,
figure dash, en dash, em dash, horizontal bar, minus sign), and the two
separators need not be the same character. Verified against the served data:
the Kulusevski article is now `UNRELATED`, and the genuine Häcken article
(`BK Häcken tog en 3–0-seger mot Örgryte IS`) still classifies
`CURRENT_HACKEN`.

### 3. Investigated, NOT changed — former-player relevance

`Kalmar bröt den tunga sviten – slog Degerfors` is tagged `former` because it
quotes **Sebastian Ohlsson**, who genuinely has BK Häcken in his Wikidata P54.
The match is factually correct; the question is whether a quoted bystander in
another club's match report is Häcken news.

**Deliberately left unchanged.** The evidence base is too thin to tune on:
across **54 data snapshots (85 unique headlines)** there are only **3**
former-player items. A candidate rule (drop only when the name is absent from
title/lead/slug **and** immediately preceded by a quote attribution) scored 7/7
on the cases that could be assembled, but that is one real false positive —
not a measured fix. Recorded here so the next person does not re-derive it.

**Open question for a future round:** Wikidata P54 means "member of sports
team" and does not distinguish a 200-appearance Häcken career from a brief
stint. Tightening the matcher cannot fix that; it would need appearance count
or contract dates.

---

## B-023 · Player search padded the list with non-footballers ("Norling" → 6 wrong people) — RESOLVED

**Status:** RESOLVED 2026-10-14. Deployed `11589e1`, byte-verified (public build `11589e1.4843d16`), CI green first run. · **Source:** user report — "when searching on Norling i wanted to find Rikard Norling, but seem to have 6 hits on already dead persons who likely have never played fotball"

### What actually happened

The ranking was never wrong: Rikard Norling (Q331151, occupation
fotbollsspelare + fotbollstränare) was returned **first**. The defect was the
PADDING: the search rule since the Doumbia fix was "footballers lead, and
non-footballers fill the remaining slots when there is room". For a surname
with exactly one footballer and many other bearers, "room" meant 7 of 8 slots
went to people who never played football.

Measured live on Wikidata 2026-10-14 — the index for "norling" holds exactly
ONE footballer (Rikard); the cirrus fallback (`norling*
haswbstatement:P106=Q937857`) and the surname backlink graph (53 bearers of
Q27877648) both confirm no second Norling footballer exists. The other hits
were Bengt/Herman/Anton/Nils Norling (politicians, several deceased), Bie
Norling (sculptor) and Gunilla Norling (actress) — the header read
"7 träffar · 1 andra ignorerades", which reads as six wrong people.

### The rule change

In `searchPlayersOnline` (app/players/wikidata.ts):

- **When at least one footballer was found, the result list is footballers
  ONLY.** This is a football app; a supporter searching a name wants players,
  not every Wikidata bearer of the surname.
- **When zero footballers were found, non-footballers still stand** — better
  than an empty page, and the cirrus fallback may still rescue a player on
  that path.
- The same rule is applied to the surname-backlinks merge path (it appends
  index people behind the surname results; those are now footballers-only
  when any surname footballer exists).

"Norling" now returns exactly one card: Rikard Norling. 2 new tests (the
Norling case with the real QIDs and occupations; the zero-footballers
fallback). 698 unit tests green, former-players e2e 41 green.

## B-022 · SVT sport false positives ("seger" noun collision) + starred squad players showed "HÄCKEN EJ BEKRÄFTAT" — RESOLVED

**Status:** RESOLVED 2026-10-14. Deployed `6ec1f38` + follow-up `911e54d`, byte-verified (served sha256 `f55b8d0d…` == committed; public build `911e54d.52e9b00`). CI green after one rerun (the known webkit former-players flake — different tests each run, 423 passed). · **Sources:** user report, two bugs in one round

### 1. Two SVT articles in the men's feed: NHL ice hockey and a UFC fighter

| Article | Why it passed |
| --- | --- |
| SVT: "Tkachuk-brödernas succé – låg bakom historiskt hattrick" (NHL) | summary "Floridas **7-3-seger** mot Columbus" — the hyphenated score compound satisfies `\b`, and the different-person guard found no letter-token pair before "seger" (a hyphen is not in `[a-zåäöéü0-9]+`) |
| SVT: "Smilla Sundell klar för UFC efter seger" (MMA) | "**efter seger**" — "efter" is a FUNCTION_WORD, so the guard exempted the pair (correctly, for "till Rygaard"-type true positives) |

Both matched squad player **David Seger** — "seger" is also the Swedish word
for *win*, so any article about a win collides with his bare surname. Two
structural fixes in `newsRelevance.ts`, no blocklists:

1. **Non-football sport veto** (`isNonFootballSport`): a secondary-source
   article positively about another sport — URL path `/sport/ishockey/`,
   `/sport/mma/` (SVT files every article under its sport) or text
   NHL/UFC/MMA/… — is UNRELATED before any person matching. The official club
   feed is exempt (it is authoritative and never files another sport).
2. **Score-compound guard**: a surname directly preceded by a digit-hyphen
   score ("7-3-seger") is a result line, never a person.

Both real articles added verbatim as regression tests. True positives verified
still working: bare "Seger" headline in a football context, full name,
Rygaard/Sadiku surname forms, "Häckens seger" possessive.

### 2. Two starred squad players showed "HÄCKEN EJ BEKRÄFTAT"

The user's starred list showed Brice Wembangomo and Adrian Svanbäck — both
CURRENT squad players — with the unverified badge. Root cause **measured live
on Wikidata 2026-10-14**: the badge came from Wikidata P54 only, and Wikidata
is stale for exactly these players — Wembangomo's P54 lists only Kvik Halden
FK (his Häcken stint 2025– is missing), Svanbäck has no P54 at all.

Fix in `app/players/wikidata.ts`: a search candidate matching a current squad
player (normalized name, same token-subset rule as the squad-first ranking) is
marked `hackenTeam="men"`. The squad list is the club's own roster — 27
club-verified names — so Wikidata's silence is not a refutation. Positive
Wikidata evidence is never overwritten (a verified women's-team player keeps
"women"). A non-squad namesake does not inherit the badge (test).

**Follow-up `911e54d` — two gaps on the refresh paths:** `updateFavoriteSnapshot`
updated the stored card but not the row's `hackenTeam` field (a player starred
BEFORE the fix kept the stale badge forever), and the auto/manual refresh
searches did not pass `squadNames` (a refresh would strip the badge it just
recomputed). Both fixed; the badge now heals itself the first time the player
is opened or refreshed.

**Data regenerated:** both SVT articles withdrawn from the served feed — 25
events, all men/former. They remain visible only in `freshness.articleAudit`
with verdict "no Häcken relation" (the observability trail, by design).
696 unit tests green (+7), former-players/news/brief e2e green.

## B-021 · Tester round 2026-10-13/14: three news false positives, cryptic match-row badges, team sheets, on-demand lineups — RESOLVED

**Status:** RESOLVED in two rounds. Round 1 deployed `3c27b1d`, byte-verified (served sha256 == committed; public build `3c27b1d.0fd54df`). Round 2 (2026-10-14, below) covers the tester follow-ups: the surname-blocklist design challenge, the Hemma/Borta clutter, the upcoming-match sheet, and the BP missing-games bug. · **Sources:** five tester reports in one round, plus a follow-up round

### 1. Three news false positives — one shared root cause

The testers flagged three articles in the men's feed that are not about BK
Häcken's men:

| Article | Why it passed |
| --- | --- |
| GP: "Sex svenskar slåss om ett kockjobb i New York" (chef Marcus Samuelsson) | surname-only pass matched **"Samuelsson"** → squad player **Olle Samuelsson** |
| Expressen: "Svensk kross – och Hanna Lundkvist slog till med drömmål" (women's WC qualifier, 15–0 vs Lithuania) | surname-only pass matched **"lundkvist"** → **Adam Lundkvist**; the summary has no dam-keywords, so the surname pass was the ONLY gate that admitted it |
| Expressen: "Hammarbys sponsor kopplas till grov brottslighet" (sales chief Thomas Lindgren) | surname-only pass matched **"lindgren"** → **Gustav Lindgren** |

All three are the same defect class as the earlier "Viktor Andersson" fix:
the surname-only pass over the current squad cannot distinguish a squad
surname from a top-20 Swedish surname shared by unrelated people. Added
`samuelsson`, `lundkvist`, `lindgren`, `lindberg` (same SCB frequency band,
the last one pre-emptively — Julius Lindberg / Wilson Lindberg Uhrström) to
`AMBIGUOUS_SURNAMES`. Full-name matches (pass 1) are unaffected — a genuine
"Olle Samuelsson" article still classifies CURRENT_HACKEN. 4 new regression
tests, including the two real articles verbatim.

### 2. "HÄCKEN OKÄNT" misread as a prospect tag

A tester read the starred-row badge on Zlatan Ibrahimović as a squad/prospect
status ("a wanted future Häcken player with that tag"). The badge meant "the
Wikidata Häcken link is not verified". Relabelled to **"HÄCKEN EJ
BEKRÄFTAT"**, which states the actual fact and cannot be read as a roster
claim. The negative e2e assertions (`not.toContainText("HÄCKEN")`) are all on
search rows, which never render this badge — no test change needed.

### 3. Match-row right-edge clutter — two rounds

Measured first: nothing was actually clipped (row right edge = 384 − 16px
padding on every row). The clutter was TWO adjacent single-letter badges —
the result letter (S/O/F) and a venue badge (H/B) — reading as cryptic pairs
("S/H", "O/B", "F/H"). Round 1: venue became a word in the meta line
("Hemma"/"Borta", as the Brief result row already does). Round 2 (tester
follow-up): the S/O/F letter was removed too — the coloured edge and the
score already state the result. The result stays in the row's accessible
name, so the a11y non-colour cue survives; the a11y test comment updated.

### 4. Team sheet on table-row tap (new feature)

Tapping a league-table row now opens a sheet (tester: "typ matcharena,
senaste matcherna och lite historik"). Built ONLY from data the pipeline
already serves — no new source, no fetch:

- **Tabelläge** — rank, played, points, goal diff, plus the season **W/D/L
  record** (newly surfaced from SportoMedia standings stats `w`/`t`/`l`,
  which `normalizeSmStandings` discarded).
- **Arena** — the venue of Häcken's away fixture at that team (measured
  fact once played; "inte känd" otherwise).
- **Matcher mot Häcken** — every fixture against the team this season.

**The Örgryte bug (tester, 2026-10-14):** the first version filtered
`recent` + `upcoming`, but `recent` is a 10-match window, so the early-season
away meeting (4–3, Gamla Ullevi, July) silently vanished. Fix: AppData now
carries **`seasonMatches`** — the full 33-match fixture list (~6 KB) — and
the sheet filters that. Last-known-good merge rule added (empty next falls
back to previous).

**Honest limit:** the opponent's LAST-5 form is NOT shown. The pipeline
ingests only Häcken's fixtures (`matchesForTeam abbrv: BKH`), so the
opponent's results against other teams are not in our data; deriving a form
strip from Häcken's matches alone would be an invention. The season W/D/L
record is the closest honest form context.

### 5. Lineup on demand — no polling, no notifications

Tester wanted an indicator when the eleven is released. User constraint:
on-demand lookup OK (like the player Wikipedia lookup), constant polling and
notifications NOT worth it.

Measured first: `gql.sportomedia.se` reflects any Origin in
`access-control-allow-origin` (verified with both the production origin and
localhost), so the PWA can call it directly — the pipeline never relied on
this because it runs server-side. The pipeline already had an unused
`fetchLineupsSm`/`lineupsQuery`.

Implementation: a **"Hämta uppställning"** button in the match sheet fires
ONE GraphQL lineups query per tap (`app/players/lineupLookup.ts`); the
result lives in component state only. Outcomes: full lineup (formation,
starting eleven with shirt numbers, substitutes), "inte publicerad än"
(lineups drop close to kickoff), or an error message. Verified live: the
Örgryte sheet returned the real BKH 4-2-3-1 eleven. No polling, no
notifications, no scheduled fetch, no persistence.

### Round 1 verification state

- 680 unit tests green (4 surname + 1 standings + 2 merge new).
- e2e layout + a11y + navigation: 130/130. news.spec: 51/51 after one
  webkit flake passed on retry.
- Regenerated `app.json`: 33 seasonMatches, W/D/L on every table row, all
  three false-positive articles gone from the feed.
- Browser-verified on the preview build: team sheet shows both Örgryte
  matches + Gamla Ullevi + season record; lineup button returns the real
  eleven; match rows show "Hemma/Borta" in meta with no letter badges.
- **Deployed and byte-verified:** CI + Deploy green on `3c27b1d` (a lint
  follow-up — a dead `status` assignment in the discipline loop the rebase
  exposed — was committed after the first CI failure); served
  `data/app.json` sha256 `82a2d74f…` == committed; served build id
  `3c27b1d.0fd54df`; served data shows 33 seasonMatches, both Örgryte
  fixtures, W/D/L on table rows, and zero of the three false positives.

### Round 2 (2026-10-14) — tester follow-ups

#### 2a. The surname blocklist was the wrong design — replaced with a structural rule

The user challenged the round-1 fix directly: a hand-maintained list of
"ambiguous" surnames means every new false positive requires a new list
entry, and every new squad player with a common surname is a latent false
negative. The list was a treadmill.

**The blocklist is deleted entirely.** In its place, the surname-only pass
now applies a *structural different-person guard* that needs no surname
knowledge at all. When a squad player P (surname S) is matched by a bare
surname occurrence, the guard looks at the token immediately BEFORE the
surname in the text and rejects the match if that token is a *different
person's given name* — i.e. a token that is not one of P's own name tokens,
not a Swedish function word ("till", "och", "mot", "efter", …), and not a
club-noun possessive ("Häckens", "lagets", "truppens", …).

Why this works without a list: in Swedish sports prose, a bare surname
almost always appears either alone ("Rygaard missade…") or after its
owner's given name ("Marcus Samuelsson"). If the preceding token is a
given name that is not P's, the text is naming a *different* Samuelsson —
structurally, regardless of which surname it is.

Three implementation traps were found and fixed while building it:

1. **The possessive check swallowed given names.** The first version
   treated any preceding token ending in `s` as a possessive ("Häckens
   Rygaard" → club, fine) — but "Marcus" also ends in `s`, so "Marcus
   Samuelsson" was misread as a possessive and the guard never fired. The
   possessive exemption is now restricted to the closed club-noun list.
2. **Phantom cross-boundary pairs.** The evidence text joined fields with
   a single space, so a title ending "…i truppen" plus a summary starting
   "Rygaard missade…" produced the bigram "truppen rygaard" — a fake
   preceding token. Fields are now joined with `" . "`, which cannot form
   a name pair across the boundary.
3. **Unnormalized possessives.** The club-noun list must be stored in the
   same normalized form as the text ("hackens", not "häckens"), since the
   matcher runs on diacritic-stripped text.

Measured outcome: all five known false positives (Marcus Samuelsson, Hanna
Lundkvist, Thomas Lindgren, Viktor Andersson, Roger Ljung) are rejected,
and all known true positives (Rygaard, Rygaards, Sadiku, Kondo, the slug
`mikkel-rygaard`) still match — with **zero surname entries**. 7 new tests
in a dedicated describe block encode each rule, including the Marcus trap
and the "Häckens Rygaard" club-possessive case.

#### 2b. Hemma/Borta removed from the match-row meta line

Round 1 moved the venue badge into the meta line as the words
"Hemma"/"Borta". The tester then found that line cluttered: the team order
("Häcken – Degerfors") already states who is home, per Swedish convention.
The words are removed from the visible meta line (now
`date · competition` only). They remain in the row's accessible name, so
screen-reader users keep the explicit cue.

#### 2c. Upcoming matches are now buttons with a discoverable lineup

The tester could not tell that upcoming rows were tappable or that a
lineup would be available there. Upcoming rows are now real buttons
(played rows already were) and open a dedicated **upcoming-match sheet**:
fixture display (teams in Swedish order, date, competition, venue) plus
the same on-demand **Uppställning** section as played matches. Before any
fetch, the section states plainly: *"Startelvan släpps normalt strax före
avspark. Hämta senaste läget när du vill — appen frågar inte efter den av
sig själv."* — so the affordance is discoverable without guessing.

#### 2d. BP team sheet showed only one of two meetings — canonical team abbreviations

The user caught this before deploy: the BP team sheet listed the away
fixture (28 okt) but not the home 2–2 from 6 April. Root cause: the sheet
joined season fixtures to the table row by **display name**, and the names
do not agree — the standings call the team "BP" while fixtures call it
"IF Brommapojkarna" (same for "Djurgården" vs "Djurgårdens IF").

Fix: the pipeline now emits **`teamAbbrv`** on every standings row and
**`opponentAbbrv`** on every fixture (SportoMedia provides both; BP=IFBP,
Djurgården=DIF). The team sheet joins on the abbreviation, with a
name-comparison fallback for older cached payloads. This is structural —
no name-mapping table to maintain. Verified in the browser: the BP sheet
now lists both meetings (2–2 home, 6 apr; away, 28 okt), as does
Djurgården's.

#### 2e. Opponent last-5 form — DEFERRED by user decision

The tester wanted each opponent's last five results in the team sheet to
read their form. Not computable from current data: the pipeline ingests
only Häcken's fixtures (`matchesForTeam abbrv: BKH`), so an opponent's
results against other teams are not in our payload. Deriving a form strip
from Häcken's matches alone would be an invention. The season W/D/L
record (already shown) is the honest substitute. **The user deferred the
last-5 requirement — documented as a future potential rebuild only**
(it would require ingesting the full league fixture/result set, a
meaningful pipeline change).

### Round 2 verification state

- 687 unit tests green (7 new guard tests + abbrv normalization tests).
- Typecheck clean; `npm run build` clean.
- e2e layout + a11y + navigation + news: 177 passed, 1 known webkit flake
  (news collapse, passes on retry), 4 skipped.
- Browser-verified on the preview build: match-row meta shows
  `date · competition` with no Hemma/Borta; upcoming rows are buttons
  opening the upcoming sheet with fixture meta, the lineup hint text and
  the "Hämta uppställning" button; BP sheet lists both meetings via the
  abbrv join.
- Deploy: pending at time of writing — see the status line above for the
  final commit and byte-verification result.

### Round 3 (2026-10-14, same day) — the next-match banner

The user tested round 2 and reported: the next-game banner on Home opens
nothing, and nothing on it says a lineup can be found there. The request:

1. On match day, the banner's top-left should read **"Matchdag, klicka för
   startelva"** so users learn the banner is tappable and what it gives.
2. **Merge the Home and Matches banner layouts** — one component, one
   logic, and the Home one smaller (like the Matches strip).
3. Remove "Borta"/"Hemma" from these banners too — the team order already
   states it.

**What was actually wrong.** The Home hero WAS a button, but it navigated
to `/matcher` — a page hop that looks like "nothing happened" if you
expect a card, and it never mentioned the lineup. The Matches strip was a
plain `div` — genuinely not tappable. Two different components, two
different behaviours, neither discoverable.

**The fix — one shared component.** `app/shared/NextMatchBanner.tsx` now
renders the banner in BOTH places (Brief and Matcher), replacing the old
`NextMatchHero` (large card + form strip) and `NextMatchStrip` (div):

- Layout is the compact strip (~76 px, was ~200 px on Home): countdown +
  date left, competition + teams right, in Swedish home-first order.
- Tapping opens the **upcoming-match sheet directly** — the same sheet the
  Kommande list opens, with the on-demand "Hämta uppställning" section. No
  navigation hop; the lineup is one tap from the banner.
- The click affordance appears **on match day only** (user correction after
  the first version showed it permanently): the countdown line then reads
  **"Matchdag, klicka för startelva"**. On other days the banner is a plain
  fixture line ("Om N dagar" + date + teams) with no hint text.
- No "Hemma"/"Borta" on the banner: the team order states it.
- The Home form strip (S/O/F dots) went with the hero — the banner is a
  pointer to the match, not a dashboard; the form lives in the match
  context.

**Verified in the browser (preview build):** identical banner on `#/` and
`#/matcher` (same class, same height); tapping it on Home opens the
upcoming sheet with the lineup hint and fetch button; no Hemma/Borta
anywhere on the banner; no "klicka"-hint outside match day. Unit tests 687
green; brief/news/layout/a11y/navigation e2e updated for the merged banner
(the old "hero navigates to /matcher" test now asserts the sheet opens
directly; the hint test asserts the match-day-only conditional).

### Round 4 (2026-10-14, later) — historical match sheets + no Russian fallback

Two user requests in one round:

#### 4a. Every played match opens the timeline sheet

The user asked whether the event data behind the last game's sheet exists
for all historical games. Measured: the pipeline ALREADY fetches every
finished match's detail each night — for the disciplinary ledger — and
discarded everything except the cards. The data was there; only the
storage was missing.

Fix: `AppData.matchDetails` (keyed by match id) now stores the events of
every finished match (~2 KB each, 23 stored ≈ 50 KB). Every played row in
the Kommande/Spelade list now opens the same timeline sheet the last game
has (goals with assists, cards, substitutions, on-demand lineup). The last
match keeps its deep link (`?id=`); the others open from local state.
Merge rule: union by match id — a partial fetch never erases history.

**Honest gap:** 3 of 26 finished matches (6519919/21/23 — the February/
March early-season games) return `INTERNAL_SERVER_ERROR` from SportoMedia
for their detail query, verified across retries with backoffs up to
5 minutes and different season configs. Those three rows stay
non-clickable; the fixture data (date, score) is still shown. The upstream
gap may resolve; the union merge will pick them up automatically when it
does.

**Verified in the browser:** the Västerås SK (29 aug) sheet opens with the
full timeline — 4 goals with assists, 3 yellow cards, 10 substitutions.

#### 4b. No Russian Wikipedia fallback for foreign players

The tester saw Sabri Dahari Kondo's card read "spelar för svenska Hekken"
— a machine translation of a Russian stub, labelled "ryska Wikipedia".
Measured: Kondo's Wikidata entity (Q135973822) has ONLY a `ruwiki`
sitelink — no sv/en/sw article exists, so the fallback chain reached `ru`
and served a one-sentence stub as a biography.

Fix, two layers:

1. **The fallback chain no longer fetches `ru`** (`candidateLangs` in
   `app/players/wikipedia.ts`). When Russian is the only article, the
   honest answer is "no verified narrative" — the card shows the Wikidata
   facts without a Wikipedia paragraph.
2. **The merge strips already-stored Russian narratives**
   (`BANNED_WIKI_LANGS` in `pipeline/src/appMerge.ts`), so the
   last-known-good quality guard cannot resurrect the stored ru wiki from
   previous builds. Verified: Kondo's card now shows no wiki extract and
   no Russian text.

3 new unit tests pin the strip (empty-next carry-over, next-entry
stripping before the quality guard). 689 unit tests green.

---

## B-019 · The discipline engine reported a served suspension as still pending — RESOLVED 2026-10-13

**Status:** RESOLVED · **Fixed in:** this change (pending deploy)

**What the user reported.** Doumbia's 2026 statistics show six yellow cards, but
the publicly available warning-risk picture was inconsistent with his match
participation and reported suspensions. The app kept showing him as
"Avstängd nästa match" long after any suspension should have been served.

**Investigation (match-level evidence, not aggregate totals).** FotMob's
unofficial API was probed with a handful of single requests (2026-10-13):

- `leagues?id=67` — Allsvenskan 2026, 240 fixtures, Häcken's 30 rounds with
  dates and match ids.
- `matchDetails?matchId=…` — card events carry `card: "Yellow"`, minute,
  stable `playerId`, and the lineups carry team ids. Player ids are stable
  across matches (Doumbia = 1910671 in every payload).
- `playerData?id=1910671` — a per-match log with `yellowCards` per match.
  Summing the deduplicated Allsvenskan log gives exactly 6 yellows, matching
  the league leaderboard (`data.fotmob.com/stats/67/season/1000000497/yellow_card.json`,
  gzipped, 282 entries, Doumbia rank 2 with 6).

**The warning sequence (verified at event level in both endpoints):**

| # | Match | Date | Minute |
|---|-------|------|--------|
| 1 | IFK Göteborg–Häcken (R2) | 2026-04-11 | 40' |
| 2 | Häcken–GAIS (R3) | 2026-04-19 | 51' |
| 3 | Mjällby–Häcken (R8) | 2026-05-17 | 88' |
| 4 | Häcken–Kalmar FF (R15) | 2026-08-01 | 57' |
| 5 | Häcken–Halmstads BK (R17) | 2026-08-17 | 9' |
| 6 | Häcken–Västerås SK (R19) | 2026-08-29 | 33' |

**Suspension evidence.** After the 3rd warning, Doumbia is absent from the
round-9 lineup (Elfsborg–Häcken, 2026-05-25) — the only Häcken match he
missed between rounds 8 and 10. After the 6th warning, he is absent from the
round-20 lineup (GAIS–Häcken, 2026-09-05), and the club's own matchday
announcement (bkhacken.se via Bollsvenskan, 2026-09-04) states "Väisänen och
Doumbia avstängda mot GAIS". Both suspensions were therefore served, exactly
where the 3-warnings rule predicts.

**Root cause in our engine.** `computeSeasonDiscipline` checked the threshold
ONCE: it found the first finished match after the 3rd warning, marked the
suspension served, counted the remaining warnings — and stopped. A player who
reaches the threshold a SECOND time in the same season was never re-checked,
so the engine reported `suspended_next` ("Avstängd nästa match") for weeks
after the second suspension had been served.

**The fix.**

- The serve-check is now **iterative**: each time the pending count reaches
  the threshold, the suspension is served by the first finished match after
  that threshold date, the served matches are consumed, and the remaining
  warnings continue toward the next threshold.
- New `servedSuspensions` field on `PlayerDiscipline` records every served
  suspension chronologically (auditable); `servedAt` is kept and always
  equals the first.
- 4 new regression tests encode the real Doumbia case (both suspensions
  recognised; suspended_next when the second is not yet served; single
  threshold unchanged; threshold reached in the last finished match).

**Verified.** 669 unit tests green, typecheck clean, `pipeline:validate` OK.
Regenerated ledger: Doumbia `served` with `servedSuspensions`
[2026-05-25, 2026-09-05] and `warningsUntilSuspension: 0`; all 17 other
players' statuses unchanged (diffed against the previous commit's data).

**Terms-of-use note (FotMob).** FotMob's ToS prohibits automated retrieval
without permission, and its robots.txt disallows `/api/*`. The evidence above
was gathered with a handful of one-off manual requests for this investigation
only. The production pipeline continues to use SportoMedia (licensed, in use
since 2026-09); no FotMob integration was added. A FotMob-based nightly would
require permission from FotMob first.

---

## B-018 · Squad cards showed stale Wikidata / missing Wikipedia data — RESOLVED 2026-10-12

**Status:** RESOLVED · **Fixed in:** commit `b267cc9` (deployed + byte-verified)

**What the user reported.** Filip Helander's card did not get the Wikipedia
data. Follow-up (2026-10-12): comparing Rygaard and Helander between the
search tab and the squad tab gave different results, and Wembangomo was the
clearest example.

**Root cause (measured live, not inferred).** Two defects:

1. **Wikimedia 429s User-Agent-less requests.** The nightly pipeline runs in
   Node, where `fetch` sends no User-Agent. `wikidata.ts` already set the
   header (measured 2026-09-26) so the search step always resolved a Q-ID —
   but `infobox.ts`, `wikipedia.ts` and `translate.ts` sent only `Accept`.
   Every infobox and summary request from the nightly was 429'd and swallowed
   into `null` ("nothing verified to add"). Measured on identical URLs from
   the same machine, same minute: no UA → 429, with UA → 200.
2. **The per-player merge let degraded results overwrite good ones.**
   `{ ...prev, ...next }` means next always wins per player. Rygaard's career
   flapped 11 rows → 2 → 11 → 2 across four runs; 19 of 26 players degraded
   between 2026-10-09 and 2026-10-12, 15 strictly worse.

**Why the two tabs differed for the same player.** The squad tab renders the
pipeline's pre-resolved enrichment (no UA → 429 → degraded); the search tab
does live browser fetches (the browser supplies its own User-Agent → 200 →
full data). Same code, different runtime.

**The fix.**

- `app/players/wikimediaHeaders.ts` — shared User-Agent + header builder,
  wired into the three modules. Browsers ignore the header (it is a forbidden
  header name), so the live path is unchanged.
- `pipeline/src/appMerge.ts` — the app.json merge extracted from `run.ts`
  with a per-player quality guard: a new enrichment wins only when its score
  (career rows + wiki + national teams) is not lower than the stored one, so
  a rate-limited stub can never erase good data again.
- 12 new tests; 660 unit tests, typecheck, lint and build green.

**Verified in production.** Data-update run `38304210472` (success, enriched
26/27). Served `app.json` sha256 equals the committed bytes; Wembangomo 7
career rows + sv wiki, Helander 10 rows + sv wiki, Rygaard 11 rows + sv wiki.
Served build id `3139fe2` matches HEAD.

---

## B-017 · Women's article leaked into the men's feed; sheet/nav geometry; scroll cost

**Status:** FIXED 2026-10-09 — **deployed `564eb31`, verified in production** ·
**Affects:** feed correctness and the iPhone reading experience

**1. The women's leak (user report).** SVT's *"Schröder om starten i Real
Madrid: Jag älskar ju att göra mål"* is about Felicia Schröder — a former BK
Häcken **women's** player, sold to Real Madrid — yet the audit UI showed it as
"Häcken herr".

**Root cause.** `menRelevantNews` had:

```ts
if (n.category === "club") return !isClubPromotional(n.title);
```

`classifyNews` files an item as `club` from a GENERIC word — the summary's
*"i sin nya klubb"* — so the item was team-neutral by construction. That
fallback admitted it **without consulting `classifyRelevance`**, which had
already returned UNKNOWN ("Häcken mention but no men's evidence — could be
women's team"). The audit UI labels a kept item "Häcken herr", which is what
the user saw.

**Fix.** A club item must ALSO clear the relevance engine
(`CURRENT_HACKEN` or `FORMER_PLAYER`). Verified: 0 leaks across all women's
articles; a real pipeline run excludes the Schröder piece; the served feed has
13 news items, all `men`.

**2. Sheet geometry (user request).** The sheet used to stop short of the
screen bottom (inset by the nav band) and touch the header's bottom edge
exactly, so the page behind was never sighted. Now:

- the sheet runs to the **screen bottom** (`margin-bottom: 0`,
  `max-height: calc(100dvh - var(--chrome-top) - var(--sheet-top-gap))`);
- a new `--sheet-top-gap: 12px` shows the background beneath the banner;
- `.sheet-body` still reserves `--chrome-bottom` as bottom padding, so no
  content is hidden behind the nav.

**3. The nav floats over the sheet (user contract).** *"the menu should still
float above the card and the card float under it — that is the use of such
menu."* The nav's z-index was 40, UNDER the sheet backdrop's 60, so the menu
vanished whenever a sheet opened. It is now **70**: the nav stays visible and
tappable over the sheet. Verified numerically at 390×844: `navOverSheet: true`,
`sheetBottom: 844`, top gap 12px.

**4. Scroll cost (user report: "not a smooth scrolling experience").** The
Tidigare list and the squad list painted every row even far off-screen. Both
now use `content-visibility: auto` with `contain-intrinsic-size` (44px /
52px), so off-screen rows skip layout and paint while staying findable (Ctrl+F,
a11y tree). `.layer` also got `overscroll-behavior-y: contain`.

**Known remaining suspect, deliberately not changed:** the header and the nav
both use `backdrop-filter: blur(20px)`, which re-renders on every scroll frame
on iOS. If scrolling still feels rough on the device, that blur is the next
thing to reduce.

**Tests.** 644 unit (+4), 31 layout/touch e2e green. The layout test's contract
moved with the geometry: it now asserts the sheet's **content** clears the nav
(not the sheet's box) and that the sheet reaches the screen bottom.

---

## B-016 · Read the story in the app, and give the tiles images

**Status:** FIXED 2026-10-09 — **deployed `bf7314a` and verified in production** ·
**Affects:** whether a supporter can read a story without leaving the app

**What the user asked for.** *"investigate if we can scrape the information of
the articles that are not behind paywalls such as expressen. and use the images
as well for the apps four news tiles. i want to avoid having to open an external
browser to read at least articles from bkhacken.se and fotbollbatransfers to
start with"*.

**What was measured.**

| Source | robots.txt | Paywall | Verdict |
| --- | --- | --- | --- |
| bkhacken.se | `User-agent: *` / `Disallow:` (empty = all allowed) | no | ✅ read + image |
| fotbolltransfers.com | `User-agent: *` / `Disallow:` (only Sogou blocked) | no | ✅ read + image |
| expressen.se | *"scraping the content … for text and data aggregation … is **strictly prohibited**"* | **yes** ("Prenumerera / Logga in") | ❌ **excluded** |

**The user's example was the one source that must be excluded.** Expressen is
out on **two independent grounds** — it is paywalled, and Bonnier News' robots.txt
explicitly prohibits scraping *"text, graphics, images"* for aggregation. The two
sources the user actually named (bkhacken.se, fotbolltransfers) are both
permissive and non-paywalled.

**Two defects found.**

1. **Only 4 of 21 events had an image.** `og:image` was never read; the only
   image source was bkhacken.se's RSS `<enclosure>`, which no other feed
   publishes.
2. **The generic extractor returned navigation as "body text".** Stripping every
   tag meant a fotbolltransfers body began *"Logga in Kontakt Annonsera Nyheter
   Övergångar Podd Ligor …"* — unusable for reading and noisy for synthesis.

**Fix.**

- `articleText.ts` — per-source body extractors (`div.html-text` for
  bkhacken.se, `div.article-text` for fotbolltransfers), `extractOgImage()`, and
  `isReadableSource()` as the single allow-list. A short container result is
  **kept** rather than falling back to the generic strip, which would have
  replaced a brief story with the page navigation.
- `run.ts` — images and bodies are attached from the **existing** article-text
  fetch (no extra requests), gated by `isReadableSource`. **Images use the same
  gate as bodies**: pulling Expressen's `og:image` while refusing their text
  would contradict the boundary their robots.txt states.
- `newsEvents.ts` — the lead source's body becomes `NewsEvent.body`, capped at
  `MAX_BODY_CHARS` (2000); each source keeps its own `imageUrl`.
- `News.tsx` + `theme.css` — the story sheet renders the body as paragraphs.
  Class named `news-read`, **not** `news-body` (already the news-card flex
  container — a collision would have restyled every card).
- `vite.config.ts` — a `CacheFirst` runtime rule for publisher images, so a
  story opened offline still shows its thumbnail.

**Text cleanup (measured).** The container extractor replaces tags with spaces,
so inline links left gaps before punctuation — `BK Häcken</a>.` became
`BK Häcken .`, and `Hestnes</a>, 30` became `Hestnes , 30`. Both were present in
live bodies. `cleanBody()` collapses space-before-punctuation and drops the FT
house promotion *"FT:s nya satsning - lyssna på Transferpodden:"*, which appeared
in **16 of 20** bodies.

**Verified on a real run (local, 2026-10-09).**

| | before | after |
| --- | --- | --- |
| events with an image | 4 / 21 | **20 / 21** |
| events with readable body | 0 | **20 / 21** |
| FT promo boilerplate in bodies | — | **0** |
| space-before-punctuation | — | **0** |

The one event without either is the Expressen story — correctly excluded.
Payload: 190 KB → 235 KB raw, **27.7 KB → 39.4 KB gzipped (+11.7 KB)**, which is
the real download cost. `bodyText` (the 4000-char synthesis text) is still
stripped before `app.json` is written; only the capped `body` is served.

**Tests.** 640 unit (+25 in `articleText.test.ts`), plus 2 e2e tests (tiles carry
a thumbnail; a readable story opens with >200 chars of text in-app and still
offers its source link). Verified in the browser: the four tiles are illustrated
and a story opens with 15 paragraphs of clean prose.

**Verified in PRODUCTION (2026-10-09 18:35 UTC).** Served
`data-build="bf7314a.752448b"`, and the served `data/app.json` is
**byte-identical** to the committed file (`sha256 b598473aaeb88d35…`). The
served feed carries **20 of 21 events with an image and a readable body**; the
one without either is the Expressen story, correctly excluded. No `bodyText`
leaked into the payload.

**Not yet proven:** the next nightly's production behaviour.

---

## B-015 · Häcken news is filtered out when the player name is only in the URL slug or the article body

**Status:** FIXED 2026-10-09 — **deployed `1539f98` and verified in production** ·
**Affects:** whether real Häcken transfer/contract news is ever shown

**What the user reported.** *"all news that are not under fotbollstransfers i
have checked are relevant for BK Häcken herr… so we need more work on why these
are filtered away"*, with examples: *"# Mads Agger: 'Häcken kändes helt rätt' is
clearly about a new häcken player"*, plus articles about **Silas Andersen**,
**Mikkel Rygaard** and **Simen Hestnes** that were dropped.

**What was measured** (live Fotbolltransfers club feed `rss/klubbar/27`, 20
items, 2026-10-09):

| Evidence available to the classifier | Häcken-relevant |
| --- | --- |
| title + summary | **7 / 20** |
| + URL slug | **11 / 20** |
| + article body | **20 / 20** (no false positives) |

Three separate causes, all confirmed against live pages:

1. **The subject is in the URL slug, not the title.** `rss.ts` stored `url` but
   never matched on it. Title *"Öppnar för flytt inom Allsvenskan"*, slug
   `mikkel-rygaard-oppnar-for-flytt-inom-allsvenskan` — squad player Rygaard is
   named only in the slug.
2. **The Häcken relationship is often stated only in the body.**
   *"BK Häcken värvade Severin Nioule … 2023"*, *"Silas Andersen lämnade BK
   Häcken för Sporting CP i somras"*. Neither player is in Wikidata's P54 list,
   so no name list could ever supply it.
3. **A club-scoped feed still needed a competition keyword.** Even with the
   mention found, *"Krävs för att BK Häcken ska fortsätta vara
   konkurrenskraftiga"* (club finances) and *"LISTA: Kontraktsläget i BK Häcken"*
   were dropped as *"no men's evidence — could be women's team"*.

**Why the mentions were genuinely there.** A raw-text Häcken count is
contaminated by the site's club-navigation menu (the literal sequence `AIK BK
Häcken Degerfors IF Djurgårdens IF…`). Re-measured against **article prose only**
(the `article-text` paragraphs FTs renders), the Häcken mention is real in
**20/20** items and **0** are menu-only. The weakest cases are the two league-wide
round-ups (`LISTA: Alla utgående kontrakt`, `Här är alla sommarvärvningar`),
where Häcken is a *section* of the round-up.

**Fix.**

- `rss.ts` / `RSS_SOURCES` — a `clubScoped` flag, set only for
  `fotbolltransfers.com/rss/klubbar/27`. Verified before use: all 20 items
  mention Häcken in the body, **none** mention "dam", and Fotbolltransfers lists
  **no women's league at all** (`/ligor`), so women's news cannot arrive through
  it. The flag replaces **only** the `menMarker` requirement — never the
  Häcken-mention requirement, and never the women's/youth veto.
- `newsRelevance.ts` — one `evidenceText()` (title + summary + **URL slug** +
  **article body**) is now the single match surface for `mentionsHäcken`,
  `matchKnownMan` and the women's-context check, so they can never disagree.
  New `slugText()` decodes the ASCII-fied slug (`å/ä→a`, `ö→o`, hyphens→spaces,
  trailing article id dropped).
- `run.ts` — article bodies are fetched for **club-scoped feed items only**, and
  only for items whose title/summary lack Häcken (13 of 20 live items; 4
  concurrent, 20s timeout, never throws). `bodyText` is **stripped before
  `app.json` is written** and never served.
- `classify.ts` — `menRelevantNews` accepts a club-scoped item that
  `classifyRelevance` already accepted, so team-level items with no person
  (contract lists, club finances) are no longer re-dropped.
- The prefilter now accepts the whole **men's/former verdict**, not just
  `matchedPerson`, for the same reason.
- **Nothing is harvested.** Neither the slug nor the body is ever mined into a
  player list; they are only ever *matched* against the live squad and Wikidata.
  The "no maintained lists" rule is untouched.

**Regression found and fixed while testing.** A body mention alone is *not*
enough on a general secondary feed: the prefilter would keep *"Officiellt:
Severin Nioule byter klubb"* (body names Häcken via "den allsvenska klubben")
while the men's gate still returned UNKNOWN — a silent contradiction. The
club-scoped flag is what resolves it for the club feed. Both directions are
pinned by tests.

**Also fixed here (found by the same investigation): archived items were never
re-validated.** `accumulateNews` re-published whatever was already stored, so
four false positives from an earlier, looser build — *"VM 94-hjälten Roger Ljung
skiljer sig"*, *"Britt-Marie Mattsson: Trump bjuder in Putin…"*, two ice-hockey
stories — stayed in the payload for the full **21-day retention window**, tagged
"Tidigare spelare", even though the current classifier returns UNRELATED for all
four. Accumulation now takes an optional `isStillValid` predicate applied to
**archived items only** (never to this run's fresh survivors, which the run's own
audit already reported) and writes back the corrected `category`. A filter fix
can now **withdraw** a wrong item, not only stop new ones.

**Tests.** 610 unit tests pass (+22). New coverage: slug matching, `slugText`
decoding, body matching, the women's/youth veto on the club-scoped and body
paths, `menRelevantNews` club-scoped team news, and archive re-validation.

**Verified on a real run (local, 2026-10-09).** `npm run pipeline` reports
`news: 22 candidates` and `Fotbolltransfers fetched 20 kept 16`; the served
`news` array went from 11 items (containing 4 stale false positives) to **14
items, all `men`, zero false positives**. `Mads Agger`, `Silas Andersen`, `Simen
Hestnes`, `Mikkel Rygaard` — all now present. The two genuinely-former players
(`Zeidane Inoussa`, `Edward Chilufya`) keep the `former` tag in `newsEvents`.

**Verified in PRODUCTION (2026-10-09 12:47 UTC).** Served `data-build="1539f98.b98d1db"`,
and the served `data/app.json` is **byte-identical** to the committed file
(`sha256 6fc08398eedb398f0b7a855a80e0d7060b431d45daac6df3f6a8cd304159dcc9`). The
served feed carries **14 news / 21 events, 0 women's items, 0 false positives**.
The two stale entries still visible in the payload are in `freshness.articleAudit`
(the Settings diagnostic list), correctly marked *"no Häcken relation"* — those
are real GP/SVT articles that were fetched and dropped, not items shown as news.
CI run `37932682256` green; Deploy run `37932682351` succeeded.

**Not yet proven:** the next nightly's production behaviour (the verified state
above came from a local pipeline run, deployed).

---

## B-014 · A single nightly sample permanently loses a volatile feed's story

**Status:** FIXED 2026-10-08 (unit-tested) · **Affects:** whether a story that
was published is ever shown

**What was measured.** The feeds are sampled **once a night**, and several are
volatile: `gp.se/rss` holds only the ~10 latest front-page items, and
Sportbladet/Expressen/SVT roll over within a day or two. The 2026-10-08 run at
03:48 UTC caught GP's feed four minutes into its refresh — it saw the
02:55–03:00 batch and **missed** *"Rygaard om Häckens väntan: 'En risk'"*,
published at **03:47:07** and only visible minutes later. That article was gone
from the feed forever, and nothing in the pipeline could recover it. This is
exactly what the user reported: *"check the gp.se source that is missing the
news article from yesterday or the day before about the bk häcken herr team
status before the coming weekend's game"*.

**Fix.** `pipeline/src/newsArchive.ts` — `accumulateNews(previous, fresh)` merges
each run's news with what the previous `app.json` already served, so an article
seen on **any** night is retained until it ages out:

- New items win on URL collision, so a corrected headline/summary updates.
- Items older than **21 days** are dropped; the list is capped at **60**, newest
  first, so `app.json` cannot grow without bound.
- Same-title-same-day items are treated as one story.
- It is a **data-merging step only** — it never changes a verdict, and the
  per-run article audit still reports what *that* run fetched, so accumulation
  cannot make the audit lie about tonight's fetch.

Wired into `run.ts` (`accumulateNews(prevForNews?.news ?? [], relevantNews)`).
Pinned by 8 unit tests in `newsArchive.test.ts`.

**Not yet verified in production:** the next nightly (2026-10-09 03:30 UTC) is
the first run that will accumulate. Confirm the served `app.json` news count
grows rather than resets.

---

## B-013 · BYOK from a non-Google provider — the only free path to LLM reliability

**Status:** OPEN — NEEDS DECISION + investigation · **Affects:** whether the
semantic news layer (B-003/B-004) can ever be switched on without paying

**Context, established 2026-10-06/07.** The OpenRouter free catalog is
structurally unreliable for an unattended nightly: every `:free` model is
served by **exactly one provider** (measured from the endpoints API — gemma →
Google AI Studio, nemotron → Nvidia, inkling → Thinking Machines, etc.), and
that provider's shared pool 429s under load regardless of which model is
picked (measured on qwen/ModelRun and gemma/Google AI Studio). Model delisting
adds a second failure mode (B-008). Our own allowance (1000/day) is untouched;
the congestion is not ours.

**Why BYOK-to-Google is NOT the answer.** It fixes congestion (private quota
instead of the shared pool) but not the provider: it is the same Google free
capacity that scored 0/15 on the real-work probe and 503'd for weeks. Same
wall, private door.

**The idea to investigate.** BYOK from a **different** provider — **Groq,
Cerebras, or Mistral** all have free tiers and none of them is Google. Two
integration routes exist:

1. **BYOK through OpenRouter** (`is_byok: true`): add the provider key in
   OpenRouter's integration settings. Requests still flow through OpenRouter
   (same harness, same metrics, same schema contract) but consume the user's
   private provider quota instead of the shared pool. The 429 body itself
   suggests this: *"add your own key to accumulate your rate limits"*.
2. **Direct provider API**: call Groq/Cerebras/Mistral directly from
   `pipeline/src/`, bypassing OpenRouter. More code (a second provider client),
   but no dependency on OpenRouter's catalog churn.

**What the investigation must establish, in order:**
1. **Free-tier shape of each candidate**: requests/day, tokens/day, context
   window, whether JSON-schema output (`response_format`) is supported — the
   news grouping needs the same strict schema contract Gemini/OpenRouter get.
2. **Whether a Groq/Cerebras/Mistral key can be added as OpenRouter BYOK at
   all**, and whether `:free` model pricing still applies on the BYOK path.
3. **One-request probes** (same discipline as always: 0 or 1 requests, never
   retried) against each candidate's endpoint with the real news payload.
4. **Only then** the B-004 semantic evaluation on whichever provider answers.

**Budget rule unchanged:** every probe states its maximum spend up front; a
measurement never becomes a pipeline invocation.

**Decision needed from the product owner before any of it:** is a third-party
account (free) acceptable, or is the deterministic feed the permanent answer?
The app is fully functional either way — this item only gates the news-quality
upgrade (B-003 multi-source cards).

---

## B-008 · Trying OpenRouter's free tier instead of Gemini

**Status:** tooling committed · **transport VERIFIED WORKING** · **quality still
unvalidated** · **model churn + shared-pool 429s now measured**

### UPDATE 2026-10-06/07 — delisting, dynamic resolution, and the structural limit

Three things happened after this section was written:

1. **The pinned model was delisted.** `qwen/qwen3.8-27b:free` (chosen
   2026-10-04) vanished from OpenRouter's catalog. The 2026-10-06 nightly got
   **HTTP 404** — "This model is unavailable for free. The paid version is
   available now" — while the key itself was healthy (`GET /api/v1/key`: 200,
   0/1000 used). A pinned free model id is a liability: OpenRouter rotates the
   `:free` catalog without notice.
2. **Fixed by dynamic resolution** (`dd8bedb`, `dbe6d9e`, `27a29ff`). The model
   is now resolved at run time from the live free catalog: explicit pin wins
   (validated — a delisted pin fails BEFORE the request), else the first
   preferred model still listed, else the alphabetically first free model.
   Catalog lookup is public metadata: no key, no quota. Verified live: the
   resolver picks `google/gemma-4-31b-it:free` and the request reaches a real
   provider.
3. **The structural limit was then confirmed on the new model.** Both
   verification requests (probe + semantic eval, 2026-10-06 21:11 UTC) got
   **HTTP 429 — `upstream_provider_shared_pool`, provider Google AI Studio** —
   with our allowance untouched. And the endpoints API shows **all 16 current
   free models are single-provider**: there is no routing resilience anywhere
   in the free catalog. Picking a different model just swaps one shared pool
   for another.

**Net effect on this item:** transport and resolution work; reliability on the
free catalog is structurally impossible for an unattended nightly. The paths
forward are **B-013** (BYOK from a non-Google provider) or paid credits. The
quality question (does the model group correctly?) remains **untested** — both
attempts 429'd before the model answered.

### The result: OpenRouter works where Gemini did not

A key was added on 2026-10-04 and both probes were run — **two requests total**.

| Probe | Gemini | OpenRouter |
| --- | --- | --- |
| availability ping | 10 / 21 (48%) | **1 / 1 — HTTP 200** |
| chat question (same payload) | **0 / 15 (0%)** | **1 / 1 — HTTP 200** |

The chat probe returned 1170 characters, parsed **5 of 5 items**, every summary
between 114 and 128 characters (inside the 200 limit), `finish_reason: stop`,
provider `ModelRun`, and **cost: 0 credits**.

**What this establishes.** The identical payload that failed 15 times out of 15
on Gemini succeeded first time here. So Gemini's 0/15 was **provider-specific,
not a property of the task** — which retires one of the two explanations for
B-004, and weakens the pure time-of-day theory (both probes ran within two
minutes of each other).

**What it does NOT establish.** A 200 is not a quality verdict. B-004's real
risk is **false merges** of pre-match articles into post-match result events,
which reached production once. Nothing here has tested grouping accuracy on real
news, and OpenRouter's own FAQ describes free models as *"usually not suitable
for production use"* — which is fine for one request a night, and wrong for
anything a supporter sees.

### Account facts, measured

- Free requests today: **used 0, limit 1000, remaining 1000**
- `is_free_tier: false` — it has never bought credits, yet reports the higher
  tier. **So do not derive the ceiling from `is_free_tier`; read
  `free_model_daily_requests`.**
- Per-key cap: 50 credits (the `$50` ceiling set in the OpenRouter UI — a cap,
  not a charge; free models cost nothing)
- Credits used, today and total: **0**

**Why this is worth trying.** Gemini's news grouping (B-004) has never produced a
single usable answer. The stopping probe was not the whole story, though: over 35
runs the tiny availability ping succeeded **10 times out of 21**, so Gemini is
genuinely reachable about half the time. It is the *bigger* request that has never
worked — 0 out of 15. That is worth one more attempt somewhere else before anyone
pays for a tier.

**What is already built**, mirroring the Gemini probes so the two can be compared
without re-reading two methodologies:

- `openrouter-availability-sample.sh` — the 144-byte ping
- `openrouter-chat-probe.sh` — the same chat question, with all five shape
  differences from the ping deliberately preserved, so the result is comparable
  to Gemini's 0/15
- `openrouter-key-info.sh` — reads the key's own daily counter (**0 requests**)
- `openrouter-availability.yml` — runs them, **by hand only**, one request per
  run

**What is blocked.** Nothing. The key was added on 2026-10-04 and both probes
have since run successfully — see the result above. To take further measurements
by hand:

```bash
gh workflow run openrouter-availability.yml            # one ping
gh workflow run openrouter-availability.yml -f probe=2 # the chat question
```

**What it costs.** Free models are capped at **20 requests/minute**. The daily
ceiling depends on the account: the documented figures are 50/day below 10
credits purchased and 1000/day above it. **This key reports 1000/day** — and note
it reports that while `is_free_tier` is `false`, so do not derive the ceiling
from that flag. One request per manual run is a trivial fraction of it. Two
things worth knowing before trusting a failure:

- OpenRouter documents that free variants cost nothing, and that **new accounts
  receive a small free allowance** — so **you should not have to pay to test
  this**. A **402** means billing, not quota, and the two are easy to confuse.
  The docs specifically tie 402 on `:free` models to a **negative** balance; a
  zero balance may be fine. If free requests start failing, read the response
  body before topping up.
- **503 means "no provider available"**, which is a different failure from
  Gemini's "model experiencing high demand". Free models often have very few
  providers behind them.

**The honest limit on what this can prove.** The workflow alternates probes by UTC
hour, exactly as the Gemini one did — so OpenRouter would inherit the *same*
time-of-day confound. Comparing its chat result against Gemini's 0/15 is
therefore **not a clean comparison**, and must not be reported as one. Removing
that confound means running both probes in a single firing, which doubles the
cost; that is a deliberate decision, not something to slip in silently.

**If it does work,** the next step is still B-004: run the real semantic
evaluation and get an actual quality verdict. A 200 would only prove the transport
works — and this repo has already been bitten by a 200 that meant nothing.

---

## B-009 · A test that failed on its own, at a specific moment

**Status:** FIXED · **Was blocking every deploy**

**What happened.** One unit test had been failing since roughly 15:00 UTC on
2026-10-04:

```
AssertionError: expected undefined to be 3
  pipeline/src/data.test.ts > fixture normalization > picks next upcoming and last finished
```

Because both CI and the deploy workflow run the test suite, **this one stale
assertion was failing every push** — including the push that only intended to
change documentation and CI config.

**Why it failed.** `pickNextAndLast` decides what is "upcoming" by comparing each
match against the real clock:

```ts
const now = new Date().toISOString();
const upcoming = sortMatches(matches.filter((m) => m.date > now && ...));
```

The test supplied a hardcoded fixture date of `2026-10-04T15:00:00Z` and asserted
it would be treated as an upcoming match. At 15:00 UTC on 2026-10-04 that date
became **the past**, so the function correctly stopped calling it upcoming and
`next` became `undefined`.

**Nothing was wrong with the production code.** The function did the right thing.
The test was asserting something about the calendar, and the calendar moved.

**The lesson worth keeping.** A test that hardcodes a date and then asks a
function to compare it to `Date.now()` is not testing behaviour — it is setting a
timer. It will pass, sit green for months, and then fail on its own with no code
change at all, which reads exactly like a regression and sends you hunting in the
wrong place. The same applies to any future timestamp, any expiry assertion, and
any "recent" or "upcoming" window.

**The fix.** Both fixture dates are now derived from the clock at call time
(±3 hours), so the relationship under test — one match in the future, one in the
past — holds whenever the suite runs. No production code was touched.

---

## Player enrichment — why not the AI

**Status:** SHIPPED 2026-10-05 · **Affects:** the player detail sheet (Spelare)

**The request.** "Build the functionality to increase the information about
players that we have been discussing early on but never built. Use the thought
that we can use the OpenRouter API to fetch more information."

**What was actually built.** The player sheet now shows, whenever Wikidata
records it: a **photo** (P18, as a width-limited Commons thumbnail), the
**position** (P413, as a Swedish label), a **dated career timeline** (every P54
club period with years, appearances and goals from the statement's own
qualifiers, newest first), and **national-team caps** listed apart from clubs.

**Why not OpenRouter.** The idea was evaluated seriously, then rejected on
measured facts — not on principle:

1. **The data already exists in a request we already make.** `wbgetentities`
   with `props=claims` returns P54 qualifiers on every statement that carries
   them. Measured on real Häcken players: 10/10 of Bjärsmyr's stints carry
   dates, 9/10 carry apps and goals. The enrichment costs **zero extra network
   requests** and zero LLM calls.
2. **OpenRouter's web search is not free.** The `:free:online` suffix routes
   through Exa at **$0.007 per request** — a cost the free tier does not waive.
   The nightly measurement run is one request per night precisely because the
   budget is finite; per-player research on every sheet open would be a
   different order of spend.
3. **A generated answer cannot be audited the way a claim can.** This app's
   rule is that every fact is traceable to a source. A structured Wikidata
   claim IS the source. An LLM summary of a career would be a second-hand
   account of the same data, with a failure mode (plausible fabrication) this
   project has spent weeks designing against — see **B-004**.
4. **The free-model pool is unreliable at the moment of use.** Measured: 2 of 3
   nightly attempts hit upstream 429s. A sheet that sometimes enriches and
   sometimes doesn't is worse than one that always shows what the source
   actually records.

**Where OpenRouter still makes sense.** News-event grouping (B-008), where the
input is unstructured article text that no structured source covers, and where
one request per night is the whole budget. The boundary is: **structured data
from its source; unstructured text to the model.**

**The two bugs the tests caught before release.** Both are the reason the
verification discipline exists:

- The position label was never requested: `collectLabelQids` collected
  citizenship and club Q-IDs but not P413's, so the sheet rendered the raw
  string "Q280658" where "anfallare" belongs. **Caught by e2e, not by unit
  tests** — the unit fixture supplied the label directly, hiding the gap.
- The national-team label fallback used `\blandslag\b`, which matches nothing:
  Swedish compounds the word ("herr**landslag**", "dam**landslag**"), so no
  real label contains it as a standalone word. Caught by a unit test written
  against a real label.

**The third bug only live verification caught.** With "Landslag" having its own
section, the old "Klubbar" list still showed national teams as clubs —
"Husqvarna FF · Sveriges U17-herrlandslag i fotboll · …" read as a
contradiction. The sheet's club list is now derived from the career timeline,
so the two views cannot disagree. No unit or e2e test asserted the club list's
content against a player with national teams; the check was made by reading the
deployed sheet. Committed as `4ea134a`.

---

## OpenRouter now runs every night — measuring only, changing nothing

**Status:** ARMED · **Supporter-visible effect: NONE, by design** ·
**Decided 2026-10-05**

### What changed, in one sentence

Once per night at 03:30 UTC, the pipeline now also sends the day's articles to
OpenRouter, records what came back and how long it took, and then **throws the
answer away**. The news you read is built exactly as before.

### Why this is not the same as switching it on

This is the distinction that matters, so it is worth being precise:

| | Tonight's change | Actually switching it on |
|---|---|---|
| Requests per night | 1 | 1 |
| Where the answer goes | **nowhere** | your news feed |
| If the answer is wrong | nothing happens | supporters read wrong news |
| If it fails (429/503) | logged, pipeline continues | logged, pipeline continues |
| Retries | none, ever | none, ever |

The app builds its news from the deterministic path in **both** cases. Look at
the call site in `pipeline/src/run.ts`: the OpenRouter result is logged and
never assigned to `newsEvents`.

### So what does a week of this buy?

Three things that cannot be learned from a single manual test:

1. **Is it actually available at 03:30?** Free OpenRouter models sit in a pool
   shared with every other user. Our own budget use was 4 of 1000 requests when
   we were turned away, so any 429 is the shared pool, not us. A week of
   nightly attempts answers "does this work reliably enough to depend on?"
2. **How long does it take?** A service that answers in 40 seconds is a different
   proposition from one that answers in 4.
3. **Does the answer hold up on real news?** The one evaluation that passed did
   so on a fixed 8-article fixture. Nightly real news is the harder test.

### How to switch off

Remove the `OPENROUTER_API_KEY` repository secret. That is the whole procedure —
with the key absent the stage is skipped, and it is recorded as *skipped* rather
than silently vanishing. There is no schedule to cancel and no code to revert.

### What you will see in the app

Under the cog wheel → *Teknisk information och proveniens*, the OpenRouter row
will show a third status word, **Mäter** (amber), which is neither the green
*Påslaget* nor the grey *Ej påslaget*. It carries a one-line explanation that its
answer is discarded. Showing it green would tell you your news comes from this
provider. It does not.

### What is still NOT proven

- **Whether the nightly call succeeds.** See the table above: the first two
  attempts were refused by the shared pool. A later attempt reached the
  provider and was then refused for the same reason. This is exactly the
  unreliability the nightly exists to measure.
- That its output is right on real news. The fixture evaluation passed all five
  checks; nightly real news is a different and harder test, and this is the run
  that will tell us.
- Cost. `0` in the log means *the provider reported it free*; blank means *nobody
  told us*. Those two are never conflated.

### The first night already earned its cost

On its very first run the measurement found a bug that three manual evaluations
had missed:

```
OpenRouter HTTP 400: grammar does not compile: xgrammar StructuralTag
compilation failed
```

The cause was ours, not OpenRouter's. We were sending Gemini's schema, which
uses **uppercase** JSON-Schema type names (`"OBJECT"`, `"ARRAY"`). That is
correct for Gemini. But xgrammar — the engine behind OpenRouter's
`response_format: json_schema` — does not accept that dialect, and rejected the
request **before it ever reached the model**.

The reason three manual tests missed it: the working evaluation had its own
hand-written *lowercase* copy of the same schema. The contract had been
duplicated, and the copies had already drifted. Duplicated contracts between two
providers being compared is precisely how a comparison stops meaning anything.

So the contract now lives in one place, in two dialects, and a test walks the
OpenRouter schema and fails on any uppercase type name at any depth. After the
fix the same request returned **HTTP 429 rate-limited upstream** — a completely
different failure, and proof that it now passes validation and reaches the
provider.

**A measurement run that finds a bug on night one has already paid for itself.**

---

## Why CI was red, and what it was actually telling us

**Status:** FIXED · **Found 2026-10-05 · Both causes reproduce locally**

This one is worth reading in full, because the cause was not the one I claimed.

### Cause 1 — WebKit was never running at all (21 of the failures)

`playwright.config.ts` declares **two** browser projects: `chromium` and
`webkit`. The CI job installed only one:

```yaml
- name: Install Playwright browsers
  run: npx playwright install --with-deps chromium     # <-- webkit missing
```

So all 21 WebKit tests failed with:

```
browserType.launch: Executable doesn't exist at
  /home/runner/.cache/ms-playwright/webkit-2359/pw_run.sh
```

**That is not a test failure. It is a missing browser.** The WebKit assertions
never executed, so the suite had been reporting red while testing *nothing* on
the engine closest to real iOS Safari — the engine this app's touch navigation
depends on most. Now both are installed.

### Cause 2 — my own explanation was wrong

I previously attributed the red CI to tests being "sensitive to running in
parallel". **That was a hypothesis I never tested, and it was wrong.** The 24
failures split cleanly into the 21 environment failures above plus 3 genuine
Chromium failures that pass in isolation, i.e. timing, not parallelism.

I should have read the actual failure text before explaining it. The error said
"Executable doesn't exist" in plain sight.

### What was hiding behind the missing browser

Installing WebKit exposed a second layer: **10 WebKit touch tests failed for a
real, interesting reason** — and every one of them was a *harness* limitation,
not an app defect:

`newCDPSession` exists only in Chromium. WebKit cannot receive real injected
touch, so those tests fell back to synthetic `PointerEvent`s. Two consequences,
both now handled honestly:

- Three tests asserted that the browser fires `pointercancel` on a steep
  diagonal gesture. Synthetic events **bypass native gesture recognition
  entirely**, so no cancel is ever delivered and the assertion was really
  asserting "the harness failed to simulate the browser". They now assert only
  what is engine-independent, and say plainly why.
- One test, `fabnav-swipe`, moved a **fixed 48px** and expected the page to
  change. Measured tab pitch on a 390px screen is **~71px**, so 48px released
  the indicator *inside* the dead zone around the midpoint — and the app
  correctly read that as "a nudged thumb" and kept the current tab. **The app
  was right; the test was wrong.** It had only ever passed in Chromium by
  coincidence of layout. The gesture is now sized from the measured geometry,
  the same discipline `navIndicatorDrag.ts` already used.

  This is the clearest example in this project of a passing test that was
  measuring its own assumption rather than the product.

### The honest limit

A green WebKit run is evidence about **our logic**, not about iOS. Synthetic
events never touch WebKit's native gesture arbitration — the layer that decides
scroll-versus-drag and raises the link callout on a real phone. Only a real
iPhone verifies the gesture itself. That remains open.

### The recurring lesson: a wait that asserts instead of waits

The failures above were "fixed" several times each, and the early attempts were
**worse than the symptom**. That is worth recording, because it is easy to
repeat.

The honest bugs were real — a test sampling a moving target, a test racing a
render. Both tempt you to add a wait. But a wait has three failure modes:

| | Problem | Example |
|---|---|---|
| too short | still races | the original flakes |
| **too strict** | now asserts a duration the test has no business knowing | "the sheet stopped within 120ms" — failed on **all four** viewports, because the animation is simply longer than that |
| too narrow | waits for the wrong state | waiting for a result row in tests that *deliberately* produce none — broke two previously-passing tests |

The fix that worked was always the same idea: **stop guessing, and ask the thing
that already knows.**

- The sheet runs a named CSS animation, `sheet-in`, so the test waits for its
  `animationend`. No constant, no polling, and it cannot be wrong on a slow
  machine.
- The search page renders `data-testid="searching"` with `aria-busy` **while a
  query is in flight**, so the test waits for *that* to clear.

Both earlier attempts at the search wait tried to enumerate what the answer
might be — a hit, an empty state, a too-short query, an ambiguous one, a rate
limit, a transport failure. Each time I missed one and broke a different test,
including the two most important in the file. **Enumerating outcomes is the
wrong shape of question.** Asking "is this still pending?" has no such failure
mode.

A `waitForTimeout(N)` in a test is an admission of not knowing when the app is
ready. It is sometimes fine. It should never be load-bearing.

### And the one that was not a test bug at all

After all of that, a **different** test failed on each run. That pattern was the
real diagnosis: these were not flaky assertions but correct tests running out
of wall clock.

Playwright defaults to roughly half the CPU count, and the suite runs the whole
spec set for **two** browser projects. On a two-core runner that is real
oversubscription. The 45-second per-test budget had been sized back when only
Chromium ran, and never fit once both engines executed in parallel.

Fixed at the harness level rather than per test: budget raised to 90s, workers
capped at 2 so both engines stay covered without thrashing.

**The lesson I should have applied many attempts earlier:** when a *different*
test fails each run, stop fixing tests. That is the signature of an environment
problem, and no number of individual corrections will clear it.

---

## Open items, in plain language

### E-010 · The menu bar could not be dragged — it had nowhere to go

**Status:** FIXED · **Affects:** the one piece of navigation every supporter
uses · **Found 2026-10-03 · Root cause measured, not guessed**

**What supporters reported.** The bottom menu could be tapped but not dragged.

**The cause was a single CSS line, not the gesture code.** `.fabnav` was
declared `width: min(100% - 32px, 440px)` — that is the **full** width between
the two 16px margins. Measured in Chromium at three phone widths:

| viewport | bar width | horizontal travel |
|---------:|----------:|------------------:|
| 320px | 288px | **0px** |
| 390px | 358px | **0px** |
| 430px | 398px | **0px** |

A control with zero available travel cannot be moved, however correct the
pointer handling is. The gesture code was never given a chance to fail; there
was simply nowhere for the bar to go.

**Why it looked intentional.** The file header stated the bar was modelled on
the iOS WhatsApp tab bar and "does NOT move with the finger", and the CSS said
"no Liquid Glass". That was a deliberate prior decision — but it meant the
dragging reported as broken had never actually been built.

**The fix.** A **press-and-hold (~320ms) then drag** now repositions the bar,
keeping the existing flick-to-navigate gesture intact. The pill is narrower
(`--fabnav-w: 260px`), which is what creates 98px of travel on a 390px phone.
Position is stored as *ratios*, so it survives rotation; hostile or corrupt
stored values fall back to centre-bottom rather than stranding the bar.

**A second, worse bug found while verifying.** The bar was centred with
`transform: translateX(-50%)`. JavaScript writes an absolute `left`, but cannot
overwrite a CSS transform — so once dragging began, the shim still applied and
pushed the bar **off-screen**. Measured: `x = -16px` at rest, `x = -114px` after
a drag. Centring now lives in `left` alone. This would have shipped as "the
drag is broken" for a completely different reason.

**Verified in Chromium at 320/390/430/844px:** the bar drags, clamps to the
margins, stays below the header, persists across reload, and stays legal after
rotation. **Not yet verified on real iOS or Android hardware** — the long-press
timing in particular needs a human check with a thumb.

**SUPERSEDED 2026-10-03 by E-013.** The press-and-hold trigger is gone, and so
is horizontal travel. Two things in this entry are now historical, not current
behaviour:

- **The hold is no longer the drag trigger.** It is a fallback for a
  *stationary* press only. The trigger is now **vertical movement**; horizontal
  movement is the navigation swipe. A hold could not be trusted as the primary
  trigger because it made the drag conditional on a timing guess (see E-012).
- **There is no horizontal travel and no horizontal position.** The bar is
  always horizontally centred and drags only up and down, per the 2026-10-03
  requirement. The narrow pill that created *horizontal* travel is now just how
  the bar looks; vertical travel comes from the `--fabnav-top: 56px` band down
  to the resting bottom position, which is roughly 300px on a 390px phone.

The centring lessons from this entry still stand and were extended by E-013:
`transform` cannot be overwritten by JS, and *visual* measurements differ from
*layout* measurements while the bar is scaled up.

### E-012 · The drag still did not work on iOS — the callout ate the gesture

**Status:** FIXED · **Found 2026-10-03 · Cause reasoned, not yet confirmed on
hardware**

Human testing after the E-010 deploy: tapping worked, dragging still did not on
iOS. Chromium was green throughout, which is the trap this repo has already
fallen into once (E-004).

**Three iOS-specific defects, none of which Chromium can reproduce:**

1. **The link callout (the primary cause).** WebKit raises an "Open in New Tab
   / Add to Home Screen" menu after a stationary press on a **link** — roughly
   500ms. The bar is five real `<a href>` elements, so a press-and-hold landed
   on one by construction. The callout fires `pointercancel`, which ends the
   gesture before a drag can begin: the bar never moves and the user gets a
   menu instead. `-webkit-touch-callout: none` now suppresses it, declared on
   **both** `.fabnav` and `.fabnav-link` because the property is not inherited
   and the link is what the thumb touches — the same trap as `touch-action`.

2. **A hold long enough to invite it.** The 320ms hold was chosen for
   disambiguation, not with the callout in mind. On iOS the hold is now
   `HOLD_MS_IOS = 90ms`, chosen by capability (`maxTouchPoints > 1` plus a Mac
   platform) rather than user-agent, because **iPadOS 13+ reports as
   "MacIntel"** and a UA check would miss exactly the devices most likely to be
   used two-handed.

3. **A cancelled drag stranded the bar.** `pointercancel` returned early,
   leaving a stale `translate3d` with no `left`/`top` to fall back on — the
   "it half-moved then stopped" symptom. A cancel now settles to a legal
   position and never carries momentum into an edge snap.

Also corrected: `measureTrack` used `window.innerHeight`, which on iOS Safari
reports the viewport with toolbars **hidden**, so the travel band was larger
than the visible area. It now prefers `visualViewport.height`.

**Why Chromium could not catch any of this:** it has no link callout, so
emulated touch never produces one; and `innerHeight` equals the visible height
there. The regression tests therefore assert the *contract* — the property
ships in the CSS, the hold is far below 500ms — rather than claiming the
hardware behaviour is fixed. Note the CSS assertion had to read the
stylesheet **text**: Chromium parses `-webkit-touch-callout` as unknown and
drops it, so it never appears in `rule.cssText`.

**STILL NOT VERIFIED ON REAL iPhone/iPad.** The reasoning is specific and
testable by hand, but "reasoned from documented WebKit behaviour" is not
"observed". Needs a thumb on a real device before this can be called done.

### E-013 · The bar was never actually centred while it was lifted

**Status:** FIXED · **Found 2026-10-03 · Caught by the centring requirement,
not by any gesture test**

New requirement: the bar must be horizontally centred at all times and drag
only vertically. Four defects followed from enforcing that.

**1. The visual box is not the layout box — the real bug.** `data-lifted`
scales the bar to `1.035`, and `getBoundingClientRect()` reports the **visual**
box: 269.1px where the bar is 260px. Every re-centring that read the rect
therefore computed `(390 - 269.1) / 2 = 60.4` instead of `(390 - 260) / 2 = 65`
and placed the bar **9.1px left of centre** — but *only while lifted*. It
looked perfect at rest, which is why nothing caught it. All measurements now
go through `layoutWidth()`/`layoutHeight()`, which use `offsetWidth` /
`offsetHeight` and ignore transforms. This is a genuinely hard trap: a
measurement that is correct 95% of the time and wrong exactly when it matters.

**2. Vertical travel was released instead of dragging.** After pivoting to
vertical-only I left the old rule in place — "vertical goes to the page" —
which was correct for a *horizontal* drag bar and is now exactly backwards. The
axis test is now: **vertical → reposition, horizontal → navigation swipe.** No
timer involved, so no timing value can break the drag.

**3. The stationary-press hold could steal a swipe (a real race).** The hold is
a fallback for a finger that never moves, but the first `touchmove` can arrive
**late**: under CPU load, 8 undelayed touchmoves put it past the 90ms touch
hold. The hold then promoted the gesture to a drag before the axis had ever
been evaluated, and a horizontal flick that should have navigated did not.

The signature was the confusing part — **the test passed when run alone and
failed in the full suite.** That is precisely what a race looks like, and it is
why guessing at it from the failure message would have been wrong. The hold is
now **revocable**: while the finger has travelled less than
`DRAG_THRESHOLD_PX` horizontally the classification is re-checked, and if the
travel turns out to be mostly sideways the gesture is handed back to the swipe
handler, the bar re-placed and the stale transform cleared. Pinned
deterministically by *"a DELAYED horizontal flick is not stolen by the
stationary-press hold"*, which forces the race instead of hoping for it.

**4. Dead code from the pivot.** `movedAt` was written and never read;
`--fabnav-min-travel` and the horizontal half of `Track`/`Dock` are gone.
`isSwipeCommit` is still live — it gates the swipe commit in `onPointerUp`.

**Lesson worth keeping:** `getBoundingClientRect()` returns the box *after*
transforms; `offsetWidth`/`offsetHeight` return the box *before* them. For
anything layout-related — centring, sizing, travel — use the layout box.

### E-014 · "Passes alone, fails in the suite" means a race, not a bad test

**Status:** APPLIED (rule) · **Recorded 2026-10-03**

A test that passes in isolation and fails under load is the clearest possible
signal that something is timing-dependent. Two distinct causes showed up in this
session with the same symptom:

- a genuinely correct test whose subject was being decided by a **timer**
  (E-013 defect 3);
- a real defect where the **layout measurement** was wrong only in the lifted
  state (E-013 defect 1).

Do not "fix" such a test by relaxing it, and do not re-run it hoping for a
different answer. Re-run the suite to get the failure *under load*, and
separately force the timing deterministically so the test pins the race rather
than the machine's mood. A timing-sensitive test that does not deterministically
reproduce its own timing condition is not a regression test.

### E-011 · A green workflow run does not mean the Gemini probe succeeded

**Status:** RESOLVED (recorded 2026-10-03) · **Affects:** operational reading

The availability probes always exit 0 by design, so **every** scheduled run
reports `success` regardless of what Gemini replied. Reading run status as a
health signal is wrong. The real answers are in the logs:

| UTC hour | probe | HTTP |
|---------:|-------|-----:|
| 03 | availability ping | **200** |
| 05 | chat question | 503 |
| 07 | availability ping | **200** |
| 09 | chat question | 503 |
| 11 | availability ping | 503 |
| 13 | chat question | 503 |
| 15 | availability ping | **200** |
| 17 | chat question | 503 |
| 19 | availability ping | 503 |
| 21 | chat question | 503 |

The ping succeeded 3 times in 5; the chat probe has **never** returned 200.
Production is unaffected and still correct: `app.json` reports
`gemini: "failed"` and every event is `rss-description`. **B-004 stays
unvalidated.**

**What the alternating design proved.** At 15:00Z the ping got a 200; at
17:00Z the chat probe got a 503 with only one request spent in between — far
from the 20/day ceiling. So **quota is ruled out** as the cause of the chat
failures, by evidence rather than argument. The 503 body reads `UNAVAILABLE`
/ "high demand" with no `RESOURCE_EXHAUSTED`, which is categorically different
from the quota 429 (`limit: 20`). Always read the body, not the status code.

---

### B-006 · The news list is nine days out of date

**Status:** OPEN · **Affects:** what supporters read every day · **Found 2026-09-30 · Cause measured 2026-09-30**

**What supporters see right now.** The newest article in the app is dated
**2026-09-20**. Today is 2026-09-30. The six items on screen are:

```
2026-09-20  Gustav Lindgren: "Det kändes väldigt bra från första minuten"
2026-09-19  BK Häcken åker till Kalmar – här är matchtruppen
2026-09-11  Julius Lindbergs kvitteringsmål gav delad pott mot Mjällby
2026-09-11  Stötta BK Häcken när du streamar Allsvenskan på TV4 Play
2026-09-11  Fredagsmatch inleder matchtröpehelgen – besöksinformation
2026-09-10  Matchtruppen inför Mjällby på Nordic Wellness Arena
```

**The feeds are not broken.** Every feed reports `ok`, and a manual fetch on
2026-09-30 returned current Häcken headlines — including a Champions League item
and a Europa item. So this is **not** a fetch failure. The overnight job
collected **96 articles and kept 6**:

```
news: 6 candidates, 90 dropped before Gemini, 14 excluded as not men's-team news
```

**What we do not yet know.** *Which* rule discarded the other 90. The nightly
log prints only the total, not a per-reason breakdown, so the cause is not
established. Candidates in `newsPrefilter.ts` include the 45-day window, the
hard-exclude list (season tickets, adverts, shop, opening hours) and the
"no Häcken relation" rule. None of the six survivors would match the hard-exclude
list, so that is **not** the whole story.

### MEASURED 2026-09-30 — cause established

Running the real `prefilterNews()` against the live feeds, four feeds, 89 items:

```
fetched total: 89      kept: 23      dropped: 66

DROP REASONS:
   65  no Häcken relation
    1  general allsvenskan, no Häcken relation
```

**One rule discards 98% of what it drops, and it is working correctly.** Every
one of those 65 is general football — Djokovic, Ronaldo, Damkronorna, a Berlin
marathon, Swedish golf. Dropping them is right. The filter is not broken.

**So the real defect is upstream of the filter.** The feeds themselves only carry
~23 Häcken-relevant items per fetch, and a feed only exposes its most recent
entries. By the time the nightly runs at 03:30 UTC, the freshest items are hours
old and the previous night's have scrolled off. The pipeline is not discarding
today's news — **it is never offered much.**

That is the finding. It inverts the earlier reading in this entry, which blamed
the prefilter. The prefilter is doing its job.

### What the 23 kept items look like

```
2026-09-30  Sportbladet   Storförlust hemma mot Juventus för Häcken i CL
2026-09-30  SVT Sport     Häcken med målvaktsdebutanten Hanna Karlsson nollat igen
2026-09-30  SVT Sport     Hanna Karlsson, 16, gör startdebut för Häcken – mot Juve
2026-09-30  BK Häcken     Juventus FC kommer till Göteborg – detta händer…
2026-09-29  BK Häcken     Tuva Ölvestad: "Det är en ära att få göra detta med mina…
2026-09-27  BK Häcken     Europaspecial – lär känna Hanna Karlsson
...
2026-09-11  BK Häcken     Stötta BK Häcken när du streamar Allsvenskan på TV4 Play
2026-09-11  BK Häcken     Fredagsmatch inleder matchtröpehelgen – besöksinformation
```

Current, real, men's-team Häcken news is present and passing. Note the two
secondary-source items that survive **only** because a current player's name
appears — *"Hanna Karlsson"*, *"Tuva Ölvestad"* — never the word "Häcken". The
`classifyRelevance` path added earlier is doing real work.

**The residual quality problem is separate and smaller:** the last two entries are
a streaming advert and stadium information. They survive because
`publisher === "BK Häcken"` bypasses the "no Häcken relation" test
(`newsPrefilter.ts`), and the hard-exclude list does not match them. That is a
narrow, fixable gap — not the cause of the staleness.

### Why supporters still saw nine-day-old news

The nightly log for 2026-09-30 reports `6 candidates`, yet the same code on the
same feeds now keeps 23. The difference is **when** it ran: at 03:30 UTC the
Champions League items did not exist yet, and the day's news had not been
published. A once-daily fetch at 03:30 samples one narrow slice of the news
cycle.

### Next action, in order

1. **Fetch more often than once a night.** Everything else is secondary while the
   feed is only sampled at one hour. Two or three runs a day would capture items
   that exist for a few hours each. **Still not implemented** — the root cause is
   measured and documented, but no code changes yet.
2. ~~**Report the drop breakdown in the nightly log**~~ — **DONE 2026-09-30,
   `a1d4878`.** See "per-source ingest diagnostics" below.
3. **Only then** narrow the club-administration items.

**Do not widen the 45-day date window.** It is not the constraint; the constraint
is *when* we look, not *how far back*.

### DONE 2026-09-30 — per-source ingest diagnostics (`a1d4878`)

Action 2 above is now implemented. The nightly log gained a per-source
breakdown showing **fetched / kept / dropped, with drops broken down by
reason**, and explicitly flags any source that fetched items but contributed
nothing:

```
    BK Häcken         fetched  23  kept   6  dropped  17  (no Häcken relation 17)
    Göteborgs-Posten  fetched  45  kept   0  dropped  45  (...)  <-- ZERO CONTRIBUTED
    news ingest by source: 8 sources, N fetched, M kept — 1 source(s) returned items but contributed NOTHING: Göteborgs-Posten
```

**Why this was needed.** `freshness.sourceStatus` reports a source `"ok"`
whether it contributed 20 articles or none, and the pre-existing log printed
only a *total* drop count. Together those two signals were ambiguous: a source
that fetched successfully and contributed nothing was indistinguishable from
one feeding the pipeline normally. That ambiguity is why B-006 took hours to
diagnose instead of minutes.

**Where it lives.** `pipeline/src/ingestDiagnostics.ts` — **not** in `run.ts`.
`run.ts` calls `main()` at module scope, so importing it from a test would
execute the live pipeline with real network fetches. Same trap as
`geminiSemanticEval.ts`. The logic is pure functions over handed-in data;
`run.ts` calls it. **7 new tests, 349 → 356.**

**Proof it changed no filtering.** `git show a1d4878 -- pipeline/src/run.ts` is
**+19 lines, zero deletions** — no existing line altered. Not one candidate is
kept or dropped differently. `app.json` was not regenerated; served and
committed hashes both `c8e247cb…`.

### DONE 2026-10-05 — the counts are now visible in the app (`c3c71ca`)

The diagnostics above lived only in the nightly's console output, which is gone
by morning and invisible to a supporter. The app now shows the same numbers:

- **Settings → Nyhetskällor**: each feed shows how many articles it actually
  contributed ("3 av 20 artiklar behölls"), with an **i** button explaining in
  plain Swedish what the source does and what breaks without it. The button is
  a real tap target, not a hover tooltip, because this app lives on phones.
- **Teknisk information → Mätlogg**: per-publisher counts under the rolled-up
  feed row, and a table showing kept/fetched per source across the last eight
  nightly runs. A run from before the measurement existed renders as **"—"**;
  a source that answered and contributed nothing renders as **0**. Those are
  different facts and the UI keeps them different.

**First real numbers (2026-10-05):** 143 fetched, 6 kept — BK Häcken 3/20,
Fotbolltransfers 3/20, and **six feeds contributed nothing**: Sportbladet 0/39,
Expressen 0/20, SVT Sport 0/20, Göteborgs-Posten 0/13, Allsvenskan 0/10,
Bollsvenskan 0/1. Every one of them reported "ok". That is the ambiguity this
feature exists to make visible.

**Honesty rules enforced by tests.** "Not measured" must never render as 0
(unit test on `noteSourceArticles`, e2e on the dash cell). A non-article
service (sportomedia) shows "Ej mätt", not "0 artiklar". A new feed with no
description fails `sourcePurpose.test.ts` loudly instead of rendering a
generic row.

**Two things found while building it.** There is a **second filter stage**,
`menRelevantNews()`, which runs *after* the prefilter and removes women's-team
items. Without accounting for it the per-source arithmetic would not reconcile,
so those exclusions are reported under the reason `not men's-team news` and a
test asserts `kept + dropped == fetched` per source. The builder also routes
unattributable drops into an explicit `(unattributed)` bucket and any
arithmetic remainder into `unaccounted`, so totals stay honest rather than
silently vanishing.

**Verified in a real nightly (2026-10-06, run `37410604070`).** The log printed
the full per-source breakdown with the `ZERO CONTRIBUTED` flag on six sources
(Sportbladet 0/39, Expressen 0/20, SVT Sport 0/20, Göteborgs-Posten 0/43,
Allsvenskan 0/10, Bollsvenskan 0/1) and the reconciled total: *8 sources, 173
fetched, 6 kept, 167 dropped*. The arithmetic held in production, not only in
synthetic tests.

### DONE 2026-09-30 — added the Fotbolltransfers club feed (`2ba0f78`)

A seventh source now covers the transfer and contract news the general sports
feeds miss entirely:

```ts
{ url: "https://fotbolltransfers.com/rss/klubbar/27", publisher: "Fotbolltransfers" }
```

Found via the `href="/rss/klubbar/27"` link the club page declares — **not** by
guessing paths. Guessing fails here: `/rss` and `/nyheter/feed` both return
**HTTP 200 with a full HTML page and zero RSS markers**, and `/feed` and
`/rss/klubbar/27/nyheter` return 404. A status-code-only check would have
accepted two HTML pages as working feeds. `fetchRss` checks `res.ok` *and*
parses for `rss`/`feed`, so it rejects them correctly.

Verified end to end — 20 items fetched, 6 survive the prefilter:

```
2026-09-28  "Krävs för att BK Häcken ska fortsätta vara konkurrenskraftiga"
2026-09-17  LISTA: Kontraktsläget i BK Häcken
2026-09-11  "Jag hoppas verkligen att jag kan överbevisa dem"
2026-09-04  Officiellt: Lämnar Häcken för division 2-klubb
2026-09-02  Officiellt: BK Häcken lånar ut Sanders Ngabo
2026-09-02  Uppgifter: Sanders Ngabo lämnar Häcken
```

Real gaps filled: **Sanders Ngabo** and a **division-2 departure** appear in no
current feed. 14 of 20 are correctly dropped as general Allsvenskan or
unrelated — the prefilter is doing its job here too.

**Still 2 days stale** (newest item 28 Sep), so this does **not** fix the
staleness. It adds a source that needs the same fetch-more-often treatment as
the rest.

---

### ADDED 2026-09-30 — Göteborgs-Posten, and one source that could not be added (`c15d9c9`)

An eighth source, for **regional/local Häcken coverage** the national sports
feeds structurally cannot carry:

```ts
{ url: "https://www.gp.se/rss", publisher: "Göteborgs-Posten" }
```

`"Göteborgs-Posten"` was **already registered** in `PUBLISHER_ROLES` as
`"secondary"` — the repo had anticipated this source. No role wiring was needed.

**Verified:** HTTP 200, `text/xml`, 45 items, freshest `pubDate` 2026-09-30
19:22 GMT, and confirmed through the real `fetchRss()` (`ok:true, items:45`).

**Two traps, both worth remembering:**

1. **The server sends GZIP while declaring `content-type: text/xml`.** A plain
   fetch without decompression yields binary, and a naive `<rss` marker check
   reports "0 RSS markers" — a **false soft-404 negative**. This is the same
   class of trap as fotbolltransfers, but inverted: there, HTML returned 200;
   here, a real feed looked empty.
2. **Yield is low by design: 3 of 45 items mention Häcken.** This is the
   **front-page** feed. No sport feed exists — `/sport.rss`→404,
   `/sport/feed`→410, `/arkiv/sport.rss`→404 — so the front page is the only
   option. The 3 that survive are local coach/supporter press ("Häckens plan –
   så ska storkubbarna vältas") that no other feed carries. **Do not "fix" this
   later by expecting article density** — the trade-off is intentional and
   documented in the code comment.

**Not live yet.** The feed has **no effect until the next `data-update.yml`
nightly run**, and `app.json` contains zero GP articles as of this writing. The
deploy of `c15d9c9` was verified **data-neutral**: served and committed
`app.json` hashes identical at `c8e247cb…`, and the client bundle
(`index-B9Si6Jzq.js`) was unchanged — correct, because `RSS_SOURCES` is
pipeline-side and never enters the bundle.

#### fotbollskanalen.se — identified, NOT added

The AI Studio app listed this as a source. **There is no feed.** Every candidate
returns HTTP 200 with **Next.js HTML and zero items**: `/rss`, `/feed`,
`?feed=rss2`, `?feed=rss`, `?feed=atom`, `?rss`, `/arkiv`, `/rssfeed`.

The trap: `/min-feed` is declared as an `href="..."` in the page HTML, which
makes it look authoritative. **It is a web page, not a feed.** The site is
Next.js + Sanity (`cdn.sanity.io` in its image URLs).

**Getting this source requires scraping, not configuration.** That is a
different piece of work with different failure modes, and it is **not** part of
B-006. It was left undone deliberately rather than half-done.

---

### B-003 · News stories never combine sources

**Status:** OPEN · **Affects:** what supporters read every day

**What happens today.** The app finds Häcken-related articles and shows each one
as its own card. On the morning of the Kalmar match, five separate outlets
covered the same 5–0 win. A supporter scrolling the news layer sees five cards
that all say roughly the same thing.

**What it should be.** One card per real-world event. When several outlets cover
the same thing, the card shows one summary plus every source, so a supporter can
trust it more, not less — and does not have to read the same news five times.

**Why it is not done.** Grouping differently-worded headlines automatically is
genuinely hard, and doing it badly produces a *worse* mistake: one card claiming
to be about something it is not. That exact failure happened in production (see
**B-004**). Rather than ship something unreliable, the app currently shows
everything separately. Single-source is honest; wrongly-merged is not.

**What closing it needs.** A grouping method that has been shown, on real data,
not to merge unrelated stories. The Gemini-based approach exists and has a
corrected prompt, but it has not yet been proven to work — see **B-004**.

**Acceptance:** a card in the live app carrying two or more sources, each with
its own outlet name, headline and link.

---

### E-005 · A departed player still shown as at risk of suspension

**Status:** DONE — verified in production 2026-10-01 · **Affects:** the "Kortläget" card list

**What happens today.** Amor Layouni has left BK Häcken. The app still lists him
under "players to keep an eye on", showing two cautions from earlier in the
season. Those cautions are real and should not be deleted — the season record is
history. But listing a player who no longer plays here as a current risk is
simply wrong.

**What it should be.** Retain his row and his two cautions, but mark him as no
longer at the club rather than counting him among current players to watch.

**RESOLVED — verified in production 2026-10-01.** Served `app.json` shows
Layouni `status: "departed"`, `departed: true`, with his history preserved
(`warningCount: 2`, both `relevantWarnings` intact). 18 ledger entries,
`cardMatchesInspected: 22`. No row disappeared — the acceptance condition held.

---

### N-001b · iPhone search field shifts the page sideways

**Status:** OPEN — needs physical-device check · **Affects:** iPhone users only

**What was reported.** On an iPhone 13, focusing the player search field made the
surrounding layout jump horizontally.

**What we know.** Automated checks on the deployed app at iPhone 13 and iPhone SE
sizes found **no** sideways movement — no scroll range, no layout shift, and the
known iOS trigger (a form field under 16px, which makes Safari zoom on focus) is
already guarded against in the stylesheet.

**Why it is still open.** The tests assert invariants that hold on any browser.
An invariant passing in a desktop emulator is **not** the same as observing the
defect gone on the device where it actually happened. This is a known trap: the
original swipe-to-dismiss bug (**E-004**) was invisible to automation and only
appeared on real hardware.

**Next action:** open the deployed app on the physical iPhone 13, tap the search
field, and watch whether the layout moves sideways.

**Do not mark this accepted because automated tests pass.**

---

### N-001a · Match statistics are not shown

**Status:** OPEN, waiting on a data source · **Affects:** the match sheet

**What happens today.** Opening a finished match shows the goalscorers,
substitutions and cards. It does not show possession, shots or corners, and says
so honestly rather than showing a guess.

**Why.** A previous version inferred these numbers from the timing of goals. That
was removed deliberately — inferred statistics are fabricated statistics, and a
supporter would have no way to tell them from real ones.

**What closing it needs.** A reliable source of real match statistics. Until one
exists, the honest absence is the correct product behaviour.

---

### Former-player details · photos, transfers, statistics

**Status:** LARGELY CLOSED 2026-10-06 — Wikipedia narrative added, the five
device-reported UX defects fixed; transfers/contract remain open

**What happens today.** The player sheet shows, when the sources record it:

- **Wikipedia narrative** — the lead paragraph of the Wikipedia article ABOUT
  THIS EXACT ENTITY, found via the sitelinks Wikidata already returns and
  verified by `wikibase_item`. This is the fix for "the data is lousy": the
  article says what the player is doing NOW ("spelar för PAOK") and tells the
  career story the structured claims never will. One request per open, cached
  for the session; a null result is cached too.
- **Photo** — full image, no crop (the first version cut heads off with
  `object-fit: cover`).
- **Position, career timeline, national teams** — as shipped 2026-10-05.

**The five device-reported UX defects, all fixed 2026-10-06:**

1. **Sheet covered the header** — a tall sheet slid under the translucent
   banner, hiding its own title. The sheet is now bounded by the chrome on
   BOTH sides (`--chrome-top` mirrors `--chrome-bottom`).
2. **Images cropped** — `object-fit: cover` with a hard max-height cut the top
   of portraits. Now shown in full.
3. **Favorites were a dead end** — the snapshot stored only name and dates, so
   opening a starred player showed an empty card and the user had to search
   again. The FULL card is now stored, and opening a starred player triggers a
   background refresh that replaces the card when fresh data arrives (old data
   is kept if the refresh fails).
4. **Results were invisible on a phone** — they rendered below the favourites
   list, under the on-screen keyboard. Results are now a dropdown attached to
   the search box, in the band the keyboard never covers.
5. **Exact spelling was required** — search was submit-only. Now it fires
   400ms after typing stops (Wikidata's index is prefix-based, so "jere"
   finds Jeremejeff), with the session cache absorbing repeats.

**Search forgiveness, measured 2026-10-06.** The prefix index alone was not
enough, so a cirrus full-text fallback (`query* haswbstatement:P106=Q937857`)
fires whenever the primary path returns no footballers. What each strategy
actually covers, all measured against the live API:

- **Primary path** (`wbsearchentities`): full names, diacritic-stripped
  ("tofting" → Tøfting, first hit), and multi-word partials ("Alexander Jere"
  → direct hit).
- **Cirrus fallback**: short single-token prefixes. "bjar" → Bjärsmyr
  (position 16 of 50); "jere" → 8 real footballers (Doku, Frimpong, Recoba…)
  where the primary path surfaced Jeremy Bentham, Corbyn and Irons.
- **Measured limitation**: Jeremejeff himself sits at position 86 of 335 for
  `jere*`, so he appears from "jereme" (6 chars, via the surname fallback)
  but not from 4 chars. A missing-letter typo ("jeremejev") matches other
  real people (the Eremeevs) and is unrecoverable from any Wikidata endpoint.
  These are index limitations, not code gaps.

**The identity trap worth remembering.** A Wikipedia title match is NOT an
identity match: "Mats Hedén" on sv.wikipedia is a MUSICIAN (Q5795456); our
footballer is Q103846058. Every summary is checked against `wikibase_item` and
a mismatch is discarded — showing a musician's biography beside a footballer's
stats is exactly the confident-wrong-answer this app refuses to ship.

**The infobox layer — the structured data Wikidata does not have
(2026-10-07, `dedaa51` + `64e124c`).** The narrative layer fixed "what is the
player doing now", but the structured fields stayed thin because Wikidata's
claims are thin. Measured on the user's own examples:

- Mats Hedén (Q103846058): P2048 (height), P413 (position) and P54 (career)
  ALL ABSENT in Wikidata — the card showed three honest gaps. His English
  Wikipedia infobox has all of it.
- Bénie Traoré (Q106464198): P54 has one stint with NO year qualifiers —
  "????–???? BK Häcken". The infobox has the whole career.
- Martin Ericsson (Q602051): Wikidata's P582 says 2012 — the "career cut
  off at 2012" the user reported. The infobox says 2012–2016.
- Jeremy Agbonifo: height but no position, one unqualified stint. The
  infobox has Ytter, vänsterfotad, and every loan.

The fix reads the lead-section wikitext (`action=parse&prop=wikitext
&section=0`, CORS-open, ~0.8s, one request per language, cached 30 min) and
parses the infobox with a brace-AND-link-depth-aware walker — a pipe inside
`{{...}}` or `[[a|b]]` is not a field separator (the `[[a|b]]` case broke
Traoré and Hedén before it was caught by probes). National-team rows use the
`{{hff|CIV|u=23}}` template, which raw wikitext leaves opaque; expanding the
WHOLE infobox returns an HTML table (measured), so the templates are
extracted, expanded in ONE batched `expandtemplates` request, and the team
link substituted back.

Identity is chained, never assumed: the infobox is fetched only for the
sitelink title of an entity whose summary already passed the `wikibase_item`
guard — the musician trap applies here too ("Mats Hedén" sv.wikipedia).

**Merge rule and the tie that mattered (`64e124c`).** Wikidata and infobox
data merge per field: height/position prefer Wikidata, career/national go to
whichever list is fuller. The first version broke ties toward Wikidata — and
Ericsson is exactly a tie: both lists have 7 rows, but Wikidata's says
Häcken 2012–2012 while the infobox says 2012–2016 with 109/24. Ties now go
to the infobox, with a provenance note ("Från Wikipedia — Wikidata saknar år
och matcher för de här perioderna") whenever it wins.

**Verified live on the deployed build (`64e124c.816c757`):** Hedén 182 cm /
Defender / 2 stints; Traoré 172 cm / Ytter / Häcken 41·15 → Sheffield →
Nantes (lån) → Basel 60·21 + 2 national teams; Ericsson 2012–2016 Häcken
109·24 with the loan stint marked; Agbonifo 178 cm / Ytter / Vänsterfotad /
5 stints with 3 loans. A manual refresh button (spinning while it works)
clears all three caches and re-fetches — the escape hatch when a stale
null-cache hides new data.

**Search honesty, shipped with it.** The search indicator now names its
stage ("Söker i spelarregistret …", "Söker djupare i registret …", "Hämtar
spelaruppgifter …", "Hämtar klubb- och landsuppgifter …") so a 10-second
cold search shows WHERE it is instead of looking frozen.

**Why not the AI-research route.** Evaluated and rejected (2026-10-05): the
Wikipedia route is free, CORS-open, and auditable. See "Player enrichment —
why not the AI" below.

**What is still open.** Transfers and contract status. Neither Wikipedia's
summary nor Wikidata models them reliably; the honest absence remains.

**Acceptance (met for the shipped fields):** each field appears only when it
comes from a citable source — the Wikidata Q-ID and the Wikipedia article are
both linked in the sheet.

---

## Closed items — what supporters gained

| Item | What it was | Outcome |
| --- | --- | --- |
| **E-001** | The card-watching list was capped at 4 rows while claiming to show 5 | Shows every qualifying player |
| **E-002** | "1 caution left", "3 cautions", "suspended" all appeared separately and repetitively | Grouped into one clear state per player |
| **E-003** | A player who had left the club was counted as a current risk | Removed from the current count |
| **E-004** | Swiping down did nothing on real iPhones (works in emulators) | Works on real touch devices |
| **E-010 – E-013** | The menu bar could be tapped but not dragged, and was never actually centred | Vertical dragging removed as over-engineering; the bar is now a fixed floating pill with a glass indicator that follows the thumb and springs to the nearest destination. The iOS link callout no longer eats the gesture. Superseded in part by **E-015** |
| **E-006 – E-009** | Former-player identity could be wrong or unsourced | Now resolved from live sources, with provenance recorded |
| **B-002** | News cards had no images | Feed supplies them |
| **B-007** | The news archive printed the same date twice — a "2 SEP." heading immediately followed by "2 sep." on the row beneath it | Each day now shows its date once; recent days keep a useful relative heading |
| **E-015** | On a real iPhone the menu was too small to tap reliably, and the selected indicator poked out past the bar's rounded edge | Menu scaled ~50% wider for thumb use; the indicator is now a concentric band with the smallest uniform gap. See the detail below |
| **B-007** | The news archive printed the same date twice — a "2 SEP." heading immediately followed by "2 sep." on the row | Each day now shows its date once; recent days keep a useful relative heading |
| **E-015** | On a real iPhone the menu was too small to tap reliably, and the selected indicator visibly poked out past the bar's rounded edge | Menu scaled ~50% wider for thumb use; the indicator is now a concentric band with the smallest uniform gap |
| **B-005** | The overnight data job could finish successfully and never actually publish — data silently went stale for two days | Deploy guard now proves committed bytes match served bytes |
| **E-016** | The measurement log under the cog wheel was unreadable on a real iPhone — the value grid was crushed to 24px and labels wrapped mid-word | Root cause was a **CSS class-name collision**, not a sizing bug: `.mrow` already belonged to the archive match list and its `display: flex` was silently inherited. Cell width 24px → 160px, measured at 390px |
| **E-017** | A source that is switched off showed "1 anrop" beside its "Ej påslaget" pill | A call that never left the machine is not a call. `calls` now counts real attempts only, pinned by an invariant test that the per-service counts must sum to the run total |
| **B-010** | CI had been red for 17 runs and I explained it as "tests are parallel-sensitive" | **That explanation was wrong.** Real causes: WebKit was never installed (21 failures, nothing tested), plus a 45s budget and uncapped workers that never fit two browser projects on one runner. Both fixed; CI run `37264656883` is **green** |
| **B-011** | WebKit touch tests asserted things a synthetic event *cannot* prove, and one sized a gesture to a wrong hardcoded pitch | Assertions scoped to what each engine can actually verify; the gesture is now sized from measured geometry. The app was correct — the test was wrong |

---

## Known limits — honest answers to "why doesn't the app do X?"

- **No match statistics.** Deliberate. See **N-001a**.
- **No detailed former-player biographies.** Deliberate. Fields appear only with a
  trustworthy source.
- **Some former players show no photo.** Photos are sourced, not uploaded or
  guessed.
- **News never combines sources today.** A known quality gap, tracked as **B-003**.
- **The news feed is smaller than everything published about the club.** The
  deterministic filter is deliberately conservative (women's coverage must not
  leak in), and that conservatism drops some genuine men's articles too —
  measured as **B-012**. The semantic layer that could fix both at once is
  blocked on provider reliability (**B-008**, **B-013**).

---

## Do not

- **Do not hand-edit the data file** (`public/data/app.json`). It is generated.
  Editing it to make a problem disappear destroys the evidence that the real fix
  works.
- **Do not re-enable the experimental AI news grouping in production.** It was
  switched off after it produced false merges, and the corrected version has not
  been proven safe yet. See **B-004** in the technical archive.
- **Do not run the data pipeline casually.** It rewrites live content.
- **Do not mark the iPhone search issue fixed** without checking the real device.
- **Do not read the visitor numbers as-is before E-023 item 1 is done.** Our own
  visits are counted until the `umami.disabled` flag is set in each browser used
  for development. The numbers become meaningful only after that.

---

# Engineering status (technical)

*Everything below is for engineers. The sections above are the business view.*

## Status at a glance

| Item | Status | Notes |
| --- | --- | --- |
| **B-029** | **OPEN — not started** | Wikidata identity gate for homonym false positives. Ground truth, measured solution and a 7-step plan are in `continuation.md`. **Zero lines of code written.** The false positive it targets (Expressen's "Kalmar bröt den tunga sviten", which quotes the *other* Sebastian Ohlsson) is present in the served `news` array but absent from `newsEvents`, so it is currently invisible — see **B-030** |
| **B-030** | **OPEN — measured, not fixed** | **The display gap.** `news` is accumulated across runs but `newsEvents` is rebuilt from *this run's* candidates only, and the app renders `newsEvents`. Measured on the served artifact 2026-10-23: **10 of 41 articles are in `news` but in no event** — invisible. Also **0 events have more than one source**, because `rss.ts` sets `dedupeKey: link`, so `dedupe.ts`'s `item.dedupeKey ?? key` never fires and every article keeps its own URL as its event key |
| **B-031** | **FIXED 2026-10-23 — not yet deployed** | **Search submitted a stale value.** `FormerPlayers.tsx` called `submit(draft)`, closing over the last *committed* render. Typing and pressing Enter faster than React commits submitted the previous value — `""` on the first search — which then called `setDraft("")`, **wiping the text the user had just typed**, and set the page to idle. Measured at 1 in 8 runs of the session-cache e2e test; 12/12 after the fix. Real user-facing bug on a slow phone, not a test artifact |
| **B-032** | **FIXED 2026-10-23 — not yet deployed** | **CI was red for 8 consecutive runs on two rotting e2e fixtures.** (1) `brief.spec.ts` hard-coded `Kalmar FF` / `0–5` against a file the nightly regenerates; the current last result is `Malmö FF` / `0–1`. The invariant is the *order*, not the fixture, so the expectation now derives from the committed data. (2) `news.spec.ts` capped card height at 220px and CI measured **222.1px** — a real layout defect: `.ncard-meta` had 151px of content box while `"21 okt. · Tidigare spelare"` measures 159px in Chromium, so a `former`-category card wrapped to two lines and grew 14px. The card now abbreviates to `F.d. spelare` and the meta line is `nowrap`. Every card is 208.1px in both engines at every width ≥359px |
| **B-033** | **OPEN — pre-existing, not caused by B-031/B-032** | **WebKit `former-players.spec.ts` is load-dependent flaky.** A *different* subset fails on each full-spec run (observed: 359/367/396/428/474/517/524/552/625/644/655/686/708/717/735 across runs), and each failing test passes 10/10 in isolation. CI reports them as **flaky**, not failed, because `retries: 1` absorbs them. Not root-caused. The original CI log on `94aaf30` already listed 7 of these before any change here |
| **B-003** | OPEN | Live data is **4/4 single-source** (2026-10-06 nightly). UI supports multi-source; the pipeline does not produce it. Depends on a working semantic layer: B-004, now gated on B-008/B-013 |
| **B-004** | OPEN — **UNVALIDATED** | Prompt fixed (`c73b820`) + offline test green. **Zero usable answers in 20+ live attempts.** Gemini: ping 10/21 (48%), chat 0/15 (0%), schedule stopped 2026-10-04. OpenRouter transport works but the free catalog is structurally 429-prone (see **B-008**). **Now gated on B-013 (BYOK) or paid credits** — no free path has ever produced a semantic verdict |
| **E-005** | **DONE — verified in production 2026-10-01** | Served `app.json` shows Layouni `status: "departed"`, `departed: true`, with history preserved (`warningCount: 2`, both `relevantWarnings` intact). 18 ledger entries, `cardMatchesInspected: 22` |
| **N-001a** | OPEN | `MatchDetail.playerStats` declared, never populated. No inferred stats, ever |
| **N-001b** | OPEN | Needs physical iPhone 13 verification. **Automation cannot close this** |
| **B-006** | OPEN — cause **measured**, fix **not implemented** | The prefilter is innocent (65 of 66 drops are general football it correctly rejects). The constraint is *when* we look: the nightly samples the feeds **once at 03:30 UTC**. Fix = fetch more often, not filter differently. Diagnostics are DONE and verified in a real run; the cadence fix is not started |
| **B-006 diagnostics** | **DONE — seen in a real run** (`a1d4878`) | Per-source fetched/kept/dropped-by-reason in the nightly log with a `ZERO CONTRIBUTED` flag, **and observed working in the 2026-10-06 nightly** (six sources flagged ZERO CONTRIBUTED). The same counts are visible in the app since `c3c71ca` |
| **B-008** | **OPEN — transport PROVEN, quality UNVALIDATED, model churn hit** | OpenRouter free tier worked where Gemini did not (same payload: Gemini **0/15**, OpenRouter **1/1**). Since then: the pinned model was **delisted** (404s), fixed by dynamic catalog resolution (`dd8bedb`); verification requests got **429 from the shared upstream pool**; **all 16 free models are single-provider** — no routing resilience exists. Quality on real news: still untested |
| **B-009** | **DONE** | A unit test hardcoded a fixture date and asked the code to compare it to the real clock. At 15:00 UTC on 2026-10-04 the fixture silently became historical and the test began failing on its own — **with no code change**. Because CI and deploy both run the suite, it was **blocking every deploy**. Dates now derive from the clock at call time; no production code touched. Suite is **396/396 green** |
| **B-012** | **FIXED 2026-10-09 — deployed `8b26b28`** | The two-gate mismatch is closed: `menRelevantNews` is now entity-aware, so a name match at Gate 1 is no longer undone at Gate 2. Former players are resolved dynamically from Wikidata (P54 = BK Häcken men's; 305 players, no maintained list) and tagged `former`. Live-verified: Rygaard, Harun Ibrahim shown as men's; Inoussa, Chilufya tagged "Tidigare spelare". Surname-only matching restricted to the current squad after three live false positives (Ljung/Mattsson/Andersen). See the B-012 section |
| **B-014** | **FIXED 2026-10-08 — pending production verification** | A single nightly sample permanently lost a volatile feed's story (GP's "Rygaard om Häckens väntan", published 03:47:07, missed by the 03:48 run). `newsArchive.ts` now accumulates news across runs (21-day retention, 60-item cap, newest-first, fresh wins on URL collision). 8 unit tests. First accumulating nightly is 2026-10-09 03:30 UTC. See the B-014 section |
| **B-015** | **FIXED 2026-10-09 — deployed `1539f98`, verified in production** | Real Häcken news was dropped when the player name appeared only in the URL slug or the article body. Measured on the live Fotbolltransfers club feed: title+summary matched **7/20** items, +slug **11/20**, +body **20/20** (verified against article prose only — the club-nav menu is a false Häcken source). Fix: `evidenceText()` = title+summary+slug+body is the single match surface; a `clubScoped` flag for `rss/klubbar/27` (verified: no women's league exists on that site) replaces only the men's-keyword requirement. Also: `accumulateNews` never re-validated archived items, so 4 stale false positives from an earlier build (Roger Ljung, Britt-Marie Mattsson, 2 ice-hockey stories) were re-published for 21 days — now withdrawn. **No maintained lists**: slug/body are matched, never harvested. See the B-015 section |
| **B-016** | **FIXED 2026-10-09 — deployed `bf7314a`, verified in production** | Stories can now be read in-app, and the four tiles have images. `og:image` was never read (only 4/21 events had a thumbnail) and the generic extractor returned page navigation as "body text". Per-source extractors + `isReadableSource()` allow-list: **bkhacken.se** and **fotbolltransfers.com** are read (both `User-agent: *` / `Disallow:`, neither paywalled); **Expressen is excluded** — paywalled AND Bonnier News' robots.txt prohibits scraping "text, graphics, images". Images use the same gate as bodies. Result: 20/21 events with an image and a readable body, +11.7 KB gzipped. See the B-016 section |
| **B-017** | **FIXED 2026-10-09 — deployed `564eb31`, verified in production** | Three iPhone fixes: (1) a women's article leaked into the men's feed — `menRelevantNews`'s club fallback admitted a team-neutral item without consulting `classifyRelevance`, which had already returned UNKNOWN; SVT's Schröder piece (ex-Häcken women's player) showed as "Häcken herr". A club item must now also clear the relevance engine. (2) The sheet now runs to the SCREEN BOTTOM with a 12px gap under the header banner. (3) The floating nav's z-index was UNDER the sheet backdrop, so the menu vanished when a sheet opened — it now floats OVER the sheet ("the menu should still float above the card and the card float under it"). Plus `content-visibility` on the long lists for smoother scrolling. See the B-017 section |
| **B-018** | **RESOLVED 2026-10-12 — deployed `b267cc9`, byte-verified** | Squad cards showed stale Wikidata / missing Wikipedia data while the search tab showed full data for the same player. Root cause measured live: (1) Wikimedia 429s User-Agent-less requests — the nightly's Node fetch sent no UA to the infobox/summary/translation endpoints, and the 429 was swallowed into `null` (19 of 26 players degraded across three nightlies; Rygaard flapped 11→2→11→2 career rows); (2) the per-player merge let degraded results overwrite good ones. Fix: shared `wikimediaHeaders()` on all Wikimedia-facing modules + `appMerge.ts` with a per-player quality guard. Verified: Wembangomo 7 rows + wiki, Helander 10 + wiki, Rygaard 11 + wiki; served sha256 == committed. See the B-018 section |
| **B-019** | **RESOLVED 2026-10-13 — fix verified against real data, pending deploy** | The discipline engine reported Doumbia as "Avstängd nästa match" for weeks AFTER he had already served his second suspension. Root cause: the serve-check ran ONCE per player — a player who reaches the 3-warning threshold a second time in the same season was never re-checked. FotMob match-level evidence (lineups + the club's own announcement) proves both suspensions were served (round 9, 2026-05-25 and round 20, 2026-09-05). Fix: iterative serve detection + `servedSuspensions` audit field. 4 new regression tests; 669 unit tests green; regenerated ledger shows Doumbia `served` with both dates, all 17 other players unchanged. See the B-019 section |
| **B-021** | **RESOLVED 2026-10-14 — deployed `3c27b1d`, byte-verified** | Tester round: 3 news false positives (surname-only collisions Samuelsson/Lundkvist/Lindgren — 4 surnames added to AMBIGUOUS_SURNAMES), "HÄCKEN OKÄNT" relabelled "EJ BEKRÄFTAT", match-row S/O/F + H/B badges removed (venue now a word in meta), team sheet on table-row tap (seasonMatches full fixture list + W/D/L record + arena), on-demand lineup lookup in the match sheet (one GraphQL query per tap, no polling). 680 unit tests green; e2e layout/a11y/navigation 130/130, news 51/51. Served sha256 == committed. See the B-021 section |
| **B-024** | **FIXED 2026-10-20 — NOT YET DEPLOYED** | Two news defects found by verifying the served feed (the deployment chain itself was healthy: served sha256 == `origin/main`, build `03dc392` = data commit). (1) Raw numeric HTML entities reached the screen — `&#8221;` rendered literally — because the RSS strip handled only named entities and deleted them rather than decoding. (2) A Premier League article (Kulusevski/Tottenham) was published as Häcken news: the B-022 score-compound guard matched only an ASCII hyphen, and Swedish feeds typeset scores with an EN DASH (`3–1-seger`), so "seger" matched squad player David Seger. Both fixed with regression tests; 705 unit tests, typecheck and lint green. Former-player relevance (Kalmar/Ohlsson) investigated and deliberately left unchanged — only 3 former-player items exist across 54 snapshots, too thin to tune on. See the B-024 section |
| **B-025** | **FIXED 2026-10-20 — DEPLOYED, byte-verified** | The article sheet showed the story twice, the second copy cut off mid-sentence at the 2000-char cap. fotbolltransfers renders the body twice in one document — once inside `fresnel-greaterThanOrEqual-md` (desktop) and once inside `fresnel-lessThan-md` (mobile); CSS hides one, but `extractContainer` joined every match. Fix: `dropRepeatedCopy` keeps the first run when the paragraph list repeats, tolerating a truncated second copy. Verified live: 25 → 12 paragraphs on fotbolltransfers; bkhacken.se's lead+body pair (different text) preserved. Served body now 1412 chars, one copy, ends on the real last line. 708 unit tests green. See the B-025 section |
| **B-026** | **DONE 2026-10-20** | `liquid-glass-navigation-handover.md` sat untracked in the repo root describing the 2026-10-04 working tree. It had drifted: quoted code was the pre-fix state (589 vs 616 lines, missing both `c109164` fixes), CSS values were from an older design (`--fabnav-h` 58→78px, `--fabnav-w` 260→480px, `--fabnav-top` removed), and it contained an unfilled "NaN of 2466 lines" placeholder. Moved to `docs/archive/` with a staleness banner listing the drift and the findings that are still accurate. See the B-026 section |
| **B-027** | **FIXED 2026-10-20** | **Confirmed false positive.** "Sonens succé framför ikonen" (Sportbladet) is about Örgryte's Liam Andersson and his father Kennet — neither has any Häcken connection (Kennet's Wikidata P54 has no Häcken; the only "Häcken" on the page is the league table). It matched squad player David Andersson on the bare surname, and the different-person guard missed it because the surname regex allows a possessive `s` while the guard's pair regex did not — so "Kennet Anderssons" produced no `<first> <surname>` pair. Fix: the pair regex now accepts the same optional `s`. Verified both directions (6 cases, incl. "Häckens Rygaard" and "Rygaards gläds" still matching). 710 unit tests green. See the B-027 section |
| **B-028** | **FIXED 2026-10-20** | **Structural fix for the whole surname-collision class.** B-021…B-027 were one defect in different clothes: a squad player's surname is also a Swedish word, a common surname, or someone else's name. Each fix added a guard that recognises a *competing* name, so a new player or a new phrasing defeated it again. The rule is now the inverse: a surname is not evidence on its own — it counts only when the person's GIVEN name appears next to it, which a different person sharing the surname can never satisfy. Capitalization (preserved in a second evidence surface) is required in two places: the surname itself must be capitalized ("utan seger" is a noun, "David Seger" is a person), and a preceding token must be capitalized to count as a first name, so "då hyllas Rygaard" is not read as a person named "Hyllas". The slug is exempt from both because publishers lowercase it. Measured over all 63 snapshots: 54 CURRENT_HACKEN before and after — zero recall loss — and six false positives now rejected (Sundell/UFC, Ovetjkin hockey, and four noun-"seger" articles the first version of this fix still published). A stricter full-name-only variant was measured and rejected: it lost 10 genuine articles, 7 found only via the URL slug. 738 unit tests green. See the B-028 section |
| **E-018** | **DONE — deployed 2026-10-07** (`73222f0`) | One-page Data & källor, no duplicated counts. Article audit subpage (every headline per source, verdict-marked, linked to source) — data flows from the 2026-10-08 nightly. OpenRouter failures show the shared-pool diagnosis. See the E-018 section |
| **E-019** | **DONE — deployed** (`dea4be8`) | One shared player card for squad AND former players. Unit 523/523, squad e2e 20/20, former-players + a11y e2e 110/110 — all local. See the E-019 section |
| **E-020** | **DONE — code complete, tests green, pending deploy** | Squad cards get real data: career is the UNION of Wikidata + infobox (was: pick one, dropping clubs), home-country Wikipedia tried, non-Swedish narratives translated, "no data found" shown explicitly. Squad resolved ONCE per nightly into `squadEnrichment`. Verified live on Berisha/Wembangomo/Lundkvist. See the E-020 section |
| **E-021** | **DONE — code complete, tests green, pending deploy** | Update banner + manual "Sök efter uppdatering" in settings. Fixes the stale-service-worker "I don't see your change" report. See the E-021 section |
| **E-022** | **DONE 2026-10-24 — deployed `9e2e7b8`, verified in production** | Cookieless visitor counting (Umami Cloud, free Hobby). One `<script>` in the `<head>` of `index.html`; no npm dependency, no vite/workbox change, no UI change. `data-domains` blocks dev/preview/e2e so local runs cannot pollute production. Verified on the served URL: `window.umami` defined, launch + one tab click → two `POST gateway.umami.is/api/send` HTTP 200. See the E-022 section |
| **E-023** | **OPEN — manual, outside code** | Two follow-ups for E-022: (1) exclude our own visits with `localStorage.setItem('umami.disabled', 1)` per browser/device; (2) the free Hobby tier retains analytics **6 months**, so the long-term visitor trend needs periodic export (all data is exportable) or self-hosting later. Neither affects the app. See the E-023 section |
| **B-013** | **OPEN — NEEDS DECISION** | BYOK from a non-Google provider (Groq/Cerebras/Mistral) is the only free path to LLM reliability: every OpenRouter `:free` model is single-provider and its shared pool 429s. BYOK-to-Google explicitly rejected — same provider that scored 0/15. Investigation plan written; needs a product decision first. See the B-013 section |
| **Sources** | 8 feeds | `fotbollskanalen.se` has **no feed** — Next.js HTML behind every candidate URL. Needs scraping; deliberately not added |
| E-001 – E-004 | DONE | Verified in code |
| E-006 – E-009 | DONE | Superseded by the Wikidata search redesign |
| B-002, B-005 | DONE | B-005's deploy guard ran and **passed** — do not reopen |
| **E-015** | **DONE** — verified on device | Indicator 0.00px protrusion on all 4 edges at all 5 tabs, off-centre ≤0.10px, radii 32/28 (concentric). Tab targets 71×78px. Public build `c109164.1fb897f` |
| **B-007** | **DONE** | Duplicate measured on 47 of 60 days. Now impossible by construction; pinned by an invariant asserted across a full year |
| **N-001c** | **OPEN** | **The Liquid Glass menu's touch behaviour is verified only in Chromium and in synthetic-event WebKit.** Playwright's CDP touch injection is Chromium-only (`newCDPSession` throws in WebKit), so the WebKit project dispatches synthetic `PointerEvent`s that bypass iOS's **native gesture recogniser** — the layer that decides scroll-versus-drag and raises the link callout. Hardware testing found four defects Chromium could not. Treat any future change here as **unverified until a thumb confirms it** |

### Reusable: `.github/skills/liquid-glass-tab-bar/SKILL.md`

The token set, the concentric-geometry arithmetic, the touch-action rules and the
seven iOS-only traps are written up as a reusable skill, for reuse in this project
and in other PWAs. Written from what actually broke, not from how the code looks
now.

### Deploy discipline this session — two data-neutral deploys

`c15d9c9` (GP feed) and `a1d4878` (diagnostics) both reached production. **Neither
changed `app.json`.** Verified each time by hash, never by run status:

| Commit | Change | Committed = served | Bundle |
| --- | --- | --- | --- |
| `c15d9c9` | GP feed added to `RSS_SOURCES` | `c8e247cb…` = `c8e247cb…` | `index-B9Si6Jzq.js` unchanged |
| `a1d4878` | Per-source diagnostics, `+19/-0` in `run.ts` | `c8e247cb…` = `c8e247cb…` | `index-B9Si6Jzq.js` unchanged |

**Why the bundle never changes:** `RSS_SOURCES` and the diagnostics are
pipeline-side. They run in `data-update.yml`, never in `deploy.yml`. This is the
correct outcome, not a defect — and it is exactly the state a reader might
mistake for "the deploy did nothing". Per `AGENTS.md` §1–§3, a green run proves
nothing about data; the hash comparison is what proves it.

**Pipeline is never triggered by a push.** `deploy.yml` = checkout → npm ci →
typecheck/test → build → upload → deploy. No pipeline step, no
`GEMINI_API_KEY`. `ci.yml` runs `pipeline:validate` (validates *existing*
data), not `npm run pipeline`. **Every push to `main` therefore costs zero
Gemini requests.**

## B-004 · the AI news grouping defect — why it is still off

**Root cause (established, do not re-derive).** `SYSTEM_INSTRUCTION` in
`pipeline/src/gemini.ts` read:

> *"Artiklar om samma match, samma resultat, samma transfer eller samma skada
> hör till samma händelse, ÄVEN om rubrikerna skiljer sig helt."*

A pre-match **matchtrupp** announcement and a post-match **matchrapport** are both
"samma match", so that sentence **actively commanded the false merge**. Every
false merge seen in production has exactly this shape: a pre-match service
article absorbed into the post-match result event.

**The fix.** Two rules added (`c73b820`): material **före** matchen (matchtrupp,
förhandsprogram, besöksinformation) is a separate event from material **efter**
matchen (matchrapport, referat, resultat) — while reports of the same **avslutade
utfall** still merge, so `t3`–`t6` remain one event. That second clause is
deliberate: over-correcting into "never merge same-match reports" would trade one
false merge for four near-duplicate cards and regress **B-003**.

**Why it is still OFF.** The offline test (`geminiSemanticEval.fixture.test.ts`)
proves the prompt **states** the rule. It does **not** prove Gemini **obeys** it.
The one authorised live evaluation — run `36747767583`, 2026-09-30, exactly
1 request — returned:

```
HTTP 503  "This model is currently experiencing high demand."  UNAVAILABLE
RESULT    capacity-blocked-503
"No semantic conclusion is possible. Do not re-run repeatedly."
```

**A 503 is a transport failure, not a verdict.** No grouping output was produced,
so "does Gemini keep t1 out of t3–t6?" is **still unanswered**. It is not evidence
the fix works and not evidence it fails. **B-004 must not be described as fixed.**

### ⚠️ CORRECTION 2026-10-01 — the quota is NOT eliminated. It is the ceiling.

An earlier version of this file stated that *"no 429 has ever been observed, so
quota is eliminated too"* and that *"the remaining 503s are transient
sector-wide capacity."* **Both statements were wrong.** A 429 was subsequently
captured with its full body, which names the limit:

```
HTTP 429  RESOURCE_EXHAUSTED
"Quota exceeded for metric:
 generativelanguage.googleapis.com/generate_content_free_tier_requests,
 limit: 20, model: gemini-3.8-flash"
```

**The key is FREE TIER, hard-capped at 20 generation requests per UTC day.**
That "20 RPD" figure had been recorded for days as an assumption; it is now
**measured**, read directly out of the error body.

This overturns the sector-wide-capacity narrative. Once the free tier's daily
allowance is spent, further attempts surface as **503 UNAVAILABLE "high
demand"** rather than 429. The 503s and the 429 are most likely the **same
exhausted quota under two different codes** — which also explains, better than
capacity ever did, why a 586-byte request and a 23 KB request failed
identically. *Observed, not vendor-confirmed: `status.ai.google.dev` does not
resolve from this network, and no Google statement has been read.*

**A lone HTTP 200 is not a health signal.** Run `36813438657` returned 200 at
04:05:04Z and 429 **0.2 seconds later**, because that job was already at the
daily ceiling. A single success from a quota-bound key proves only that the
request was number 20, not that the service is available.

**The binding blocker is the missing validation** — `gemini-budget-check.sh`
guarantees ≤1 `generateContent` call, only after a free metadata check, with no
retry, no fallback and no loop. On a 20/day budget shared with the production
nightly (which needs 12 when Gemini is enabled: 4 models × 3 attempts), that
budget cannot be met from the free tier at all.

**To close B-004:** one successful `gemini-semantic-eval.yml` run showing `t1`
grouped separately from `t3`–`t6`. Requires explicit human authorisation. Do not
spam re-runs; repeated 503s are what produced this repo's 84-request history —
and the 11-run burst on 2026-09-30 is itself what exhausted the 20/day
allowance and produced the 429s it then investigated.

---

## Gemini capacity — measured 2026-09-30, and a hypothesis disproved

Fifteen requests were spent on 2026-09-30 establishing what the 503s actually
depend on. Most produced nothing. The useful outcome is that a plausible theory
was **tested and refuted**, so it should not be retried.

| run(s) | input | `maxOutputTokens` | result |
| --- | --- | --- | --- |
| `36749728598`, `36750319760` | ~0.3 KB | **32** | **200** ×2 |
| `36755169451` + 11 more (`semantic-eval`) | ~23 KB | ~1024 | **503** ×12 |
| `36759857600` (`gemini-chat-probe`) | **586 bytes** | **2048** | **503** |

**What was believed.** The 23 KB payload fails where a 0.3 KB ping succeeds, so
*payload size* was assumed to be the cause. The obvious remedy followed: shrink
the eval payload.

**Why it is wrong.** Run `36759857600` sent **586 bytes** — barely more than the
ping that succeeded — and still returned 503. **Input size is not the
discriminator.** Shrinking the eval payload would most likely not fix it, so that
recommendation is withdrawn.

**THEORY WITHDRAWN — superseded by the documented cause below.** An earlier
revision of this section claimed `maxOutputTokens` was the discriminator. That
was inference from a correlation and it is **wrong**. Do not act on it.

---

## The availability experiment now running (set up 2026-10-02, `bc9e631`)

**This is a measurement, not a fix.** It cannot make Gemini work. Its only
purpose is to answer one question — *is the free tier usable at all, and if so
when?* — cheaply enough to run unattended for a few days.

### What was built

`gemini-overnight-availability.yml`, cron `0 3-23/2 * * *` — **11 firings**
(03:00, 05:00 … 23:00 UTC), **one generation request each**, 11/day against a
20/day ceiling. Probes alternate so that a failure can be attributed:

| Probe | Script | Question it answers |
| --- | --- | --- |
| 1 | `gemini-availability-sample.sh` | Is the endpoint reachable at production settings? |
| 2 | `gemini-chat-probe.sh` | Is a **usable structured answer** obtainable at all? |

**Why alternate instead of running both in one job.** On 2026-10-01 at 04:05Z a
single job returned **200 at 04:05:04Z and 429 at 04:05:2xZ — 0.2 seconds
apart**. Run together, those two results are unattributable: quota? capacity?
the chat probe's own shape? One request per firing makes a 429 on a probe-1 hour
attributable to the availability ping and a 429 on a probe-2 hour to the chat
probe. **The alternation exists to create that separation** — it is the whole
methodological point, not a scheduling nicety.

Parity is computed inside the job from `date -u +%H` as `(HOUR / 2) % 2`, not
encoded as two cron entries, because a single skipped run would permanently
desynchronise the two signals. *The division by 2 is load-bearing: the schedule
fires on odd hours, where plain `HOUR % 2` is 1 for every firing and would
silently disable the chat probe forever while every run still went green.* That
bug was caught before it shipped and is documented here so nobody reintroduces
it.

### Why this shape, given 20 requests/day

| Design | Requests/day | What it could tell us |
| --- | --- | --- |
| Previous: 5 nights × 2 probes | 10 | Nothing — it re-learned each night what the last night said |
| Attempted: hourly × 1 probe | 24 | Nothing — 20/day ceiling meant hours 20–23Z were **guaranteed 429s** |
| **Now: 11 × 1 probe** | **11** | A real signal, with headroom to spare |

A run that saturates the budget cannot distinguish *"the tier is exhausted"*
from *"the service is unhealthy"* — both look like failure. Staying under the
ceiling is what makes a 429 informative when it appears.

### Expected outcome — stated before the data arrives, so it cannot be rationalised

This is the part to hold me to. In roughly this order of likelihood:

1. **A mix of 200 / 503 / 429 across the 11 hours.** The most likely result, and
   the one that makes the experiment worth running — it would map *when* the
   tier works, which is exactly the question no amount of retrying has answered.
2. **All 503.** Then the "high demand" response is genuine sector capacity, the
   429 was a separate quota wall, and the free tier is unusable at any hour.
3. **A clean run of 200s in a contiguous block.** A genuine daily capacity window
   would finally be visible, and the time to spend the semantic-eval request
   would be obvious rather than guessed.
4. **All 429.** Unlikely at 11/day, but it would mean something is consuming the
   allowance from outside this workflow and must be found before anything else
   is attempted.

**What would count as a genuine result:** a 200 carrying a **non-empty structured
answer** from probe 2. That has never once happened in 20+ attempts. Anything
short of that — including a 200 from probe 1, which is one word, `ok` — is
**not** progress toward B-004.

**What would prove the experiment worthless:** all-503 across all 11 hours *and*
no 429. That pattern would mean the free tier is simply not available to this
key, and the correct response is to stop measuring and get a billing-enabled key
or drop the Gemini path permanently.

### The stop condition — a human must do this

> **On Sunday 2026-10-05, delete the `schedule:` block (or the whole file) from
> `gemini-overnight-availability.yml`.**
> The workflow commits nothing, so **it cannot remove itself.** Left running it
> spends requests indefinitely. This is the one part of the 2026-10-02 work that
> is not automated, and it is the single most important follow-up on the list.

### The limit this experiment cannot lift

Recorded here so the experiment is not mistaken for a path to production. The
production nightly needs **12 requests** when Gemini is enabled (4 models × 3
attempts). These probes need **11**. Together that is **23 against a ceiling of
20** — so **the free tier cannot run the real pipeline even on a perfect day with
zero failures.** No scheduling change fixes that arithmetic. A billing-enabled key
is the only thing that does; until then the deterministic fallback carries the
news feed and that is the correct, safe state.

---

## Gemini 503 — the documented cause (2026-09-30)

**There is no size-dependent component.** Google's own error reference says:

> **`service_unavailable` · 503 Service Unavailable** — *"The service is
> temporarily overloaded or down. Wait and retry with exponential backoff."*

That is the whole definition. No input-size threshold, no output-allowance
penalty, nothing about payload shape. **The earlier payload-size theory in this
file had no documented basis and is withdrawn.**

### What is established fact, not inference

| Question | Answer | Source |
| --- | --- | --- |
| Is 503 size-dependent? | **No** | `api-errors`: "temporarily overloaded or down" |
| Is it quota? | **Yes — it is also quota.** A 429 was captured on 2026-10-01 naming `generate_content_free_tier_requests, limit: 20`. Exhausted quota appears as 429 *and* as 503; the two are not cleanly separable | run `36813438657`, `36805060086` |
| Is it auth or model availability? | **No** | Distinct codes; eliminated by run `36493245277` (200, model listed) |
| Is it retryable? | **Yes** | `troubleshooting`: retry 503 with exponential backoff **plus jitter** — but a 429 free-tier 429 is NOT usefully retryable within the same UTC day |

### Why this session's data looked like a size effect, and why it was not

| run(s) | input | result |
| --- | --- | --- |
| `36749728598`, `36750319760` | ~0.3 KB | **200** ×2 |
| 12 × `semantic-eval` | ~23 KB | 503 |
| `36759857600` (chat probe) | **586 bytes** | 503 |
| `36763020541` (overnight, 2 samples) | 0.1 KB / 0.6 KB | 503, 503 |

The 586-byte request failing while a 0.3 KB request succeeded looked like proof
that input size was irrelevant. It was not proof of anything except that **503 is
not a reliable function of payload size**. Thirteen failures inside one
afternoon is a property of the hour, not of the payload.

With the 20/day free-tier ceiling now known, the likelier explanation for that
afternoon is simpler than "the hour was bad": **the budget was already spent.**
On 2026-09-30, 19 of 22 Gemini requests fell inside the 17:00Z hour alone.

### One real finding that does matter

> *"Higher latency or token usage often occurs because Gemini 3.x models have
> thinking enabled by default."* — `gemini-3.8-flash` defaults to **medium**.

This repo **never sets `thinking_level`**, so every request runs medium thinking.
Setting `low` is the documented lever for cutting latency and token consumption.
It is **not** a fix for 503 — request shape does not change whether an overloaded
server accepts a request — so it must not be applied during a baseline
measurement.

### Measuring the only open question: time of day

> **SUPERSEDED 2026-10-02.** This section described the previous design — five
> samples at 02/04/06/08/10 UTC, two requests per run. That was replaced because
> it spent 10 requests a night re-learning what the previous night's log had
> already said, and because bundling both probes into one job destroyed the
> ability to tell a quota failure from a capacity failure. See **"The
> availability experiment now running"** above for the current design, its cost,
> and its expected outcomes. Kept here for the audit trail.

Everything above is settled. The one thing still unknown is whether availability
varies by hour, and thirteen same-afternoon failures cannot answer it.

`gemini-overnight-availability.yml` samples **03:00, 05:00 … 23:00 UTC — one
request per firing, alternating probes** (see "The availability experiment now
running" above). The description below applies to the *superseded* 02:00–10:00
design and is kept for the audit trail.

It writes nothing and commits nothing — a nightly commit would trigger
`deploy.yml` on unchanged data.

### Honest limits of that measurement

**A scheduled run may simply not happen.** GitHub Actions cron can be delayed up
to ~15 minutes, and scheduled workflows are **skipped entirely** during periods
of high platform load. **An absent run is not a data point.** Always reconcile
against `gh run list --workflow=gemini-overnight-availability.yml` before
concluding anything from the number of samples.

### The AI Studio chat failure — NOT the same proven cause

On 2026-09-30 the AI Studio app in this browser also failed, showing
`Gemini 3.8 Flash · Canceled` and `An internal error occurred`. It is tempting to
call that "the same 503". **It is not established, and this file does not claim
it.**

| | Status |
| --- | --- |
| The REST API returns `503 UNAVAILABLE`, "high demand" | ✅ **Verified** — run `36763020541`, 19:04 UTC, explicit code and message |
| The AI Studio chat is failing | ✅ **Verified** — it demonstrably errors |
| That AI Studio fails **because of** 503 / the same cause | ❌ **NOT established — inference, explicitly withdrawn** |

Three reasons the inference is weak:

1. **The error text differs.** The API returned a machine-readable
   `503 UNAVAILABLE`. AI Studio shows `An internal error occurred` with **no
   status code anywhere in the rendered DOM**. A shared 503 would be expected to
   surface somewhere.
2. **"Canceled" is the wrong word for 503.** A capacity rejection is a refusal —
   the server says no. "Canceled" indicates an aborted turn, which is what a
   dropped stream looks like. Different failure shape.
3. **Different serving path.** AI Studio's assistant runs on Google's internal
   MakerSuite stack; CI calls `generativelanguage.googleapis.com` directly. Shared
   model name does not imply shared serving tier, quota, or queue.

**Also tried and failed:** switching the chat model to **Gemini 3.7 Flash** —
**no model worked**, so this is not 3.8-specific. And `status.ai.google.dev`
could not be reached from this environment (`ERR_NAME_NOT_RESOLVED`), so there
is **no authoritative incident declaration** either way. Any future session must
not cite "Google reported an incident" — that was never established.

**What would settle it:** capture the browser's actual HTTP status on the
assistant request. A `503` confirms the shared-cause theory; a `429`, a stream
abort, or a `500` kills it. This is cheap and was never done.

### Request discipline, honestly

Seventeen requests on 2026-09-30 produced **zero** usable answers. The 12-attempt
eval retry loop was the wrong design: once a payload had failed eight times,
repeating it identically could not yield a different result. Repeating a failed
request is not an experiment. Google's guidance to retry 503s is sound — but it
means backoff with jitter, not a fixed 2-minute cadence, and it is not licence to
spend twelve requests hoping.

**Do not** describe any of this as evidence about B-004. No grouping output was
ever produced. B-004 remains **OPEN and UNVALIDATED**.

## Verification discipline learned the hard way

Recorded because each one caused a real near-miss:

- **A green workflow proves nothing about what users see.** The nightly once
  regenerated and committed data every night for **two days** while production
  served stale bytes. Verify **served** artefacts, by hash, with `curl`.
- **Byte-level comparison, not run status.** The failure mode that matters is
  "green run, stale production" — a run-status check passes in exactly that case.
- **A data-neutral push cannot be validated by the data file.** When a push ships
  no new data, `app.json` is byte-identical whether or not the deploy worked. Use
  the **bundle hash** to prove code shipped, and expect it **not** to change for
  pipeline-only changes.
- **Data generation ≠ data deployment.** Always establish the full lineage:
  pipeline run → data commit → deploy run → served bytes.
- **A successful generation is not proof of correctness.** An HTTP 200 once
  returned two semantically wrong event merges.
- **Automation cannot certify a real-device bug.** The swipe-to-dismiss defect
  (E-004) passed every emulated test and failed on real hardware.
- **A stale service worker will make a shipped fix look broken.** Unregister and
  clear caches before concluding a deploy failed.
- **Do not trust a prior report's numbers.** Re-run the gates and read your own
  output.
- **A test that raises the count proves it ran.** A green suite can pass
  vacuously. Pin the baseline (349 → 356 across 16 → 17 files) so a silently
  unexecuted test is detectable.
- **`+N insertions, 0 deletions` is the strongest available proof of a log-only
  change.** No existing line altered means no behaviour altered — check the diff
  shape rather than trusting the commit message.
- **Two true facts are not a causal link.** "The API returns 503" and "AI Studio
  errors" were combined into a shared-cause theory on correlation alone. Verify
  the mechanism, or label it a hypothesis.
- **Check `date -u`, not the session-context date.** Local CEST (UTC+2) midnight
  is 22:00 UTC the *previous* day. Context saying `2026-10-01` while `date -u`
  says `2026-09-30` is **not a discrepancy** — two timezones. One agent reported
  it as a conflict. Use `date -u` for scheduling decisions.
- **`grep -c` returns exit 1 on zero matches**, which silently truncates a `&&`
  chain. A verification step that "found nothing" may have simply stopped.

---

# Coming back to this project cold

*Start here after a break. Verify anything time-sensitive before trusting it.*

## Where things actually stand (2026-09-30 22:45 UTC)

Four changes shipped this session. **None of them changed `app.json`.**

| Commit | What | Data effect |
| --- | --- | --- |
| `2ba0f78` | Fotbolltransfers club feed (7th source) | none yet — awaits nightly |
| `c15d9c9` | Göteborgs-Posten feed (8th source) + SOURCES.md corrections | none yet — awaits nightly |
| `a1d4878` | Per-source ingest diagnostics, `+19/-0` in `run.ts` | none — log only, by design |
| `c73b820` | B-004 prompt fix | none — Gemini still disabled |

Test suite: **356 passing**, 17 files. Served `app.json`: `c8e247cb…`, generated
2026-09-30 03:46 UTC.

## The one thing to check first

**When you return: reconcile the availability experiment.** The first scheduled
firing under the new design is **03:00 UTC on 2026-10-02**.

```bash
gh run list --workflow=gemini-overnight-availability.yml --limit 15
gh run view <id> --log | grep -aE "utc_hour|parity|probe  |SAMPLE|HTTP |RESULT"
```

Read each run as `probe N -> HTTP code`. What matters is the **pattern across
probe-1 hours and probe-2 hours separately** — that separation is the entire
reason the probes were alternated. Remember: a probe-1 200 is the single word
`ok` and proves nothing about usability; only a probe-2 200 carrying a real
structured answer would be genuine progress.

**Baseline before that first 03:00Z firing, for comparison** — both manual
dispatches, both `probe 2`, both 503:

| run | UTC | probe | result |
| --- | --- | --- | --- |
| `36946497716` | 2026-10-02 00:32 | 2 (chat) | 503, 1 request |
| `36948360050` | 2026-10-02 00:54 | 2 (chat) | 503, 1 request |

**Second thing to check: was the 03:30 UTC nightly healthy, and did GP
contribute?**

```bash
gh run list --workflow=data-update.yml --limit 3
gh run view <id> --log | grep -A 20 "news ingest by source"
curl -s https://danielomazarino.github.io/Min-BKH-app/data/app.json | sha256sum
```

The nightly log should now contain a `news ingest by source` block. **That is
the first time these diagnostics will have run against real data** — every
earlier rendering was synthetic. If a source shows `ZERO CONTRIBUTED`, that is
the flag working as designed, not a failure.

**And the standing item that does not expire:** on Sunday 2026-10-05, delete the
`schedule:` block from `gemini-overnight-availability.yml`. It cannot remove
itself.

**Expect GP to contribute 0–3 articles.** Its feed is the front page, and 3 of 45
items mentioned Häcken when measured. If it shows `kept 0`, that is the
documented trade-off, **not** a bug — and the reason it is flagged rather than
hidden.

## Then, the Gemini question

```bash
gh run list --workflow=gemini-overnight-availability.yml --limit 6
gh run view <id> --log | grep -E "SAMPLE|http=|RESULT"
```

Ten samples across 02:00–10:00 UTC, two per run. **Reconcile the actual run count
first** — cron can be delayed ~15 min or skipped entirely under load, so fewer
than five runs is possible and is *not* itself a finding.

- **Any 200 → the model is back.** B-004 may then be validated with a single
  authorised live eval. That is the gate for B-003 too.
- **All 503 → treat Gemini as unavailable.** Do not spend more requests proving
  it again.

Either way: **do not re-enable Gemini in `data-update.yml`** without a live
semantic verdict. Per `AGENTS.md` §6, a successful generation is not proof of
correctness — and run `36292290265` returned HTTP 200 while producing two
semantically wrong merges.

## Still open, in priority order

1. **B-006 fetch cadence** — cause measured, fix not implemented. This is the
   actual reason news goes stale between nightlies. Everything else is secondary.
2. **B-012 classifier false negatives** — confirmed 2026-10-07 (derby preview
   dropped). Deterministic fix proposed; independent of any provider.
3. **B-004 live validation** — blocked on a working provider. Zero semantic
   verdicts ever obtained. Now gated on **B-013** (BYOK) or paid credits, since
   the OpenRouter free catalog is structurally 429-prone (B-008).
4. **B-013 decision** — BYOK from a non-Google provider vs. deterministic feed
   as the permanent answer. Needs a product decision, then the investigation
   plan written in the B-013 section.
5. **fotbollskanalen.se** — needs scraping, not a feed. Deliberately not started.
6. **N-001a** match stats, **N-001b** iPhone search — open, N-001b needs hardware.
7. **N-001c** — Liquid Glass touch behaviour verified only in Chromium +
   synthetic WebKit; needs a real thumb before any future change there.

## Do not redo these

- **Re-derive the 503 cause.** Documented fact: *"temporarily overloaded or
  down"*, no size-dependent component. The payload theory is **withdrawn**.
- **Re-investigate the soft-404 feeds.** Both are documented in `SOURCES.md` with
  the exact URL and the trap.
- **Try to make AI Studio's error explain our 503.** Explicitly withdrawn above.
- **Hand-edit `app.json`.** Generated file. Editing it destroys the evidence.

## Reusable task runbooks

`.github/skills/` — numbered, reusable, each self-contained with its own
constraints and verification steps. These were converted from
`.github/prompts/*.prompt.md` (2026-11-28) because the Copilot agent host does not
load `*.prompt.md` files; the prompt bodies were preserved byte-for-byte and each
skill sets `disable-model-invocation: true` to keep explicit-invocation-only
behaviour. `012` (GP feed) and `013` (diagnostics) are included.
