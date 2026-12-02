import { account, createPersonalWorkspace, normaliseEmail, session, user, verification } from "@fend/db";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { magicLink } from "better-auth/plugins/magic-link";
import { getDb } from "./db";
import { env } from "./env";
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

/** Task 6 replaces this with the invite check. Until then nobody can sign up via the web. */
// eslint-disable-next-line @typescript-eslint/no-unused-vars -- Task 6 checks the invite for this email
async function maySignUp(_email: string): Promise<boolean> {
  return false;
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
    databaseHooks: {
      user: {
        create: {
          before: async (data) => {
            const email = normaliseEmail(data.email);
            if (!(await maySignUp(email))) {
              throw new APIError("BAD_REQUEST", { code: "SIGNUP_NOT_ALLOWED", message: "Sign-up requires an invite" });
            }
            return { data: { ...data, email } };
          },
          after: async (created) => {
            await createPersonalWorkspace(db, created.id);
          },
        },
      },
    },
    plugins: [
      magicLink({
        expiresIn: MAGIC_LINK_TTL_SECONDS,
        sendMagicLink: async ({ email, url }) => {
          await sendMail({ to: normaliseEmail(email), ...magicLinkMail(url) });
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
