import { describe, expect, it } from "vitest";
import robots from "./robots";

describe("robots.txt", () => {
  it("libera só o robô do LinkedIn e bloqueia os demais", () => {
    expect(robots()).toEqual({
      rules: [
        { userAgent: "LinkedInBot", allow: "/" },
        { userAgent: "*", disallow: "/" },
      ],
    });
  });
});
