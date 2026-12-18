export type AssignmentStatus = "pending" | "in_progress" | "submitted" | "reopened" | "revoked" | "expired";

export const STATUS_LABELS: Record<AssignmentStatus, string> = {
  pending: "Pendiente",
  in_progress: "En curso",
  submitted: "Enviado",
  reopened: "Reabierto",
  revoked: "Revocado",
  expired: "Vencido",
};

export const STATUS_TONES: Record<AssignmentStatus, "gray" | "green" | "yellow" | "red" | "blue"> = {
  pending: "gray",
  in_progress: "blue",
  submitted: "green",
  reopened: "yellow",
  revoked: "red",
  expired: "red",
};

/** Sales stage, only seen by admins. */
export const SALES_STAGES = ["new", "reviewing", "quoted", "won", "lost"] as const;
export type SalesStage = (typeof SALES_STAGES)[number];

export const STAGE_LABELS: Record<SalesStage, string> = {
  new: "Nuevo",
  reviewing: "Revisando",
  quoted: "Presupuestado",
  won: "Ganado",
  lost: "Perdido",
};

export const STAGE_TONES: Record<SalesStage, "gray" | "green" | "yellow" | "red" | "blue"> = {
  new: "gray",
  reviewing: "blue",
  quoted: "yellow",
  won: "green",
  lost: "red",
};

/** States where the client still has something to finish, so a reminder makes sense. */
export const REMINDABLE: readonly AssignmentStatus[] = ["pending", "in_progress", "reopened"];
