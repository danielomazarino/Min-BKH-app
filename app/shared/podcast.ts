/**
 * Medelålders Häckenpodd — the podcast feed and its latest episode.
 *
 * SOURCE: the show's own RSS feed (Spotify for Podcasters / Anchor):
 *   https://anchor.fm/s/101d2e180/podcast/rss
 *
 * Verified 2027-01-01:
 *   - 200 episodes; the latest is "Säsongssummering 2026" (9 Dec 2026, 36:57).
 *   - The feed sends `Access-Control-Allow-Origin: *`, so the browser can read
 *     it directly (~40 KB gzipped, ~280 ms to fetch + parse). The Apple iTunes
 *     lookup Min Radio uses for external podcasts was blocked by CORS from the
 *     deployed origin in the same test, so the feed is the reliable source.
 *   - Each item carries title, pubDate, itunes:duration, itunes:image and an
 *     MP3 enclosure URL (anchor.fm → CloudFront, audio/mpeg, range requests).
 *   - The show publishes around 03:30–05:11 UTC, after our 03:30 nightly, so
 *     fetching it in the app keeps the latest episode fresh instead of up to a
 *     day late via the pipeline.
 *
 * The feed is fetched once per session and cached for 30 minutes; a failed
 * fetch is not cached, so a later page load retries.
 */
export const PODCAST_FEED_URL = "https://anchor.fm/s/101d2e180/podcast/rss";
export const PODCAST_NAME = "Medelålders Häckenpodd";

export interface PodcastEpisode {
  /** RSS guid (falls back to the audio URL). */
  id: string;
  title: string;
  /** ISO publication timestamp; "" when the feed date could not be parsed. */
  publishedAt: string;
  durationSeconds: number | null;
  /** MP3 enclosure, with any http:// upgraded to https://. */
  audioUrl: string;
  pageUrl: string | null;
  imageUrl: string | null;
}

const CACHE_MS = 30 * 60 * 1000;
let cache: { at: number; episode: PodcastEpisode } | null = null;
let inflight: Promise<PodcastEpisode | null> | null = null;

function firstByLocalName(root: Element, localName: string): Element | null {
  const all = root.getElementsByTagName("*");
  for (let i = 0; i < all.length; i++) {
    const el = all[i];
    const name = el.localName || el.nodeName.split(":").pop();
    if (name === localName) return el;
  }
  return null;
}

function firstText(root: Element, tag: string): string | null {
  const el = root.getElementsByTagName(tag)[0] ?? null;
  const text = el?.textContent?.trim();
  return text ? text : null;
}

/** "00:36:57" / "36:57" / "2217" → seconds; null when unreadable. */
export function parsePodcastDuration(text: string | null | undefined): number | null {
  if (!text) return null;
  const t = text.trim();
  if (/^\d+$/.test(t)) return Number(t);
  const parts = t.split(":").map((p) => Number(p));
  if (parts.length < 2 || parts.length > 3 || parts.some((n) => !Number.isFinite(n))) return null;
  return parts.reduce((acc, n) => acc * 60 + n, 0);
}

/** The image href on an itunes:image (or RSS image url) anywhere under root. */
function imageHref(root: Element): string | null {
  const all = root.getElementsByTagName("*");
  for (let i = 0; i < all.length; i++) {
    const el = all[i];
    const name = el.localName || el.nodeName.split(":").pop();
    if (name !== "image") continue;
    const href = el.getAttribute("href")?.trim();
    if (href) return href;
  }
  return null;
}

/**
 * Parse the podcast RSS and return its latest episode (newest pubDate).
 *
 * Sorting by pubDate rather than trusting feed order is deliberate: RSS is
 * reverse-chronological by convention, but a pinned/sticky item or a clock
 * glitch should not make the app play an old episode. Ties fall back to title
 * order, which is deterministic.
 */
export function parsePodcastFeed(xml: string): PodcastEpisode | null {
  if (!xml) return null;
  let doc: Document;
  try {
    doc = new DOMParser().parseFromString(xml, "application/xml");
  } catch {
    return null;
  }
  if (doc.getElementsByTagName("parsererror").length > 0) return null;
  const channel = doc.getElementsByTagName("channel")[0] ?? doc.documentElement;
  if (!channel) return null;
  const channelImage = imageHref(channel);

  const episodes: PodcastEpisode[] = [];
  for (const item of Array.from(channel.getElementsByTagName("item"))) {
    const title = firstText(item, "title");
    const enclosure = item.getElementsByTagName("enclosure")[0] ?? null;
    let audioUrl = enclosure?.getAttribute("url")?.trim() ?? "";
    // Mixed content is refused outright on an https page; upgrade instead.
    if (audioUrl.startsWith("http://")) audioUrl = `https://${audioUrl.slice(7)}`;
    if (!title || !audioUrl) continue;

    const pubRaw = firstText(item, "pubDate");
    const parsed = pubRaw ? Date.parse(pubRaw) : NaN;
    const publishedAt = Number.isFinite(parsed) ? new Date(parsed).toISOString() : "";
    const durationEl = firstByLocalName(item, "duration");
    const image = imageHref(item) ?? channelImage;

    episodes.push({
      id: firstText(item, "guid") ?? audioUrl,
      title,
      publishedAt,
      durationSeconds: parsePodcastDuration(durationEl?.textContent ?? null),
      audioUrl,
      pageUrl: firstText(item, "link"),
      imageUrl: image,
    });
  }
  if (episodes.length === 0) return null;
  episodes.sort(
    (a, b) =>
      (b.publishedAt || "").localeCompare(a.publishedAt || "") ||
      a.title.localeCompare(b.title, "sv"),
  );
  return episodes[0];
}

async function fetchFeed(): Promise<PodcastEpisode | null> {
  try {
    const res = await fetch(PODCAST_FEED_URL, { signal: AbortSignal.timeout(10_000) });
    if (!res.ok) return null;
    return parsePodcastFeed(await res.text());
  } catch {
    return null;
  }
}

/** Latest episode, cached for 30 minutes. Failures are not cached. */
export function loadLatestPodcastEpisode(): Promise<PodcastEpisode | null> {
  if (cache && Date.now() - cache.at < CACHE_MS) return Promise.resolve(cache.episode);
  if (inflight) return inflight;
  inflight = fetchFeed().then((episode) => {
    inflight = null;
    if (episode) cache = { at: Date.now(), episode };
    return episode;
  });
  return inflight;
}

/** Test hook: drop the in-memory cache. */
export function resetPodcastCache(): void {
  cache = null;
  inflight = null;
}

/** "0:00" / "36:57" / "1:02:03" — player time labels. */
export function formatPodcastClock(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) seconds = 0;
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const ss = String(s).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

/** "37 min" / "45 s" — the episode length in the row. */
export function formatPodcastLength(seconds: number | null): string {
  if (seconds == null || !Number.isFinite(seconds) || seconds <= 0) return "";
  if (seconds < 60) return `${Math.round(seconds)} s`;
  const minutes = Math.round(seconds / 60);
  return `${minutes} min`;
}

/* ------------------------------------------------------------------------- *
 * Resume position — one episode + seconds, in localStorage.
 * ------------------------------------------------------------------------- */

const POSITION_KEY = "minbkh.podcast.position.v1";

export interface SavedPodcastPosition {
  episodeId: string;
  position: number;
  updatedAt: number;
}

export function readSavedPodcastPosition(): SavedPodcastPosition | null {
  try {
    if (typeof localStorage === "undefined") return null;
    const raw = localStorage.getItem(POSITION_KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as Partial<SavedPodcastPosition>;
    if (typeof v.episodeId !== "string" || typeof v.position !== "number" || !Number.isFinite(v.position)) {
      return null;
    }
    return { episodeId: v.episodeId, position: v.position, updatedAt: Number(v.updatedAt) || 0 };
  } catch {
    return null;
  }
}

export function writeSavedPodcastPosition(episodeId: string, position: number): void {
  try {
    if (typeof localStorage === "undefined") return;
    const value: SavedPodcastPosition = { episodeId, position, updatedAt: Date.now() };
    localStorage.setItem(POSITION_KEY, JSON.stringify(value));
  } catch {
    /* storage disabled: playback still works, resume is session-only */
  }
}

export function clearSavedPodcastPosition(): void {
  try {
    if (typeof localStorage === "undefined") return;
    localStorage.removeItem(POSITION_KEY);
  } catch {
    /* ignore */
  }
}
