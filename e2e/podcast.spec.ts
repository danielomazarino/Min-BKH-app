import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

/**
 * Medelålders Häckenpodd — the row under "Senast", the floating mini-player
 * and its seek slider.
 *
 * THE NETWORK IS STUBBED WITH addInitScript, for the same measured reason as
 * e2e/former-players.spec.ts: Playwright's route() interception does not fire
 * for the app's cross-origin fetch of the podcast RSS feed. The stub replaces
 * window.fetch before any app code runs, so the REAL parser, provider, audio
 * element, pointer state machine and persistence are what these tests drive.
 *
 * The feed's enclosure is a blob: URL for a generated silent WAV, so Chromium
 * actually loads the media, reports a real duration and lets the slider seek.
 * Nothing here touches the real Anchor/CloudFront hosts or the real episode.
 */

const FEED_MARKER = "anchor.fm/s/101d2e180/podcast/rss";
const COVER =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";
const EPISODE_TITLE = "Säsongssummering 2026";
const DURATION_SECONDS = 90;

type StubOptions = { mode?: "ok" | "fail"; duration?: number };

async function stubPodcast(page: Page, opts: StubOptions = {}) {
  await page.addInitScript(
    ([marker, mode, duration, title, cover]) => {
      const w = window as unknown as { __podcastCalls: number; fetch: typeof fetch };
      w.__podcastCalls = 0;
      const realFetch = w.fetch.bind(window);

      // A silent 8-bit mono WAV of the requested length, as a blob: URL, so
      // <audio> can load it and report a real duration in Chromium.
      const wavUrl = (seconds: number) => {
        const rate = 8000;
        const samples = rate * seconds;
        const buf = new ArrayBuffer(44 + samples);
        const v = new DataView(buf);
        const put = (o: number, s: string) => {
          for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i));
        };
        put(0, "RIFF");
        v.setUint32(4, 36 + samples, true);
        put(8, "WAVE");
        put(12, "fmt ");
        v.setUint32(16, 16, true);
        v.setUint16(20, 1, true); // PCM
        v.setUint16(22, 1, true); // mono
        v.setUint32(24, rate, true);
        v.setUint32(28, rate, true);
        v.setUint16(32, 1, true);
        v.setUint16(34, 8, true);
        put(36, "data");
        v.setUint32(40, samples, true);
        new Uint8Array(buf).fill(128, 44); // 8-bit unsigned silence
        return URL.createObjectURL(new Blob([buf], { type: "audio/wav" }));
      };

      const audioUrl = wavUrl(duration);
      const mmss = `${String(Math.floor(duration / 60)).padStart(2, "0")}:${String(duration % 60).padStart(2, "0")}`;
      const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd">
  <channel>
    <title>Medelålders Häckenpodd</title>
    <itunes:image href="${cover}"/>
    <item>
      <title><![CDATA[${title}]]></title>
      <guid isPermaLink="false">mhp-test-latest</guid>
      <pubDate>Wed, 09 Dec 2026 04:30:00 GMT</pubDate>
      <enclosure url="${audioUrl}" length="1000" type="audio/mpeg"/>
      <itunes:duration>00:${mmss}</itunes:duration>
      <link>https://podcasters.spotify.com/pod/show/mhp-podd/episodes/test</link>
    </item>
  </channel>
</rss>`;

      w.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
        const raw = String(typeof input === "string" ? input : (input as Request).url ?? input);
        if (!raw.includes(marker)) return realFetch(input as RequestInfo, init);
        w.__podcastCalls++;
        if (mode === "fail") return new Response("feed down", { status: 500 });
        return new Response(xml, {
          status: 200,
          headers: { "Content-Type": "application/rss+xml; charset=utf-8" },
        });
      }) as typeof fetch;
    },
    [FEED_MARKER, opts.mode ?? "ok", opts.duration ?? DURATION_SECONDS, EPISODE_TITLE, COVER] as const,
  );
}

/** The audio element the provider attaches to document.body. */
function audio(page: Page) {
  return page.locator('audio[data-testid="podcast-audio"]');
}

async function audioState(page: Page) {
  return audio(page).evaluate((el) => {
    const a = el as HTMLAudioElement;
    return { paused: a.paused, ended: a.ended, currentTime: a.currentTime, duration: a.duration };
  });
}

async function openBrief(page: Page) {
  await page.goto("/#/");
  await expect(page.getByTestId("brief-page")).toBeAttached({ timeout: 20_000 });
}

test.describe("Medelålders Häckenpodd", () => {
  test("shows the latest episode as a row under the last result", async ({ page }) => {
    await stubPodcast(page);
    await openBrief(page);

    const row = page.getByTestId("podcast-row");
    await expect(row).toBeVisible();
    await expect(page.getByTestId("podcast-title")).toHaveText(EPISODE_TITLE);
    await expect(page.getByTestId("podcast-meta")).toContainText("2 min");
    await expect(page.getByTestId("podcast-meta")).toContainText(/dec/i);

    // The row belongs to the "Senast" module and sits below the result.
    const result = page.getByTestId("last-result");
    await expect(result).toBeVisible();
    const resultBox = await result.boundingBox();
    const rowBox = await row.boundingBox();
    expect(rowBox).not.toBeNull();
    expect(resultBox).not.toBeNull();
    expect(rowBox!.y).toBeGreaterThan(resultBox!.y + resultBox!.height - 1);
    const sameSection = await page.evaluate(() => {
      const row = document.querySelector('[data-testid="podcast-row"]');
      const result = document.querySelector('[data-testid="last-result"]');
      return !!row && !!result && row.closest("section") === result.closest("section");
    });
    expect(sameSection).toBe(true);

    // The feed was requested exactly once (module cache), and no mini-player
    // exists before playback starts.
    expect(await page.evaluate(() => (window as unknown as { __podcastCalls: number }).__podcastCalls)).toBe(1);
    await expect(page.getByTestId("podcast-player")).toHaveCount(0);
  });

  test("one tap on the row starts the episode and shows the mini-player", async ({ page }) => {
    await stubPodcast(page);
    await openBrief(page);

    const play = page.getByTestId("podcast-play");
    await expect(play).toHaveAccessibleName(/Spela senaste avsnittet: Säsongssummering 2026/);
    await play.click();

    const player = page.getByTestId("podcast-player");
    await expect(player).toBeVisible();
    await expect(page.getByTestId("podcast-player-title")).toHaveText(EPISODE_TITLE);
    await expect(play).toHaveAccessibleName(/Pausa Säsongssummering 2026/);
    await expect(page.locator("html")).toHaveAttribute("data-podcast-player", "true");

    await expect.poll(async () => (await audioState(page)).paused).toBe(false);
    await expect.poll(async () => (await audioState(page)).duration).toBeGreaterThan(80);

    // The mini-player floats above the tab bar, not over it.
    const playerBox = await player.boundingBox();
    const navBox = await page.locator(".fabnav").boundingBox();
    expect(playerBox).not.toBeNull();
    expect(navBox).not.toBeNull();
    expect(playerBox!.y + playerBox!.height).toBeLessThanOrEqual(navBox!.y + 1);
  });

  test("mini-player transport pauses, resumes, skips and closes", async ({ page }) => {
    await stubPodcast(page);
    await openBrief(page);
    await page.getByTestId("podcast-play").click();
    await expect.poll(async () => (await audioState(page)).duration).toBeGreaterThan(80);

    // Pause and resume. The first tap is deliberately near the button's BOTTOM
    // edge: the slider's invisible hit overlay reaches up under this row, and
    // a tap there must still hit the button, not seek the episode.
    const toggle = page.getByTestId("podcast-player-toggle");
    await toggle.click({ position: { x: 20, y: 37 } });
    await expect.poll(async () => (await audioState(page)).paused).toBe(true);
    await expect(toggle).toHaveAccessibleName("Spela");
    expect((await audioState(page)).currentTime).toBeLessThan(2);
    await toggle.click();
    await expect.poll(async () => (await audioState(page)).paused).toBe(false);
    await expect(toggle).toHaveAccessibleName("Pausa");

    // +15 s and −15 s move the real media position.
    await page.getByTestId("podcast-forward").click();
    await expect.poll(async () => (await audioState(page)).currentTime).toBeGreaterThan(10);
    const afterForward = (await audioState(page)).currentTime;
    await expect(page.getByTestId("podcast-time-current")).toHaveText(/^0:1[0-9]$/);
    await page.getByTestId("podcast-back").click();
    await expect.poll(async () => (await audioState(page)).currentTime).toBeLessThan(afterForward - 10);
    await expect(page.getByTestId("podcast-time-current")).toHaveText(/^0:0[0-9]$/);

    // The player survives navigation to another destination (a tap on the
    // tab bar, not a reload).
    await page.getByTestId("tab-matcher").click();
    await expect(page.getByTestId("matches-page")).toBeAttached({ timeout: 10_000 });
    await expect(page.getByTestId("podcast-player")).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("data-podcast-player", "true");

    // Close stops playback, hides the player and releases the layer padding.
    await page.getByTestId("podcast-player-close").click();
    await expect(page.getByTestId("podcast-player")).toHaveCount(0);
    await expect(page.locator("html")).not.toHaveAttribute("data-podcast-player", "true");
    await expect.poll(async () => (await audioState(page)).paused).toBe(true);
  });

  test("slider: tap seeks, drag previews then commits, vertical gesture cancels", async ({ page }) => {
    await stubPodcast(page);
    await openBrief(page);
    await page.getByTestId("podcast-play").click();
    await expect.poll(async () => (await audioState(page)).duration).toBeGreaterThan(80);

    const slider = page.getByTestId("podcast-slider");
    await expect(slider).toHaveAttribute("role", "slider");
    await expect(slider).toHaveAttribute("aria-valuemax", "90");
    const box = await slider.boundingBox();
    expect(box).not.toBeNull();
    const midY = box!.y + box!.height / 2;
    const xAt = (f: number) => box!.x + box!.width * f;

    // Tap at 50% commits that position.
    await page.mouse.click(xAt(0.5), midY);
    await expect.poll(async () => (await audioState(page)).currentTime).toBeGreaterThan(40);
    expect((await audioState(page)).currentTime).toBeLessThan(50);
    await expect(page.getByTestId("podcast-time-current")).toHaveText(/^0:4[0-9]$/);
    await expect(page.getByTestId("podcast-time-total")).toHaveText("1:30");

    // Pause first: the drag asserts the media position is unchanged until
    // release, and a playing episode would advance the clock on its own.
    await page.getByTestId("podcast-player-toggle").click();
    await expect.poll(async () => (await audioState(page)).paused).toBe(true);

    // Drag from 20% to 70%: the clock previews the target during the drag,
    // the media position only changes on release.
    const before = (await audioState(page)).currentTime;
    await page.mouse.move(xAt(0.2), midY);
    await page.mouse.down();
    await page.mouse.move(xAt(0.7), midY, { steps: 6 });
    await expect(page.getByTestId("podcast-time-current")).toHaveText(/^1:0[0-9]$/);
    expect((await audioState(page)).currentTime).toBeCloseTo(before, 2);
    await page.mouse.up();
    await expect.poll(async () => (await audioState(page)).currentTime).toBeGreaterThan(58);
    expect((await audioState(page)).currentTime).toBeLessThan(68);

    // A vertical gesture started on the slider restores the position and does
    // not seek (it is the page's scroll gesture, not ours).
    const settled = (await audioState(page)).currentTime;
    await page.mouse.move(xAt(0.25), midY);
    await page.mouse.down();
    await page.mouse.move(xAt(0.25), midY + 40, { steps: 4 });
    await page.mouse.up();
    expect((await audioState(page)).currentTime).toBeCloseTo(settled, 1);
  });

  test("slider: keyboard Home/End and arrows seek the media", async ({ page }) => {
    await stubPodcast(page);
    await openBrief(page);
    await page.getByTestId("podcast-play").click();
    await expect.poll(async () => (await audioState(page)).duration).toBeGreaterThan(80);

    const slider = page.getByTestId("podcast-slider");
    await slider.focus();

    // End seeks to the end and STOPS there. WebKit used to seek to 90 while
    // playing and then restart from 0.00 (seeked 0.00 → pause → ended → play),
    // which this pins: after End the position must stay at the end.
    await page.keyboard.press("End");
    await expect.poll(async () => (await audioState(page)).currentTime).toBeGreaterThan(85);
    await expect.poll(async () => (await audioState(page)).paused).toBe(true);
    await expect(page.getByTestId("podcast-time-current")).toHaveText("1:30");
    await page.waitForTimeout(400);
    expect((await audioState(page)).currentTime).toBeGreaterThan(85);

    await page.keyboard.press("Home");
    await expect.poll(async () => (await audioState(page)).currentTime).toBeLessThan(1);
    await expect(page.getByTestId("podcast-time-current")).toHaveText("0:00");

    await page.keyboard.press("ArrowRight");
    await expect.poll(async () => (await audioState(page)).currentTime).toBeGreaterThan(4);
    expect((await audioState(page)).currentTime).toBeLessThan(6);
    await page.keyboard.press("ArrowRight");
    await expect.poll(async () => (await audioState(page)).currentTime).toBeGreaterThan(9);
    await page.keyboard.press("ArrowLeft");
    await expect.poll(async () => (await audioState(page)).currentTime).toBeLessThan(7);
  });

  test("remembers the position and resumes when the episode is played again", async ({ page }) => {
    await stubPodcast(page);
    await openBrief(page);
    await page.getByTestId("podcast-play").click();
    await expect.poll(async () => (await audioState(page)).duration).toBeGreaterThan(80);

    const slider = page.getByTestId("podcast-slider");
    const box = await slider.boundingBox();
    await page.mouse.click(box!.x + box!.width * 0.5, box!.y + box!.height / 2);
    await expect.poll(async () => (await audioState(page)).currentTime).toBeGreaterThan(40);

    // Closing persists the position; a fresh load reads it back.
    await page.getByTestId("podcast-player-close").click();
    await expect(page.getByTestId("podcast-player")).toHaveCount(0);

    await page.reload();
    await expect(page.getByTestId("brief-page")).toBeAttached({ timeout: 20_000 });
    await expect(page.getByTestId("podcast-row")).toBeVisible();
    await page.getByTestId("podcast-play").click();
    await expect.poll(async () => (await audioState(page)).currentTime, { timeout: 10_000 }).toBeGreaterThan(35);
  });

  test("a failed feed leaves the brief intact and shows no dead control", async ({ page }) => {
    await stubPodcast(page, { mode: "fail" });
    await openBrief(page);

    await expect(page.getByTestId("last-result")).toBeVisible();
    await expect(page.getByTestId("podcast-row")).toHaveCount(0);
    await expect(page.getByTestId("podcast-player")).toHaveCount(0);
  });

  test("no serious axe violations with the mini-player open, in both kits", async ({ page }) => {
    await stubPodcast(page);
    await page.emulateMedia({ colorScheme: "dark" });
    await openBrief(page);
    await page.getByTestId("podcast-play").click();
    await expect(page.getByTestId("podcast-player")).toBeVisible();
    await expect.poll(async () => (await audioState(page)).duration).toBeGreaterThan(80);

    const scan = async () => {
      // axe samples the composited page. The player rises in with an 80ms
      // fade; scanning mid-animation sees the text blended toward the page
      // background (same lesson as the sheet backdrop in a11y.spec.ts), which
      // in the light kit collapses contrast. Wait for animations to finish.
      await page.waitForFunction(
        () => document.getAnimations().every((a) => a.playState !== "running"),
        undefined,
        { timeout: 5000 },
      );
      const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag22aa"]).analyze();
      return results.violations
        .filter((v) => ["critical", "serious"].includes(v.impact ?? ""))
        .map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`);
    };

    expect(await scan(), "dark kit").toEqual([]);

    await page.evaluate(() => localStorage.setItem("minbkh.kit-theme:v1", "away"));
    await page.reload();
    await expect(page.getByTestId("brief-page")).toBeAttached({ timeout: 20_000 });
    await expect(page.getByTestId("podcast-row")).toBeVisible();
    await page.getByTestId("podcast-play").click();
    await expect(page.getByTestId("podcast-player")).toBeVisible();
    await expect.poll(async () => (await audioState(page)).duration).toBeGreaterThan(80);
    expect(await scan(), "light kit").toEqual([]);
  });
});
