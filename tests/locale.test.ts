import { describe, expect, it } from "vitest";
import { isZhLocale, normalizeLocale } from "../src/lib/locale";

describe("normalizeLocale", () => {
  it.each(["zh", "zh-CN", "zh-Hans", "zh-TW", "ZH", "zh_CN", "zh_TW", "ZH-cn", "x-ZH"])("%s -> zh", (v) => {
    expect(isZhLocale(v)).toBe(true);
    expect(normalizeLocale(v)).toBe("zh");
  });
  it.each(["en", "en-US", "EN", "", "ja", "fr-FR"])("%s -> en", (v) => {
    expect(isZhLocale(v)).toBe(false);
    expect(normalizeLocale(v)).toBe("en");
  });
  it("null/undefined/non-string -> en", () => {
    expect(normalizeLocale(undefined)).toBe("en");
    expect(normalizeLocale(null)).toBe("en");
    expect(normalizeLocale(123)).toBe("en");
  });
});
