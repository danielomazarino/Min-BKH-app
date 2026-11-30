---
name: liquid-glass-tab-bar
description: Build and debug Liquid Glass chrome for a PWA — a fixed translucent bottom tab bar with a glass indicator that tracks a finger and springs to the nearest tab, plus matching floating header controls and the honest iOS status-bar approach. Use when adding or fixing a floating bottom navigation, a sliding/swiping tab indicator, a glassmorphic nav bar or header buttons, thumb-reachable mobile tab bars, a band or hard line at the top of an installed iOS PWA, or when a tab indicator jumps, protrudes past the bar, clips, feels blurry, looks flat next to the nav, or when a swipe is swallowed by touch-action, link callouts or pointer capture. Covers CSS custom-property tokens, concentric indicator geometry, one shared shadow token, why the iOS status bar must be left UNPAINTED (iOS 26 Liquid Glass blurs your content there, so any band or shelf you paint is what gets blurred — `theme-color` does nothing), CDP touch e2e, and the traps that are invisible in desktop Chromium.
argument-hint: "Describe the destination list, the active-state source, whether the indicator drags or the bar itself moves, and whether the app has floating header controls."
---

# Liquid Glass chrome for PWAs

A fixed, translucent bottom bar with a glass "pill" indicator that follows the
thumb and springs to the nearest destination — plus the rest of the glass
chrome that has to match it: the floating header controls, and the standalone
iOS status bar — which you must leave **unpainted**, because iOS 26's Liquid
Glass blurs whatever your page renders in that strip. Any band, shelf or fade
you paint there is the thing that gets blurred, which is why every painted
variant renders solid.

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

## The iOS status bar: paint NOTHING there (read this before trying)

The obvious symmetry — "the glass bar is at the bottom, so paint the same glass
under the iOS clock" — is wrong, but **not** because the platform forbids it.
It is wrong because on iOS 26 the status bar is **Liquid Glass**: the system
blurs whatever your web layer renders in that strip and picks black or white
clock text from the luminance behind it. It is not a flat colour you have to
match. **Anything you paint there is what gets blurred, so a flat colour in is a
flat colour out.**

This section exists because four attempts were made, three of them painted
something, and each one made the band *more* solid. The working answer is the
absence of code.

### The reference that settles it

Find an app that already looks right on the same phone and **diff the mechanism,
not the symptom**. In Min Radio the app's own channel tiles are visibly blurred
behind the clock. Measured on a screenshot of it, the top row is not a flat
colour: it varies across the width (`rgb(20,22,34)` → `rgb(35,36,31)` →
`rgb(80,75,71)`) and changes smoothly downward. That is a blur of the tiles
below.

Its deployed CSS contains **zero** `backdrop-filter` and **zero** `blur()`. It
does nothing at all. It works because nothing opaque is painted over the top
edge: `body` is an opaque page colour and the tiles scroll underneath.

### The rule

```css
/* The ONLY surface involved. Opaque, for luminance and to stop rubber-band
   white. Everything above it is transparent. */
body { background: var(--bg); }

/* The header is an overlay at the very top edge — no background, no border,
   no ::before shelf, no band, no fade. */
.app-header {
  position: fixed;
  top: 0;                 /* NOT offset below a band */
  background: none;
  border-bottom: 0;
  pointer-events: none;   /* only the controls are tappable */
}
.app-header > * { pointer-events: auto; }
```

And the layout requirement that makes it work: **content must reach `y = 0`.**
Put the header clearance on the **scroller's top padding**, not on the shell, so
it scrolls away and the page then runs edge to edge under the controls.

```css
.layer { padding-top: var(--chrome-top) var(--s4) var(--chrome-bottom); }
:root  { --chrome-top: calc(var(--header-h) + env(safe-area-inset-top, 0px)); }
```

If the shell reserves a band instead, content stops below the status bar and the
system blurs flat page colour — the same solid result by a different route.

### Why every painted variant fails

| What you paint at the top edge | What iOS blurs | Result |
|---|---|---|
| Nothing (content reaches `y=0`) | your real content | **translucent, correct** |
| Translucent shelf over opaque `body` | a flat dark plate | solid |
| Opaque band in `var(--bg)` | a flat colour | solid |
| Opaque band + gradient fade below | a flat colour | solid, with a seam |

A translucent shelf is the most tempting and the most misleading: it *looks*
translucent in the DOM, but it composites over the opaque `body` into a single
flat value before the system ever sees it.

### The traps that produced three false "fixed" reports

1. **`env(safe-area-inset-top)` is `0` in an installed iOS 26 PWA.** A shelf
   gated on `height: env(safe-area-inset-top)` therefore has **zero height** —
   and a zero-height box still paints its `border-bottom`. The user sees a
   **1px line** and nothing else. Confirm it yourself: `height: 0` +
   `border-bottom: 1px` renders a visible line. This is the "the menu got a
   solid line only" report.
2. **`theme-color` does not recolour a running app.** It is read at launch, and
   `apple-mobile-web-app-status-bar-style` is read at **install** time
   (WebKit 260508) — an installed icon keeps the old style until it is deleted
   and re-added. Declaring a media-keyed pair is still worth doing (it is
   correct at launch and costs nothing), but it is not the mechanism.
3. **A bug report describing the *system's* band is not a constraint on *page*
   content.** WebKit 325807 says the system band "is always one solid colour;
   gradients or translucency behind the status bar are no longer possible". That
   is about the system's own band. It was read here as "the page may not render
   content underneath", which is not what it says — and that misreading is what
   produced the opaque sampler band that caused the solid look.
4. **`elementFromPoint` ignores `pointer-events: none` elements.** A DOM probe
   for "what is at the top edge" reports the layer underneath and looks like a
   failure when the pixels are correct. Verify with pixels.

### Verifying it

You cannot reproduce the system blur in Chromium or WebKit — it is applied above
the web layer. What you *can* assert is the invariant that makes it possible:

```js
// No element owns the top edge.
expect(await page.evaluate(() => document.getElementById("statusbar-sampler"))).toBeNull();
const h = await page.evaluate(() => {
  const el = document.querySelector(".app-header");
  const cs = getComputedStyle(el);
  return { top: el.getBoundingClientRect().top, bg: cs.backgroundColor,
           border: cs.borderBottomWidth, before: getComputedStyle(el, "::before").content };
});
expect(h.top).toBe(0);
expect(h.bg).toMatch(/rgba\(0,\s*0,\s*0,\s*0\)|transparent/);
expect(h.border).toBe("0px");
expect(h.before === "none" || h.before === "normal").toBe(true);

// `body` stays opaque — it is what the system reads luminance from.
expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor))
  .not.toMatch(/rgba\(.*,\s*[\d.]+\)$/);
```

Then prove content reaches the edge **while scrolled**, which is the state the
user is actually in:

```js
await page.locator(".layer").first().evaluate((el) => { el.scrollTop = 400; });
// decode a 3x screenshot and count distinct colours in the top 40 logical px
// flat page colour => nothing to blur; many colours => content is there
```

At rest the top strip *is* the flat page colour, and that is correct — content
starts below the header band. Only the scrolled state is meaningful.

### What is still not verifiable off-device

The blur itself, and the clock's black/white choice. Both are the system's. State
that plainly rather than claiming the band is fixed: the honest claim is "the
page now renders content at the top edge, which is the mechanism the working
reference uses", not "the band is translucent".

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
10. **Do not paint the iOS status bar area at all.** iOS 26's status bar is
    Liquid Glass: it blurs whatever your web layer renders in that strip. So a
    shelf, band or fade you paint there is the thing that gets blurred, and a
    flat colour in is a flat colour out. Three painted variants were shipped here
    and every one rendered solid. See the status-bar section.
11. **`env(safe-area-inset-top)` is `0` in an installed iOS 26 PWA.** A shelf
    gated on `height: env(safe-area-inset-top)` has zero height — and a
    zero-height box still paints its `border-bottom`, so the user sees a **1px
    line** and nothing else. This is the "the menu got a solid line only" report.
12. **`apple-mobile-web-app-status-bar-style` is read at INSTALL TIME.** Deploying
    a new value does not change an already-installed icon; the user must delete
    and re-add it. Ask for that *before* requesting device feedback, or you will
    be told a change failed that the device never loaded (WebKit 260508).
13. **`theme-color` does not recolour a running app.** It is read at launch.
    Declaring a media-keyed pair is still correct and free, but it is not the
    mechanism — do not build a fix on it.
14. **A bug report about the *system's* band is not a rule about *page* content.**
    WebKit 325807 says the system band "is always one solid colour; gradients or
    translucency behind the status bar are no longer possible". That describes
    the system's own band. Reading it as "the page may not render content
    underneath" is what produced the opaque sampler band that caused the solid
    look in the first place.
15. **`elementFromPoint` ignores `pointer-events: none` elements.** A DOM probe
    for "what is at the top edge" reports the layer underneath and looks like a
    failure when the pixels are correct. Verify with decoded screenshots.
16. **"Semi-transparent" is not a colour to match — it is a mechanism.** A user
    asking for a translucent strip behind the clock is describing an app whose
    content the system is blurring. Matching the *colour* of that strip can never
    work; you have to stop painting over the content.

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

**Assert the NEGATIVE: nothing owns the top edge.** This is the invariant that
makes the system blur possible, and it is the one a future "fix" will break:

```js
expect(await page.evaluate(() => document.getElementById("statusbar-sampler"))).toBeNull();
const h = await page.evaluate(() => {
  const el = document.querySelector(".app-header");
  const cs = getComputedStyle(el);
  return { top: el.getBoundingClientRect().top, bg: cs.backgroundColor,
           border: cs.borderBottomWidth, before: getComputedStyle(el, "::before").content };
});
expect(h.top).toBe(0);
expect(h.bg).toMatch(/rgba\(0,\s*0,\s*0,\s*0\)|transparent/);
expect(h.border).toBe("0px");
expect(h.before === "none" || h.before === "normal").toBe(true);
```

Also assert `body` is **opaque** — it is what the system reads luminance from and
what stops rubber-band white:

```js
expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor))
  .not.toMatch(/rgba\(.*,\s*[\d.]+\)$/);
```

**Verify with PIXELS, not `elementFromPoint`.** `elementFromPoint` ignores
`pointer-events: none` elements, so a DOM probe reports the layer underneath and
looks like a failure while the page is correct. Take a screenshot, decode it, and
count **distinct colours** in the top strip:

```js
const png = await page.screenshot();
const { data, info } = await sharp(png).raw().toBuffer({ resolveWithObject: true });
const px = (x, y) => { const i = (y * info.width + x) * info.channels; return [data[i], data[i+1], data[i+2]]; };
```

At rest a flat page colour is **correct** — content starts below the header band.
Only the **scrolled** state is meaningful: scroll the layer, then expect many
distinct colours in the top 40 logical px, which proves content is present at the
top edge for the system to blur. Run it across every scheme × theme combination,
including a theme that disagrees with the system scheme.

**Pick the right channel** when sampling a specific colour: magenta is
`(255,0,255)`, so its *green* channel is 0 — reading that looks like a perfect
fail.

**Assert the meta value.** `apple-mobile-web-app-status-bar-style` must be
`default` — a one-line regression to `black-translucent` re-creates the opaque
band and any shelf someone later "fixes" onto it.

**Assert `theme-color` is declared per scheme and matches the page.** It is read
at launch, so a drift puts a mismatched stripe at the top of the app that no
desktop assertion would otherwise notice. Assert the *declared* pair against the
live `--bg` token rather than a literal, so a retheme cannot leave it behind:

```js
expect(metas).toEqual(expect.arrayContaining([
  { content: "#000000", media: "(prefers-color-scheme: dark)" },
  { content: "#ffffff", media: "(prefers-color-scheme: light)" },
]));
```

**What these tests cannot cover, and you must say so:** whether the phone looks
right. `env(safe-area-inset-top)` is `0` in every desktop engine, so the tests
pin the *decision* (no shelf, correct meta, correct theming), not the
appearance. And the meta is install-time, so a green run does not prove an
existing Home Screen icon changed.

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
7. **Leave the status-bar area UNPAINTED.** `viewport-fit=cover`,
   `status-bar-style=default`, an opaque `body` background, a transparent header
   at `top: 0`, and the header clearance on the **scroller's top padding** so
   content reaches `y=0`. Add two static `theme-color` metas (correct at launch,
   free) but do not build anything on them. **No shelf, no band, no fade** — iOS
   26 blurs whatever you render there, so anything you paint is what gets
   blurred. Verify the negative: no sampler element, header transparent at
   `top: 0`, content present in the top strip while scrolled.
8. **Write the tests** — pure arithmetic as unit tests, geometry read from the
   rendered DOM, relationships rather than literals, and the negative cases.
   Include "nothing owns the top edge", "`body` is opaque" and
   "`theme-color` is declared per scheme".

### What does not port

- **Token names.** Rename freely; keep the relationships.
- **The 5-destination layout.** The stop arithmetic is generic; the label
  widths are not.
- **The spring constants.** 450/32/1 is tuned for a ~208px travel. Retune for a
  much wider or narrower bar and re-measure the settle time.
- **Nothing about the status bar.** "Paint nothing at the top edge" is the same
  everywhere, and it is the whole recipe. The status-bar *style* is read at
  install time, so an already-installed icon keeps the old value until it is
  deleted and re-added.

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
| Hard 1px line at the top of an installed iOS PWA | zero-height `::before` shelf whose `border-bottom` is the only thing painting |
| A "translucent shelf" never appears and `inset` reads 0 | `env(safe-area-inset-top)` is 0 in an installed iOS 26 PWA |
| Status-bar style change had no effect on the phone | meta is install-time; delete and re-add the Home Screen icon |
| Band is solid white OR solid black, in every theme | something opaque is painted at the top edge, so the system blurs a flat colour |
| Band is solid and the user wants it translucent | **stop painting there** — remove the band/shelf/fade so content reaches `y=0` |
| Band is solid even after removing the band | the shell reserves a top band; move clearance to the scroller's top padding |
| Band ignores the app's theme but the page is right | the theme toggle disagrees with the system, and nothing page-coloured is behind the strip |
| Band looks "semi-transparent" in another app | that app paints nothing there; the system is blurring its content |
| Band changes only sometimes / when content hides | a painted element is under 12px tall, or not the topmost layer |
| Header buttons look washed out at the top | a fade was put above the header; remove it entirely |
| Taps near the top do nothing | header not `pointer-events: none` |