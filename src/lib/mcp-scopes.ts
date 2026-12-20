/**
 * Permissions an MCP connection can have. Each admin picks them when they
 * authorize an app, and every tool asks for one of them.
 */
export const MCP_SCOPES = ["cebador:leer", "cebador:escribir", "cebador:borrar"] as const;
export type McpScope = (typeof MCP_SCOPES)[number];

/** Standard scopes that MCP clients may also ask for. They give no access to Cebador's data. */
export const STANDARD_SCOPES = ["openid", "profile", "email", "offline_access"] as const;

export const MCP_OAUTH_SCOPES = [...STANDARD_SCOPES, ...MCP_SCOPES] as const;

export const SCOPE_INFO: Record<McpScope, { label: string; detail: string; byDefault: boolean; risky: boolean }> = {
  "cebador:leer": {
    label: "Leer",
    detail: "Ver clientes, cuestionarios, respuestas, plantillas y archivos.",
    byDefault: true,
    risky: false,
  },
  "cebador:escribir": {
    label: "Escribir",
    detail:
      "Crear y editar clientes, asignar plantillas, armar borradores, reabrir o revocar códigos, subir imágenes y videos, y preparar el mail con el código (lo mandás vos desde el panel).",
    byDefault: false,
    risky: false,
  },
  "cebador:borrar": {
    label: "Borrar",
    detail:
      "Borrar respuestas y sus archivos, clientes sin cuestionarios, plantillas e imágenes o videos que nada usa. Lo que se borra no se puede recuperar.",
    byDefault: false,
    risky: true,
  },
};

/** Splits a space separated scope string, keeping only known Cebador permissions. */
export function cebadorScopes(scope: string | string[] | null | undefined): McpScope[] {
  const list = Array.isArray(scope) ? scope : (scope ?? "").split(/\s+/);
  return MCP_SCOPES.filter((s) => list.includes(s));
}

/**
 * The scope string to send when the admin accepts: the standard scopes the app
 * asked for, plus the Cebador permissions that are ticked and were asked for.
 */
export function acceptedScope(requested: string, ticked: readonly McpScope[]): string {
  const asked = requested.split(/\s+/).filter(Boolean);
  const standard = asked.filter((s) => (STANDARD_SCOPES as readonly string[]).includes(s));
  const cebador = cebadorScopes(asked).filter((s) => ticked.includes(s));
  return [...standard, ...cebador].join(" ");
}
