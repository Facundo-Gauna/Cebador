import { sql } from "drizzle-orm";
import {
  index,
  integer,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

const now = sql`(cast(unixepoch('subsecond') * 1000 as integer))`;
const timestamp = (name: string) => integer(name, { mode: "timestamp_ms" });

/* ------------------------------------------------------------------ */
/* Better Auth tables (admins, sessions, one-time codes)              */
/* ------------------------------------------------------------------ */

export const user = sqliteTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: integer("email_verified", { mode: "boolean" })
    .notNull()
    .default(false),
  image: text("image"),
  createdAt: timestamp("created_at").notNull().default(now),
  updatedAt: timestamp("updated_at").notNull().default(now),
});

export const session = sqliteTable(
  "session",
  {
    id: text("id").primaryKey(),
    expiresAt: timestamp("expires_at").notNull(),
    token: text("token").notNull().unique(),
    createdAt: timestamp("created_at").notNull().default(now),
    updatedAt: timestamp("updated_at").notNull().default(now),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
  },
  (t) => [index("session_user_idx").on(t.userId)],
);

export const account = sqliteTable("account", {
  id: text("id").primaryKey(),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: timestamp("access_token_expires_at"),
  refreshTokenExpiresAt: timestamp("refresh_token_expires_at"),
  scope: text("scope"),
  password: text("password"),
  createdAt: timestamp("created_at").notNull().default(now),
  updatedAt: timestamp("updated_at").notNull().default(now),
});

export const verification = sqliteTable(
  "verification",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: timestamp("expires_at").notNull(),
    createdAt: timestamp("created_at").notNull().default(now),
    updatedAt: timestamp("updated_at").notNull().default(now),
  },
  (t) => [index("verification_identifier_idx").on(t.identifier)],
);

/* ------------------------------------------------------------------ */
/* Templates                                                          */
/* ------------------------------------------------------------------ */

export const templates = sqliteTable("templates", {
  id: text("id").primaryKey(),
  title: text("title").notNull(),
  description: text("description").notNull().default(""),
  consentText: text("consent_text").notNull().default(""),
  /** "draft" | "published" */
  status: text("status").notNull().default("draft"),
  /** The consent text says that answers may be processed with AI tools (checkbox in the editor). */
  aiConsent: integer("ai_consent", { mode: "boolean" }).notNull().default(false),
  /** Increases every time the template is published. */
  version: integer("version").notNull().default(0),
  archived: integer("archived", { mode: "boolean" }).notNull().default(false),
  createdBy: text("created_by").references(() => user.id, {
    onDelete: "set null",
  }),
  updatedBy: text("updated_by").references(() => user.id, {
    onDelete: "set null",
  }),
  createdAt: timestamp("created_at").notNull().default(now),
  updatedAt: timestamp("updated_at").notNull().default(now),
});

export const sections = sqliteTable(
  "sections",
  {
    id: text("id").primaryKey(),
    templateId: text("template_id")
      .notNull()
      .references(() => templates.id, { onDelete: "cascade" }),
    title: text("title").notNull().default(""),
    description: text("description").notNull().default(""),
    /** JSON: Content (attachments shown above the section). */
    content: text("content", { mode: "json" }),
    /** JSON: Condition | null. The whole part is skipped when it doesn't match. */
    condition: text("condition", { mode: "json" }),
    position: integer("position").notNull(),
  },
  (t) => [index("sections_template_idx").on(t.templateId, t.position)],
);

export const questions = sqliteTable(
  "questions",
  {
    id: text("id").primaryKey(),
    sectionId: text("section_id")
      .notNull()
      .references(() => sections.id, { onDelete: "cascade" }),
    type: text("type").notNull(),
    prompt: text("prompt").notNull().default(""),
    help: text("help").notNull().default(""),
    required: integer("required", { mode: "boolean" }).notNull().default(false),
    /** JSON: type specific settings (options, ranges, limits). */
    config: text("config", { mode: "json" }).notNull(),
    /** JSON: Content (attachments). */
    content: text("content", { mode: "json" }),
    /** JSON: Condition | null. */
    condition: text("condition", { mode: "json" }),
    position: integer("position").notNull(),
  },
  (t) => [index("questions_section_idx").on(t.sectionId, t.position)],
);

/** Files uploaded by admins (images and short videos for questions). */
export const media = sqliteTable("media", {
  id: text("id").primaryKey(),
  r2Key: text("r2_key").notNull().unique(),
  /** "image" | "video" */
  kind: text("kind").notNull(),
  mime: text("mime").notNull(),
  bytes: integer("bytes").notNull(),
  width: integer("width"),
  height: integer("height"),
  /** "pending" until the upload is verified, then "ready". */
  status: text("status").notNull().default("pending"),
  uploadId: text("upload_id"),
  createdBy: text("created_by").references(() => user.id, {
    onDelete: "set null",
  }),
  createdAt: timestamp("created_at").notNull().default(now),
});

/* ------------------------------------------------------------------ */
/* Clients and assignments                                            */
/* ------------------------------------------------------------------ */

export const clients = sqliteTable("clients", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  company: text("company").notNull().default(""),
  email: text("email").notNull().default(""),
  phone: text("phone").notNull().default(""),
  notes: text("notes").notNull().default(""),
  createdBy: text("created_by").references(() => user.id, {
    onDelete: "set null",
  }),
  updatedBy: text("updated_by").references(() => user.id, {
    onDelete: "set null",
  }),
  createdAt: timestamp("created_at").notNull().default(now),
  updatedAt: timestamp("updated_at").notNull().default(now),
});

export const assignments = sqliteTable(
  "assignments",
  {
    id: text("id").primaryKey(),
    clientId: text("client_id")
      .notNull()
      .references(() => clients.id, { onDelete: "restrict" }),
    templateId: text("template_id").references(() => templates.id, {
      onDelete: "set null",
    }),
    templateVersion: integer("template_version").notNull(),
    /** JSON: frozen copy of the template (TemplateSnapshot). */
    snapshot: text("snapshot", { mode: "json" }).notNull(),
    /** AES-GCM encrypted access code (base64 iv + ciphertext). */
    codeCiphertext: text("code_ciphertext").notNull(),
    /** HMAC-SHA256 of the normalized code, used for lookups. */
    codeHash: text("code_hash").notNull(),
    codeLast4: text("code_last4").notNull(),
    /** pending | in_progress | submitted | reopened | revoked | expired */
    status: text("status").notNull().default("pending"),
    expiresAt: timestamp("expires_at"),
    startedAt: timestamp("started_at"),
    submittedAt: timestamp("submitted_at"),
    /** JSON: { device: { browser, os, type }, at } */
    submission: text("submission", { mode: "json" }),
    /** Set when an admin deleted the answers and files. */
    dataDeletedAt: timestamp("data_deleted_at"),
    /** Sales stage, only seen by admins: new | reviewing | quoted | won | lost */
    stage: text("stage", { enum: ["new", "reviewing", "quoted", "won", "lost"] }).notNull().default("new"),
    /** Notes only admins see. */
    internalNotes: text("internal_notes").notNull().default(""),
    /** Last time an admin opened a reminder to send to the client. */
    remindedAt: timestamp("reminded_at"),
    reminderCount: integer("reminder_count").notNull().default(0),
    createdBy: text("created_by").references(() => user.id, {
      onDelete: "set null",
    }),
    updatedBy: text("updated_by").references(() => user.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at").notNull().default(now),
    updatedAt: timestamp("updated_at").notNull().default(now),
  },
  (t) => [
    uniqueIndex("assignments_code_hash_idx").on(t.codeHash),
    index("assignments_client_idx").on(t.clientId),
    index("assignments_status_idx").on(t.status),
    index("assignments_stage_idx").on(t.stage),
  ],
);

export const consents = sqliteTable(
  "consents",
  {
    id: text("id").primaryKey(),
    assignmentId: text("assignment_id")
      .notNull()
      .references(() => assignments.id, { onDelete: "cascade" }),
    text: text("text").notNull(),
    acceptedAt: timestamp("accepted_at").notNull().default(now),
    /** JSON: { browser, os, type } */
    device: text("device", { mode: "json" }),
  },
  (t) => [index("consents_assignment_idx").on(t.assignmentId)],
);

export const answers = sqliteTable(
  "answers",
  {
    id: text("id").primaryKey(),
    assignmentId: text("assignment_id")
      .notNull()
      .references(() => assignments.id, { onDelete: "cascade" }),
    /** Id of the question inside the assignment snapshot. */
    questionId: text("question_id").notNull(),
    /** JSON value, shape depends on the question type. */
    value: text("value", { mode: "json" }),
    updatedAt: timestamp("updated_at").notNull().default(now),
  },
  (t) => [
    uniqueIndex("answers_assignment_question_idx").on(
      t.assignmentId,
      t.questionId,
    ),
  ],
);

/** Audio, photos and video uploaded by clients. */
export const answerFiles = sqliteTable(
  "answer_files",
  {
    id: text("id").primaryKey(),
    assignmentId: text("assignment_id")
      .notNull()
      .references(() => assignments.id, { onDelete: "cascade" }),
    questionId: text("question_id").notNull(),
    r2Key: text("r2_key").notNull().unique(),
    /** "audio" | "photo" | "video" */
    kind: text("kind").notNull(),
    mime: text("mime").notNull(),
    bytes: integer("bytes").notNull(),
    durationMs: integer("duration_ms"),
    /** "pending" until the upload is verified, then "ready". */
    status: text("status").notNull().default("pending"),
    /** Multipart upload id while a large file is being uploaded. */
    uploadId: text("upload_id"),
    createdAt: timestamp("created_at").notNull().default(now),
  },
  (t) => [
    index("answer_files_assignment_idx").on(t.assignmentId, t.questionId),
    index("answer_files_status_idx").on(t.status, t.createdAt),
  ],
);

export const accessAttempts = sqliteTable(
  "access_attempts",
  {
    id: text("id").primaryKey(),
    ipHash: text("ip_hash").notNull(),
    success: integer("success", { mode: "boolean" }).notNull(),
    at: timestamp("at").notNull().default(now),
  },
  (t) => [
    index("access_attempts_ip_idx").on(t.ipHash, t.at),
    index("access_attempts_at_idx").on(t.at),
  ],
);

/** App wide settings edited from the panel (branding). */
export const settings = sqliteTable("settings", {
  key: text("key").primaryKey(),
  /** JSON value. */
  value: text("value", { mode: "json" }).notNull(),
  updatedBy: text("updated_by").references(() => user.id, {
    onDelete: "set null",
  }),
  updatedAt: timestamp("updated_at").notNull().default(now),
});

/* ------------------------------------------------------------------ */
/* MCP: OAuth provider tables (Better Auth jwt, oauth-provider, cimd)  */
/* ------------------------------------------------------------------ */
// Arrays and JSON fields are stored as text: the Better Auth adapter
// serializes them itself on SQLite.

/** Keys that sign the access tokens issued to MCP clients. */
export const jwks = sqliteTable("jwks", {
  id: text("id").primaryKey(),
  publicKey: text("public_key").notNull(),
  privateKey: text("private_key").notNull(),
  createdAt: timestamp("created_at").notNull(),
  expiresAt: timestamp("expires_at"),
  alg: text("alg"),
  crv: text("crv"),
});

/** Apps that connect to /mcp (Claude and other MCP clients). */
export const oauthClient = sqliteTable(
  "oauth_client",
  {
    id: text("id").primaryKey(),
    clientId: text("client_id").notNull().unique(),
    clientSecret: text("client_secret"),
    clientDiscoveryId: text("client_discovery_id"),
    disabled: integer("disabled", { mode: "boolean" }).default(false),
    skipConsent: integer("skip_consent", { mode: "boolean" }),
    enableEndSession: integer("enable_end_session", { mode: "boolean" }),
    subjectType: text("subject_type"),
    scopes: text("scopes"),
    clientCredentialsScopes: text("client_credentials_scopes"),
    userId: text("user_id").references(() => user.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at"),
    updatedAt: timestamp("updated_at"),
    name: text("name"),
    uri: text("uri"),
    icon: text("icon"),
    contacts: text("contacts"),
    tos: text("tos"),
    policy: text("policy"),
    softwareId: text("software_id"),
    softwareVersion: text("software_version"),
    softwareStatement: text("software_statement"),
    redirectUris: text("redirect_uris").notNull(),
    postLogoutRedirectUris: text("post_logout_redirect_uris"),
    backchannelLogoutUri: text("backchannel_logout_uri"),
    backchannelLogoutSessionRequired: integer("backchannel_logout_session_required", { mode: "boolean" }),
    tokenEndpointAuthMethod: text("token_endpoint_auth_method"),
    applicationType: text("application_type"),
    jwks: text("jwks"),
    jwksUri: text("jwks_uri"),
    grantTypes: text("grant_types"),
    responseTypes: text("response_types"),
    requirePKCE: integer("require_pkce", { mode: "boolean" }),
    dpopBoundAccessTokens: integer("dpop_bound_access_tokens", { mode: "boolean" }).default(false),
    referenceId: text("reference_id"),
    metadata: text("metadata"),
  },
  (t) => [index("oauth_client_user_idx").on(t.userId)],
);

export const oauthResource = sqliteTable("oauth_resource", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull().unique(),
  name: text("name").notNull(),
  accessTokenTtl: integer("access_token_ttl"),
  refreshTokenTtl: integer("refresh_token_ttl"),
  signingAlgorithm: text("signing_algorithm"),
  signingKeyId: text("signing_key_id"),
  allowedScopes: text("allowed_scopes"),
  customClaims: text("custom_claims"),
  dpopBoundAccessTokensRequired: integer("dpop_bound_access_tokens_required", { mode: "boolean" }).default(false),
  disabled: integer("disabled", { mode: "boolean" }).default(false),
  createdAt: timestamp("created_at"),
  updatedAt: timestamp("updated_at"),
  policyVersion: integer("policy_version").default(0),
  metadata: text("metadata"),
});

export const oauthClientResource = sqliteTable(
  "oauth_client_resource",
  {
    id: text("id").primaryKey(),
    clientId: text("client_id")
      .notNull()
      .references(() => oauthClient.clientId, { onDelete: "cascade" }),
    resourceId: text("resource_id")
      .notNull()
      .references(() => oauthResource.identifier, { onDelete: "cascade" }),
    metadata: text("metadata"),
    createdAt: timestamp("created_at"),
  },
  (t) => [
    index("oauth_client_resource_client_idx").on(t.clientId),
    index("oauth_client_resource_resource_idx").on(t.resourceId),
  ],
);

export const oauthRefreshToken = sqliteTable(
  "oauth_refresh_token",
  {
    id: text("id").primaryKey(),
    token: text("token").notNull().unique(),
    clientId: text("client_id")
      .notNull()
      .references(() => oauthClient.clientId, { onDelete: "cascade" }),
    sessionId: text("session_id").references(() => session.id, { onDelete: "set null" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    referenceId: text("reference_id"),
    authorizationCodeId: text("authorization_code_id"),
    resources: text("resources"),
    requestedUserInfoClaims: text("requested_user_info_claims"),
    expiresAt: timestamp("expires_at"),
    createdAt: timestamp("created_at"),
    revoked: timestamp("revoked"),
    rotatedAt: timestamp("rotated_at"),
    rotationReplayResponse: text("rotation_replay_response"),
    rotationReplayExpiresAt: timestamp("rotation_replay_expires_at"),
    authTime: timestamp("auth_time"),
    confirmation: text("confirmation"),
    scopes: text("scopes").notNull(),
  },
  (t) => [
    index("oauth_refresh_token_client_idx").on(t.clientId),
    index("oauth_refresh_token_session_idx").on(t.sessionId),
    index("oauth_refresh_token_user_idx").on(t.userId),
    index("oauth_refresh_token_code_idx").on(t.authorizationCodeId),
  ],
);

export const oauthAccessToken = sqliteTable(
  "oauth_access_token",
  {
    id: text("id").primaryKey(),
    token: text("token").unique(),
    clientId: text("client_id")
      .notNull()
      .references(() => oauthClient.clientId, { onDelete: "cascade" }),
    sessionId: text("session_id").references(() => session.id, { onDelete: "set null" }),
    userId: text("user_id").references(() => user.id, { onDelete: "cascade" }),
    referenceId: text("reference_id"),
    authorizationCodeId: text("authorization_code_id"),
    resources: text("resources"),
    requestedUserInfoClaims: text("requested_user_info_claims"),
    refreshId: text("refresh_id").references(() => oauthRefreshToken.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at"),
    createdAt: timestamp("created_at"),
    revoked: timestamp("revoked"),
    confirmation: text("confirmation"),
    scopes: text("scopes").notNull(),
  },
  (t) => [
    index("oauth_access_token_client_idx").on(t.clientId),
    index("oauth_access_token_session_idx").on(t.sessionId),
    index("oauth_access_token_user_idx").on(t.userId),
    index("oauth_access_token_code_idx").on(t.authorizationCodeId),
    index("oauth_access_token_refresh_idx").on(t.refreshId),
  ],
);

/** What each admin allowed each app to do. Deleting it revokes the connection. */
export const oauthConsent = sqliteTable(
  "oauth_consent",
  {
    id: text("id").primaryKey(),
    clientId: text("client_id")
      .notNull()
      .references(() => oauthClient.clientId, { onDelete: "cascade" }),
    userId: text("user_id").references(() => user.id, { onDelete: "cascade" }),
    referenceId: text("reference_id"),
    resources: text("resources"),
    requestedUserInfoClaims: text("requested_user_info_claims"),
    scopes: text("scopes").notNull(),
    createdAt: timestamp("created_at"),
    updatedAt: timestamp("updated_at"),
  },
  (t) => [
    index("oauth_consent_client_idx").on(t.clientId),
    index("oauth_consent_user_idx").on(t.userId),
  ],
);

export const oauthClientAssertion = sqliteTable("oauth_client_assertion", {
  id: text("id").primaryKey(),
  expiresAt: timestamp("expires_at").notNull(),
});

/* ------------------------------------------------------------------ */
/* MCP: activity log and code emails waiting for confirmation          */
/* ------------------------------------------------------------------ */

/** Every tool an MCP connection used: who, which app, what it touched and when. */
export const mcpLog = sqliteTable(
  "mcp_log",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").references(() => user.id, { onDelete: "set null" }),
    /** OAuth client id of the connection. */
    clientId: text("client_id").notNull(),
    tool: text("tool").notNull(),
    /** What it touched, for example "cliente:abc" or "cuestionario:xyz". */
    target: text("target").notNull().default(""),
    ok: integer("ok", { mode: "boolean" }).notNull(),
    at: timestamp("at").notNull().default(now),
  },
  (t) => [index("mcp_log_client_idx").on(t.clientId, t.at), index("mcp_log_at_idx").on(t.at)],
);

/**
 * Emails with a questionnaire's code that a model prepared. Nothing is sent
 * until an admin presses Send in the panel.
 */
export const codeEmails = sqliteTable(
  "code_emails",
  {
    id: text("id").primaryKey(),
    assignmentId: text("assignment_id")
      .notNull()
      .references(() => assignments.id, { onDelete: "cascade" }),
    /** Address taken from the client's record when it was prepared. */
    toEmail: text("to_email").notNull(),
    subject: text("subject").notNull(),
    /** Optional personal message written by the model, shown above the code. */
    message: text("message").notNull().default(""),
    /** pending | sent | discarded */
    status: text("status").notNull().default("pending"),
    /** OAuth client id that prepared it. */
    preparedBy: text("prepared_by").notNull().default(""),
    createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
    sentBy: text("sent_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at").notNull().default(now),
    sentAt: timestamp("sent_at"),
  },
  (t) => [index("code_emails_assignment_idx").on(t.assignmentId, t.status)],
);
