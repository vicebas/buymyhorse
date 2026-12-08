const LOCAL_HOSTS = new Set(["127.0.0.1", "localhost", "::1", "[::1]"]);
const TEST_DATABASE_NAME = "horseroster_test";
const TEST_PUBLIC_BUCKET = "horseroster-test-public";
const TEST_PRIVATE_BUCKET = "horseroster-test-private";

type TestEnvironment = Record<string, string | undefined>;

function requireValue(env: TestEnvironment, name: string) {
  const value = env[name]?.trim();
  if (!value) throw new Error(`${name} is required for local tests.`);
  return value;
}

function parseUrl(value: string, name: string) {
  try {
    return new URL(value);
  } catch {
    throw new Error(`${name} must be a valid URL.`);
  }
}

export function assertSafeTestEnvironment(env: TestEnvironment = process.env) {
  if (env.NODE_ENV !== "test") {
    throw new Error("Refusing test reset because NODE_ENV is not test.");
  }

  const databaseUrl = parseUrl(requireValue(env, "DATABASE_URL"), "DATABASE_URL");
  if (!['postgres:', 'postgresql:'].includes(databaseUrl.protocol)) {
    throw new Error("DATABASE_URL must use PostgreSQL.");
  }
  if (!LOCAL_HOSTS.has(databaseUrl.hostname)) {
    throw new Error("Refusing test reset because DATABASE_URL is not local.");
  }
  if (decodeURIComponent(databaseUrl.pathname.replace(/^\//, "")) !== TEST_DATABASE_NAME) {
    throw new Error(`Refusing test reset because the database is not ${TEST_DATABASE_NAME}.`);
  }

  const s3Endpoint = parseUrl(requireValue(env, "AWS_S3_ENDPOINT"), "AWS_S3_ENDPOINT");
  if (!LOCAL_HOSTS.has(s3Endpoint.hostname)) {
    throw new Error("Refusing tests because AWS_S3_ENDPOINT is not local.");
  }
  if (env.AWS_S3_FORCE_PATH_STYLE !== "true") {
    throw new Error("AWS_S3_FORCE_PATH_STYLE must be true for local tests.");
  }
  if (env.AWS_PUBLIC_BUCKET_NAME !== TEST_PUBLIC_BUCKET) {
    throw new Error(`AWS_PUBLIC_BUCKET_NAME must be ${TEST_PUBLIC_BUCKET}.`);
  }
  if (env.AWS_PRIVATE_BUCKET_NAME !== TEST_PRIVATE_BUCKET) {
    throw new Error(`AWS_PRIVATE_BUCKET_NAME must be ${TEST_PRIVATE_BUCKET}.`);
  }

  return {
    databaseHost: databaseUrl.hostname,
    databaseName: TEST_DATABASE_NAME,
    storageHost: s3Endpoint.hostname,
  };
}
