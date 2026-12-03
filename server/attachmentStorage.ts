import {
  CreateBucketCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import type { Readable } from "node:stream";
import { SERVER_CONFIG } from "./_core/config";
import { ENV } from "./_core/env";

const {
  maxSizeBytes: MAX_ATTACHMENT_SIZE,
  s3DefaultRegion,
  s3PresignedUrlExpiresSeconds,
  storageKeyPrefix,
  defaultStorageFileName,
  maxSafeFileNameLength,
} = SERVER_CONFIG.attachments;

let bucketChecked = false;

function getS3Client() {
  if (!ENV.s3Bucket) {
    throw new Error("S3_BUCKET is required when ATTACHMENTS_STORAGE=s3");
  }

  const hasAccessKey = Boolean(ENV.s3AccessKeyId);
  const hasSecret = Boolean(ENV.s3SecretAccessKey);
  if (hasAccessKey !== hasSecret) {
    throw new Error("Set both S3_ACCESS_KEY_ID and S3_SECRET_ACCESS_KEY, or neither when using an IAM role");
  }

  return new S3Client({
    region: ENV.s3Region || s3DefaultRegion,
    endpoint: ENV.s3Endpoint || undefined,
    forcePathStyle: ENV.s3ForcePathStyle,
    credentials: hasAccessKey
      ? { accessKeyId: ENV.s3AccessKeyId, secretAccessKey: ENV.s3SecretAccessKey }
      : undefined,
  });
}

export function decodeDataUrl(dataUrl: string): Buffer {
  if (!dataUrl || !dataUrl.startsWith("data:")) throw new Error("Invalid file data");
  const commaIndex = dataUrl.indexOf(",");
  if (commaIndex === -1) throw new Error("Invalid file data");

  const meta = dataUrl.slice(5, commaIndex);
  if (!meta.includes(";base64")) throw new Error("Invalid file data");

  const base64Str = dataUrl.slice(commaIndex + 1);
  const data = Buffer.from(base64Str, "base64");
  if (data.length === 0 || data.length > MAX_ATTACHMENT_SIZE) {
    throw new Error("Attachment size must be between 1 byte and 15 MB");
  }
  return data;
}

function safeFileName(fileName: string) {
  return (
    fileName.replace(/[^a-zA-Z0-9._-]+/g, "_").slice(0, maxSafeFileNameLength) ||
    defaultStorageFileName
  );
}

export function usesS3AttachmentStorage() {
  return ENV.attachmentsStorage === "s3";
}

export async function ensureAttachmentBucketExists() {
  if (bucketChecked || !ENV.s3Bucket) return;
  const client = getS3Client();
  try {
    await client.send(new HeadBucketCommand({ Bucket: ENV.s3Bucket }));
    bucketChecked = true;
  } catch (err: any) {
    const isNotFound =
      err?.name === "NotFound" ||
      err?.$metadata?.httpStatusCode === 404 ||
      err?.Code === "NoSuchBucket";
    if (isNotFound) {
      try {
        await client.send(new CreateBucketCommand({ Bucket: ENV.s3Bucket }));
        console.log(`[S3] Successfully created bucket "${ENV.s3Bucket}"`);
        bucketChecked = true;
      } catch (createErr) {
        console.warn(`[S3] Could not create bucket "${ENV.s3Bucket}":`, createErr);
      }
    } else {
      console.warn(`[S3] HeadBucket check for "${ENV.s3Bucket}":`, err?.message || err);
    }
  }
}

export async function uploadAttachment(input: {
  entityType: string;
  entityId: number;
  fileName: string;
  contentType: string;
  size: number;
  dataUrl: string;
}) {
  const data = decodeDataUrl(input.dataUrl);
  if (data.length !== input.size) throw new Error("Attachment size does not match its contents");

  await ensureAttachmentBucketExists();

  const key = `${storageKeyPrefix}/${input.entityType}/${input.entityId}/${crypto.randomUUID()}-${safeFileName(input.fileName)}`;
  const client = getS3Client();
  await client.send(
    new PutObjectCommand({
      Bucket: ENV.s3Bucket,
      Key: key,
      Body: data,
      ContentType: input.contentType,
      ContentDisposition: `attachment; filename*=UTF-8''${encodeURIComponent(input.fileName)}`,
    }),
  );
  return key;
}

export async function getAttachmentObject(
  storageKey: string,
): Promise<{ stream: Readable; contentLength?: number }> {
  const client = getS3Client();
  const response = await client.send(
    new GetObjectCommand({
      Bucket: ENV.s3Bucket,
      Key: storageKey,
    }),
  );
  if (!response.Body) {
    throw new Error(`Empty body for attachment object "${storageKey}"`);
  }
  return {
    stream: response.Body as Readable,
    contentLength: response.ContentLength,
  };
}

export async function getAttachmentStream(storageKey: string): Promise<Readable> {
  const { stream } = await getAttachmentObject(storageKey);
  return stream;
}

export async function getAttachmentDownloadUrl(storageKey: string) {
  return getSignedUrl(
    getS3Client(),
    new GetObjectCommand({ Bucket: ENV.s3Bucket, Key: storageKey }),
    { expiresIn: s3PresignedUrlExpiresSeconds },
  );
}

export async function deleteAttachmentObject(storageKey: string) {
  await getS3Client().send(new DeleteObjectCommand({ Bucket: ENV.s3Bucket, Key: storageKey }));
}
