---
name: liquid-glass-tab-bar
description: Build and debug Liquid Glass chrome for a PWA — a fixed translucent bottom tab bar with a glass indicator that tracks a finger and springs to the nearest tab, plus matching floating header controls and the honest iOS status-bar approach. Use when adding or fixing a floating bottom navigation, a sliding/swiping tab indicator, a glassmorphic nav bar or header buttons, thumb-reachable mobile tab bars, a band or hard line at the top of an installed iOS PWA, or when a tab indicator jumps, protrudes past the bar, clips, feels blurry, looks flat next to the nav, or when a swipe is swallowed by touch-action, link callouts or pointer capture. Covers CSS custom-property tokens, concentric indicator geometry, one shared shadow token, how current iOS actually colours the standalone status bar (it SAMPLES the page's top edge — `theme-color` does nothing), CDP touch e2e, and the traps that are invisible in desktop Chromium.
argument-hint: "Describe the destination list, the active-state source, whether the indicator drags or the bar itself moves, and whether the app has floating header controls."
---

# Liquid Glass chrome for PWAs

A fixed, translucent bottom bar with a glass "pill" indicator that follows the
thumb and springs to the nearest destination — plus the rest of the glass
chrome that has to match it: the floating header controls, and the standalone
iOS status bar, which is coloured by a band the system *samples* from your page
rather than by any meta tag.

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

## The iOS status bar: sampled, not painted (read this before trying)

The obvious symmetry — "the glass bar is at the bottom, so paint the same glass
under the iOS clock" — **does not work**, and not for a reason you can fix in
CSS. This section documents the dead end so nobody re-walks it. Verified on
hardware in Min BKH-app, then traced to Apple's own bug tracker.

### What the failure looks like

You add a shelf, it computes correctly, and the phone shows a **solid band with
a hard 1px line under it** — white in one theme, black in another, never the
translucency you specified.

Reading the failure properly matters more than the fix:

- The band above the boundary measured **pure `#ffffff` in both themes**. A shelf
  at `rgba(16,16,18,.85)` composites to `rgb(14,14,15)` over black and
  `rgb(52,52,54)` over white — **neither is white**. So the shelf background
  **never painted at all**. If your band is not a colour the shelf could produce,
  the shelf is not the thing drawing it.
- The boundary sat at the top of the **web viewport** in both themes, so
  `env(safe-area-inset-top)` was **`0`**.
- The "line" was exactly **1pt** (3 device px at 3x). A **zero-height box still
  paints its `border-bottom`** — the hairline was the only part of the shelf
  that ever rendered. Confirm this yourself: a `height: 0` element with
  `border-bottom: 1px` renders a visible 1px line.

### Why it cannot work

On **iOS 26.1+** the status bar is an **opaque system band drawn above the web
layer**. The page cannot paint there, and `env(safe-area-inset-top)` reports `0`
where it previously returned ~44pt. Sources:

- **WebKit 301994** (reopened): installed PWAs lost fullscreen on iOS 26.1; the
  status bar "remains constantly visible"; inset returns 0. Confirmations through
  26.5.2 and 27 describe the gap as "drawn by the system above the web layer and
  unreachable by any DOM element". Related: 300445.
- **WebKit 317153**: WebKit engineering states `black-translucent` "has been
  deprecated for multiple releases because it semantically can't work with dark
  mode and across different webpage styles… Home Screen web apps does not support
  drawing arbitrary content below the status bar."
- **WebKit 325807** (iOS 27): the band is flat and opaque, colour chosen by the
  system, and "changing theme-color at runtime does not change the status bar
  colour". Bug 332892 is the open request to restore drawing under it.

The deceptively correct-looking part: **simulating the inset proves your CSS is
right, never that it will paint.** In the failing case the shelf computed to
`height: 47px` with the correct background, blur and `position: absolute` under
simulation, in **both Chromium and WebKit** — and was still invisible on the
phone, because the real inset is `0`. A green simulated run is not evidence.

Also ruled out by measurement, so do not spend time on them: `overflow: hidden`
on the header (it computes `visible`), a wrong `z-index`, `pointer-events`, and
"the alpha is too low". None of them was involved.

### What to do instead — sample a real band, do not rely on `theme-color`

This is the part that took three attempts. `theme-color` is **not** the input iOS
reads for a standalone status bar. From WebKit 325807 (reported on iOS 27.0.1 with
`viewport-fit=cover`, `apple-mobile-web-app-capable` and a `theme-color` meta):

> Changing `<meta name="theme-color">` at runtime … does not change the status bar
> colour in the running app. **The system appears to sample the colour of an
> element at the top edge of the page instead.** […] An element **roughly 12
> pixels tall or more** at the top of the page does change the status bar colour
> live, and changes to that element's `background-color` are tracked in both
> directions. […] The band is always one solid colour.

So the band is **sampled from your page's top edge**. If your top edge is
transparent — a `background: none` header, a floating overlay, a zero-height box
— there is nothing to sample and iOS falls back to its own default: **white on a
light system scheme, black on a dark one, in every theme.** That is the "solid
white or solid black and `theme-color` does nothing" report.

Ship a dedicated sampler element:

```html
<!-- First element in <body>. -->
<div id="statusbar-sampler" aria-hidden="true"></div>
```

```css
:root { --sampler-h: 12px; }   /* the documented sampling threshold */

#statusbar-sampler {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  height: var(--sampler-h);
  z-index: 200;              /* above every other layer, or it samples that */
  background: var(--bg);     /* OPAQUE and page-coloured */
  pointer-events: none;      /* covers a strip, swallows nothing */
}
```

- **Opaque, and exactly `--bg`.** A sampled colour is one flat value, so a
  translucent band gets sampled as whatever it resolves to over the content
  behind it — not the page.
- **≥12px.** Below that the system does not reliably track it.
- **Highest stacking order.** Whatever is on top is what gets sampled.
- **Offset the floating header below it** (`top: var(--sampler-h)`) and fold the
  band into the scroll clearance token, so first content still clears the chrome.
- `theme-color` still helps Safari's own UI and other platforms. Declare two
  static metas keyed on `prefers-color-scheme`, each set to the page background,
  and treat any runtime update as an enhancement — never as the mechanism.

#### The band can never be translucent — ship a short fade instead

The most common request is "make it semi-transparent like the app". It **cannot**
be done. Straight from WebKit 325807:

> **"The band is always one solid colour; gradients or translucency behind the
> status bar are no longer possible."**

Do not spend cycles trying. What the same reporter recommends, and what looks
right in practice, is **"a flat band with a short fade below it."** Three parts:

```html
<div id="statusbar-sampler" aria-hidden="true">
  <div id="statusbar-sampler-band"></div>   <!-- the sampled element -->
  <div id="statusbar-sampler-fade"></div>   <!-- the visible transition -->
</div>
```

```css
#statusbar-sampler { position: fixed; inset: 0 0 auto; pointer-events: none;
  height: calc(var(--sampler-h) + var(--sampler-fade)); }

#statusbar-sampler-band {                     /* what iOS samples */
  position: fixed; top: 0; left: 0; right: 0;
  height: var(--sampler-h);                   /* >= 12px */
  z-index: 200;                               /* above EVERYTHING */
  background: var(--bg);                      /* opaque, flat, no gradient */
}

#statusbar-sampler-fade {                     /* what the eye reads */
  position: fixed; top: var(--sampler-h); left: 0; right: 0;
  height: var(--sampler-fade);                /* ~24px */
  z-index: 20;                                /* below the header (z 30) */
  background-image: linear-gradient(to bottom, var(--bg), transparent);
}
```

Three rules that are each their own bug if broken:

1. **The fade is a SEPARATE element, never a gradient on the band.** iOS samples
   the band's `background-color`; a gradient there changes what it reads and the
   system band stops matching the page.
2. **The fade goes BELOW the floating header in z-order** (20 vs 30). Put it on
   top and it veils the header controls — they look washed out and it is subtle
   enough to be mistaken for a rendering fault.
3. **Do not implement the fade as a mask on the wrapper.** Tried it: the band is
   only 12px tall, so a mask fading *below* it has no band content left to fade
   and paints nothing. The fade needs to be its own painted strip.

Verify the ramp with pixels over a contrasting backdrop (see *Testing*).

**An app with no theme toggle can get away with no sampler**, because its top
edge is opaque `body` painted in the page colour and it follows
`prefers-color-scheme` exclusively, so the sampled colour and the visible page
can never disagree. The moment you add a manual theme toggle, that guarantee
breaks — the toggle can disagree with the system — and you need the sampler
explicitly. Check the working reference for which case it is.

**The status-bar style is read at INSTALL TIME.** It is consumed when the app is
added to the Home Screen, so an already-installed icon keeps its old style until
it is **deleted and re-added** (WebKit 260508). A correct deploy alone will not
change it — say so before asking for device feedback, or you will get a faithful
"it still looks wrong" report about a change the device never loaded.

Status-bar **text** colour is not page-controllable at all: it follows the
system `prefers-color-scheme`, not page luminance, not `theme-color`, not
`color-scheme`. There is no way to get dark text on a transparent background.

### The generalisable lesson

Two lessons, and the second one cost more than the first.

**Desktop verification of platform chrome is not evidence about the platform.**
Simulating `env(safe-area-inset-top)` proves your CSS is correct and proves
nothing about whether it will paint.

**Before concluding a platform cannot do something, find something that already
does it.** The first conclusion here was "iOS 26.1+ makes this impossible" —
supported by real Apple bug reports about the *inset* and about painting *under*
the bar. It was still wrong: a sibling app on the same phone looked right. "The
mechanism I chose is blocked" is not "the outcome is impossible".

**And check what the OS actually reads before matching the reference's markup.**
Two releases copied the reference's `theme-color` setup exactly and changed
nothing, because the OS samples the page instead. The decisive evidence was a
bug report from someone on the exact OS version with the exact same setup —
search for that *before* designing, not after failing twice. Matching a working
app's source is not the same as identifying its mechanism; confirm which input
the platform consumes, and prefer pixel-level verification over computed styles.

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
10. **The iOS status bar cannot be painted from the page.** On 26.1+ it is an
    opaque system band above the web layer and `env(safe-area-inset-top)` is `0`.
    Any shelf there is dead code that only leaves artefacts. See the status-bar
    section — this trap cost a full deploy cycle and two rounds of device
    feedback.
11. **`apple-mobile-web-app-status-bar-style` is read at INSTALL TIME.** Deploying
    a new value does not change an already-installed icon; the user must delete
    and re-add it. Ask for that *before* requesting device feedback, or you will
    be told a change failed that the device never loaded (WebKit 260508).
12. **`theme-color` is NOT what colours the standalone status bar on current
    iOS.** The system samples the background-colour of the element at the top
    edge of the page, and only tracks it if that element is ~12px or more tall
    (WebKit 325807). Editing `theme-color` — statically, at runtime, or by
    inserting a new meta — does not move the band. Confirmed the hard way: two
    correct-looking releases changed nothing on the phone. Ship a real opaque,
    page-coloured `#statusbar-sampler` band instead.
13. **A transparent top edge gets the system's default band.** If the topmost
    thing is `background: none` (a floating overlay header), iOS has nothing to
    sample and uses white on a light system scheme / black on a dark one — in
    *every* theme. This is the trap that makes a themed app look like it "ignores
    the theme" at the very top only.
14. **The status-bar band cannot be translucent at all.** Not with
    `backdrop-filter`, not with an alpha colour, not with `black-translucent`.
    Current iOS paints one flat colour above the page. The reachable look is a
    real fade *under* the band, which reads as translucency at a glance without
    being it.
15. **"Semi-transparent" is often just a matched solid colour.** A user asking
    for a translucent strip behind the clock may be describing an app whose band
    is the same colour as its page, so the join is invisible. The band is a single
    flat colour by design; translucency behind it is not possible.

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

**Assert the sampler exists and is sampleable.** `#statusbar-sampler` must
exist, be `position: fixed`, `top: 0`, **≥12px tall**, `pointer-events: none`,
`z-index` above the chrome, **opaque** (not `rgba(...,0)`), and its
`backgroundColor` must equal the live page background. Then assert it follows the
theme in both directions. Derive the expected colours from the computed `--bg`,
never from literals.

**Verify with PIXELS, not `elementFromPoint`.** `elementFromPoint` ignores
`pointer-events: none` elements, so a DOM probe reports the layer underneath and
looks like a failure while the band is painted correctly. Take a screenshot,
decode it, and sample inside the band:

```js
const png = await page.screenshot();
const { data, info } = await sharp(png).raw().toBuffer({ resolveWithObject: true });
const px = (x, y) => { const i = (y * info.width + x) * info.channels; return [data[i], data[i+1], data[i+2]]; };
expect(px(600, 15)).toEqual(/* page bg at 3x DPR */);
```

Run it across **every scheme × theme combination** — including a theme that
disagrees with the system scheme, which is the case that regresses silently.

**To verify the fade, insert a backdrop between the page and the sampler.** A
probe above the sampler (`z-index` 250 vs 200) hides the very thing you are
measuring and reports a false failure; a probe below the page content shows
nothing. Use something between them:

```js
await page.evaluate(() => {
  const d = document.createElement("div");
  d.style.cssText = "position:fixed;top:0;left:0;right:0;height:120px;z-index:150;background:#ff00ff;pointer-events:none";
  document.body.appendChild(d);
});
```

Then scan y across band+fade and expect a flat value for `--sampler-h`, a linear
ramp across `--sampler-fade`, then the backdrop colour untouched. **Pick the
right channel**: magenta is `(255,0,255)`, so its *green* channel is 0 — reading
that looks like a perfect fail. Use red (or the channel that actually differs
from your page colour).

**Assert the meta value.** `apple-mobile-web-app-status-bar-style` must be
`default` — a one-line regression to `black-translucent` re-creates the opaque
band and any shelf someone later "fixes" onto it.

**Assert `theme-color` tracks the theme, both directions.** With `default` style
this meta colours the system band, so a drift puts a mismatched stripe at the top
of the app that no desktop assertion would otherwise notice:

```js
expect(await themeColor()).toBe("#000000");
await toggleTheme();
expect(await themeColor()).toBe("#ffffff");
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
7. **Give the status bar a real band to sample**: `status-bar-style=default`,
   `viewport-fit=cover`, an opaque page-coloured `#statusbar-sampler` ≥12px tall
   at the highest stacking order, the floating header offset below it, and (as a
   secondary signal only) two static `theme-color` metas. **No translucent shelf.**
   If you have a manual theme toggle, the sampler is mandatory — a toggle can
   disagree with the system scheme, which is exactly the case the sampler fixes.
8. **Write the tests** — pure arithmetic as unit tests, geometry read from the
   rendered DOM, relationships rather than literals, and the negative cases.
   Include "no page-painted shelf" and "`theme-color` tracks the theme".

### What does not port

- **Token names.** Rename freely; keep the relationships.
- **The 5-destination layout.** The stop arithmetic is generic; the label
  widths are not.
- **The spring constants.** 450/32/1 is tuned for a ~208px travel. Retune for a
  much wider or narrower bar and re-measure the settle time.
- **The sampler's colour** — use your `--bg`, and remember the band is a flat
  colour, not a translucent surface. The 12px height is a platform threshold; do
  not shave it.
- **Nothing else about the status bar.** `default` style plus a page-coloured
  sampler is the same everywhere. The status-bar *style* is read at install time.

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
| Solid white or black band at the top that no CSS matches | the iOS system status bar on 26.1+; unreachable by the page |
| A "translucent shelf" never appears and `inset` reads 0 | iOS 26.1+ regression (WebKit 301994); the design is unbuildable |
| Status-bar style change had no effect on the phone | meta is install-time; delete and re-add the Home Screen icon |
| Band is solid white OR solid black, and `theme-color` does nothing | no sampleable opaque element at the top edge; iOS fell back to its default (WebKit 325807) |
| Band ignores the app's theme but the page is right | the theme toggle disagrees with the system, and nothing page-coloured is at the top edge |
| Band looks "semi-transparent" in another app | its opaque top edge is simply the same colour as its page |
| Band changes only sometimes / when content hides | sampler is under 12px tall, or not the topmost layer |
| Band is solid and the user wants it translucent | impossible on current iOS — ship a fade under the band |
| Header buttons look washed out at the top | fade put above the header; drop it to z-index below |
| Fade visible as a hard edge instead of a ramp | fade implemented as a mask on a 12px band, so nothing fades |
| Taps near the top do nothing | header not `pointer-events: none` |