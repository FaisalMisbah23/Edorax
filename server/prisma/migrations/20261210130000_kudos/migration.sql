-- Kudos for learners: one click from the instructor, or automatic on a real milestone.
-- CreateEnum
CREATE TYPE "KudosSource" AS ENUM ('AUTO', 'MANUAL');

-- AlterTable
ALTER TABLE "HelpMessage" ADD COLUMN     "automated" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "kudos" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "Kudos" (
    "id" TEXT NOT NULL,
    "recipientId" TEXT NOT NULL,
    "senderId" TEXT,
    "courseId" TEXT,
    "enrollmentId" TEXT,
    "source" "KudosSource" NOT NULL,
    "milestone" VARCHAR(40) NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "dedupeKey" TEXT,
    "threadId" TEXT,
    "messageId" TEXT,
    "seenAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Kudos_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Kudos_dedupeKey_key" ON "Kudos"("dedupeKey");

-- CreateIndex
CREATE INDEX "Kudos_recipientId_createdAt_idx" ON "Kudos"("recipientId", "createdAt");

-- CreateIndex
CREATE INDEX "Kudos_courseId_createdAt_idx" ON "Kudos"("courseId", "createdAt");

-- CreateIndex
CREATE INDEX "Kudos_enrollmentId_idx" ON "Kudos"("enrollmentId");

-- AddForeignKey
ALTER TABLE "Kudos" ADD CONSTRAINT "Kudos_recipientId_fkey" FOREIGN KEY ("recipientId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Kudos" ADD CONSTRAINT "Kudos_senderId_fkey" FOREIGN KEY ("senderId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Kudos" ADD CONSTRAINT "Kudos_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course"("id") ON DELETE CASCADE ON UPDATE CASCADE;
