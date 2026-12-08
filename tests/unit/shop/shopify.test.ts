import { describe, expect, it } from "vitest";

import { getShopifyStoreUrl } from "@/lib/shop/shopify";

describe("Shopify store URL", () => {
  it("accepts only HTTPS storefront URLs", () => {
    expect(getShopifyStoreUrl("https://example.myshopify.com/store")).toBe(
      "https://example.myshopify.com/store"
    );
    expect(getShopifyStoreUrl("http://example.myshopify.com")).toBeNull();
    expect(getShopifyStoreUrl("javascript:alert(1)")).toBeNull();
  });

  it("uses the internal shop fallback for blank or malformed values", () => {
    expect(getShopifyStoreUrl("")).toBeNull();
    expect(getShopifyStoreUrl("not a url")).toBeNull();
  });
});
