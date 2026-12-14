CREATE TABLE "CourseOwnershipTransfer" (
    "id" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "fromUserId" TEXT NOT NULL,
    "toEmail" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "acceptedAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CourseOwnershipTransfer_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "CourseOwnershipTransfer_token_key" ON "CourseOwnershipTransfer"("token");
CREATE INDEX "CourseOwnershipTransfer_courseId_acceptedAt_idx" ON "CourseOwnershipTransfer"("courseId", "acceptedAt");
CREATE INDEX "CourseOwnershipTransfer_toEmail_expiresAt_idx" ON "CourseOwnershipTransfer"("toEmail", "expiresAt");
ALTER TABLE "CourseOwnershipTransfer" ADD CONSTRAINT "CourseOwnershipTransfer_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CourseOwnershipTransfer" ADD CONSTRAINT "CourseOwnershipTransfer_fromUserId_fkey" FOREIGN KEY ("fromUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
