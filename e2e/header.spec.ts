import { test, expect } from "@playwright/test";

/**
 * The header — identity row, glass controls, and the scrolling wordmark.
 *
 * WHAT THESE TESTS ESTABLISH
 *   - The header is FIXED, so the controls stay on screen while the page
 *     scrolls. This is the whole point of the restructure: the app name
 *     scrolls away, the buttons do not.
 *   - The wordmark actually fades out on scroll and comes back at the top.
 *   - The app icon is a real button that opens the About sheet.
 *   - The build id is NOT in the header any more; it lives in About.
 *   - The three controls meet the 44px touch minimum and do not overlap.
 *
 * WHAT THEY DO NOT ESTABLISH
 *   The glass blur itself. `backdrop-filter` is a progressive enhancement and
 *   Chromium renders it, but whether it reads as "liquid" on a real iPhone is
 *   a hardware judgement, not an assertion.
 */

test.describe("Header", () => {
  test.beforeEach(async ({ page }) => {
    await page.emulateMedia({ colorScheme: "dark" });
    await page.goto("/#/");
    await expect(page.getByTestId("brief-page")).toBeAttached({ timeout: 20_000 });
  });

  test("the controls stay put while the page scrolls", async ({ page }) => {
    const cog = page.getByTestId("open-settings");
    const before = await cog.boundingBox();

    await page.evaluate(() => {
      const layer = document.querySelector(".layer") as HTMLElement;
      layer.scrollTop = 300;
    });
    await page.waitForTimeout(300);

    const after = await cog.boundingBox();
    // A fixed header means the button's viewport position is unchanged.
    expect(after!.y).toBe(before!.y);
    // And the page really did scroll, or this proves nothing.
    const scrolled = await page.evaluate(
      () => (document.querySelector(".layer") as HTMLElement).scrollTop,
    );
    expect(scrolled).toBeGreaterThan(100);
  });

  test("the app name scrolls away and returns", async ({ page }) => {
    const brand = page.getByTestId("brand");
    await expect(brand).toBeVisible();

    await page.evaluate(() => {
      (document.querySelector(".layer") as HTMLElement).scrollTop = 300;
    });
    await page.waitForTimeout(300);
    // Fully faded AND out of the accessibility tree — a transparent element
    // that is still focusable is worse than one that is gone.
    await expect(brand).toHaveCSS("visibility", "hidden");

    await page.evaluate(() => {
      (document.querySelector(".layer") as HTMLElement).scrollTop = 0;
    });
    await page.waitForTimeout(300);
    await expect(brand).toHaveCSS("visibility", "visible");
  });

  test("the app icon opens the About sheet", async ({ page }) => {
    await page.getByTestId("open-about").click();
    const sheet = page.getByTestId("about-sheet");
    await expect(sheet).toBeVisible();
    await expect(sheet).toContainText("Om appen");
    // The build id lives here now, not in the header.
    await expect(page.getByTestId("about-build")).toContainText("Version");
    await page.keyboard.press("Escape");
    await expect(sheet).toHaveCount(0);
  });

  test("the build id is no longer supporter-facing chrome", async ({ page }) => {
    // It was 9px monospace under "Uppdaterad" in the header. It is a
    // diagnostic, so it belongs in About, not in the identity row.
    await expect(page.locator(".app-header .build-id")).toHaveCount(0);
    await expect(page.locator(".app-header .freshness")).toHaveCount(0);
  });

  test("all three header controls meet the touch minimum", async ({ page }) => {
    for (const id of ["open-about", "kit-toggle", "open-settings"]) {
      const box = await page.getByTestId(id).boundingBox();
      expect(box!.width, `${id} width`).toBeGreaterThanOrEqual(44);
      expect(box!.height, `${id} height`).toBeGreaterThanOrEqual(44);
    }
  });

  test("the header is an overlay, not a menu bar", async ({ page }) => {
    // The user's request: no permanent band at the top. The header must paint
    // no background and no border, and must not swallow taps meant for the
    // page — only its three controls are tappable.
    const header = page.locator(".app-header");
    await expect(header).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    await expect(header).toHaveCSS("border-bottom-width", "0px");
    await expect(header).toHaveCSS("pointer-events", "none");
    await expect(page.getByTestId("open-settings")).toHaveCSS("pointer-events", "auto");
  });

  test("content scrolls under the floating controls", async ({ page }) => {
    // The clearance for the buttons lives on the scroller's padding, so it
    // scrolls away with the content. After scrolling, content must be visible
    // in the band the header occupies — that is what "no menu bar" means.
    await page.evaluate(() => {
      (document.querySelector(".layer") as HTMLElement).scrollTop = 400;
    });
    // WHY NOT `waitForTimeout(300)`: setting `scrollTop` from script does not
    // synchronously update hit-testing. The header's scroll handler paints the
    // wordmark's `visibility` from a listener, and a fixed delay occasionally
    // expired first — WebKit then still hit-tested the (invisible-by-intent but
    // not yet painted) wordmark and reported the header as covering the point.
    // Waiting on the app's OWN signal for "the scroll was processed" is
    // deterministic and asserts more, not less.
    await expect(page.getByTestId("brand")).toHaveCSS("visibility", "hidden");

    const covered = await page.evaluate(() => {
      const header = document.querySelector(".app-header")!.getBoundingClientRect();
      // Sample a point in the header band that is NOT one of the buttons.
      const x = window.innerWidth / 2;
      const y = header.top + header.height / 2;
      const el = document.elementFromPoint(x, y);
      return el?.closest(".app-header") !== null;
    });
    expect(covered).toBe(false);
  });

  test("the header does not overlap the first content", async ({ page }) => {
    // The header is an overlay, so the scroller's top padding must keep the
    // first module clear of the buttons at rest.
    const geo = await page.evaluate(() => {
      const header = document.querySelector(".app-header")!.getBoundingClientRect();
      const first = document.querySelector(".module")!.getBoundingClientRect();
      return { headerBottom: header.bottom, firstTop: first.top };
    });
    expect(geo.firstTop).toBeGreaterThanOrEqual(geo.headerBottom - 1);
  });

  test("the three controls cast the same floating shadow as the tab bar", async ({ page }) => {
    // The user's request (2026-11-29): the top chrome must read as the same
    // glass idiom as the bottom nav. The tab bar has always had a drop shadow;
    // the header controls had only the inner sheen, so the top looked flat.
    //
    // Asserted as a RELATIONSHIP, not a literal: the header's outer shadow must
    // equal the bar's. A hardcoded "0px 6px 22px" would pass even if the bar
    // were retuned and the header left behind — which is the drift this test
    // exists to catch.
    const shadows = await page.evaluate(() => {
      const outer = (el: Element) => {
        const parts = getComputedStyle(el).boxShadow.split(/,(?![^(]*\))/);
        return parts.map((p) => p.trim()).filter((p) => !p.includes("inset"));
      };
      return {
        bar: outer(document.querySelector(".fabnav")!),
        mark: outer(document.querySelector(".mark-btn")!),
        kit: outer(document.querySelector(".kit-toggle")!),
        cog: outer(document.querySelector(".icon-btn:not(.kit-toggle)")!),
      };
    });
    expect(shadows.mark).toEqual(shadows.bar);
    expect(shadows.kit).toEqual(shadows.bar);
    expect(shadows.cog).toEqual(shadows.bar);
  });

  test("the shadow is scoped to the header, not every icon button", async ({ page }) => {
    // `.icon-btn` is also the sheet close button and the in-sheet refresh
    // button, which sit on an opaque sheet surface. A drop shadow there reads
    // as a rendering artefact rather than as depth, so the rule is scoped.
    await page.getByTestId("open-settings").click();
    const close = page.getByTestId("sheet-close");
    await expect(close).toBeVisible();
    const outer = await close.evaluate((el) =>
      getComputedStyle(el)
        .boxShadow.split(/,(?![^(]*\))/)
        .map((p) => p.trim())
        .filter((p) => !p.includes("inset")),
    );
    expect(outer).toEqual([]);
  });

  test("the status-bar shelf is inert in a browser", async ({ page }) => {
    // The shelf behind the iOS clock is gated on `env(safe-area-inset-top)`,
    // which is 0 in a desktop browser. If that gate ever broke, every desktop
    // and Android user would get a stray dark band at the top of the app.
    const shelf = await page.evaluate(() => {
      const el = document.querySelector(".app-header")!;
      const cs = getComputedStyle(el, "::before");
      return { height: cs.height, content: cs.content, pointerEvents: cs.pointerEvents };
    });
    expect(shelf.height).toBe("0px");
    expect(shelf.content).not.toBe("none");
    // It must never intercept a tap meant for the page.
    expect(shelf.pointerEvents).toBe("none");
  });

  test("the shelf stays dark in both kits, for white status text", async ({ page }) => {
    // In `black-translucent` mode iOS draws the status-bar text WHITE and
    // offers no per-theme control, so the shelf must stay dark in the away kit
    // too. A light shelf would put white text on white — invisible on the
    // device and invisible in every desktop test.
    const luminance = async () =>
      page.evaluate(() => {
        const bg = getComputedStyle(document.querySelector(".app-header")!, "::before").backgroundColor;
        const [r, g, b] = bg.match(/[\d.]+/g)!.map(Number);
        const lin = (c: number) => {
          const s = c / 255;
          return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
        };
        return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
      });

    const dark = await luminance();
    await page.getByTestId("kit-toggle").click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    const light = await luminance();

    // White on the shelf must clear 4.5:1 in BOTH kits. Contrast against white
    // is (1.05) / (L + 0.05).
    expect(1.05 / (dark + 0.05)).toBeGreaterThanOrEqual(4.5);
    expect(1.05 / (light + 0.05)).toBeGreaterThanOrEqual(4.5);
  });

  test("the installed app extends under the status bar", async ({ page }) => {
    // `black` paints an opaque strip behind the clock, so there is nothing
    // there to make translucent. `black-translucent` is what lets the shelf
    // exist at all.
    const style = await page.locator('meta[name="apple-mobile-web-app-status-bar-style"]').getAttribute("content");
    expect(style).toBe("black-translucent");
  });
});
