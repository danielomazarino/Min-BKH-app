import { beforeEach, describe, expect, it } from "vitest";
import {
  clearSavedPodcastPosition,
  formatPodcastClock,
  formatPodcastLength,
  parsePodcastDuration,
  parsePodcastFeed,
  readSavedPodcastPosition,
  writeSavedPodcastPosition,
} from "./podcast";

/**
 * The podcast feed parser and its formatting helpers.
 *
 * The shapes here are copied from the real Medelålders Häckenpodd RSS
 * (Spotify for Podcasters / Anchor), verified 2027-01-01: CDATA titles,
 * `itunes:duration` as HH:MM:SS, an `itunes:image` with an href on both the
 * channel and each item, and an anchor.fm enclosure URL.
 */

const RSS = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd">
  <channel>
    <title>Medelålders Häckenpodd</title>
    <itunes:image href="https://example.com/channel.jpg"/>
    <item>
      <title><![CDATA[Äldre avsnitt]]></title>
      <guid isPermaLink="false">guid-old</guid>
      <pubDate>Wed, 09 Dec 2026 04:30:00 GMT</pubDate>
      <enclosure url="http://anchor.fm/s/101d2e180/podcast/play/1/old.mp3" length="1000" type="audio/mpeg"/>
      <itunes:duration>00:30:00</itunes:duration>
      <link>https://podcasters.spotify.com/pod/show/mhp-podd/episodes/old</link>
    </item>
    <item>
      <title><![CDATA[Säsongssummering 2026]]></title>
      <guid isPermaLink="false">guid-latest</guid>
      <pubDate>Wed, 09 Dec 2026 04:30:00 GMT</pubDate>
      <enclosure url="https://anchor.fm/s/101d2e180/podcast/play/2/latest.mp3" length="53213353" type="audio/mpeg"/>
      <itunes:duration>00:36:57</itunes:duration>
      <itunes:image href="https://example.com/latest.jpg"/>
      <link>https://podcasters.spotify.com/pod/show/mhp-podd/episodes/latest</link>
    </item>
    <item>
      <title>Nyare avsnitt utan bild</title>
      <guid>guid-newer</guid>
      <pubDate>Thu, 10 Dec 2026 05:00:00 GMT</pubDate>
      <enclosure url="https://anchor.fm/s/101d2e180/podcast/play/3/newer.mp3" type="audio/mpeg"/>
      <itunes:duration>36:57</itunes:duration>
    </item>
    <item>
      <title>Utan ljudfil</title>
      <guid>guid-broken</guid>
      <pubDate>Fri, 11 Dec 2026 05:00:00 GMT</pubDate>
      <itunes:duration>00:10:00</itunes:duration>
    </item>
  </channel>
</rss>`;

describe("parsePodcastDuration", () => {
  it("reads HH:MM:SS, MM:SS and plain seconds", () => {
    expect(parsePodcastDuration("00:36:57")).toBe(36 * 60 + 57);
    expect(parsePodcastDuration("36:57")).toBe(36 * 60 + 57);
    expect(parsePodcastDuration("2217")).toBe(2217);
  });

  it("returns null for missing or unreadable values", () => {
    expect(parsePodcastDuration(null)).toBeNull();
    expect(parsePodcastDuration("")).toBeNull();
    expect(parsePodcastDuration("abc")).toBeNull();
    expect(parsePodcastDuration("1:2:3:4")).toBeNull();
  });
});

describe("parsePodcastFeed", () => {
  it("picks the newest item by pubDate, not feed order", () => {
    const ep = parsePodcastFeed(RSS);
    expect(ep).not.toBeNull();
    expect(ep!.title).toBe("Nyare avsnitt utan bild");
    expect(ep!.id).toBe("guid-newer");
    expect(ep!.audioUrl).toBe("https://anchor.fm/s/101d2e180/podcast/play/3/newer.mp3");
    expect(ep!.durationSeconds).toBe(36 * 60 + 57);
    expect(ep!.publishedAt).toBe("2026-12-10T05:00:00.000Z");
  });

  it("falls back to the channel image when an item has none", () => {
    const ep = parsePodcastFeed(RSS);
    expect(ep!.imageUrl).toBe("https://example.com/channel.jpg");
  });

  it("prefers the item's own image over the channel image", () => {
    const xml = RSS.replace("Thu, 10 Dec 2026 05:00:00 GMT", "Tue, 08 Dec 2026 05:00:00 GMT");
    const ep = parsePodcastFeed(xml);
    expect(ep!.title).toBe("Säsongssummering 2026");
    expect(ep!.imageUrl).toBe("https://example.com/latest.jpg");
    expect(ep!.durationSeconds).toBe(36 * 60 + 57);
  });

  it("upgrades an http:// enclosure to https://", () => {
    const xml = RSS.replace("https://anchor.fm/s/101d2e180/podcast/play/3/newer.mp3", "http://anchor.fm/s/101d2e180/podcast/play/3/newer.mp3");
    expect(parsePodcastFeed(xml)!.audioUrl).toBe("https://anchor.fm/s/101d2e180/podcast/play/3/newer.mp3");
  });

  it("skips items without an audio enclosure", () => {
    const xml = RSS.replace("Thu, 10 Dec 2026 05:00:00 GMT", "Tue, 08 Dec 2026 05:00:00 GMT");
    // Now the newest playable item is the 9 Dec one (tie broken by title),
    // never "Utan ljudfil" even though its pubDate is latest.
    expect(parsePodcastFeed(xml)!.title).toBe("Säsongssummering 2026");
  });

  it("returns null for malformed or empty XML", () => {
    expect(parsePodcastFeed("")).toBeNull();
    expect(parsePodcastFeed("<rss><channel><item>")).toBeNull();
    expect(parsePodcastFeed("<rss><channel></channel></rss>")).toBeNull();
  });
});

describe("formatPodcastClock", () => {
  it("prints m:ss under an hour and h:mm:ss from an hour", () => {
    expect(formatPodcastClock(0)).toBe("0:00");
    expect(formatPodcastClock(59)).toBe("0:59");
    expect(formatPodcastClock(60)).toBe("1:00");
    expect(formatPodcastClock(2217)).toBe("36:57");
    expect(formatPodcastClock(3723)).toBe("1:02:03");
  });

  it("never prints a negative or NaN clock", () => {
    expect(formatPodcastClock(-5)).toBe("0:00");
    expect(formatPodcastClock(Number.NaN)).toBe("0:00");
  });
});

describe("formatPodcastLength", () => {
  it("prints seconds under a minute and rounded minutes above", () => {
    expect(formatPodcastLength(30)).toBe("30 s");
    expect(formatPodcastLength(90)).toBe("2 min");
    expect(formatPodcastLength(2217)).toBe("37 min");
  });

  it("prints nothing when the duration is unknown", () => {
    expect(formatPodcastLength(null)).toBe("");
    expect(formatPodcastLength(0)).toBe("");
  });
});

describe("saved position", () => {
  beforeEach(() => {
    localStorage.clear();
    clearSavedPodcastPosition();
  });

  it("round-trips an episode position", () => {
    writeSavedPodcastPosition("guid-1", 123.5);
    const saved = readSavedPodcastPosition();
    expect(saved).not.toBeNull();
    expect(saved!.episodeId).toBe("guid-1");
    expect(saved!.position).toBe(123.5);
  });

  it("ignores a corrupt stored value", () => {
    localStorage.setItem("minbkh.podcast.position.v1", "{not json");
    expect(readSavedPodcastPosition()).toBeNull();
    localStorage.setItem("minbkh.podcast.position.v1", JSON.stringify({ episodeId: 5, position: "x" }));
    expect(readSavedPodcastPosition()).toBeNull();
  });

  it("clears the saved position", () => {
    writeSavedPodcastPosition("guid-1", 10);
    clearSavedPodcastPosition();
    expect(readSavedPodcastPosition()).toBeNull();
  });
});
