import { describe, expect, it } from "vitest";
import { DEFAULT_COOKBOOK_TEMPLATE, isPremiumTemplate } from "@/lib/premiumTemplates";

describe("DEFAULT_COOKBOOK_TEMPLATE", () => {
  it("is a premium theme, so a new book never opens locked", () => {
    expect(isPremiumTemplate(DEFAULT_COOKBOOK_TEMPLATE)).toBe(true);
  });
});
