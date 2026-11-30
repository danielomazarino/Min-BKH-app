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

  test("no page-painted shelf is drawn behind the iOS status bar", async ({ page }) => {
    // A shelf used to live here, gated on `height: env(safe-area-inset-top)`.
    // On the real device that inset is 0, so the box had no height and the only
    // thing that ever painted was its `border-bottom` — the hard 1px line
    // reported from the phone ("the menu got a solid line only").
    //
    // It cannot be fixed by retuning: iOS 26.1+ draws the status bar as an
    // opaque system band ABOVE the web layer, so no DOM element can reach that
    // strip (WebKit 301994, 317153, 325807). The rule was REMOVED on purpose.
    //
    // This asserts the generated content is absent, so a reintroduced shelf
    // fails here rather than on a phone. `::before` on this element now has no
    // `content`, which is what makes it generate no box at all.
    const shelf = await page.evaluate(() => {
      const cs = getComputedStyle(document.querySelector(".app-header")!, "::before");
      return { content: cs.content, borderBottomWidth: cs.borderBottomWidth };
    });
    expect(shelf.content === "none" || shelf.content === "normal").toBe(true);
    // And specifically no hairline, which is all that ever rendered.
    expect(shelf.borderBottomWidth).toBe("0px");
  });

  test("the status-bar style is the non-deprecated default, not black-translucent", async ({
    page,
  }) => {
    // `black-translucent` was chosen so the page could paint glass under the
    // clock. WebKit engineering deprecated it for precisely that reason (bug
    // 317153: it "semantically can't work with dark mode and across different
    // webpage styles"), and on 26.1+ it yields an opaque system band anyway.
    //
    // `default` lets the system draw the band and reserve the space, and it
    // follows `theme-color` — which kitTheme.ts keeps in sync with the page, so
    // the band matches the app in both kits. That is the only supported way.
    //
    // CAVEAT the test cannot cover: this meta is read when the app is ADDED TO
    // THE HOME SCREEN (WebKit 260508). An installed icon keeps the old style
    // until it is deleted and re-added, so a green run here does not prove the
    // user's home screen changed.
    const style = await page
      .locator('meta[name="apple-mobile-web-app-status-bar-style"]')
      .getAttribute("content");
    expect(style).toBe("default");
  });

  test("theme-color is declared per system scheme, matching the page background", async ({
    page,
  }) => {
    // With `default` status-bar style the band is painted with `theme-color`, so
    // this meta IS the top strip of the app on an iPhone. It must equal the page
    // background in each kit, or the band reads as a contrasting stripe.
    //
    // Declared statically with `media` queries rather than set at runtime,
    // because current iOS does not reliably repaint the status bar after a
    // load-time change (WebKit 325807). The sibling "Min Radio" app uses exactly
    // this shape and its band is seamless on the same phone.
    const metas = await page.evaluate(() =>
      [...document.querySelectorAll('meta[name="theme-color"]')].map((m) => ({
        content: m.getAttribute("content")?.toLowerCase(),
        media: m.getAttribute("media"),
      })),
    );

    // One per scheme, covering both cases before any script runs.
    expect(metas).toHaveLength(2);
    expect(metas).toEqual(
      expect.arrayContaining([
        { content: "#000000", media: "(prefers-color-scheme: dark)" },
        { content: "#ffffff", media: "(prefers-color-scheme: light)" },
      ]),
    );

    // And each declared colour must equal the page background it sits above —
    // asserted against the live token, not a literal, so a retheme cannot leave
    // the band behind.
    const pageBgForScheme = await page.evaluate(() => {
      const read = (scheme: "dark" | "light") => {
        const root = document.documentElement;
        const had = root.getAttribute("data-theme");
        if (scheme === "light") root.setAttribute("data-theme", "light");
        else root.removeAttribute("data-theme");
        const bg = getComputedStyle(root).getPropertyValue("--bg").trim();
        if (had === null) root.removeAttribute("data-theme");
        else root.setAttribute("data-theme", had);
        return bg.toLowerCase();
      };
      return { dark: read("dark"), light: read("light") };
    });
    expect(pageBgForScheme.dark).toBe("#000000");
    expect(pageBgForScheme.light).toBe("#ffffff");
  });

  test("the status-bar strip is transparent glass, not a painted colour", async ({ page }) => {
    // The requirement, in the user's words: "instead of black or white there is
    // transparent and the ios native liquid glass blur only".
    //
    // Every earlier attempt painted a COLOUR in this strip — opaque var(--bg),
    // then an alpha over it. Both render flat, because a blur of a flat colour
    // is that flat colour. So the assertions here are about what must NOT be
    // there (any opaque/tinted background) and what MUST be (an active blur on
    // a transparent surface).
    const glass = await page.evaluate(() => {
      const wrap = document.getElementById("statusbar-sampler");
      const pane = document.getElementById("statusbar-sampler-glass");
      if (!wrap || !pane) return null;
      const wcs = getComputedStyle(wrap);
      const pcs = getComputedStyle(pane);
      const wRect = wrap.getBoundingClientRect();
      return {
        top: wRect.top,
        height: wRect.height,
        position: wcs.position,
        pointerEvents: wcs.pointerEvents,
        zIndex: Number(wcs.zIndex),
        // The pane must be transparent — this is the core requirement.
        paneBg: pcs.backgroundColor,
        backdrop: pcs.backdropFilter || pcs.webkitBackdropFilter,
      };
    });

    expect(glass, "the status-bar glass strip must exist").not.toBeNull();
    // At the very top edge, with a real height. NOT derived from
    // env(safe-area-inset-top), which is 0 on iOS 26 and would collapse it —
    // that is the bug that produced the "solid line only" report.
    expect(glass!.top).toBe(0);
    expect(glass!.height).toBeGreaterThan(0);
    expect(glass!.position).toBe("fixed");
    expect(glass!.pointerEvents).toBe("none");

    // TRANSPARENT. Any solid colour here is the reported "solid black/white".
    expect(glass!.paneBg).toMatch(/rgba\(0,\s*0,\s*0,\s*0\)|transparent/);
    // ...carrying a real blur, which is the only thing painting the strip.
    expect(glass!.backdrop).toContain("blur");

    // Above the scrolling content, so it samples live content.
    expect(glass!.zIndex).toBeGreaterThanOrEqual(100);
  });

  test("the glass hairline follows the kit, so it is visible on both pages", async ({ page }) => {
    // The strip itself is transparent in both kits — that is the point. What
    // must change is the one hairline at its bottom edge: a white line vanishes
    // on the white (away) page, and a dark line vanishes on the black (home)
    // page. Without this the glass has no terminating edge and reads as a smear.
    const hairline = () =>
      page.evaluate(() => {
        const el = document.getElementById("statusbar-sampler-glass")!;
        return getComputedStyle(el).borderBottomColor;
      });

    await page.evaluate(() => localStorage.removeItem("minbkh.kit-theme:v1"));
    await page.reload();
    await page.waitForLoadState("networkidle");

    const dark = await hairline();
    // A light hairline on the dark kit.
    expect(dark).not.toBe("rgba(0, 0, 0, 0.08)");

    await page.getByTestId("kit-toggle").click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    const light = await hairline();
    // A dark hairline on the light kit.
    expect(light).toBe("rgba(0, 0, 0, 0.08)");
    expect(light).not.toBe(dark);
  });

  test("choosing a kit points every theme-color meta at that kit", async ({ page }) => {
    // The static pair follows the SYSTEM scheme. An explicit choice must win, or
    // the band contradicts the page. Both metas are rewritten (and their `media`
    // cleared) so a non-matching media query cannot leave the band on the old
    // colour.
    const colours = () =>
      page.evaluate(() =>
        [...document.querySelectorAll('meta[name="theme-color"]')].map((m) =>
          m.getAttribute("content")?.toLowerCase(),
        ),
      );

    await page.getByTestId("kit-toggle").click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    expect(await colours()).toEqual(["#ffffff", "#ffffff"]);

    await page.getByTestId("kit-toggle").click();
    await expect(page.locator("html")).not.toHaveAttribute("data-theme", "light");
    expect(await colours()).toEqual(["#000000", "#000000"]);
  });
});
