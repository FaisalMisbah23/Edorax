ALTER TYPE "OrganizationRole" ADD VALUE 'LEARNER';
ALTER TYPE "OrganizationRole" ADD VALUE 'MENTOR';
ALTER TYPE "EnrollmentSource" ADD VALUE 'ORGANIZATION';
CREATE TYPE "CourseVisibility" AS ENUM ('PUBLIC', 'ORGANIZATION');
ALTER TABLE "Course" ADD COLUMN "organizationId" TEXT;
ALTER TABLE "Course" ADD COLUMN "visibility" "CourseVisibility" NOT NULL DEFAULT 'PUBLIC';
CREATE INDEX "Course_organizationId_visibility_status_idx" ON "Course"("organizationId", "visibility", "status");
ALTER TABLE "Course" ADD CONSTRAINT "Course_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Organization" ADD COLUMN "billingEmail" TEXT;
ALTER TABLE "Organization" ADD COLUMN "purchaseOrder" TEXT;
ALTER TABLE "Organization" ADD COLUMN "emailDomain" TEXT;
CREATE UNIQUE INDEX "Organization_emailDomain_key" ON "Organization"("emailDomain");

CREATE TABLE "OrganizationSeatPool" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "seats" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "OrganizationSeatPool_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "OrganizationCreditPurchase" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "credits" INTEGER NOT NULL DEFAULT 0,
    "kind" TEXT NOT NULL DEFAULT 'CREDITS',
    "seatCourseId" TEXT,
    "seatQuantity" INTEGER,
    "amountCents" INTEGER NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "checkoutId" TEXT,
    "orderId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "paidAt" TIMESTAMP(3),
    CONSTRAINT "OrganizationCreditPurchase_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "OrganizationCreditPurchase_checkoutId_key" ON "OrganizationCreditPurchase"("checkoutId");
CREATE UNIQUE INDEX "OrganizationCreditPurchase_orderId_key" ON "OrganizationCreditPurchase"("orderId");
CREATE INDEX "OrganizationCreditPurchase_organizationId_createdAt_idx" ON "OrganizationCreditPurchase"("organizationId", "createdAt");
ALTER TABLE "OrganizationCreditPurchase" ADD CONSTRAINT "OrganizationCreditPurchase_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
CREATE INDEX "OrganizationCreditPurchase_seatCourseId_idx" ON "OrganizationCreditPurchase"("seatCourseId");
ALTER TABLE "OrganizationCreditPurchase" ADD CONSTRAINT "OrganizationCreditPurchase_seatCourseId_fkey" FOREIGN KEY ("seatCourseId") REFERENCES "Course"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "OrganizationCouponPool" ADD COLUMN "maxSpendCents" INTEGER;
ALTER TABLE "OrganizationCouponPool" ADD COLUMN "spentCents" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "CouponUsage" ADD COLUMN "spendCents" INTEGER NOT NULL DEFAULT 0;

CREATE TABLE "OrganizationAuditEvent" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "actorId" TEXT,
    "action" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "OrganizationAuditEvent_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "OrganizationAuditEvent_organizationId_createdAt_idx" ON "OrganizationAuditEvent"("organizationId", "createdAt");
ALTER TABLE "OrganizationAuditEvent" ADD CONSTRAINT "OrganizationAuditEvent_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "OrganizationReportSchedule" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "dayOfWeek" INTEGER NOT NULL DEFAULT 1,
    "nextSendAt" TIMESTAMP(3) NOT NULL,
    "lastSentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "OrganizationReportSchedule_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "OrganizationReportSchedule_active_nextSendAt_idx" ON "OrganizationReportSchedule"("active", "nextSendAt");
CREATE UNIQUE INDEX "OrganizationReportSchedule_organizationId_key" ON "OrganizationReportSchedule"("organizationId");
ALTER TABLE "OrganizationReportSchedule" ADD CONSTRAINT "OrganizationReportSchedule_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "OrganizationSeatAssignment" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "userId" TEXT,
    "classId" TEXT,
    "assignedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "OrganizationSeatAssignment_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "OrganizationSeatAssignment_target_check" CHECK (("userId" IS NOT NULL) <> ("classId" IS NOT NULL))
);

CREATE UNIQUE INDEX "OrganizationSeatPool_organizationId_courseId_key" ON "OrganizationSeatPool"("organizationId", "courseId");
CREATE UNIQUE INDEX "OrganizationSeatAssignment_member_key" ON "OrganizationSeatAssignment"("organizationId", "courseId", "userId");
CREATE UNIQUE INDEX "OrganizationSeatAssignment_class_key" ON "OrganizationSeatAssignment"("organizationId", "courseId", "classId");
CREATE INDEX "OrganizationSeatAssignment_classId_courseId_idx" ON "OrganizationSeatAssignment"("classId", "courseId");

ALTER TABLE "OrganizationSeatPool" ADD CONSTRAINT "OrganizationSeatPool_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "OrganizationSeatPool" ADD CONSTRAINT "OrganizationSeatPool_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "OrganizationSeatAssignment" ADD CONSTRAINT "OrganizationSeatAssignment_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "OrganizationSeatAssignment" ADD CONSTRAINT "OrganizationSeatAssignment_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "OrganizationSeatAssignment" ADD CONSTRAINT "OrganizationSeatAssignment_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "OrganizationSeatAssignment" ADD CONSTRAINT "OrganizationSeatAssignment_classId_fkey" FOREIGN KEY ("classId") REFERENCES "TeachingClass"("id") ON DELETE CASCADE ON UPDATE CASCADE;
