// Bindings and secrets available to the Worker (see wrangler.jsonc and .env.example).
interface CloudflareEnv {
  DB: D1Database;
  FILES: R2Bucket;
  ASSETS: Fetcher;
  APP_NAME?: string;
  APP_URL: string;
  BETTER_AUTH_SECRET: string;
  CODE_ENCRYPTION_KEY: string;
  CODE_HMAC_KEY: string;
  SESSION_SIGNING_KEY: string;
  BREVO_API_KEY?: string;
  BREVO_SENDER_EMAIL?: string;
  BREVO_SENDER_NAME?: string;
  R2_ACCOUNT_ID?: string;
  R2_ACCESS_KEY_ID?: string;
  R2_SECRET_ACCESS_KEY?: string;
  R2_BUCKET_NAME?: string;
}
