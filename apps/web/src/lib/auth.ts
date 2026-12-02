import "server-only";
import {
  account,
  completeInvite,
  createPersonalWorkspace,
  findUserIdByEmail,
  hasOpenClaim,
  normaliseEmail,
  redeemClaim,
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
import { routing } from "@/i18n/routing";
import { getDb } from "./db";
import { env } from "./env";
import { sendMail } from "./mail";
import { confirmPageUrl } from "./magic-link-url";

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

/**
 * A magic link may be sent to existing users, or to new emails holding an open invite claim (made on the
 * invite page). Both lookups always run, so the decision takes the same work for known and unknown emails.
 */
async function mayRequestLink(db: Db, email: string): Promise<boolean> {
  const [userId, claimed] = await Promise.all([findUserIdByEmail(db, email), hasOpenClaim(db, email)]);
  return userId !== null || claimed;
}

/** Invitation redeemed in user.create.before, handed to user.create.after (same endpoint context object). */
const redeemedInvitation = new WeakMap<object, string>();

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
      // Only normalises the email. The send decision lives in sendMagicLink, after the endpoint's own
      // CSRF/origin checks and body validation, so those answer identically for known and unknown emails.
      before: createAuthMiddleware(async (ctx) => {
        if (ctx.path !== "/sign-in/magic-link") return;
        const body = ctx.body as Record<string, unknown> | undefined;
        if (!body || typeof body.email !== "string") return; // the endpoint's own validation answers
        return { context: { body: { ...body, email: normaliseEmail(body.email) } } };
      }),
    },
    databaseHooks: {
      session: {
        create: {
          // Better Auth stores the client IP and full user agent with every session by default. Fend keeps
          // neither (privacy page). The IP is still read per request for rate limiting, just not stored.
          before: async (data) => ({ data: { ...data, ipAddress: null, userAgent: null } }),
        },
      },
      user: {
        create: {
          // `ctx` is the endpoint context of the magic-link verify request (the click on the link), in any
          // browser: the invite is found by the claimed email, not by a cookie.
          before: async (data, ctx) => {
            const email = normaliseEmail(data.email);
            const redeemed = await redeemClaim(db, email);
            if (!redeemed) throw signupNotAllowed();
            if (ctx) redeemedInvitation.set(ctx, redeemed.invitationId);
            // createdAt >= claimedAt marks "registered through this claim" (see claimInvite).
            return { data: { ...data, email, createdAt: redeemed.claimedAt, updatedAt: redeemed.claimedAt } };
          },
          // Runs after the user insert committed; not atomic with it. Each step runs on its own so one
          // failure does not skip the others. The invite is already marked redeemed by redeemClaim.
          after: async (created, ctx) => {
            const invitationId = ctx ? redeemedInvitation.get(ctx) : undefined;
            await bestEffort("completeInvite", () => completeInvite(db, created.email, created.id, invitationId));
            await bestEffort("createPersonalWorkspace", () => createPersonalWorkspace(db, created.id));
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
          // Runs after the endpoint stored the verification row. Unknown emails without a valid invite get
          // the same response as a real send, without a mail (no account enumeration).
          const to = normaliseEmail(email);
          if (!(await mayRequestLink(db, to))) return;
          // Not awaited: SMTP takes far longer than the silent no-send branch, so an awaited send would
          // let response time reveal whether an account exists. Failures are logged.
          // The mail links to the confirm page, not to the verify endpoint (link scanners, see magic-link-url).
          void sendMail({ to, ...magicLinkMail(confirmPageUrl(url, routing.defaultLocale)) }).catch((err: unknown) =>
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
