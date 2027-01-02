import { describe, expect, it } from "vitest";
import {
  parseRoundWindow,
  parseScheduleArticle,
  pickSchedulePost,
  provisionalId,
  scheduleLines,
  type WpPost,
} from "./seasonSchedule";

/**
 * The published Allsvenskan 2027 schedule (allsvenskan.se, 2026-12-22).
 *
 * The shape below is copied from the real article: each round is one
 * paragraph with a bold "Omgång N: <date range>" followed by <br>-separated
 * "Home – Away" lines. Round 15 spans two months, round 30 is a single day.
 */
const HTML = `
<h3>Här är hela spelordningen för Allsvenskan 2027:</h3>
<p><strong>Omgång 1: 3–4 april<br></strong>AIK – Falkenbergs FF<br>Djurgården – Västerås SK<br>Mjällby AIF – BK Häcken<br>Örgryte IS – Hammarby</p>
<p><strong>Omgång 2: 10–11 april<br></strong>BK Häcken – IF Elfsborg<br>GAIS – AIK</p>
<p><strong>Omgång 15: 31 juli–1 augusti<br></strong>BK Häcken – GAIS</p>
<p><strong>Omgång 30: 28 november<br></strong>IF Brommapojkarna – BK Häcken</p>
`;

describe("parseRoundWindow", () => {
  it("reads a same-month range", () => {
    expect(parseRoundWindow("3–4 april", 2027)).toEqual({ start: "2027-04-03", end: "2027-04-04" });
  });

  it("reads a range that crosses a month", () => {
    expect(parseRoundWindow("31 juli–1 augusti", 2027)).toEqual({ start: "2027-07-31", end: "2027-08-01" });
  });

  it("reads a single day", () => {
    expect(parseRoundWindow("28 november", 2027)).toEqual({ start: "2027-11-28", end: "2027-11-28" });
  });

  it("returns null for anything that is not a date range", () => {
    expect(parseRoundWindow("", 2027)).toBeNull();
    expect(parseRoundWindow("okänt datum", 2027)).toBeNull();
    expect(parseRoundWindow("3–4 småland", 2027)).toBeNull();
    expect(parseRoundWindow("1–2–3 maj", 2027)).toBeNull();
  });
});

describe("scheduleLines", () => {
  it("turns <br> and paragraph ends into lines and strips tags", () => {
    const lines = scheduleLines("<p><strong>Omgång 1: 3–4 april<br></strong>AIK – Falkenbergs FF</p>");
    expect(lines).toEqual(["Omgång 1: 3–4 april", "AIK – Falkenbergs FF"]);
  });

  it("decodes numeric entities and nbsp", () => {
    expect(scheduleLines("<p>AIK&nbsp;&#8211;&nbsp;GAIS</p>")).toEqual(["AIK – GAIS"]);
  });
});

describe("parseScheduleArticle", () => {
  const fixtures = parseScheduleArticle(HTML, 2027);

  it("keeps only BK Häcken's fixtures", () => {
    expect(fixtures).toHaveLength(4);
    expect(fixtures.map((f) => f.opponent)).toEqual([
      "Mjällby AIF",
      "IF Elfsborg",
      "GAIS",
      "IF Brommapojkarna",
    ]);
  });

  it("maps an away fixture: opponent first, Häcken second in the article", () => {
    const f = fixtures[0];
    expect(f.homeAway).toBe("away");
    expect(f.opponent).toBe("Mjällby AIF");
    expect(f.season).toBe("2027");
    expect(f.status).toBe("scheduled");
    expect(f.id).toBe(provisionalId(2027, 1));
    expect(f.id).toBeLessThan(0);
    expect(f.dateWindow).toEqual({ start: "2027-04-03", end: "2027-04-04" });
    // Midday UTC: the same calendar day in every Swedish timezone.
    expect(f.date).toBe("2027-04-03T12:00:00.000Z");
  });

  it("maps a home fixture: Häcken first in the article", () => {
    const f = fixtures[1];
    expect(f.homeAway).toBe("home");
    expect(f.opponent).toBe("IF Elfsborg");
    expect(f.dateWindow).toEqual({ start: "2027-04-10", end: "2027-04-11" });
  });

  it("keeps a window that crosses months and a single-day round", () => {
    expect(fixtures[2].dateWindow).toEqual({ start: "2027-07-31", end: "2027-08-01" });
    expect(fixtures[3].dateWindow).toEqual({ start: "2027-11-28", end: "2027-11-28" });
    expect(fixtures[3].homeAway).toBe("away");
  });

  it("returns nothing for a page that is not the schedule", () => {
    expect(parseScheduleArticle("<p>AIK – Falkenbergs FF</p>", 2027)).toEqual([]);
    expect(parseScheduleArticle("", 2027)).toEqual([]);
  });
});

describe("pickSchedulePost", () => {
  const post = (id: number, title: string, date: string): WpPost => ({
    id,
    date,
    link: `https://allsvenskan.se/nyheter/${id}`,
    title: { rendered: title },
    content: { rendered: "" },
  });

  it("picks the schedule post for the requested season, newest first", () => {
    const posts = [
      post(1, "Spelordningen klar för 2026", "2025-12-18T13:30:14"),
      post(2, "Spelordningen klar för Allsvenskan 2027", "2026-12-22T15:00:28"),
      post(3, "Spelordningen för Allsvenskan 2025", "2024-12-17T14:00:05"),
    ];
    expect(pickSchedulePost(posts, 2027)?.id).toBe(2);
    expect(pickSchedulePost(posts, 2026)?.id).toBe(1);
    expect(pickSchedulePost(posts, 2028)).toBeNull();
  });

  it("ignores posts that mention the year but are not a schedule", () => {
    const posts = [post(1, "Allsvenskan 2027 – så spelas hösten", "2026-12-22T15:00:28")];
    expect(pickSchedulePost(posts, 2027)).toBeNull();
  });
});

describe("provisionalId", () => {
  it("is negative, deterministic and unique per season and round", () => {
    expect(provisionalId(2027, 1)).toBe(-2027001);
    expect(provisionalId(2027, 30)).toBe(-2027030);
    expect(provisionalId(2028, 1)).toBe(-2028001);
    expect(new Set([provisionalId(2027, 1), provisionalId(2027, 30), provisionalId(2028, 1)]).size).toBe(3);
  });
});
