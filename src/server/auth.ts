import { cimd } from "@better-auth/cimd";
import { mcp } from "@better-auth/mcp";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { emailOTP, jwt } from "better-auth/plugins";
import {
  account,
  jwks,
  oauthAccessToken,
  oauthClient,
  oauthClientAssertion,
  oauthClientResource,
  oauthConsent,
  oauthRefreshToken,
  oauthResource,
  session,
  user,
  verification,
} from "@/db/schema";
import { MCP_OAUTH_SCOPES } from "@/lib/mcp-scopes";
import { randomId } from "@/lib/codes";
import { getDb } from "./db";
import { escapeHtml, layout, sendMail } from "./email";
import { appUrl, waitUntil, type Env } from "./env";
import { fetchClientMetadata, mcpResource } from "./mcp/oauth";
import { trustedOrigins } from "./origins";

function makeAuth(env: Env) {
  return betterAuth({
    appName: "Cebador",
    baseURL: appUrl(env),
    secret: env.BETTER_AUTH_SECRET,
    trustedOrigins: trustedOrigins(env),
    database: drizzleAdapter(getDb(env), {
      provider: "sqlite",
      schema: {
        user,
        session,
        account,
        verification,
        jwks,
        oauthClient,
        oauthResource,
        oauthClientResource,
        oauthRefreshToken,
        oauthAccessToken,
        oauthConsent,
        oauthClientAssertion,
      },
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
      // Signs the access tokens that MCP clients present at /mcp.
      jwt(),
      // OAuth server for the MCP connection: the admin signs in with the usual code,
      // then picks what the app may do on /admin/autorizar.
      mcp({
        resource: mcpResource(env),
        loginPage: "/admin/ingresar",
        consentPage: "/admin/autorizar",
        scopes: [...MCP_OAUTH_SCOPES],
        // Claude and most MCP clients register themselves. They still need an admin
        // to sign in and approve them before they can read anything.
        allowDynamicClientRegistration: true,
        allowUnauthenticatedClientRegistration: true,
        accessTokenExpiresIn: 60 * 60, // 1 hour
        refreshTokenExpiresIn: 60 * 60 * 24 * 30, // 30 days
      }),
      cimd({ fetchClientMetadataResource: fetchClientMetadata, metadataProfile: "mcp-2026-07-28" }),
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
