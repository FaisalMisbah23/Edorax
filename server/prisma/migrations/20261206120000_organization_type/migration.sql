CREATE TYPE "OrganizationType" AS ENUM ('COMPANY', 'EDUCATION');

ALTER TABLE "Organization"
ADD COLUMN "type" "OrganizationType" NOT NULL DEFAULT 'COMPANY';
