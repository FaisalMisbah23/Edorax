-- The Teacher organisation role is retired: existing teachers become mentors, and pending invites follow.
UPDATE "OrganizationMember" SET "role" = 'MENTOR' WHERE "role" = 'TEACHER';
UPDATE "OrganizationInvite" SET "role" = 'MENTOR' WHERE "role" = 'TEACHER';

ALTER TYPE "OrganizationRole" RENAME TO "OrganizationRole_old";
CREATE TYPE "OrganizationRole" AS ENUM ('ADMIN', 'LEARNER', 'MENTOR');
ALTER TABLE "OrganizationMember" ALTER COLUMN "role" TYPE "OrganizationRole" USING ("role"::text::"OrganizationRole");
ALTER TABLE "OrganizationInvite" ALTER COLUMN "role" TYPE "OrganizationRole" USING ("role"::text::"OrganizationRole");
DROP TYPE "OrganizationRole_old";
