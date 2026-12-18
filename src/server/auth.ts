import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { emailOTP } from "better-auth/plugins";
import { account, session, user, verification } from "@/db/schema";
import { randomId } from "@/lib/codes";
import { getDb } from "./db";
import { escapeHtml, layout, sendMail } from "./email";
import { appUrl, waitUntil, type Env } from "./env";
import { trustedOrigins } from "./origins";

function makeAuth(env: Env) {
  return betterAuth({
    appName: "Cebador",
    baseURL: appUrl(env),
    secret: env.BETTER_AUTH_SECRET,
    trustedOrigins: trustedOrigins(env),
    database: drizzleAdapter(getDb(env), {
      provider: "sqlite",
      schema: { user, session, account, verification },
    }),
    emailAndPassword: { enabled: false },
    session: {
      expiresIn: 60 * 60 * 24 * 30, // 30 days
      updateAge: 60 * 60 * 24, // refreshed once a day
    },
    advanced: {
      database: { generateId: () => randomId() },
    },
    plugins: [
      emailOTP({
        otpLength: 6,
        expiresIn: 5 * 60,
        allowedAttempts: 5,
        // Closed registration: only emails already loaded as admins get a code.
        disableSignUp: true,
        storeOTP: "hashed",
        async sendVerificationOTP({ email, otp }) {
          const text = `Tu código para entrar a Cebador es ${otp}.\n\nVence en 5 minutos. Si no lo pediste, ignorá este mail.`;
          const html = layout(
            "Tu código para entrar",
            `<p style="font-size:32px;letter-spacing:8px;font-weight:bold;margin:16px 0">${escapeHtml(otp)}</p>
<p>Vence en 5 minutos. Si no lo pediste, ignorá este mail.</p>`,
          );
          waitUntil(sendMail(env, { to: [email], subject: `Tu código de Cebador: ${otp}`, text, html }));
        },
      }),
    ],
  });
}

export type Auth = ReturnType<typeof makeAuth>;
const cache = new WeakMap<object, Auth>();

export function getAuth(env: Env): Auth {
  let auth = cache.get(env);
  if (!auth) {
    auth = makeAuth(env);
    cache.set(env, auth);
  }
  return auth;
}
