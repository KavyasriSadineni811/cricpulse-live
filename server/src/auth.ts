import { createHmac, randomBytes, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import type { NextFunction, Request, Response } from "express";
import type { DataStore, User } from "./db.js";

const scrypt = promisify(scryptCallback);

export interface AuthUser {
  id: string;
  username: string;
  email: string;
  role: "user" | "admin";
}

declare global {
  namespace Express {
    interface Request {
      authUser?: AuthUser;
    }
  }
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16).toString("hex");
  const key = await scrypt(password, salt, 64) as Buffer;
  return `${salt}:${key.toString("hex")}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [salt, expectedHex] = stored.split(":");
  if (!salt || !expectedHex) return false;
  const expected = Buffer.from(expectedHex, "hex");
  const actual = await scrypt(password, salt, expected.length) as Buffer;
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

function secret(): string {
  const value = process.env.JWT_SECRET;
  if (!value || value.length < 32) throw new Error("JWT_SECRET must be set to at least 32 characters");
  return value;
}

export function issueToken(user: Pick<User, "id" | "role">): string {
  const payload = Buffer.from(JSON.stringify({
    sub: user.id,
    role: user.role,
    exp: Math.floor(Date.now() / 1000) + 60 * 60 * 24,
  })).toString("base64url");
  const signature = createHmac("sha256", secret()).update(payload).digest("base64url");
  return `${payload}.${signature}`;
}

function readToken(token: string): AuthUser | null {
  const [payload, signature] = token.split(".");
  if (!payload || !signature) return null;
  const expected = createHmac("sha256", secret()).update(payload).digest();
  let actual: Buffer;
  try {
    actual = Buffer.from(signature, "base64url");
  } catch {
    return null;
  }
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;
  try {
    const value = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as {
      sub?: string;
      role?: string;
      exp?: number;
    };
    if (!value.sub || !value.exp || value.exp <= Date.now() / 1000) return null;
    if (value.role !== "user" && value.role !== "admin") return null;
    return { id: value.sub, username: "", email: "", role: value.role };
  } catch {
    return null;
  }
}

export function requireAuth(store: DataStore, adminOnly = false) {
  return async (request: Request, response: Response, next: NextFunction) => {
    const authorization = request.header("authorization") ?? "";
    const token = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
    let decoded: AuthUser | null;
    try {
      decoded = readToken(token);
    } catch (error) {
      response.status(503).json({ error: error instanceof Error ? error.message : "Authentication unavailable" });
      return;
    }
    if (!decoded) {
      response.status(401).json({ error: "Authentication required" });
      return;
    }
    const user = await store.findUserById(decoded.id);
    if (!user || (adminOnly && user.role !== "admin")) {
      response.status(user ? 403 : 401).json({ error: user ? "Admin access required" : "Invalid account" });
      return;
    }
    request.authUser = {
      id: user.id,
      username: user.username,
      email: user.email,
      role: user.role,
    };
    next();
  };
}
