import { z } from "zod";

const schema = z.object({
  DATABASE_URL: z.string().min(1),
  BETTER_AUTH_SECRET: z.string().min(32),
  BETTER_AUTH_URL: z.url(),
  SMTP_HOST: z.string().min(1),
  SMTP_PORT: z.coerce.number().int().positive(),
  // Empty in development (Mailpit needs no auth).
  SMTP_USER: z.string().optional().default(""),
  SMTP_PASS: z.string().optional().default(""),
  MAIL_FROM: z.string().min(1),
  ADMIN_EMAIL: z.email(),
});

export type Env = z.infer<typeof schema>;

let parsed: Env | undefined;

/** Validated environment, parsed lazily on first access so `next build` works without secrets. */
export const env: Env = new Proxy({} as Env, {
  get(_target, key: string) {
    parsed ??= schema.parse(process.env);
    return parsed[key as keyof Env];
  },
});
