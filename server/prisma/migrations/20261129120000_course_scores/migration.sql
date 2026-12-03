-- AlterEnum
ALTER TYPE "HelpThreadKind" ADD VALUE IF NOT EXISTS 'COURSE_RATING';

-- CreateTable
CREATE TABLE "CourseScore" (
    "id" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "score" INTEGER NOT NULL,
    "comment" TEXT NOT NULL,
    "chaptersCompleted" INTEGER NOT NULL,
    "helpThreadId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CourseScore_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CourseScore_helpThreadId_key" ON "CourseScore"("helpThreadId");

-- CreateIndex
CREATE INDEX "CourseScore_courseId_score_idx" ON "CourseScore"("courseId", "score");

-- CreateIndex
CREATE INDEX "CourseScore_userId_idx" ON "CourseScore"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "CourseScore_courseId_userId_key" ON "CourseScore"("courseId", "userId");

-- AddForeignKey
ALTER TABLE "CourseScore" ADD CONSTRAINT "CourseScore_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CourseScore" ADD CONSTRAINT "CourseScore_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CourseScore" ADD CONSTRAINT "CourseScore_helpThreadId_fkey" FOREIGN KEY ("helpThreadId") REFERENCES "HelpThread"("id") ON DELETE SET NULL ON UPDATE CASCADE;
