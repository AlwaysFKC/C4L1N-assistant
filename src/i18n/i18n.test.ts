import { describe, expect, it } from "vitest";
import { en } from "./en";
import { es } from "./es";
import { detectLocale, format } from "./index";

const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

describe("i18n", () => {
  it("Spanish has exactly the English keys", () => {
    expect(Object.keys(es).sort()).toEqual(Object.keys(en).sort());
  });

  it("each Spanish string uses the same placeholders as the English one", () => {
    for (const key of Object.keys(en) as (keyof typeof en)[]) {
      expect(placeholders(es[key]), key).toEqual(placeholders(en[key]));
    }
  });

  it("fills placeholders and leaves unknown ones", () => {
    expect(format("Hi {name}, {x}", { name: "Ana" })).toBe("Hi Ana, {x}");
  });

  it("picks the saved language, then the browser language, then English", () => {
    expect(detectLocale("es", ["en-US"])).toBe("es");
    expect(detectLocale(null, ["fr-FR", "es-CO"])).toBe("es");
    expect(detectLocale("zz", ["fr-FR"])).toBe("en");
  });
});
