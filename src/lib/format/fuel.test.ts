import { describe, expect, it } from "vitest";
import {
  formatCostPerKm,
  formatKm,
  formatKmPerLiter,
  formatLiters,
  formatPercentDelta,
  formatPricePerLiter,
} from "./fuel";

const plain = (text: string) => text.replaceAll(" ", " ");

describe("fuel formats (doc 02 §10.1)", () => {
  it("formats consumption with one decimal", () => {
    expect(plain(formatKmPerLiter(11.8))).toBe("11,8 km/l");
    expect(plain(formatKmPerLiter(12))).toBe("12,0 km/l");
  });

  it("formats litres from ml with two decimals, or the digits asked", () => {
    expect(plain(formatLiters(40_120))).toBe("40,12 l");
    expect(plain(formatLiters(25_000, 1))).toBe("25,0 l");
    expect(plain(formatLiters(112_400))).toBe("112,40 l");
  });

  it("formats the price per litre from millis with three decimals", () => {
    expect(plain(formatPricePerLiter(5899))).toBe("R$ 5,899/l");
    expect(plain(formatPricePerLiter(4090))).toBe("R$ 4,090/l");
  });

  it("formats the odometer with a thousands dot and rounds", () => {
    expect(plain(formatKm(12_340))).toBe("12.340 km");
    expect(plain(formatKm(950))).toBe("950 km");
    expect(plain(formatKm(1_000.4))).toBe("1.000 km");
  });

  it("formats the cost per km from cents", () => {
    expect(plain(formatCostPerKm(49.17))).toBe("R$ 0,49/km");
    expect(plain(formatCostPerKm(150))).toBe("R$ 1,50/km");
  });

  it("formats a delta as a magnitude", () => {
    expect(plain(formatPercentDelta(0.0606))).toBe("6,1%");
    expect(plain(formatPercentDelta(-0.0606))).toBe("6,1%");
    expect(plain(formatPercentDelta(0))).toBe("0,0%");
  });

  it("uses a non-breaking space before the unit", () => {
    expect(formatKm(100)).toContain(" km");
    expect(formatKmPerLiter(10)).toContain(" km/l");
  });
});
