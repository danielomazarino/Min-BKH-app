---
name: liquid-glass-tab-bar
description: Build and debug Liquid Glass chrome for a PWA — a fixed translucent bottom tab bar with a glass indicator that tracks a finger and springs to the nearest tab, plus matching floating header controls and the honest iOS status-bar approach. Use when adding or fixing a floating bottom navigation, a sliding/swiping tab indicator, a glassmorphic nav bar or header buttons, thumb-reachable mobile tab bars, a band or hard line at the top of an installed iOS PWA, or when a tab indicator jumps, protrudes past the bar, clips, feels blurry, looks flat next to the nav, or when a swipe is swallowed by touch-action, link callouts or pointer capture. Covers CSS custom-property tokens, concentric indicator geometry, one shared shadow token, the SOLVED iOS status-bar recipe (`apple-mobile-web-app-status-bar-style=black-translucent` plus painting NOTHING at the top edge gives the native Liquid Glass blur — plus the measured gap you need so the controls aren't buried in it), CDP touch e2e, and the traps that are invisible in desktop Chromium.
argument-hint: "Describe the destination list, the active-state source, whether the indicator drags or the bar itself moves, and whether the app has floating header controls."
---

# Liquid Glass chrome for PWAs

A fixed, translucent bottom bar with a glass "pill" indicator that follows the
thumb and springs to the nearest destination — plus the rest of the glass
chrome that has to match it: the floating header controls, and the standalone
iOS status bar — **solved**: `black-translucent` plus an unpainted top edge gives
the real native Liquid Glass blur. It took too many iterations to find, so the
recipe and every dead end are documented in full.

Validated on a real iPhone in the Min BKH-app PWA; every trap below was found by
hardware testing, not by reasoning, and each one is invisible in desktop
Chromium.

**This skill is project-agnostic.** Token names are illustrative — rename them
to your project's convention, but keep the *relationships* (concentric radius,
one shadow token, inset-derived stops). See *Porting to another project* at the
end for the order to apply it in.

## Scope: the chrome is one system, not one component

The failure mode this skill exists to prevent is **two idioms in one app**: a
lifted, blurred, shadowed bar at the bottom and flat glyphs at the top. Users
read that as "the top is unfinished", not as a deliberate hierarchy.

Everything that floats over scrolling content shares:

| Shared thing | Why |
|---|---|
| surface + opaque fallback | one glass recipe, one place to retune |
| hairline edge + inner top sheen | the cues that read as a pane, not a fill |
| **one drop-shadow token** | the cue that reads as *floating over* the page |
| blur as progressive enhancement | identical on iOS and Android |

Things that sit on an **opaque** surface (sheet close buttons, in-sheet
actions) must **not** get the drop shadow — see *Scope the shadow* below.

## Interaction model (decide this first — it changes the geometry)

Two designs get confused constantly. They are not interchangeable.

| | **A. Indicator travels** | **B. The bar itself moves** |
|---|---|---|
| Gesture | tap, or horizontal swipe | long-press then drag anywhere |
| Moving thing | the indicator, inside a stationary bar | the whole bar |
| Anchor | the pill's last **rendered** position | the bar's stored position |
| Persistence | none needed | must survive reload |
| Finger must start on the bar | no | yes, or it conflicts with scroll |

Prefer **A** unless the bar is genuinely meant to float. B needs a persisted
position, a hold timer, an axis discriminator and a clamp to screen edges — four
extra mechanisms, each a defect surface (see *Traps*). A needs one.

## The tokens

Put every number in `:root` so the whole bar is retunable from one place.

```css
:root {
  --tabbar-h: 58px;        /* bar height; also feeds scroll clearance */
  --tabbar-gap: 16px;      /* distance from viewport edge to the bar */
  --tabbar-w: 330px;       /* WIDTH CEILING, see below */
  --tabbar-radius: 32px;   /* the bar's corner radius */

  /* Indicator inset from the bar's edges. This IS the visible gap. */
  --tabbar-pill-inset: 3px;

  /* Concentric: bar radius MINUS (inset + border). Not bar-minus-inset. */
  --tabbar-pill-radius: 28px;   /* 32 - (3 + 1) with a 1px border */

  /* Glass */
  --tabbar-surface: rgba(42, 44, 48, 0.62);
  --tabbar-surface-opaque: rgba(38, 40, 44, 0.95);  /* no-backdrop-filter */
  --tabbar-edge: rgba(255, 255, 255, 0.1);          /* hairline border */
  --tabbar-sheen: rgba(255, 255, 255, 0.11);        /* inner top highlight */
  --tabbar-pill: rgba(255, 255, 255, 0.16);
  --tabbar-pill-edge: rgba(255, 255, 255, 0.34);
  --tabbar-blur: blur(20px) saturate(1.5);
  --tabbar-pill-blur: blur(8px) saturate(1.8);

  /* ONE shadow for every floating glass surface. Not per-component. */
  --glass-shadow: 0 6px 22px rgba(0, 0, 0, 0.5);
  --glass-shadow-lifted: 0 18px 40px rgba(0, 0, 0, 0.62);

}
```

**The shadow is a token, not a literal.** The bar and the header controls must
cast the *same* shadow, or the top and bottom of the app read as two different
designs. Duplicating `0 6px 22px` in two rules guarantees they drift the first
time one is retuned. Assert the relationship in a test (see *Testing*), not the
literal value.

**`--tabbar-w` is a CEILING, not a preference.** Use
`width: min(var(--tabbar-w), calc(100% - var(--tabbar-gap) * 2))`. An earlier
version set it to the full band between margins, which left *zero* horizontal
travel for a movable bar. Any token described as a travel budget must go if the
bar stops travelling — dead tokens hide bugs.

**Scale the bar as one unit.** Height, width, icon size and label size are one
decision. Scaling only some reads as a mistake. But see *Blurry upscaling* —
there is a ceiling on how far you scale rasterised assets.

**Derive scroll clearance from the height.** `--chrome-bottom: calc(var(--tabbar-h) + var(--tabbar-gap) * 2 + env(safe-area-inset-bottom, 0px))`,
and apply it once, to the scroll container's content padding. Never to both the
scroller and the content — that leaves a dead strip and makes the bar read as an
opaque full-width tab bar.

## Indicator geometry: measure the PADDING box, inset the stops

This is where the visual bugs live.

```js
// Correct: clientWidth is the padding box — inside the border.
trackW = nav.clientWidth;

// WRONG: offsetWidth is the BORDER box. The last stop overshoots by 2x the
// border width and the pill's corners reach outside the bar's rounded corner.
trackW = nav.offsetWidth;

// Inset from the CSS so there is one source of truth.
const inset = parseFloat(getComputedStyle(pill).top) || 0;

// One tab wide, NARROWED by the inset each side (not shifted) so it stays
// centred on its tab's icon.
pillW = item.offsetWidth - inset * 2;
pill.style.width = `${pillW}px`;

// `left` stays at its CSS default of 0. Applying the inset in BOTH `left` and
// the stops double-counts it and knocks the pill off-centre by the inset.
pill.style.left = "0";

stops = tabStops(count, trackW, pillW, inset);
```

```js
function tabStops(count, trackWidth, indicatorWidth, inset = 0) {
  if (count <= 0) return [inset];
  const usable = Math.max(0, trackWidth - indicatorWidth - inset * 2);
  if (count === 1 || usable === 0) return new Array(count).fill(inset);
  const step = usable / (count - 1);
  return new Array(count).fill(0).map((_, i) => inset + i * step);
}
```

`inset` must be non-zero **and** smaller than the bar's radius, or the indicator
protrudes through the corner. Clamping a drag must use the same bounds.

## Concentric indicator: radius − (inset + border)

For the indicator to look like a band cut from the bar rather than a lozenge
floating inside it, both curves must share a centre:

```
bar radius  R
inset       I   (CSS top/bottom)
border      B
indicator radius = R − (I + B)
```

Getting this wrong by 1px is invisible in a screenshot and exactly the
"it doesn't quite follow the border" complaint. **Never use
`border-radius: 999px`** — that is a stadium, fully rounded ends, which pulls in
from the bar's curve at the corners.

Verify by measurement, not by eye:

```js
const nr = parseFloat(getComputedStyle(nav).borderTopLeftRadius);
const pr = parseFloat(getComputedStyle(pill).borderTopLeftRadius);
const gap = Math.abs(nav.getBoundingClientRect().top - pill.getBoundingClientRect().top);
assert(Math.abs((nr - pr) - gap) < 1.5);   // curves share a centre
```

**Only measure the edges the indicator actually touches.** An interior tab is
nowhere near the bar's left or right wall, so reading those there reports the
distance to the far side of the bar and looks like a catastrophic failure.

## Glass, and reading "too grey"

The problem is rarely the alpha. It is the **surface tone**. Over a `#000` page a
dark translucent layer resolves to near-black and reads as a solid plate.

Measure mean luminance and spread *inside* the bar with real content behind it:

```
variant                        mean lum   spread   reads as
A  rgba(38,40,44,0.50)            23.0       6.0    black plate
B  rgba(35,35,38,0.82)            30.0       2.0    grey plate, content lost
C  rgba(42,44,48,0.62)            29.1       4.0    lifted surface  <-- use this
```

Low spread means the content behind is no longer modulating the surface — the
opposite of the intent. B separates best from the page but is nearly opaque.

Declare the opaque colour **first**, then the blur as a progressive enhancement:

```css
.tabbar { background: var(--tabbar-surface-opaque); }
@supports ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))) {
  .tabbar { background: var(--tabbar-surface); backdrop-filter: var(--tabbar-blur); }
}
```

Skip SVG displacement filters (`backdrop-filter: url(...)`). Safari does not
support them, so Chromium and iOS would look different, and it forces a
full-screen filter repaint on every frame of a drag.

## Floating header controls: same glass, same shadow

A header that floats over scrolling content (no band, no border, content runs
edge to edge underneath) needs its controls to be the *same object* as the tab
bar's surface. Three things make that true, and all three are easy to get
half-right:

```css
.header-btn {
  width: 48px; height: 48px;          /* ≥44px touch minimum, both axes */
  border-radius: 50%;
  background: var(--tabbar-surface-opaque);   /* opaque FIRST */
  border: 1px solid var(--tabbar-edge);
  box-shadow: inset 0 1px 0 var(--tabbar-sheen);   /* sheen only, base */
}
@supports ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))) {
  .header-btn {
    background: var(--tabbar-surface);
    -webkit-backdrop-filter: var(--tabbar-blur);
    backdrop-filter: var(--tabbar-blur);
  }
}
```

**`box-shadow` is one property, not a list you can append to.** A later
declaration *replaces* the earlier one. So the drop shadow and the inner sheen
must be written together, in the same declaration:

```css
box-shadow: var(--glass-shadow), inset 0 1px 0 var(--tabbar-sheen);
```

Writing `box-shadow: var(--glass-shadow)` in a second rule silently deletes the
sheen — the button loses its "pane" cue and looks like a flat disc with a
shadow. This is invisible unless you compare the two rules.

### Scope the shadow

`.icon-btn`-style classes are usually reused for **sheet** controls (close,
refresh, clear) that sit on an opaque sheet surface. A drop shadow there reads
as a rendering artefact, not as depth. Scope it to the floating chrome:

```css
.app-header .header-btn { box-shadow: var(--glass-shadow), inset 0 1px 0 var(--tabbar-sheen); }
```

Assert the negative case too: a sheet close button must have **no** outer
shadow. Otherwise a future refactor that moves the rule onto the base class
passes every positive test.

### The header itself must stay inert

If the header is a transparent overlay, it must be `pointer-events: none` with
`pointer-events: auto` restored on its children. Otherwise the whole top band
swallows taps meant for the page, and the dead zone gets taller with every
element you add to the header.

## The iOS status bar: the SOLVED recipe (copy this, don't re-derive it)

This took far too long to find, and the answer is two lines. Follow it exactly;
the traps at the end explain why every intuitive variant fails.

### The one thing that matters: `black-translucent`

```html
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
```

That is the whole fix. It makes the **web view extend UNDER the status bar**, so
iOS draws its own Liquid Glass over your content: a real native blur, with the
clock picking black or white from the luminance behind it. You get the genuine
iOS effect, because iOS is doing it.

**`default` cannot work, ever.** With `default` the web view starts BELOW the
status bar, so there is nothing of yours under it to blur. Measured on an iPhone:
the solid band occupied y 0..127px of a 1068px-wide capture — ~47pt, exactly the
status bar — with the page starting underneath. Any strip you paint then sits
*below* the system band, which reads as "the blur is there but in the wrong
place". One meta change fixes it.

### Then paint NOTHING in that area

```css
/* The header is a transparent overlay. No background, no border, no blur. */
.app-header {
  position: fixed;
  top: calc(env(safe-area-inset-top, 0px) + var(--header-top-gap));
  background: none;
  border-bottom: 0;
  pointer-events: none;   /* only the controls inside are tappable */
}
.app-header > * { pointer-events: auto; }
```

Two hard rules:

1. **No background, band, fade or shelf across the top edge.** Anything opaque or
   tinted there is what the system blurs, and a blur of a flat colour is that flat
   colour. This is why every "paint a band and match the colour" attempt renders
   solid.
2. **No `backdrop-filter` of your own.** The system is already blurring. Yours
   would blur the blur and turn the strip to mush. Adding one feels productive and
   is actively wrong.

### The band is TALLER than the inset — add a gap

This is the step that is easy to miss, and it is measured, not aesthetic:

| | value on iPhone |
|---|---|
| `env(safe-area-inset-top)` | ~57pt |
| actual system glass band | ~79pt |

The glass extends ~22pt **below** the inset, so `top: env(safe-area-inset-top)`
leaves your controls sitting *inside* the blur, where they read badly against
it. Add a tunable gap:

```css
:root {
  --header-top-gap: 12px;   /* retune from a screenshot, see below */
  --chrome-top: calc(var(--header-h) + env(safe-area-inset-top, 0px) + var(--header-top-gap));
}
```

And **do not also keep the inset in the header's `height` or `padding-top`** —
it is already in `top`. Double-counting leaves a dead strip under the buttons.

### How to measure the gap from a screenshot (do this, don't guess)

Take a screenshot on the device, decode it, and find where the glass band ends:

```js
const { data, info } = await sharp(png).raw().toBuffer({ resolveWithObject: true });
const scale = info.width / 393;   // CSS px per logical pt for a 393pt device
// Scan a column that crosses the glass into clean page and find the transition.
// That device-px value / scale = the pt where the glass ends. Compare with
// env(safe-area-inset-top) and the difference is your --header-top-gap.
```

The band's end is visible as a luminance/colour step (e.g. the yellow nav wash
ending into white). Set the gap from that number.

### You MUST reinstall the Home Screen icon

`apple-mobile-web-app-status-bar-style` is read at **INSTALL time** (WebKit
260508). Deploying a new value changes nothing on an existing icon — the user
must **delete it and re-add it**. Say this explicitly before asking for a device
check, or you will be told the fix failed when the device never loaded it.

### Traps — every one of these produced a false "fixed" report

1. **`height: env(safe-area-inset-top)` collapses to 0.** A shelf gated on the
   inset has no height, and a zero-height box **still paints its `border-bottom`**
   — so the user sees a **1px line** and nothing else. This is the classic
   "it's just a solid line" report.
2. **`theme-color` does not recolour a running app**, and does not produce the
   glass. Declaring a media-keyed pair is correct and free; it is not the fix.
3. **A translucent shelf composites to a flat colour** over your opaque `body`
   before the system ever sees it. It looks translucent in DevTools and renders
   solid on the phone.
4. **A bug report about the SYSTEM's band is not a rule about PAGE content.**
   WebKit 325807 says the system band "is always one solid colour". That
   describes the system's band; it does not forbid your content underneath it —
   and it does not mean a page band can be translucent either.
5. **Don't conclude "the platform can't do this".** That claim was made twice
   here and was wrong both times. A sibling app doing it on the same phone is
   proof the platform can.
6. **Don't copy a working app's CSS and call it the mechanism.** The reference app
   had no status-bar CSS at all — it scrolls the DOCUMENT, so the OS glass lands
   on its content for free. A shell with `height: 100dvh; overflow: hidden` and an
   inner scroller needs `black-translucent` instead. Diff the *mechanism*, not the
   symptom.
7. **`elementFromPoint` ignores `pointer-events: none`** elements. It reports the
   layer underneath and looks like a failure while the strip is fine. Verify with
   decoded pixels.

### Project shape: does the document scroll, or an inner div?

Only matters for *how you get content under the bar*, not for the meta:

| shell | what to do |
|---|---|
| document scrolls (`body` overflow visible) | nothing — the OS glass lands on your content already |
| fixed shell + inner scroller | `black-translucent` **and** let content reach `y=0` |

If your shell is `height: 100dvh; overflow: hidden`, the document cannot scroll,
so the system has nothing to composite over until the meta is `black-translucent`.

### Verify it

```js
// 1. The meta — the actual fix.
expect(await page.locator('meta[name="apple-mobile-web-app-status-bar-style"]')
  .getAttribute("content")).toBe("black-translucent");

// 2. Nothing painted at the top edge, and no filter of our own.
const h = await page.evaluate(() => {
  const el = document.querySelector(".app-header");
  const cs = getComputedStyle(el);
  return {
    strip: document.getElementById("statusbar-sampler") !== null,
    bg: cs.backgroundColor, bgImage: cs.backgroundImage,
    border: cs.borderBottomWidth,
    filter: cs.backdropFilter || cs.webkitBackdropFilter,
    top: el.getBoundingClientRect().top,
    gap: parseFloat(getComputedStyle(document.documentElement)
      .getPropertyValue("--header-top-gap")) || 0,
  };
});
expect(h.strip).toBe(false);
expect(h.bg).toMatch(/rgba\(0,\s*0,\s*0,\s*0\)|transparent/);
expect(h.bgImage).toBe("none");
expect(h.border).toBe("0px");
expect(h.filter).toBe("none");     // ours would double the system blur
expect(h.top).toBeGreaterThanOrEqual(h.gap);  // clear of the band, not at y=0
```

**What you cannot verify off-device:** the blur itself, and the clock's
black/white choice. Both are applied by iOS above the web layer. Say so plainly —
"the meta and the empty top edge are verified; the appearance needs the device and
a reinstall" — rather than claiming the band is fixed.

## Touch-action: `pan-y`, declared on every hit target

`touch-action: none` on a bottom bar **swallows vertical page scrolling** for
any drag starting on it. Use `pan-y` everywhere.

`touch-action` is not an inherited property, but for panning the browser
intersects the hit-tested element with each ancestor up to the nearest scroll
container. So a value on the container does constrain descendant touches — but
the element a thumb *visually* lands on may be something else entirely.

**Log what the finger actually hits.** This was the whole bug:

```
pointerdown  target = [object SVGAnimatedString]  touch-action = auto
```

The `<svg>` inside the icon computed to `auto`, so a vertical drag on the bar
scrolled the content 0px while the same drag in the content area scrolled 225px.
Fixes, both worth applying: declare `pan-y` on the icon span, **and**
`pointer-events: none` on the decorative SVG so it is never a hit target.

## Traps that are invisible in desktop Chromium

Each of these shipped to a real iPhone while passing every desktop test.

1. **The iOS link callout eats the gesture.** The bar is real `<a href>` links,
   so press-and-hold raises "Open in New Tab". WebKit then fires `pointercancel`
   and the gesture dies before it starts. `user-select: none` does **not** stop
   it — `-webkit-touch-callout: none` does, and it is **not inherited**, so it
   must be on the `<a>`, not just the container.
2. **Never call `setPointerCapture`.** Capturing to an ancestor makes the browser
   dispatch the synthesised `click` on the container instead of the link under
   the finger, killing every tap. Keep the native link-drag suppressed instead
   (`draggable={false}` + `onDragStart` → `preventDefault`): a real link starts a
   native drag the moment the pointer moves, which fires `dragstart` and removes
   the element from the pointer stream so `pointerup` never arrives.
3. **Bind move/up on `window`, not the element.** The finger can leave the bar
   entirely before release; an element-bound handler misses the end of the
   gesture.
4. **Swallow the click a swipe synthesises.** Capture phase +
   `stopPropagation`. Tear down on a **timer**, never `once: true` — a gesture
   often ends off the link it started on, so no click is dispatched at all and an
   `once` listener survives to eat the next real tap.
5. **A fixed bar outside the scroll container may not scroll.** It is a sibling
   of the scroller, so a touch on it has no scrollable ancestor. `pan-y` grants
   permission to something that may not exist. This is a layout question — record
   it, do not paper over it by hand-rolling a scroller.
6. **Blurry upscaling.** Scaling an SVG or text up rasterises it larger and it
   reads as a rendering fault. Scale the *container* (width, height, hit area),
   leave the glyph at its native size. Users report this as "broken", not
   "small".
7. **Re-grab anchors to the RENDERED position, never the target.** If a spring is
   mid-flight the pill is between two tabs; anchoring to the destination
   teleports it. Anchoring to `clientX` is worse — the pill jumps to the thumb on
   the first move (measured 65px). Trade-off: the pill tracks the finger's delta,
   so a swipe starting off-centre leaves a constant offset. No jump on touchdown
   beats perfect centring.
8. **`box-shadow` replaces, it does not append.** Adding the drop shadow in a
   second rule deletes the inner sheen from the first. Write both in one
   declaration. The symptom is "the buttons look flat but also have a shadow",
   which reads as a rendering bug rather than a CSS one.
9. **A zero-height element still paints its border.** A shelf gated on
   `height: env(safe-area-inset-top)` renders **only its `border-bottom`** when
   the inset is `0` — a hard 1px line at the top of the app. This is the single
   most likely explanation for "the menu got a solid line only". Test it: a
   `height: 0` box with a 1px border is visible. Do not ship a zero-height
   decorative box with a border.
10. **`default` can never blur - the meta must be `black-translucent`.** With
    `default` the web view starts BELOW the status bar, so nothing of yours is
    under it to blur. Measured: the solid band occupies ~47pt (exactly the bar)
    with the page starting underneath. This is the actual fix; no CSS compensates
    for the wrong meta.
11. **`apple-mobile-web-app-status-bar-style` is read at INSTALL TIME.** Deploying
    a new value does not change an already-installed icon; the user must delete
    and re-add it (WebKit 260508). Say so *before* requesting a device check.
12. **The system glass band is TALLER than `env(safe-area-inset-top)`.** Measured
    ~79pt of glass vs ~57pt of inset, so `top: env(safe-area-inset-top)` buries
    your controls inside the blur. Add a tunable `--header-top-gap` (12px) and do
    not also keep the inset in the header's `height`/`padding-top`.
13. **Do not paint anything at the top edge** - no band, shelf, fade or tint. What
    you paint is what the system blurs, and a blur of a flat colour is that flat
    colour. This is why every "match the colour" attempt renders solid.
14. **Do not add your own `backdrop-filter` there.** The system is already
    blurring; yours would blur the blur into mush. It feels productive and is
    wrong.
15. **`height: env(safe-area-inset-top)` collapses to 0** and a zero-height box
    still paints its `border-bottom`, giving a 1px line and nothing else.
16. **`elementFromPoint` ignores `pointer-events: none`** elements, so a DOM probe
    reports the layer underneath and looks like a failure. Verify with pixels.
17. **A bug report about the SYSTEM's band is not a rule about PAGE content.**
    WebKit 325807 says the system band is one solid colour - that describes the
    system, not a prohibition on your content underneath.
18. **Don't declare it impossible, and don't copy a working app's CSS as the
    mechanism.** Both mistakes cost multiple deploys here. The reference app had
    no status-bar CSS at all (it scrolls the document); the real lever was a meta
    attribute.

## Animation

Write the transform directly to the node via a ref. React state would re-render
every icon per frame, and a CSS transition on a property that changes every frame
restarts its easing every frame — measured at ~180ms of permanent lag behind the
thumb.

```js
const paint = (x) => { pill.style.transform = `translate3d(${x}px, 0, 0)`; };
```

Spring with fixed sub-steps and a clamped `dt`, or one stalled frame (backgrounded
tab, busy main thread) flings the indicator across the bar:

```js
const step = 1 / 120;
let remaining = Math.min(Math.max(dt, 0), 0.05);
while (remaining > 0) {
  const h = Math.min(remaining, step);
  const a = (k * (target - x) - c * velocity) / m;
  velocity += a * h; x += velocity * h; remaining -= h;
}
```

450 stiffness / 32 damping / mass 1 gives ~2.6px overshoot over 208px and ~433ms
to settle. That is a deliberate "breathe", not a bounce — assert
"no visible bounce", **not** zero overshoot; a zero-overshoot assertion forces
critical damping and a dead release.

Under `prefers-reduced-motion`, arrive immediately. The interaction is
untouched; only the travel is removed.

## Accessibility

- Real `<nav aria-label>` with real `<a href>` links — middle-click, long-press
  and keyboard then work for free.
- Active state on **three** signals, never colour alone: `aria-current="page"`,
  a heavier label weight, and a tint.
- The pill is `aria-hidden` — it conveys nothing `aria-current` does not.
- A decorative `<div class="tabbar-pill">` carries no accessible name, so a
  link's accessible name becomes "Spelare -" with a trailing separator. Do not
  nest one inside the anchor.
- Hit targets ≥44px in **both** axes. Measure, don't assume: `flex: 1 1 0` on the
  items means a narrow bar quietly shrinks every tab below the minimum.
- Unknown route → **no** icon active. Never fall back to "home"; the app would
  claim a URL it is not rendering.

## Testing

**Split the pure arithmetic out.** `tabStops`, `clampToTrack`, `nearestTab` and
the spring integrator are pure functions and deserve a real unit suite — no
browser, no synthetic touch, no flakiness. Cover: clamping at both ends, ties
resolving to the lower index, `NaN`/zero-span collapse, and stability at an
absurd `dt`.

**Geometry is read from the app, never recomputed in the test.** An early version
derived the stops from `offsetWidth`, got 103 where the app had 104, and failed
on arithmetic rather than behaviour. Navigate to each tab and read where the
pill actually rests — that *is* the stop.

**Never hardcode a pixel bound.** A literal `206` silently becomes a false pass
when the bar resizes. Derive it from the rendered DOM.

**Gesture tests need real touch.** `page.mouse` emits synthetic *mouse* pointer
events; `touch-action` is only consulted for touch, so a mouse gesture sails
straight past the arbitration you are trying to test. Use CDP:

```js
const cdp = await ctx.newCDPSession(page);   // Chromium ONLY
await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y, id: 1 }] });
// touchMove x10, then touchEnd with touchPoints: []
```

**`newCDPSession` throws in WebKit.** A WebKit run therefore dispatches synthetic
`PointerEvent`s, which exercise your logic and CSS but bypass the **native
gesture recogniser** — the layer that decides scroll-versus-drag and raises the
link callout. A green WebKit run is evidence about your logic, not about iOS.
Only hardware settles it. Say so in the test's docstring.

Assert the *page changed*, not just that the indicator moved — plus the
destination's own content is on screen. And assert the outer bar's bounding box
is unchanged while the indicator travels, or you will "fix" correct code.

### Testing the shared chrome

**Assert the relationship, not the literal.** The header's outer shadow must
*equal* the bar's. A hardcoded `"0px 6px 22px"` passes even after the bar is
retuned and the header is left behind — which is the drift the test exists to
catch.

```js
const outer = (el) =>
  getComputedStyle(el).boxShadow
    .split(/,(?![^(]*\))/)          // split on commas OUTSIDE parens
    .map((p) => p.trim())
    .filter((p) => !p.includes("inset"));

expect(outer(headerBtn)).toEqual(outer(tabBar));
```

The paren-aware split matters: `rgba(0, 0, 0, 0.5)` contains commas, so a naive
`.split(",")` shreds the colour into fragments and the comparison is meaningless.

**Assert the negative case.** A sheet close button must have **no** outer
shadow. Without this, moving the rule onto the shared base class passes every
positive test.

**Assert the status bar by NEGATIVE plus the meta.** The invariant that makes the
native blur possible is an *empty* top edge, and it is the one a future "fix" will
break by helpfully adding a band:

```js
expect(await page.locator('meta[name="apple-mobile-web-app-status-bar-style"]')
  .getAttribute("content")).toBe("black-translucent");

const h = await page.evaluate(() => {
  const el = document.querySelector(".app-header");
  const cs = getComputedStyle(el);
  return {
    strip: document.getElementById("statusbar-sampler") !== null,
    bg: cs.backgroundColor, bgImage: cs.backgroundImage,
    border: cs.borderBottomWidth,
    filter: cs.backdropFilter || cs.webkitBackdropFilter,
    top: el.getBoundingClientRect().top,
    gap: parseFloat(getComputedStyle(document.documentElement)
      .getPropertyValue("--header-top-gap")) || 0,
  };
});
expect(h.strip).toBe(false);                                   // no strip element
expect(h.bg).toMatch(/rgba\(0,\s*0,\s*0,\s*0\)|transparent/);   // no tint
expect(h.bgImage).toBe("none");                                // no gradient
expect(h.border).toBe("0px");                                  // no hairline
expect(h.filter).toBe("none");                                 // no second blur
expect(h.top).toBeGreaterThanOrEqual(h.gap);                   // clear of the band
```

**Verify with PIXELS, not `elementFromPoint`.** `elementFromPoint` ignores
`pointer-events: none` elements, so a DOM probe reports the layer underneath and
looks like a failure while the layout is correct.

**What you cannot assert off-device:** the blur and the clock's black/white
choice. Both are applied by iOS above the web layer. Say so plainly — "the meta
and the empty top edge are verified; the appearance needs the device and a
reinstall".

## Porting to another project

Apply in this order; each step depends on the previous one.

1. **Decide the interaction model** (indicator travels vs bar moves). Do not
   build B unless the bar is genuinely meant to float.
2. **Move every number into `:root`** — height, gap, width ceiling, radius,
   inset, pill radius, surface, opaque fallback, edge, sheen, blur, and the
   **shared shadow**. One place to retune.
3. **Build the bar** with the opaque fallback declared first and the blur behind
   `@supports`.
4. **Derive scroll clearance from the height** and apply it once, to the
   scroller's content padding.
5. **Add the indicator** with `clientWidth`, inset-derived stops, and the
   concentric radius. Verify by measurement.
6. **Reuse the same tokens for the header controls**, and scope the drop shadow
   to the floating chrome only.
7. **Status bar — do these three, in this order.** They are the whole fix and
   they took far too long to find:
   a. `apple-mobile-web-app-status-bar-style=black-translucent` in the head.
      `default` can never blur; the page starts below the bar.
   b. `viewport-fit=cover`, and paint **nothing** at the top edge — no band, no
      shelf, no fade, no tint, and no `backdrop-filter` of your own (the system
      is already blurring).
   c. Add `--header-top-gap` (start at 12px) to `env(safe-area-inset-top)` for the
      header's `top`, because the glass band is taller than the inset. Measure it
      from a device screenshot rather than guessing.
   Then **delete and re-add the Home Screen icon** — the meta is install-time.
8. **Write the tests** — pure arithmetic as unit tests, geometry read from the
   rendered DOM, relationships rather than literals, and the negative cases.
   For the status bar: the meta is `black-translucent`, no strip element exists,
   the header has no background/gradient/border/filter, and its `top` is at least
   the gap. State plainly that the blur itself is only verifiable on a device.

### What does not port

- **Token names.** Rename freely; keep the relationships.
- **The 5-destination layout.** The stop arithmetic is generic; the label
  widths are not.
- **The spring constants.** 450/32/1 is tuned for a ~208px travel. Retune for a
  much wider or narrower bar and re-measure the settle time.
- **The `--header-top-gap` value.** It depends on your header height and the
  device's glass band. Measure it; do not copy 12px blindly.
- **Anything about the status bar beyond the three steps above.** The mechanism is
  the same everywhere: right meta, empty top edge, measured gap, reinstall.

## Common symptoms → cause

| Symptom | Cause |
|---|---|
| Indicator sticks out past the bar's corner | stops measured on `offsetWidth` (border box) |
| Indicator visibly off-centre | inset applied in both `left` and the stops, **or** radius forgot the border |
| Indicator looks like a lozenge, not a band | `border-radius: 999px` |
| Swipe does nothing on iOS | link callout → `-webkit-touch-callout: none` on the `<a>` |
| Taps do nothing | `setPointerCapture` was called |
| Bar drag dead on first move | native link drag not suppressed |
| Page won't scroll from the bar | `touch-action: none` |
| Vertical drag on bar scrolls nothing | SVG is the hit target; it computed `auto` |
| Swipe also fires the link | click not swallowed, or `once: true` tore down wrongly |
| Whole sheet overlaps the bar after a resize | child `max-height` ignores the bar's height |
| Icons/labels look blurry | container scaled, glyph rasterised up |
| Header buttons look flat next to the nav | drop shadow missing, or written in a second rule that deleted the sheen |
| Sheet close button has a stray shadow | shadow rule not scoped to the floating chrome |
| Hard 1px line at the top of an installed iOS PWA | zero-height shelf: a `height: env(safe-area-inset-top)` box whose `border-bottom` is the only thing painting |
| Band is solid white/black in every theme | meta is `default`; the web view starts BELOW the bar so nothing of yours is under it |
| Blur is visible but sits BELOW the white/black band | same cause: `default` puts the page under the band, not behind it. Use `black-translucent` |
| Still solid after switching the meta | the icon is installed; the meta is read at install time - delete and re-add |
| Controls/wordmark buried in the blur | the glass band is ~22pt TALLER than `env(safe-area-inset-top)`; add `--header-top-gap` |
| Dead strip under the buttons after adding the gap | the inset is in `top` AND in `height`/`padding-top`; count it once |
| Blur looks like mush / doubled | you added your own `backdrop-filter` on top of the system's |
| Band ignores the app's theme | a page tint is being blurred instead of your content; paint nothing there |
| Taps near the top do nothing | header not `pointer-events: none` |