import { assertSafeTestEnvironment } from "./safe-test-environment";

try {
  const environment = assertSafeTestEnvironment();
  console.log(
    `Safe local test environment confirmed: database ${environment.databaseName} on ${environment.databaseHost}; storage on ${environment.storageHost}.`
  );
} catch (error) {
  console.error(error instanceof Error ? error.message : "Unsafe test environment.");
  process.exitCode = 1;
}
