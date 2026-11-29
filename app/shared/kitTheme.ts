/**
 * Kit theme — the app's colour scheme, expressed as BK Häcken kits.
 *
 * WHY KITS AND NOT "DARK/LIGHT"
 *   The user asked for a jersey toggle, and that framing is better than the
 *   generic one: the default black-with-yellow look IS the home kit, and the
 *   white-with-black-and-yellow look IS the away kit. Naming the modes after
 *   the kits means the toggle's icon and label stay truthful — a shirt icon
 *   that shows the kit you would switch TO, not an abstract sun/moon pair
 *   that could mean anything.
 *
 * HOW IT APPLIES
 *   `data-theme` on <html>. Every colour in theme.css is a token defined in
 *   :root, and the light theme redefines those tokens under
 *   [data-theme="light"]. One attribute, no class juggling, and the CSS does
 *   the rest.
 *
 * PERSISTENCE AND THE SYSTEM PREFERENCE
 *   The choice is stored in localStorage under a versioned key. On first
 *   visit — no stored value — the app follows `prefers-color-scheme`, so a
 *   supporter whose phone is set to light gets the away kit without ever
 *   finding the toggle. Once they CHOOSE, their choice wins over the system,
 *   which is what a toggle means.
 *
 *   The system listener is only active while there is no stored choice. After
 *   an explicit choice, following the system again would make the toggle lie.
 */

const STORAGE_KEY = "minbkh.kit-theme";
/** Bump if the stored meaning ever changes shape. */
const STORAGE_VERSION = "v1";

export type KitTheme = "home" | "away";

function stored(): KitTheme | null {
  try {
    const raw = localStorage.getItem(`${STORAGE_KEY}:${STORAGE_VERSION}`);
    return raw === "home" || raw === "away" ? raw : null;
  } catch {
    // Private browsing / storage disabled: follow the system, persist nothing.
    return null;
  }
}

function systemPrefersLight(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-color-scheme: light)").matches
  );
}

/** The theme in effect right now, whether chosen or inherited. */
export function effectiveTheme(): KitTheme {
  const s = stored();
  if (s) return s;
  return systemPrefersLight() ? "away" : "home";
}

/** The page background per kit — the value `theme-color` must carry.
 *
 *  These are the `--bg` tokens from theme.css (#000000 home, #ffffff away).
 *  The status-bar band is painted with this colour, so it must equal the page
 *  background or the top of the app reads as a contrasting stripe. */
const THEME_COLOR: Record<KitTheme, string> = { home: "#000000", away: "#ffffff" };

/**
 * Point every `theme-color` meta at the active kit.
 *
 * WHY THIS IS NOT THE PRIMARY MECHANISM
 *   index.html declares two static `theme-color` metas gated on
 *   `prefers-color-scheme`, so the band is already correct from the first
 *   paint — before this script runs, and even if it never runs. It is what the
 *   sibling "Min Radio" app does, and its band is seamless on the same phone.
 *
 *   Current iOS does not reliably repaint the status bar after a load-time
 *   `theme-color` change (WebKit 325807). Touching the metas on every launch
 *   would therefore risk making things WORSE than leaving the declared pair
 *   alone — so this only runs when the user has made an EXPLICIT choice that
 *   must override the system scheme. In the default state (following the
 *   system) the document keeps the untouched, media-keyed pair.
 *
 *   Rewriting `media` as well as `content` is required: a meta whose media
 *   query does not match contributes no colour, so leaving the pair in place
 *   would let the system scheme beat the chosen kit. An empty `media` matches
 *   everything, and the last matching meta wins.
 */
function applyThemeColor(theme: KitTheme): void {
  const content = THEME_COLOR[theme];
  for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
    meta.setAttribute("content", content);
    meta.setAttribute("media", "");
  }
}

/**
 * Apply the theme to the document. Idempotent.
 *
 * `explicit` says whether the theme came from a stored choice (true) or was
 * inherited from the system preference (false). Only an explicit choice
 * rewrites `theme-color`; see `applyThemeColor` for why.
 */
export function applyTheme(theme: KitTheme, explicit = false): void {
  const root = document.documentElement;
  if (theme === "away") {
    root.setAttribute("data-theme", "light");
  } else {
    root.removeAttribute("data-theme");
  }
  if (explicit) applyThemeColor(theme);
}

/**
 * Set the theme and remember it.
 *
 * Returns nothing and cannot throw: storage failures leave the theme applied
 * for this session, which is the part the user can see.
 */
export function setKitTheme(theme: KitTheme): void {
  applyTheme(theme, true);
  try {
    localStorage.setItem(`${STORAGE_KEY}:${STORAGE_VERSION}`, theme);
  } catch {
    /* session-only, as above */
  }
}

/**
 * Apply the initial theme BEFORE React renders.
 *
 * Called from main.tsx, before createRoot. Doing it here rather than in an
 * effect removes the dark-to-light flash on a light-preference phone: the
 * first paint is already the right kit. This is the same reason theme
 * initialisation lives in a blocking script in most apps.
 */
export function initKitTheme(): void {
  // `stored()` is the explicit-choice test: when it returns a value the user
  // picked a kit, so the status bar must follow that rather than the system.
  applyTheme(effectiveTheme(), stored() !== null);
  // Follow the system ONLY while the user has not chosen. A stored choice
  // must win, or the toggle would silently stop meaning anything.
  if (typeof window !== "undefined" && typeof window.matchMedia === "function") {
    const mq = window.matchMedia("(prefers-color-scheme: light)");
    mq.addEventListener?.("change", () => {
      // Following the system: the static media-keyed metas already track it, so
      // there is nothing to rewrite here.
      if (!stored()) applyTheme(effectiveTheme());
    });
  }
}
