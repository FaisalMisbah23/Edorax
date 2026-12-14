ALTER TABLE "Course"
ADD COLUMN "internalPricingType" "CoursePricingType",
ADD COLUMN "internalPriceCents" INTEGER;

ALTER TABLE "Course" ADD COLUMN "orgAssignable" BOOLEAN NOT NULL DEFAULT true;

ALTER TABLE "Organization" ADD COLUMN "shareCode" TEXT;
CREATE UNIQUE INDEX "Organization_shareCode_key" ON "Organization"("shareCode");

CREATE TYPE "OrganizationShareStatus" AS ENUM ('PENDING', 'ACCEPTED', 'DECLINED', 'REVOKED');

CREATE TABLE "OrganizationCourseShare" (
  "id" TEXT NOT NULL,
  "courseId" TEXT NOT NULL,
  "fromOrganizationId" TEXT NOT NULL,
  "toOrganizationId" TEXT NOT NULL,
  "seats" INTEGER NOT NULL,
  "pricingType" "CoursePricingType" NOT NULL DEFAULT 'FREE',
  "priceCents" INTEGER NOT NULL DEFAULT 0,
  "currency" TEXT NOT NULL DEFAULT 'USD',
  "status" "OrganizationShareStatus" NOT NULL DEFAULT 'PENDING',
  "createdById" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "respondedAt" TIMESTAMP(3),
  CONSTRAINT "OrganizationCourseShare_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "OrganizationCourseShare_fromOrganizationId_status_idx" ON "OrganizationCourseShare"("fromOrganizationId", "status");
CREATE INDEX "OrganizationCourseShare_toOrganizationId_status_idx" ON "OrganizationCourseShare"("toOrganizationId", "status");
CREATE INDEX "OrganizationCourseShare_courseId_idx" ON "OrganizationCourseShare"("courseId");
ALTER TABLE "OrganizationCourseShare" ADD CONSTRAINT "OrganizationCourseShare_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "OrganizationCourseShare" ADD CONSTRAINT "OrganizationCourseShare_fromOrganizationId_fkey" FOREIGN KEY ("fromOrganizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "OrganizationCourseShare" ADD CONSTRAINT "OrganizationCourseShare_toOrganizationId_fkey" FOREIGN KEY ("toOrganizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "InstructorWithdrawal" ADD COLUMN "organizationId" TEXT;
CREATE INDEX "InstructorWithdrawal_organizationId_idx" ON "InstructorWithdrawal"("organizationId");
ALTER TABLE "InstructorWithdrawal" ADD CONSTRAINT "InstructorWithdrawal_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE SET NULL ON UPDATE CASCADE;
