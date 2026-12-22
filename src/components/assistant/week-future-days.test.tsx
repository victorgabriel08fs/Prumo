import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { WeekJournalCard } from "./week-journal-card";
import { WeekStrip } from "./week-strip";

// Days still to come are muted by a token with measured contrast, never by
// opacity (doc 02 §3.1).
const days = [
  "2026-12-21",
  "2026-12-22",
  "2026-12-23",
  "2026-12-24",
  "2026-12-25",
  "2026-12-26",
  "2026-12-27",
];
const today = "2026-12-22";

describe("future days of the week", () => {
  it("are muted in Dia a dia", () => {
    const html = renderToStaticMarkup(
      <WeekStrip
        today={today}
        days={days.map((day) => ({
          day,
          cents: 0,
          mood: null,
          habitsDone: 0,
          habitsScheduled: 0,
          wrote: false,
        }))}
      />,
    );
    // The number of each of the five days to come.
    expect(html.match(/text-callout tabular-nums text-fg-3/g)).toHaveLength(5);
    expect(html).not.toContain("opacity-40");
  });

  it("are muted in the Diário card, without opacity", () => {
    const html = renderToStaticMarkup(
      <WeekJournalCard days={days} written={[]} today={today} />,
    );
    expect(html.match(/border-border text-fg-3/g)).toHaveLength(5);
    expect(html).not.toContain("opacity-");
  });
});
