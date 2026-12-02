import "server-only";
import {
  account,
  checkInvite,
  claimInvite,
  completeInvite,
  createPersonalWorkspace,
  findUserIdByEmail,
  InviteError,
  normaliseEmail,
  session,
  user,
  verification,
  type Db,
} from "@fend/db";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { magicLink } from "better-auth/plugins/magic-link";
import { z } from "zod";
import { getDb } from "./db";
import { env } from "./env";
import { INVITE_COOKIE } from "./invite-cookie";
import { sendMail } from "./mail";

export const MAGIC_LINK_TTL_SECONDS = 15 * 60;

export function magicLinkMail(url: string) {
  return {
    subject: "Dein Login-Link für Fend",
    text: [
      "Hallo,",
      "",
      "mit diesem Link meldest du dich bei Fend an:",
      url,
      "",
      "Der Link ist 15 Minuten gültig.",
      "Wenn du keinen Login angefordert hast, kannst du diese E-Mail ignorieren.",
    ].join("\n"),
  };
}

/** A magic link may be sent to existing users, or to new emails carrying a valid invite cookie. */
async function mayRequestLink(db: Db, email: string, inviteCode: string | null | undefined): Promise<boolean> {
  if ((await findUserIdByEmail(db, email)) !== null) return true;
  return !!inviteCode && (await checkInvite(db, inviteCode, email)).ok;
}

const signupNotAllowed = () =>
  new APIError("BAD_REQUEST", { code: "SIGNUP_NOT_ALLOWED", message: "Sign-up requires an invite" });

/** Runs one sign-up follow-up step; logs instead of throwing because the user row is already committed. */
async function bestEffort(step: string, fn: () => Promise<unknown>): Promise<void> {
  try {
    await fn();
  } catch (err) {
    console.error(`[auth] sign-up step "${step}" failed`, err);
  }
}

function createAuth() {
  const db = getDb();
  return betterAuth({
    baseURL: env.BETTER_AUTH_URL,
    secret: env.BETTER_AUTH_SECRET,
    database: drizzleAdapter(db, { provider: "pg", schema: { user, session, account, verification } }),
    emailAndPassword: { enabled: false },
    user: {
      additionalFields: {
        role: { type: "string", input: false, defaultValue: "user", required: false },
        inviteQuota: { type: "number", input: false, defaultValue: 3, required: false },
      },
    },
    advanced: {
      // Behind Coolify's Traefik every request comes from the proxy. Traefik overwrites X-Real-Ip with
      // the peer address of each connection, so it is a single, client-proof value; keying rate limits
      // on it gives every client its own bucket instead of one shared bucket for all logins.
      // Only valid while the app is reachable through Traefik alone (no published container port).
      ipAddress: { ipAddressHeaders: ["x-real-ip"] },
    },
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        if (ctx.path !== "/sign-in/magic-link") return;
        const body = (ctx.body ?? {}) as Record<string, unknown>;
        if (typeof body.email !== "string") return; // the endpoint's own validation answers
        const email = normaliseEmail(body.email);
        if (!z.email().safeParse(email).success) return;
        if (!(await mayRequestLink(db, email, ctx.getCookie(INVITE_COOKIE)))) {
          // Unknown email without a valid invite: answer exactly like a real send, without sending,
          // so the response does not reveal whether an account exists (no enumeration).
          return ctx.json({ status: true });
        }
        return { context: { body: { ...body, email } } };
      }),
    },
    databaseHooks: {
      user: {
        create: {
          // `ctx` is the endpoint context of the magic-link verify request (the click on the link).
          before: async (data, ctx) => {
            const email = normaliseEmail(data.email);
            const code = ctx?.getCookie(INVITE_COOKIE);
            if (!code) throw signupNotAllowed();
            try {
              await claimInvite(db, code, email);
            } catch (err) {
              if (err instanceof InviteError) {
                throw new APIError("BAD_REQUEST", { code: `INVITE_${err.code}`, message: "Invite not usable" });
              }
              throw err;
            }
            return { data: { ...data, email } };
          },
          // Runs after the user insert committed; not atomic with it. Each step runs on its own so one
          // failure does not skip the others. If completeInvite fails, the claim stays blocking because
          // claimInvite treats a stale claim whose user exists as used.
          after: async (created, ctx) => {
            await bestEffort("completeInvite", () => completeInvite(db, created.email, created.id));
            await bestEffort("createPersonalWorkspace", () => createPersonalWorkspace(db, created.id));
            ctx?.setCookie(INVITE_COOKIE, "", { path: "/", maxAge: 0, httpOnly: true, secure: true, sameSite: "lax" });
          },
        },
      },
    },
    plugins: [
      magicLink({
        expiresIn: MAGIC_LINK_TTL_SECONDS,
        // Only a SHA-256 of the token is stored, so tokens in the DB (or a backup) cannot be used.
        storeToken: "hashed",
        sendMagicLink: async ({ email, url }) => {
          // Not awaited: SMTP takes far longer than the silent no-send branch in hooks.before, so an
          // awaited send would let response time reveal whether an account exists. Failures are logged.
          void sendMail({ to: normaliseEmail(email), ...magicLinkMail(url) }).catch((err: unknown) =>
            console.error("[auth] magic-link mail failed", err),
          );
        },
      }),
      nextCookies(), // must stay last
    ],
  });
}

type Auth = ReturnType<typeof createAuth>;
// Module-level (not globalThis) so dev reloads pick up config changes; the db pool is cached globally.
let instance: Auth | undefined;

/** Lazily constructed so importing this module does not require env at build time. */
export function getAuth(): Auth {
  instance ??= createAuth();
  return instance;
}

export const auth: Auth = new Proxy({} as Auth, {
  get(_t, key) {
    return getAuth()[key as keyof Auth];
  },
});
