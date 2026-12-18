import { sql, type SQL } from "drizzle-orm";

/**
 * Number of assignments that point at each row of `owner`.
 *
 * The names are written out in full on purpose: in a select over a single
 * table drizzle leaves column names unqualified, so `${clients.id}` inside the
 * subquery would resolve to `assignments.id` and every count would be 0.
 */
export function assignmentCount(owner: "clients" | "templates"): SQL<number> {
  const fk = owner === "clients" ? "client_id" : "template_id";
  return sql<number>`(select count(*) from "assignments" as "a" where "a".${sql.identifier(fk)} = ${sql.identifier(owner)}."id")`;
}
