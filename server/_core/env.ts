export const ENV = {
  get nodeEnv(): string {
    return process.env.NODE_ENV ?? "development";
  },
  get isProduction(): boolean {
    return process.env.NODE_ENV === "production";
  },
  get databaseUrl(): string {
    return process.env.DATABASE_URL ?? "";
  },
  get adminUsername(): string {
    return process.env.ADMIN_USERNAME ?? "";
  },
  get adminPasswordHash(): string {
    return process.env.ADMIN_PASSWORD_HASH ?? "";
  },
  get sessionSecret(): string {
    return process.env.SESSION_SECRET ?? "";
  },
  get attachmentsStorage(): string {
    return process.env.ATTACHMENTS_STORAGE ?? "database";
  },
  get s3Bucket(): string {
    return process.env.S3_BUCKET ?? "";
  },
  get s3Region(): string {
    return process.env.S3_REGION ?? "";
  },
  get s3Endpoint(): string {
    return process.env.S3_ENDPOINT ?? "";
  },
  get s3AccessKeyId(): string {
    return process.env.S3_ACCESS_KEY_ID ?? "";
  },
  get s3SecretAccessKey(): string {
    return process.env.S3_SECRET_ACCESS_KEY ?? "";
  },
  get s3ForcePathStyle(): boolean {
    return process.env.S3_FORCE_PATH_STYLE === "true";
  },
  get dadataApiKey(): string {
    return (process.env.DADATA_API_KEY || process.env.DADATA_TOKEN || "").trim();
  },
};
