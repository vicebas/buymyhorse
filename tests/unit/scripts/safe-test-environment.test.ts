import { describe, expect, it } from "vitest";

import { assertSafeTestEnvironment } from "../../../scripts/test/safe-test-environment";

const safeEnvironment: Record<string, string | undefined> = {
  NODE_ENV: "test",
  DATABASE_URL: "postgresql://test:test@127.0.0.1:55432/horseroster_test",
  AWS_S3_ENDPOINT: "http://127.0.0.1:59000",
  AWS_S3_FORCE_PATH_STYLE: "true",
  AWS_PUBLIC_BUCKET_NAME: "horseroster-test-public",
  AWS_PRIVATE_BUCKET_NAME: "horseroster-test-private",
};

describe("safe test environment guard", () => {
  it("accepts only the dedicated local environment", () => {
    expect(assertSafeTestEnvironment(safeEnvironment)).toEqual({
      databaseHost: "127.0.0.1",
      databaseName: "horseroster_test",
      storageHost: "127.0.0.1",
    });
  });

  it.each([
    ["production mode", { NODE_ENV: "production" }],
    ["remote database", { DATABASE_URL: "postgresql://test:test@db.example.com:5432/horseroster_test" }],
    ["wrong database", { DATABASE_URL: "postgresql://test:test@127.0.0.1:55432/horseroster" }],
    ["malformed database", { DATABASE_URL: "not-a-url" }],
    ["remote S3", { AWS_S3_ENDPOINT: "https://s3.amazonaws.com" }],
    ["production public bucket", { AWS_PUBLIC_BUCKET_NAME: "horseroster-public" }],
  ])("rejects %s", (_label, override) => {
    expect(() => assertSafeTestEnvironment({ ...safeEnvironment, ...override })).toThrow();
  });
});
