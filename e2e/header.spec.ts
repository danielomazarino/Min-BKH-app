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

  test("content reaches the top edge, so the iOS status bar has something to blur", async ({
    page,
  }) => {
    // iOS 26's status bar is Liquid Glass: it BLURS whatever the web layer
    // renders in that strip. A blur of a flat colour is that flat colour, which
    // is why every earlier attempt looked solid — including the one that removed
    // the overlay, because `.layer` still had `padding-top: var(--chrome-top)`
    // and the top edge was still flat page colour at rest.
    //
    // The sibling "Min Radio" app is the reference: its tiles are visibly blurred
    // behind the clock, and its content starts ~8px from the top because
    // `env(safe-area-inset-top)` is 0 on iOS 26. So the clearance is now a small
    // constant, and content reaches y=0.
    //
    // This REPLACES an earlier assertion that the first module must sit clear of
    // the header. That was the old intent; the new intent is the opposite, and
    // the trade-off is deliberate — the first content sits closer to the floating
    // controls in exchange for giving the system something to blur.
    const geo = await page.evaluate(() => {
      const layer = document.querySelector(".layer")!;
      const first = document.querySelector(".module")!;
      return {
        layerTop: layer.getBoundingClientRect().top,
        paddingTop: parseFloat(getComputedStyle(layer).paddingTop),
        firstTop: first.getBoundingClientRect().top,
      };
    });
    // The scroll surface starts at the very top...
    expect(geo.layerTop).toBe(0);
    // ...and its content starts within the status-bar strip, not below it.
    expect(geo.paddingTop).toBeLessThanOrEqual(16);
    expect(geo.firstTop).toBeLessThanOrEqual(16);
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
    // It was not fixable by retuning, and NOT because the status bar is an
    // opaque system band — that earlier claim was wrong. iOS 26's status bar is
    // Liquid Glass: it blurs whatever the web layer renders in that strip. A
    // page-painted shelf therefore hides the very content the blur needs, and
    // its own flat colour is what gets blurred. Hence nothing is painted there.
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

  test("nothing opaque is painted over the top edge — the iOS blur needs content", async ({
    page,
  }) => {
    // The status bar on iOS 26 is Liquid Glass: it BLURS whatever the web layer
    // renders in that strip and picks black/white clock text from the luminance
    // behind it. Two revisions tried to make it match by painting there — a
    // translucent shelf, then an opaque 12px sampler band — and both made it
    // MORE solid, because a flat colour in is a flat colour out. That is the
    // "the band is completely solid" report.
    //
    // The sibling "Min Radio" app is the working reference on the same phone:
    // its channel tiles are visibly blurred behind the clock, and its deployed
    // CSS contains no `backdrop-filter` and no `blur()`. It paints nothing.
    //
    // So this asserts the NEGATIVE — no element owns the top edge — which is the
    // invariant that makes the system blur visible. Reintroducing a band, a fade
    // or a shelf fails here rather than on a phone.
    const top = await page.evaluate(() => {
      const sampler = document.getElementById("statusbar-sampler");
      const header = document.querySelector(".app-header")!;
      const hcs = getComputedStyle(header);
      const body = getComputedStyle(document.body);
      return {
        samplerExists: sampler !== null,
        headerTop: header.getBoundingClientRect().top,
        headerBg: hcs.backgroundColor,
        headerBgImage: hcs.backgroundImage,
        headerBorder: hcs.borderBottomWidth,
        headerBefore: getComputedStyle(header, "::before").content,
        bodyBg: body.backgroundColor,
        // `body` must stay OPAQUE: it is what stops rubber-band white and gives
        // the system a stable luminance to read the clock against.
        bodyAlpha: /rgba\(.*,\s*[\d.]+\)$/.exec(body.backgroundColor),
      };
    });

    expect(top.samplerExists, "no status-bar sampler element may exist").toBe(false);
    // The header sits at the very top edge and paints nothing there.
    expect(top.headerTop).toBe(0);
    expect(top.headerBg).toMatch(/rgba\(0,\s*0,\s*0,\s*0\)|transparent/);
    expect(top.headerBgImage).toBe("none");
    expect(top.headerBorder).toBe("0px");
    expect(top.headerBefore === "none" || top.headerBefore === "normal").toBe(true);
    // ...and the page behind it is opaque, so the blur has real colour to work on.
    expect(top.bodyAlpha).toBeNull();
  });

  test("content reaches the top edge, so the system blur has something to blur", async ({
    page,
  }) => {
    // Painting nothing is only half of it: the header's clearance must live on
    // the SCROLLER (`.layer`'s top padding), not as a reserved band on the
    // shell. If the shell reserved space, content would stop below the status
    // bar and iOS would blur flat page colour again — the same solid result by a
    // different route.
    const geometry = await page.evaluate(() => {
      const layer = document.querySelector(".layer")!;
      const lcs = getComputedStyle(layer);
      const rect = layer.getBoundingClientRect();
      return {
        layerTop: rect.top,
        paddingTop: lcs.paddingTop,
        // The scroller's own viewport must start at y=0.
        mainTop: document.querySelector("main")!.getBoundingClientRect().top,
      };
    });
    // The scroll surface itself starts at the very top...
    expect(geometry.layerTop).toBe(0);
    expect(geometry.mainTop).toBe(0);
    // ...and only its CONTENT is pushed clear of the floating controls, so the
    // clearance scrolls away and the page then runs edge to edge underneath.
    expect(parseFloat(geometry.paddingTop)).toBeGreaterThan(0);

    // Prove it by scrolling: once the page is scrolled, content must be at y=0.
    await page.locator(".layer").first().evaluate((el) => {
      el.scrollTop = 200;
    });
    const painted = await page.evaluate(() => {
      // The topmost element is the transparent header; the content behind it is
      // what the system samples. Confirm content is present in the strip.
      const layer = document.querySelector(".layer")!;
      return layer.getBoundingClientRect().top === 0 && layer.scrollTop > 0;
    });
    expect(painted).toBe(true);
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
