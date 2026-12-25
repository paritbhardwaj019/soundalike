import { UPLOAD_TTL_HOURS } from "@soundalike/contracts";
import type { Context } from "hono";
import { getCookie, setCookie } from "hono/cookie";
import type { AppEnv } from "./env";

const COOKIE_NAME = "soundalike_session";
const TOKEN_PATTERN = /^[0-9a-f]{64}$/;

const toHex = (bytes: Uint8Array) =>
  Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");

export async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return toHex(new Uint8Array(digest));
}

function readToken(c: Context<AppEnv>): string | null {
  const token = getCookie(c, COOKIE_NAME);
  return token && TOKEN_PATTERN.test(token) ? token : null;
}

export async function readSessionId(c: Context<AppEnv>): Promise<string | null> {
  const token = readToken(c);
  return token ? sha256(token) : null;
}

export async function startSession(c: Context<AppEnv>) {
  const token = readToken(c) ?? toHex(crypto.getRandomValues(new Uint8Array(32)));
  const sessionId = await sha256(token);
  const issue = () =>
    setCookie(c, COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: "Lax",
      secure: c.env.ENVIRONMENT !== "local",
      path: "/",
      maxAge: UPLOAD_TTL_HOURS * 60 * 60,
    });
  return { sessionId, issue };
}
