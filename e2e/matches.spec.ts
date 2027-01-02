import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";

const appData = JSON.parse(readFileSync("public/data/app.json", "utf8"));

test("Matcher opens the shared next-match card with its date", async ({ page }) => {
  await page.goto("/#/matcher");
  await expect(page.getByTestId("matches-page")).toBeAttached({ timeout: 20_000 });

  const match = appData.nextMatch;
  if (!match) test.skip(true, "no next match in data");

  const banner = page.getByTestId("next-match");
  await expect(banner).toBeVisible();

  if (match.dateWindow) {
    // Round window from the published schedule: the card shows the window
    // ("3–4 apr.") and never invents a kickoff time.
    const dOnly = new Intl.DateTimeFormat("sv-SE", { day: "numeric", month: "short" });
    const a = new Date(`${match.dateWindow.start}T12:00:00`);
    const b = new Date(`${match.dateWindow.end}T12:00:00`);
    const expected =
      match.dateWindow.start === match.dateWindow.end
        ? dOnly.format(a)
        : a.getMonth() === b.getMonth()
          ? `${a.getDate()}–${dOnly.format(b)}`
          : `${dOnly.format(a)}–${dOnly.format(b)}`;
    await expect(banner.locator(".strip-when > span")).toContainText(expected);
    await expect(banner).not.toContainText(/\d{2}:\d{2}/);

    await banner.click();
    await expect(page.getByTestId("upcoming-sheet")).toBeVisible();
    await expect(page.getByTestId("fixture-meta")).toContainText(expected);
    await expect(page.getByTestId("fixture-meta")).toContainText("tid ej fastställd");
    // A provisional fixture has no SportoMedia id yet: no lineup lookup.
    await expect(page.getByTestId("lineup-not-published")).toBeVisible();
    return;
  }

  const expectedTime = await page.evaluate(
    (date: string) => new Intl.DateTimeFormat("sv-SE", { hour: "2-digit", minute: "2-digit" }).format(new Date(date)),
    match.date,
  );
  await expect(banner.locator(".strip-when > span")).toContainText(expectedTime);

  // Matcher defaults to "Spelade"; the banner must still resolve its fixture
  // from upcoming data and open the same sheet as Hem.
  await banner.click();
  await expect(page.getByTestId("upcoming-sheet")).toBeVisible();
  await expect(page.getByTestId("fixture-meta")).toContainText(expectedTime);
  await expect(
    page.locator(
      '[data-testid="lineup-loading"], [data-testid="lineup-content"], [data-testid="lineup-not-published"], [data-testid="lineup-error"]',
    ),
  ).toBeVisible();
});

test("Matcher banner has the same top spacing as Home", async ({ page }) => {
  // The banner is rendered from `nextMatch` in the data payload, so it does not
  // exist until `loadAppData()` resolves — and `-page` is attached BEFORE that,
  // because it is the page shell, not the banner. Reading the rect right after
  // the shell appeared dereferenced null on both engines:
  //
  //   TypeError: null is not an object (evaluating
  //     'document.querySelector('[data-testid="next-match"]')...')
  //
  // This asserts SPACING, so it must wait for the thing it measures. The gap
  // it reads is identical on both pages (measured 24px on each), so the
  // assertion was never wrong — only premature.
  const gap = async () => {
    const header = document.querySelector(".app-header")!.getBoundingClientRect();
    const banner = document.querySelector('[data-testid="next-match"]')!.getBoundingClientRect();
    return banner.top - header.bottom;
  };

  await page.goto("/#/");
  await expect(page.getByTestId("brief-page")).toBeAttached({ timeout: 20_000 });
  await expect(page.getByTestId("next-match")).toBeVisible();
  const homeGap = await page.evaluate(gap);

  await page.goto("/#/matcher");
  await expect(page.getByTestId("matches-page")).toBeAttached({ timeout: 20_000 });
  await expect(page.getByTestId("next-match")).toBeVisible();
  const matcherGap = await page.evaluate(gap);

  expect(matcherGap).toBe(homeGap);
});

test("Matcher has only Spelade and Kommande; the table is its own page", async ({ page }) => {
  await page.goto("/#/matcher");
  await expect(page.getByTestId("matches-page")).toBeAttached({ timeout: 20_000 });
  await expect(page.getByTestId("tab-played")).toBeVisible();
  await expect(page.getByTestId("tab-upcoming")).toBeVisible();
  await expect(page.getByTestId("tab-table")).toHaveCount(0);
  await expect(page.getByTestId("league-table")).toHaveCount(0);
});

test("the Spelade/Kommande switch scrolls with the page", async ({ page }) => {
  // It used to be position: sticky, which pinned it below the header while the
  // content scrolled up above it (user report, 2027-01-01).
  await page.goto("/#/matcher");
  await expect(page.getByTestId("matches-page")).toBeAttached({ timeout: 20_000 });
  await expect(page.getByTestId("tab-played")).toBeVisible();
  const before = await page.locator(".match-tabs").evaluate((el) => el.getBoundingClientRect().top);
  await page.locator(".layer").evaluate((el) => {
    el.scrollTop = 200;
  });
  await page.waitForTimeout(200);
  const after = await page.locator(".match-tabs").evaluate((el) => el.getBoundingClientRect().top);
  expect(after, "the Spelade/Kommande switch stayed pinned while the page scrolled").toBeLessThan(before - 100);
});

test("Hem keeps the unavailable notice in Settings with the last SportoMedia update", async ({ page }) => {
  await page.goto("/#/");
  await expect(page.getByTestId("brief-page")).toBeAttached({ timeout: 20_000 });
  await expect(page.getByTestId("current-data-unavailable")).toHaveCount(0);

  await page.getByTestId("open-settings").click();
  await expect(page.getByTestId("settings-sheet")).toBeVisible();
  await expect(page.getByTestId("sportomedia-updated")).toContainText(
    "Matchdata från SportoMedia senast hämtad:",
  );
});

// ---------------------------------------------------------------------------
// The league table's xzt.se-style functions.
//
// Every expected value is derived from the committed app.json, never
// hard-coded: the nightly regenerates the data (B-032 lesson — a fixture
// pinned to one matchday's numbers fails the moment the data moves).
// ---------------------------------------------------------------------------

type LeagueMatch = {
  id: number;
  date: string;
  homeAbbrv: string;
  awayAbbrv: string;
  homeScore: number | null;
  awayScore: number | null;
  status: string;
};

const svDay = (iso: string) =>
  new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Europe/Stockholm",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(iso));

function hackenSummary(matches: LeagueMatch[], abbrv: string) {
  const played = matches
    .filter((m) => m.status === "finished" && m.homeScore != null && m.awayScore != null)
    .sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id);
  const all = { played: 0, points: 0 };
  const home = { played: 0, points: 0 };
  const away = { played: 0, points: 0 };
  const results: Array<"V" | "O" | "F"> = [];
  for (const m of played) {
    const isHome = m.homeAbbrv === abbrv;
    const isAway = m.awayAbbrv === abbrv;
    if (!isHome && !isAway) continue;
    const mine = isHome ? m.homeScore! : m.awayScore!;
    const theirs = isHome ? m.awayScore! : m.homeScore!;
    const pts = mine > theirs ? 3 : mine === theirs ? 1 : 0;
    all.played++;
    all.points += pts;
    if (isHome) {
      home.played++;
      home.points += pts;
    } else {
      away.played++;
      away.points += pts;
    }
    results.push(mine > theirs ? "V" : mine === theirs ? "O" : "F");
  }
  const last5 = results.slice(-5);
  return {
    all,
    home,
    away,
    last5: {
      played: last5.length,
      points: last5.reduce((n, r) => n + (r === "V" ? 3 : r === "O" ? 1 : 0), 0),
    },
    form: last5.join(""),
  };
}

test("the table has Totalt/Hemma/Borta/Senaste 5/10, Efter speldag and Form", async ({ page }) => {
  const matches = (appData.leagueMatches ?? []) as LeagueMatch[];
  const abbrv = appData.tablePosition?.teamAbbrv as string | undefined;
  const hasPlayed = matches.some((m) => m.status === "finished" && m.homeScore != null && m.awayScore != null);
  if (matches.length === 0 || !abbrv || !hasPlayed) test.skip(true, "no played leagueMatches in the committed data");

  const expected = hackenSummary(matches, abbrv);
  await page.goto("/#/tabell");
  await expect(page.getByTestId("matches-page")).toBeAttached({ timeout: 20_000 });
  await expect(page.getByTestId("league-table")).toBeVisible();

  const row = page.locator('[data-testid="table-row"]', { hasText: "BK Häcken" });
  const cell = (col: string) => row.locator(`td[data-col="${col}"]`);
  const formLetters = async () =>
    (await cell("form").getByTestId("table-form-badge").allTextContents()).join("");

  // Totalt is the default.
  await expect(page.getByTestId("table-mode-all")).toHaveAttribute("aria-pressed", "true");
  await expect(cell("played")).toHaveText(String(expected.all.played));
  await expect(cell("points")).toHaveText(String(expected.all.points));
  expect(await formLetters()).toBe(expected.form);

  // All five mode buttons fit on one line at phone width; Senaste 5/10 use a
  // history icon + number, with the full wording as the accessible name.
  await expect(page.getByTestId("table-mode-5")).toHaveAttribute("aria-label", "Senaste 5");
  await expect(page.getByTestId("table-mode-10")).toHaveAttribute("aria-label", "Senaste 10");
  const pillTops = await page
    .locator(".lt-modes .lt-pill")
    .evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().top)));
  expect(new Set(pillTops).size).toBe(1);
  const [lastModeRight, dateToggleLeft] = await Promise.all([
    page.getByTestId("table-mode-10").evaluate((el) => el.getBoundingClientRect().right),
    page.getByTestId("table-date-toggle").evaluate((el) => el.getBoundingClientRect().left),
  ]);
  expect(dateToggleLeft).toBeGreaterThanOrEqual(lastModeRight);

  // A small gap between the MS numbers and the form squares.
  const formPad = await page
    .locator('.ltable th[data-col="form"]')
    .evaluate((el) => parseFloat(getComputedStyle(el).paddingLeft));
  expect(formPad).toBeGreaterThanOrEqual(4);

  // Form squares use the kit palette: yellow win, neutral draw, outlined loss.
  const badgeColors = await page.evaluate(() => {
    const read = (sel: string) => {
      const el = document.querySelector(sel) as HTMLElement | null;
      if (!el) return null;
      const cs = getComputedStyle(el);
      return { color: cs.color, background: cs.backgroundColor };
    };
    return {
      win: read(".lt-form-btn.lt-form-v"),
      draw: read(".lt-form-btn.lt-form-o"),
      loss: read(".lt-form-btn.lt-form-f"),
    };
  });
  expect(badgeColors.win?.background).toBe("rgb(255, 210, 0)");
  expect(badgeColors.loss?.background).toBe("rgba(0, 0, 0, 0)");

  // Hemma / Borta recompute the table on the home/away record.
  await page.getByTestId("table-mode-home").click();
  await expect(page.getByTestId("table-mode-home")).toHaveAttribute("aria-pressed", "true");
  await expect(cell("played")).toHaveText(String(expected.home.played));
  await expect(cell("points")).toHaveText(String(expected.home.points));

  await page.getByTestId("table-mode-away").click();
  await expect(cell("played")).toHaveText(String(expected.away.played));
  await expect(cell("points")).toHaveText(String(expected.away.points));

  // Senaste 5 / Senaste 10 count the team's last N matches.
  await page.getByTestId("table-mode-5").click();
  await expect(cell("played")).toHaveText(String(expected.last5.played));
  await expect(cell("points")).toHaveText(String(expected.last5.points));

  await page.getByTestId("table-mode-10").click();
  await expect(cell("played")).toHaveText(String(Math.min(10, expected.all.played)));

  // Efter speldag: the first match day has fewer played matches; Senaste
  // restores the latest table and disables itself again.
  await page.getByTestId("table-mode-all").click();
  const asOf = page.getByTestId("table-asof");
  await expect(page.getByTestId("table-date-toggle")).toHaveAttribute("aria-expanded", "false");
  await expect(asOf).toHaveCount(0);
  await page.getByTestId("table-date-toggle").click();
  await expect(page.getByTestId("table-date-toggle")).toHaveAttribute("aria-expanded", "true");
  await expect(asOf).toBeVisible();
  const min = await asOf.getAttribute("min");
  const max = await asOf.getAttribute("max");
  expect(min).toBeTruthy();
  expect(max).toBeTruthy();
  await expect(asOf).toHaveValue(max!);
  await expect(page.getByTestId("table-latest")).toBeDisabled();

  const day1Played = matches
    .filter((m) => m.status === "finished" && m.homeScore != null && m.awayScore != null)
    .filter((m) => svDay(m.date) <= min!)
    .filter((m) => m.homeAbbrv === abbrv || m.awayAbbrv === abbrv).length;
  await asOf.fill(min!);
  await expect(cell("played")).toHaveText(String(day1Played));
  await expect(page.getByTestId("table-latest")).toBeEnabled();
  await page.getByTestId("table-latest").click();
  await expect(asOf).toHaveValue(max!);
  await expect(cell("played")).toHaveText(String(expected.all.played));
  await page.getByTestId("table-date-toggle").click();
  await expect(asOf).toHaveCount(0);
});

test("a form badge opens the match — full sheet for Häcken, facts sheet otherwise", async ({ page }) => {
  const matches = (appData.leagueMatches ?? []) as LeagueMatch[];
  const hasPlayed = matches.some((m) => m.status === "finished" && m.homeScore != null && m.awayScore != null);
  if (matches.length === 0 || !hasPlayed) test.skip(true, "no played leagueMatches in the committed data");

  await page.goto("/#/tabell");
  await expect(page.getByTestId("matches-page")).toBeAttached({ timeout: 20_000 });
  await expect(page.getByTestId("league-table")).toBeVisible();

  // Another team's form badge: compact match facts sheet.
  const otherRow = page.locator('[data-testid="table-row"]').filter({ hasNotText: "BK Häcken" }).first();
  await expect(otherRow.getByTestId("table-form-badge").first()).toBeVisible();
  await otherRow.getByTestId("table-form-badge").first().click();
  await expect(page.getByTestId("league-match-sheet")).toBeVisible();
  await expect(page.getByTestId("league-match-meta")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("league-match-sheet")).toHaveCount(0);

  // Häcken's form badge: the full match sheet with the fixture header.
  const hackenRow = page.locator('[data-testid="table-row"]', { hasText: "BK Häcken" });
  await hackenRow.getByTestId("table-form-badge").first().click();
  await expect(page.getByTestId("sheet")).toBeVisible();
  await expect(page.getByTestId("fixture")).toBeVisible();
});

test("the Tabell nav destination shows the table directly", async ({ page }) => {
  await page.goto("/#/");
  await expect(page.getByTestId("brief-page")).toBeAttached({ timeout: 20_000 });
  await page.getByTestId("tab-tabell").click();
  await expect(page).toHaveURL(/\u0023\/tabell$/);
  await expect(page.getByTestId("tab-tabell")).toHaveAttribute("aria-current", "page");
  await expect(page.getByTestId("league-table")).toBeVisible();
  // The Tabell page is standalone: no Matcher switch or next-match banner.
  await expect(page.getByTestId("tab-played")).toHaveCount(0);
  await expect(page.getByTestId("next-match")).toHaveCount(0);

  // The Matcher destination still shows the Spelade/Kommande switch.
  await page.getByTestId("tab-matcher").click();
  await expect(page).toHaveURL(/\u0023\/matcher$/);
  await expect(page.getByTestId("tab-matcher")).toHaveAttribute("aria-current", "page");
  await expect(page.getByTestId("tab-played")).toHaveAttribute("aria-selected", "true");
});

test("closing a team sheet does not scroll the table", async ({ page }) => {
  // The sheet restores focus to the row that opened it. Without
  // `focus({ preventScroll: true })` the browser scrolls the layer to bring
  // that row back into view, which left the table shifted up behind the
  // header after closing the sheet (user report, 2027-01-01).
  await page.goto("/#/tabell");
  await expect(page.getByTestId("matches-page")).toBeAttached({ timeout: 20_000 });
  await expect(page.getByTestId("league-table")).toBeVisible();

  await page.locator('[data-testid="table-row"] .lt-team-btn').first().click();
  await expect(page.getByTestId("team-sheet")).toBeVisible();

  // Scroll the layer behind the open sheet, then close it.
  await page.locator(".layer").evaluate((el) => {
    el.scrollTop = 300;
  });
  await page.waitForTimeout(200);
  const before = await page.evaluate(() => (document.querySelector(".layer") as HTMLElement).scrollTop);
  expect(before).toBeGreaterThan(100);

  await page.getByTestId("sheet-close").click();
  await expect(page.getByTestId("team-sheet")).toHaveCount(0);
  await page.waitForTimeout(300);

  const after = await page.evaluate(() => (document.querySelector(".layer") as HTMLElement).scrollTop);
  expect(after, "closing the sheet scrolled the table").toBe(before);
});

test("the table is condensed on a phone and full on desktop, with no overflow", async ({ page }) => {
  const matches = (appData.leagueMatches ?? []) as LeagueMatch[];
  if (matches.length === 0) test.skip(true, "no leagueMatches in the committed data");

  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto("/#/tabell");
  await expect(page.getByTestId("matches-page")).toBeAttached({ timeout: 20_000 });
  await expect(page.getByTestId("league-table")).toBeVisible();

  // Phone: V/O/F/Mål are hidden; #, Lag, M, MS, Form, P stay.
  for (const hidden of ["wins", "draws", "losses", "goals"]) {
    await expect(page.locator(`.ltable th[data-col="${hidden}"]`)).toBeHidden();
  }
  for (const shown of ["rank", "team", "played", "goalDiff", "form", "points"]) {
    await expect(page.locator(`.ltable th[data-col="${shown}"]`)).toBeVisible();
  }
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(1);
  const innerOverflow = await page
    .getByTestId("table-scroll")
    .evaluate((el) => el.scrollWidth - el.clientWidth);
  expect(innerOverflow).toBeLessThanOrEqual(1);

  // Desktop: the full record is shown.
  await page.setViewportSize({ width: 1024, height: 768 });
  for (const shown of ["wins", "draws", "losses", "goals", "form"]) {
    await expect(page.locator(`.ltable th[data-col="${shown}"]`)).toBeVisible();
  }
});
