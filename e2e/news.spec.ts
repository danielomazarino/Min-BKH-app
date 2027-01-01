import { test, expect } from "@playwright/test";

/**
 * News must be scannable, not browsed. The redesign replaced a horizontal rail
 * of 296px cards with a 2x2 grid of small cards plus a dense chronological
 * list, and made story detail URL-addressable.
 *
 * The data contract is unchanged: events are already deduplicated, men's-team
 * only, and carry publisher + role + original URL per source.
 */

test.beforeEach(async ({ page }) => {
  await page.goto("/#/nyheter");
  await expect(page.getByTestId("news-page")).toBeAttached();
  await page.waitForTimeout(400);
});

test.describe("News layout", () => {
  test("renders a compact grid, or an explicit empty state", async ({ page }) => {
    const cards = page.getByTestId("news-card");
    const empty = page.getByTestId("news-empty");
    expect((await cards.count()) + (await empty.count())).toBeGreaterThan(0);
  });

  test("the latest grid is capped at four small cards", async ({ page }) => {
    if ((await page.getByTestId("news-card").count()) === 0) test.skip(true, "no news in data");
    // Four = exactly one 2x2 block. No fifth giant card.
    expect(await page.getByTestId("news-card").count()).toBeLessThanOrEqual(4);
  });

  test("cards are small — no giant horizontally-scrolling card", async ({ page }) => {
    if ((await page.getByTestId("news-card").count()) === 0) test.skip(true, "no news in data");
    const box = await page.getByTestId("news-card").first().boundingBox();
    // The old rail card was 296px wide and ~320px tall.
    expect(box!.width).toBeLessThan(200);
    expect(box!.height).toBeLessThan(220);
  });

  test("the grid is two-up and requires no horizontal scrolling", async ({ page }) => {
    if ((await page.getByTestId("news-card").count()) === 0) test.skip(true, "no news in data");
    const grid = await page.getByTestId("news-grid").boundingBox();
    const first = await page.getByTestId("news-card").first().boundingBox();
    // Two cards sit side by side inside the visible width.
    expect(first!.x).toBeGreaterThanOrEqual(grid!.x - 1);
    expect(first!.x).toBeLessThan(grid!.x + grid!.width / 2);
    const overflowX = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflowX).toBeLessThanOrEqual(1);
  });

  test("a single-source event is never labelled 'flera källor'", async ({ page }) => {
    const cards = page.getByTestId("news-card");
    const n = await cards.count();
    for (let i = 0; i < n; i++) {
      const t = await cards.nth(i).innerText();
      expect(t).not.toMatch(/källor/i);
    }
  });

  test("older news collapses to single-line rows", async ({ page }) => {
    const rows = page.getByTestId("news-row");
    if ((await rows.count()) === 0) test.skip(true, "not enough news to collapse");
    const h = await rows.first().evaluate((el) => el.getBoundingClientRect().height);
    expect(h).toBeLessThan(60);
  });

  test("no story appears twice on the page", async ({ page }) => {
    // Regression guard: the old rail showed events 0-4 while "Tidigare" started
    // at event 1, so four headlines rendered twice.
    const cardTitles = await page.getByTestId("news-card").locator(".ncard-title").allInnerTexts();
    const rowTitles = await page.getByTestId("news-row").locator(".head").allInnerTexts();
    expect(cardTitles.filter((t) => rowTitles.includes(t))).toEqual([]);
  });
});

test.describe("News detail is a URL-addressable state", () => {
  test("opening a story sets the hash and the back gesture closes it", async ({ page }) => {
    const card = page.getByTestId("news-card").first();
    if ((await card.count()) === 0) test.skip(true, "no news in data");
    await card.click();
    await expect(page.getByTestId("sheet")).toBeVisible();
    // The detail is a CHILD of /nyheter, so the URL says so.
    expect(await page.evaluate(() => location.hash)).toMatch(/^#\/nyheter\?id=/);

    await page.goBack();
    await expect(page.getByTestId("sheet")).toHaveCount(0);
    await expect(page).toHaveURL(/\u0023\/nyheter$/);
    // Still inside the news section, not bounced somewhere else.
    await expect(page.getByTestId("news-page")).toBeAttached();
  });

  test("a news deep link opens the story directly", async ({ page }) => {
    const id = await page.getByTestId("news-card").first().evaluate(() => window.location.hash);
    expect(id).toBe("#/nyheter");
    await page.getByTestId("news-card").first().click();
    await expect(page.getByTestId("sheet")).toBeVisible();
    const href = await page.evaluate(() => location.href);
    await page.goto(href);
    await expect(page.getByTestId("sheet")).toBeVisible();
  });

  test("the story shows real external source links", async ({ page }) => {
    const card = page.getByTestId("news-card").first();
    if ((await card.count()) === 0) test.skip(true, "no news in data");
    await card.click();
    await expect(page.getByTestId("sheet")).toBeVisible();
    const links = page.getByTestId("source-link");
    expect(await links.count()).toBeGreaterThan(0);
    const href = await links.first().getAttribute("href");
    expect(href).toMatch(/^https?:\/\//);
    expect(await links.first().getAttribute("rel")).toContain("noopener");
  });

  test("Firecrawl is never presented as a source", async ({ page }) => {
    const card = page.getByTestId("news-card").first();
    if ((await card.count()) === 0) test.skip(true, "no news in data");
    await card.click();
    await expect(page.getByTestId("sheet")).not.toContainText(/firecrawl/i);
  });

  test("summary is shown when the pipeline produced one", async ({ page }) => {
    const card = page.getByTestId("news-card").first();
    if ((await card.count()) === 0) test.skip(true, "no news in data");
    await card.click();
    const sum = page.getByTestId("news-summary");
    if ((await sum.count()) > 0) {
      const text = await sum.innerText();
      expect(text.length).toBeLessThanOrEqual(320);
    }
  });
});

test.describe("Matches archive", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/#/matcher");
    await expect(page.getByTestId("matches-page")).toBeAttached();
    await page.waitForTimeout(400);
  });

  test("shows a compact archive with an explicit empty state", async ({ page }) => {
    const rows = page.getByTestId("match-row");
    const empty = page.locator(".empty");
    expect((await rows.count()) + (await empty.count())).toBeGreaterThan(0);
  });

  test("the next match is answered on this screen", async ({ page }) => {
    // B-021 round 3: the banner is shared with Brief and carries the
    // next-match testid directly (no wrapping matcher-next section).
    if ((await page.getByTestId("next-match").count()) === 0) test.skip(true, "no next match");
    await expect(page.getByTestId("next-match")).toBeVisible();
  });

  test("both played and upcoming lists exist and switch", async ({ page }) => {
    const played = await page.getByTestId("match-row").count();
    await page.getByTestId("tab-upcoming").click();
    const upcoming = await page.getByTestId("match-row").count();
    expect(played).toBeGreaterThan(0);
    expect(upcoming).toBeGreaterThan(0);
  });

  test("the full 16-team table is present", async ({ page }) => {
    await page.getByTestId("tab-tabell").click();
    await expect(page.getByTestId("league-table")).toBeVisible();
    expect(await page.getByTestId("table-row").count()).toBeGreaterThanOrEqual(16);
  });

  test("match detail is deep-linkable and the back gesture closes it", async ({ page }) => {
    await page.getByTestId("tab-played").click();
    const clickable = page.locator('button[data-testid="match-row"]');
    if ((await clickable.count()) === 0) test.skip(true, "no match with event data");
    await clickable.first().click();
    await expect(page.getByTestId("sheet")).toBeVisible();
    expect(await page.evaluate(() => location.hash)).toMatch(/^#\/matcher\?id=\d+/);
    const timeline = page.getByTestId("match-timeline");
    if ((await timeline.count()) > 0) {
      expect(await page.locator('[data-testid^="timeline-"]').count()).toBeGreaterThan(0);
    }
    await page.goBack();
    await expect(page.getByTestId("sheet")).toHaveCount(0);
    await expect(page).toHaveURL(/\u0023\/matcher$/);
  });

  test("no dead heading for player statistics", async ({ page }) => {
    // playerStats is absent from the data, so the old "Senaste matchens
    // spelare" section could never render content.
    await expect(page.getByText("Senaste matchens spelare")).toHaveCount(0);
    await expect(page.getByTestId("last-match-stats")).toHaveCount(0);
  });

  test("finished rows show score, opponent, date and venue", async ({ page }) => {
    const row = page.getByTestId("match-row").first();
    if ((await row.count()) === 0) test.skip(true, "no matches");
    expect(await row.innerText()).toMatch(/\d+–\d+/);
  });
});

/**
 * Section H — content correctness in the news surfaces.
 *
 * The heading counted the WHOLE feed while the "Senast" section only renders
 * GRID_COUNT (4) cards above a separate "Tidigare" list, so it read
 * "Senast · 6 nyheter" with four cards on screen. A count must describe what
 * the reader can actually see in that section.
 */
test.describe("News content correctness (Section H)", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/#/nyheter");
    await expect(page.getByTestId("news-page")).toBeVisible();
  });

  test("the Senast count matches the number of cards actually rendered", async ({ page }) => {
    if ((await page.getByTestId("news-grid").count()) === 0) {
      test.skip(true, "no news in the feed");
    }
    const cards = await page.getByTestId("news-card").count();
    expect(cards).toBeGreaterThan(0);

    const heading = page.getByRole("heading", { name: /Senast/i });
    // The heading is uppercased by CSS, so innerText is "SENAST · 4 NYHETER".
    const m = (await heading.innerText()).match(/(\d+)\s*NYHETER/i);
    expect(m, `heading had no count: "${await heading.innerText()}"`).not.toBeNull();
    expect(Number(m![1]), "the heading count must equal the rendered card count").toBe(cards);
    // And exactly four, per the product decision.
    expect(cards).toBeLessThanOrEqual(4);
  });

  test("no duplicate date is printed on a single card", async ({ page }) => {
    const cards = page.getByTestId("news-card");
    const n = await cards.count();
    if (n === 0) test.skip(true, "no news in the feed");
    for (let i = 0; i < Math.min(n, 6); i++) {
      const text = await cards.nth(i).innerText();
      const dates = text.match(/\d{1,2}\s+\w{3}/g) ?? [];
      const unique = new Set(dates);
      expect(unique.size, `card ${i} repeats a date: "${text.replace(/\n/g, " | ")}"`).toBe(dates.length);
    }
  });

  test("long titles wrap instead of overflowing their card", async ({ page }) => {
    const cards = page.getByTestId("news-card");
    const n = await cards.count();
    if (n === 0) test.skip(true, "no news in the feed");
    for (let i = 0; i < Math.min(n, 6); i++) {
      const over = await cards.nth(i).evaluate((el) => {
        const d = document.documentElement;
        return Math.round((el.getBoundingClientRect().right - d.clientWidth) * 100) / 100;
      });
      expect(over, `card ${i} overflows the viewport`).toBeLessThanOrEqual(0);
    }
  });

  test("the feed stays men's football — no women's items leak in", async ({ page }) => {
    const cards = page.getByTestId("news-card");
    const n = await cards.count();
    for (let i = 0; i < n; i++) {
      await expect(cards.nth(i)).not.toContainText("Dam");
    }
  });

  test("a former-player story is tagged 'Tidigare spelare'", async ({ page }) => {
    // The tag only appears when the data actually contains a former-player
    // event, so this is skipped rather than failed on a feed without one.
    // Former events can land in the grid OR the chronological list, so both
    // are checked.
    //
    // The grid card abbreviates to "F.d. spelare" because the full wording
    // does not fit its ~151px meta line (see .ncard-meta in theme.css); the
    // list row and the story sheet keep the full wording. Both spellings are
    // therefore valid here — what must hold is that the story is tagged at all.
    const tagged = page
      .locator('[data-testid="news-card"], [data-testid="news-row"]')
      .filter({ hasText: /Tidigare spelare|F\.d\. spelare/ });
    if ((await tagged.count()) === 0) test.skip(true, "no former-player event in the current feed");
    await expect(tagged.first()).toBeVisible();
  });

  test("the four tiles carry a thumbnail when the source provides one", async ({ page }) => {
    // Measured 2026-10-09: only bkhacken.se published an RSS <enclosure>, so
    // just 4 of 21 events had an image. `og:image` is now read for sources we
    // are permitted to read, so the tiles should be illustrated.
    const cards = page.getByTestId("news-card");
    const n = await cards.count();
    if (n === 0) test.skip(true, "no news in data");
    let withImg = 0;
    for (let i = 0; i < n; i++) {
      if ((await cards.nth(i).locator("img").count()) > 0) withImg++;
    }
    // Not every source may be readable, so this asserts the mechanism works
    // rather than a fixed count.
    expect(withImg).toBeGreaterThan(0);
  });

  test("a readable story opens with its full text in-app, not just a link", async ({ page }) => {
    // The point of the feature: reading bkhacken.se / fotbolltransfers stories
    // without leaving the app.
    //
    // Uses the app's OWN deep link rather than clicking a card. Clicking was
    // flaky in CI: after closing a sheet the backdrop can still intercept the
    // next click, and the retry loop burns the whole test timeout. The deep
    // link exercises the same render path deterministically.
    //
    // WHY THE LONGEST BODY, NOT THE FIRST ONE (2026-11-29).
    // This test used to take `events.find(e => e.hasBody)` — whichever readable
    // event happened to come first in the feed — and assert its body was over
    // 200 characters. That made the assertion depend on FEED ORDER, not on the
    // feature. The nightly of 2026-11-29 put a legitimate 174-character match
    // preview first, and CI went red on both engines while the app was working
    // exactly as designed. The previous night's first body was 1982 characters,
    // which is why it had passed for weeks.
    //
    // Picking the longest body is deterministic and still meaningful: it always
    // exercises the best article the pipeline produced, and the >200 assertion
    // still fails loudly if the pipeline stops producing full text at all —
    // which is the regression this test exists to catch.
    const events = await page.evaluate(async () => {
      const res = await fetch("/Min-BKH-app/data/app.json");
      const json = await res.json();
      return (json.newsEvents ?? []).map((e: { id: string; body?: string }) => ({
        id: e.id,
        bodyLength: e.body?.length ?? 0,
      }));
    });
    const readable = events.reduce<{ id: string; bodyLength: number } | null>(
      (best, e) => (e.bodyLength > 0 && (!best || e.bodyLength > best.bodyLength) ? e : best),
      null,
    );
    if (!readable) test.skip(true, "no readable body in the current feed");

    await page.goto(`/#/nyheter?id=${encodeURIComponent(readable.id)}`);
    const body = page.getByTestId("news-body");
    await expect(body).toBeVisible();
    // Real prose, not a one-line stub.
    expect((await body.innerText()).length).toBeGreaterThan(200);
    // The external link is still offered for provenance.
    await expect(page.getByTestId("source-link").first()).toBeVisible();
  });
});
