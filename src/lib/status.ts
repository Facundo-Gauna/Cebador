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
