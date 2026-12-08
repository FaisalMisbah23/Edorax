import { randomBytes } from "node:crypto";
import type { IssuedCredential } from "../../shared/api/admin.js";
import type { SessionUser } from "../../types/auth.js";
import { prisma } from "../../db/prisma.js";
import { NotFoundError } from "../../utils/errors.js";
import { hashIntegrationSecret } from "../integrations/credential-hash.js";
import { recordOrganizationEvent } from "./audit.js";
import { requireOrganizationAdmin } from "./members.js";

export async function rotateOrganizationCredential(user: SessionUser, organizationId: string): Promise<IssuedCredential> {
  await requireOrganizationAdmin(user, organizationId);
  const organization = await prisma.organization.findUnique({ where: { id: organizationId }, select: { id: true, name: true } });
  if (!organization) throw new NotFoundError("Organization not found");
  const accessKey = `org_live_${randomBytes(12).toString("hex")}`;
  const secret = randomBytes(24).toString("base64url");
  await prisma.$transaction(async (tx) => {
    await tx.organizationApiCredential.updateMany({ where: { organizationId, active: true }, data: { active: false } });
    await tx.organizationApiCredential.create({ data: { organizationId, accessKey, secretHash: hashIntegrationSecret(secret), label: "default" } });
    await tx.organizationAuditEvent.create({ data: { organizationId, actorId: user.id, action: "credential.rotated", summary: "An organization admin rotated the integration credentials.", metadata: { accessKey } } });
  });
  return { accessKey, secret };
}
