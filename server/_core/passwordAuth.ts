import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
import { jwtVerify, SignJWT } from "jose";
import type { Request } from "express";
import { parse } from "cookie";
import { COOKIE_NAME } from "@shared/const";
import { SERVER_CONFIG } from "./config";
import { ENV } from "./env";

const {
  sessionDurationSeconds,
  sessionSecretMinLength,
  sessionJwtAlgorithm,
  sessionRole,
  sessionLoginMethod,
  scryptParams,
  scryptSaltBytes,
  scryptKeyLength,
} = SERVER_CONFIG.auth;

export type AuthenticatedUser = {
  id: 0;
  openId: string;
  name: string;
  email: null;
  loginMethod: "password";
  role: "admin";
  createdAt: Date;
  updatedAt: Date;
  lastSignedIn: Date;
};

type PasswordHashParts = {
  salt: Buffer;
  hash: Buffer;
};

function derivePasswordKey(password: string, salt: Buffer, keyLength: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scryptCallback(password, salt, keyLength, scryptParams, (error, derivedKey) => {
      if (error) {
        reject(error);
        return;
      }
      resolve(Buffer.from(derivedKey));
    });
  });
}

function sessionSecret(): Uint8Array {
  const value = ENV.sessionSecret;
  if (!value || value.length < sessionSecretMinLength) {
    throw new Error(`SESSION_SECRET must contain at least ${sessionSecretMinLength} characters`);
  }
  return new TextEncoder().encode(value);
}

function passwordHashParts(value: string): PasswordHashParts | null {
  const [algorithm, n, r, p, salt, hash] = value.split("$");
  if (
    algorithm !== "scrypt" ||
    n !== String(scryptParams.N) ||
    r !== String(scryptParams.r) ||
    p !== String(scryptParams.p) ||
    !salt ||
    !hash
  ) {
    return null;
  }

  try {
    return { salt: Buffer.from(salt, "base64url"), hash: Buffer.from(hash, "base64url") };
  } catch {
    return null;
  }
}

export async function createPasswordHash(password: string): Promise<string> {
  const salt = randomBytes(scryptSaltBytes);
  const hash = await derivePasswordKey(password, salt, scryptKeyLength);
  return `scrypt$${scryptParams.N}$${scryptParams.r}$${scryptParams.p}$${salt.toString("base64url")}$${hash.toString("base64url")}`;
}

export async function verifyAdminCredentials(username: string, password: string): Promise<boolean> {
  const configuredUsername = ENV.adminUsername;
  const configuredPasswordHash = ENV.adminPasswordHash;
  if (!configuredUsername || !configuredPasswordHash) return false;

  const hashParts = passwordHashParts(configuredPasswordHash);
  if (!hashParts) {
    console.error("ADMIN_PASSWORD_HASH has an unsupported format");
    return false;
  }

  const candidate = await derivePasswordKey(password, hashParts.salt, hashParts.hash.length);
  const usernameBuffer = Buffer.from(username);
  const configuredUsernameBuffer = Buffer.from(configuredUsername);
  const usernameMatches =
    usernameBuffer.length === configuredUsernameBuffer.length &&
    timingSafeEqual(usernameBuffer, configuredUsernameBuffer);
  return usernameMatches && timingSafeEqual(candidate, hashParts.hash);
}

export async function createSessionToken(username: string): Promise<string> {
  return new SignJWT({ role: sessionRole, loginMethod: sessionLoginMethod })
    .setProtectedHeader({ alg: sessionJwtAlgorithm })
    .setSubject(username)
    .setIssuedAt()
    .setExpirationTime(`${sessionDurationSeconds}s`)
    .sign(sessionSecret());
}

export async function getAuthenticatedUser(req: Request): Promise<AuthenticatedUser | null> {
  const token = parse(req.headers.cookie ?? "")[COOKIE_NAME];
  if (!token) return null;

  try {
    const { payload } = await jwtVerify(token, sessionSecret(), {
      algorithms: [sessionJwtAlgorithm],
    });
    if (
      payload.role !== sessionRole ||
      payload.loginMethod !== sessionLoginMethod ||
      typeof payload.sub !== "string" ||
      payload.sub !== ENV.adminUsername
    ) {
      return null;
    }
    const now = new Date();
    return {
      id: 0,
      openId: payload.sub,
      name: payload.sub,
      email: null,
      loginMethod: sessionLoginMethod,
      role: sessionRole,
      createdAt: now,
      updatedAt: now,
      lastSignedIn: now,
    };
  } catch {
    return null;
  }
}

export const SESSION_MAX_AGE_MS = sessionDurationSeconds * 1000;
