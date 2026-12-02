import "server-only";
import { z } from "zod";

/** The secret shipped in .env.example; never acceptable in production. */
const PLACEHOLDER_SECRET = "change-me-32-chars-minimum-xxxxxxxx";

const schema = z
  .object({
    NODE_ENV: z.string().optional(),
    DATABASE_URL: z.string().min(1),
    BETTER_AUTH_SECRET: z.string().min(32),
    BETTER_AUTH_URL: z.url(),
    SMTP_HOST: z.string().min(1),
    SMTP_PORT: z.coerce.number().int().positive(),
    // Empty in development (Mailpit needs no auth).
    SMTP_USER: z.string().optional().default(""),
    SMTP_PASS: z.string().optional().default(""),
    MAIL_FROM: z.string().min(1),
    // Only scripts/admin-bootstrap.ts needs it; the web app does not.
    ADMIN_EMAIL: z.email().optional(),
  })
  .superRefine((e, ctx) => {
    if (e.NODE_ENV !== "production") return;
    // Without https the Better Auth session cookie loses its Secure flag.
    if (!e.BETTER_AUTH_URL.startsWith("https://")) {
      ctx.addIssue({ code: "custom", path: ["BETTER_AUTH_URL"], message: "BETTER_AUTH_URL must use https:// in production" });
    }
    if (e.BETTER_AUTH_SECRET === PLACEHOLDER_SECRET) {
      ctx.addIssue({ code: "custom", path: ["BETTER_AUTH_SECRET"], message: "BETTER_AUTH_SECRET is the .env.example placeholder" });
    }
  });

export type Env = z.infer<typeof schema>;

/** Validates an environment record; throws a ZodError naming the offending variables. */
export function parseEnv(source: Record<string, string | undefined>): Env {
  return schema.parse(source);
}

let parsed: Env | undefined;

/** Validated environment, parsed lazily on first access so `next build` works without secrets. */
export const env: Env = new Proxy({} as Env, {
  get(_target, key: string) {
    parsed ??= parseEnv(process.env);
    return parsed[key as keyof Env];
  },
});
