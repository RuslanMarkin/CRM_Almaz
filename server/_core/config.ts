import { MAX_ATTACHMENT_SIZE_BYTES } from "@shared/const";

function parsePositiveIntEnv(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const parsed = Number(raw);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : fallback;
}

function parseNonNegativeIntEnv(name: string, fallback: number): number {
  const raw = process.env[name];
  if (raw === undefined || raw === "") return fallback;
  const parsed = Number(raw);
  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : fallback;
}

function parseStringEnv(name: string, fallback: string): string {
  const raw = process.env[name]?.trim();
  return raw ? raw : fallback;
}

export const SAFE_INLINE_MIME_TYPES = new Set<string>([
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
]);

export const SERVER_CONFIG = {
  server: {
    get port(): number {
      return parsePositiveIntEnv("PORT", 3000);
    },
    get host(): string {
      return parseStringEnv("HOST", "0.0.0.0");
    },
    get portScanRange(): number {
      return parsePositiveIntEnv("PORT_SCAN_RANGE", 20);
    },
    get requestBodyLimit(): string {
      return parseStringEnv("REQUEST_BODY_LIMIT", "25mb");
    },
    get trustProxyHops(): number {
      return parseNonNegativeIntEnv("TRUST_PROXY_HOPS", 1);
    },
  },
  auth: {
    get sessionDurationSeconds(): number {
      return parsePositiveIntEnv("SESSION_DURATION_SECONDS", 12 * 60 * 60);
    },
    sessionSecretMinLength: 32,
    sessionJwtAlgorithm: "HS256" as const,
    sessionRole: "admin" as const,
    sessionLoginMethod: "password" as const,
    scryptParams: { N: 16_384, r: 8, p: 1 } as const,
    scryptSaltBytes: 16,
    scryptKeyLength: 64,
    get loginRateLimitWindowMs(): number {
      return parsePositiveIntEnv("LOGIN_RATE_LIMIT_WINDOW_MS", 15 * 60 * 1000);
    },
    get loginMaxFailedAttempts(): number {
      return parsePositiveIntEnv("LOGIN_MAX_FAILED_ATTEMPTS", 5);
    },
    loginRateLimitMaxTrackedIps: 10_000,
    cookieOptions: {
      httpOnly: true,
      path: "/",
      sameSite: "lax" as const,
    },
  },
  attachments: {
    maxSizeBytes: MAX_ATTACHMENT_SIZE_BYTES,
    safeInlineMimeTypes: SAFE_INLINE_MIME_TYPES,
    defaultFallbackContentType: "application/octet-stream",
    defaultDownloadFileName: "document",
    defaultStorageFileName: "attachment",
    maxSafeFileNameLength: 160,
    storageKeyPrefix: "attachments",
    s3DefaultRegion: "us-east-1",
    get s3PresignedUrlExpiresSeconds(): number {
      return parsePositiveIntEnv("S3_PRESIGNED_URL_EXPIRES_SECONDS", 15 * 60);
    },
  },
  httpCache: {
    privateNoStore: "private, no-store",
    noStore: "no-store",
    get lookupPublicMaxAgeSeconds(): number {
      return parseNonNegativeIntEnv("LOOKUP_HTTP_CACHE_SECONDS", 3600);
    },
    get lookupPublic(): string {
      return `public, max-age=${this.lookupPublicMaxAgeSeconds}`;
    },
  },
  downloads: {
    waybillFilePrefix: "TTN-",
    waybillFallbackName: "waybill",
    waybillNumberPadLength: 3,
    waybillXlsxTemplateFile: "ttn-waybill-template.xlsx",
    waybillDefaultLoadingMethod: "механический",
  },
  externalLookup: {
    get dadataBankUrl(): string {
      return parseStringEnv(
        "DADATA_BANK_LOOKUP_URL",
        "https://suggestions.dadata.ru/suggestions/api/4_1/rs/findById/bank",
      );
    },
    get dadataPartyUrl(): string {
      return parseStringEnv(
        "DADATA_PARTY_LOOKUP_URL",
        "https://suggestions.dadata.ru/suggestions/api/4_1/rs/findById/party",
      );
    },
    get egrulMirrorBaseUrl(): string {
      return parseStringEnv("EGRUL_MIRROR_BASE_URL", "https://egrul.itsoft.ru").replace(/\/+$/, "");
    },
    get timeoutMs(): number {
      return parsePositiveIntEnv("EXTERNAL_LOOKUP_TIMEOUT_MS", 4000);
    },
    get cacheTtlSuccessMs(): number {
      return parsePositiveIntEnv("LOOKUP_CACHE_TTL_SUCCESS_MS", 24 * 60 * 60 * 1000);
    },
    get cacheTtlMissMs(): number {
      return parsePositiveIntEnv("LOOKUP_CACHE_TTL_MISS_MS", 5 * 60 * 1000);
    },
    cacheMaxEntries: 10_000,
    maxErrorBodyLogChars: 150,
    maxPersonPositionLength: 128,
  },
  seed: {
    defaultDatabaseUrl: "mysql://root@127.0.0.1:3306/logistics_docs",
  },
} as const;
