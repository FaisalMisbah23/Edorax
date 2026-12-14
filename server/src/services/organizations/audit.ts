import { prisma } from "../../db/prisma.js";

export function recordOrganizationEvent(input: { organizationId: string; actorId?: string | null; action: string; summary: string; metadata?: Record<string, unknown> }) {
  return prisma.organizationAuditEvent.create({ data: { ...input, metadata: input.metadata as object | undefined } });
}

export async function listOrganizationEvents(organizationId: string) {
  const rows = await prisma.organizationAuditEvent.findMany({ where: { organizationId }, orderBy: { createdAt: "desc" }, take: 200 });
  return rows.map((row) => ({ id: row.id, actorId: row.actorId, action: row.action, summary: row.summary, metadata: row.metadata, createdAt: row.createdAt.toISOString() }));
}
