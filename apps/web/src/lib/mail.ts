import "server-only";
import nodemailer, { type Transporter } from "nodemailer";
import type SMTPTransport from "nodemailer/lib/smtp-transport";
import { env, type Env } from "./env";

type SmtpEnv = Pick<Env, "SMTP_HOST" | "SMTP_PORT" | "SMTP_USER" | "SMTP_PASS">;

/** SMTP options: implicit TLS on 465; elsewhere STARTTLS is mandatory in production (login links must not travel in clear). */
export function transportOptions(e: SmtpEnv, nodeEnv: string | undefined): SMTPTransport.Options {
  const implicitTls = e.SMTP_PORT === 465;
  return {
    host: e.SMTP_HOST,
    port: e.SMTP_PORT,
    secure: implicitTls,
    requireTLS: nodeEnv === "production" && !implicitTls,
    auth: e.SMTP_USER ? { user: e.SMTP_USER, pass: e.SMTP_PASS } : undefined,
  };
}

let transporter: Transporter | undefined;

function getTransporter(): Transporter {
  transporter ??= nodemailer.createTransport(transportOptions(env, process.env.NODE_ENV));
  return transporter;
}

export async function sendMail(msg: { to: string; subject: string; text: string; html?: string }): Promise<void> {
  await getTransporter().sendMail({ from: env.MAIL_FROM, ...msg });
}
