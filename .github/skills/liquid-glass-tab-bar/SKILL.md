---
name: liquid-glass-tab-bar
description: Build and debug Liquid Glass chrome for a PWA — a fixed translucent bottom tab bar with a glass indicator that tracks a finger and springs to the nearest tab, plus the matching floating header controls and the translucent iOS status-bar shelf. Use when adding or fixing a floating bottom navigation, a sliding/swiping tab indicator, a glassmorphic nav bar or header buttons, thumb-reachable mobile tab bars, a translucent strip behind the iOS clock/camera cut-out, or when a tab indicator jumps, protrudes past the bar, clips, feels blurry, looks flat next to the nav, or when a swipe is swallowed by touch-action, link callouts or pointer capture. Covers CSS custom-property tokens, concentric indicator geometry, one shared shadow token, `black-translucent` status-bar setup, CDP touch e2e, and the traps that are invisible in desktop Chromium.
argument-hint: "Describe the destination list, the active-state source, whether the indicator drags or the bar itself moves, and whether the app has a floating header or an iOS status-bar shelf."
---

# Liquid Glass chrome for PWAs

A fixed, translucent bottom bar with a glass "pill" indicator that follows the
thumb and springs to the nearest destination — plus the rest of the glass
chrome that has to match it: the floating header controls and, on an installed
iPhone PWA, the translucent shelf behind the status bar.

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

  /* Status-bar shelf. Fixed dark in BOTH themes — see the shelf section. */
  --glass-shelf: rgba(16, 16, 18, 0.85);
  --glass-shelf-edge: rgba(255, 255, 255, 0.08);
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
swallows taps meant for the page — and a `::before` shelf (below) makes that
band taller, so the bug gets worse exactly when you add the shelf.

## The iOS status-bar shelf

On an installed iPhone PWA the web content can run *under* the status bar. With
no surface there, the top of the app is a bare strip of page background that
reads as "not part of the app" — the opposite of the glass bar at the bottom.

Three pieces are required, and **all three** are needed:

```html
<!-- 1. The document must be allowed to extend under the status bar. -->
<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
<meta name="apple-mobile-web-app-capable" content="yes" />
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
```

`black` paints an **opaque** strip behind the clock, so there is nothing there
to make translucent. `black-translucent` is the only value that lets content
extend under it. `viewport-fit=cover` is what makes `env(safe-area-inset-top)`
non-zero.

```css
/* 2. The shelf, gated on the inset so it does not exist in a browser. */
.app-header::before {
  content: "";
  position: absolute;
  top: 0; left: 0; right: 0;
  height: env(safe-area-inset-top, 0px);   /* the whole gate */
  background: var(--glass-shelf);
  -webkit-backdrop-filter: var(--tabbar-blur);
  backdrop-filter: var(--tabbar-blur);
  border-bottom: 1px solid var(--glass-shelf-edge);
  pointer-events: none;
}
```

```css
/* 3. The layout must already reserve the inset, or the shelf covers content. */
.app-header { height: calc(var(--header-h) + env(safe-area-inset-top, 0px));
              padding-top: env(safe-area-inset-top, 0px); }
.scroller   { padding-top: calc(var(--header-h) + env(safe-area-inset-top, 0px)); }
```

`height: env(safe-area-inset-top)` is the entire gate. In a desktop browser the
inset is `0`, so the shelf has zero height and nothing changes. **Do not** add a
`@media (display-mode: standalone)` guard instead — it is true on Android too,
where there is no notch to fill.

### The shelf must be dark in BOTH themes

This is a platform constraint, not a taste decision. In `black-translucent`
mode iOS draws the status-bar text **white** and offers no per-theme control.
A light shelf in a light theme puts white text on white.

So the shelf is a **fixed dark token, not a themed one**, and its hairline must
be a *light* line in both themes (a themed edge token flips to black in the
light theme and vanishes).

Pick the alpha so it works over both page backgrounds at once:

```
alpha 0.72 over #fff  ->  rgb(93,94,96)   grey bar, reads as a rendering fault
alpha 0.85 over #fff  ->  rgb(52,52,54)   dark shelf, 9.9:1 against white text
alpha 0.85 over #000  ->  rgb(14,14,15)   barely-there lift, reads as glass
```

High alpha is what makes one value serve both. A low alpha that looks right on
the dark theme turns into a grey band on the light one.

**Verify the contrast numerically in a test**, in both themes, against white —
`1.05 / (L + 0.05) ≥ 4.5`. A screenshot cannot tell you this, and the failure
only appears on a device in the light theme.

### What is NOT verified

Whether iOS actually honours the shelf's translucency, and whether the status
text is white in every iOS version, is a **hardware** question. Desktop
Chromium has no status bar, so `env(safe-area-inset-top)` is `0` and the shelf
is never rendered. State this explicitly rather than claiming the shelf is
"verified".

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
9. **A themed edge token on a fixed-dark surface disappears.** The status-bar
   shelf is dark in both themes, so it needs its own light hairline. Reusing the
   themed `--edge` makes the border vanish in the light theme — and only there.
10. **`black` is not `black-translucent`.** With `black`, iOS paints an opaque
    strip behind the clock and the shelf has nothing to sit on. The meta value is
    load-bearing, not cosmetic.
11. **A `::before` shelf makes the header band taller.** If the header is not
    `pointer-events: none`, adding the shelf silently extends the dead zone that
    swallows taps — a regression caused by the fix, not present before it.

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

**Assert the shelf is inert in a browser.** Read `getComputedStyle(el, "::before")`
and require `height === "0px"` and `pointer-events === "none"`. If the gate ever
breaks, every desktop and Android user gets a stray dark band.

**Assert the shelf's contrast in both themes.** Compute relative luminance from
the computed `backgroundColor` and require `1.05 / (L + 0.05) ≥ 4.5` against
white, before and after switching theme. This is the only way to catch a light
shelf without a device.

**Assert the meta value.** `apple-mobile-web-app-status-bar-style` must be
`black-translucent`. It is a one-line regression that silently disables the
whole shelf.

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
7. **Add the status-bar shelf** last: meta tags, `::before` gated on
   `env(safe-area-inset-top)`, and the inset already reserved by the layout.
8. **Write the tests** — pure arithmetic as unit tests, geometry read from the
   rendered DOM, relationships rather than literals, and the negative cases.

### What does not port

- **Token names.** Rename freely; keep the relationships.
- **The 5-destination layout.** The stop arithmetic is generic; the label
  widths are not.
- **The spring constants.** 450/32/1 is tuned for a ~208px travel. Retune for a
  much wider or narrower bar and re-measure the settle time.
- **The shelf's alpha.** Re-derive it for your own page backgrounds; the
  constraint is "≥4.5:1 against white text over *both* themes", not the number.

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
| Dark band at the top on desktop/Android | shelf not gated on `env(safe-area-inset-top)` |
| Shelf invisible on iPhone | meta is `black`, not `black-translucent` |
| Shelf is a grey bar in the light theme | alpha too low; needs ~0.85 to serve both backgrounds |
| Shelf border vanishes in the light theme | themed edge token reused on a fixed-dark surface |
| Taps near the top do nothing | header not `pointer-events: none`, made worse by the shelf |