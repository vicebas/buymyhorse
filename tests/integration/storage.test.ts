import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";

import {
  createPrivateDownloadUrl,
  deletePrivateAsset,
  deletePublicAsset,
  readPublicAsset,
  readPublicAssetHead,
  uploadPrivateAsset,
  uploadPublicAsset,
} from "@/lib/storage/s3";

const publicKey = `integration/${randomUUID()}.txt`;
const privateKey = `integration/${randomUUID()}.txt`;
const endpoint = process.env.AWS_S3_ENDPOINT!;
const publicBucket = process.env.AWS_PUBLIC_BUCKET_NAME!;
const privateBucket = process.env.AWS_PRIVATE_BUCKET_NAME!;

afterAll(async () => {
  await Promise.all([deletePublicAsset(publicKey), deletePrivateAsset(privateKey)]);
});

describe("local S3-compatible storage", () => {
  it("writes, reads, inspects, anonymously serves, and deletes public objects", async () => {
    await uploadPublicAsset({ key: publicKey, body: "public-test", contentType: "text/plain" });
    expect((await readPublicAsset(publicKey)).toString()).toBe("public-test");
    expect(await readPublicAssetHead(publicKey)).toMatchObject({
      key: publicKey,
      contentLength: 11,
      contentType: "text/plain",
    });

    const response = await fetch(`${endpoint}/${publicBucket}/${publicKey}`);
    expect(response.status).toBe(200);
    expect(await response.text()).toBe("public-test");
  });

  it("keeps private objects anonymous while issuing expiring signed URLs", async () => {
    await uploadPrivateAsset({ key: privateKey, body: "private-test", contentType: "text/plain" });

    const anonymousResponse = await fetch(`${endpoint}/${privateBucket}/${privateKey}`);
    expect(anonymousResponse.status).toBe(403);

    const signedUrl = await createPrivateDownloadUrl({
      key: privateKey,
      fileName: "private-test.txt",
      contentType: "text/plain",
      expiresInSeconds: 1,
    });
    expect(new URL(signedUrl).hostname).toBe("127.0.0.1");
    expect(new URL(signedUrl).searchParams.get("X-Amz-Expires")).toBe("1");
    expect((await fetch(signedUrl)).status).toBe(200);

    await new Promise((resolve) => setTimeout(resolve, 1_100));
    expect((await fetch(signedUrl)).status).toBe(403);
  });
});
