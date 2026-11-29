-- CreateTable
CREATE TABLE "ChapterScore" (
    "id" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "chapterId" TEXT NOT NULL,
    "firstChapterId" TEXT,
    "score" INTEGER NOT NULL,
    "comment" TEXT NOT NULL DEFAULT '',
    "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "fromCourseScore" BOOLEAN NOT NULL DEFAULT false,
    "helpThreadId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ChapterScore_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ChapterScore_helpThreadId_key" ON "ChapterScore"("helpThreadId");

-- CreateIndex
CREATE INDEX "ChapterScore_courseId_chapterId_idx" ON "ChapterScore"("courseId", "chapterId");

-- CreateIndex
CREATE INDEX "ChapterScore_chapterId_idx" ON "ChapterScore"("chapterId");

-- CreateIndex
CREATE INDEX "ChapterScore_firstChapterId_idx" ON "ChapterScore"("firstChapterId");

-- CreateIndex
CREATE UNIQUE INDEX "ChapterScore_userId_chapterId_key" ON "ChapterScore"("userId", "chapterId");

-- AddForeignKey
ALTER TABLE "ChapterScore" ADD CONSTRAINT "ChapterScore_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChapterScore" ADD CONSTRAINT "ChapterScore_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChapterScore" ADD CONSTRAINT "ChapterScore_chapterId_fkey" FOREIGN KEY ("chapterId") REFERENCES "Chapter"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChapterScore" ADD CONSTRAINT "ChapterScore_firstChapterId_fkey" FOREIGN KEY ("firstChapterId") REFERENCES "Chapter"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChapterScore" ADD CONSTRAINT "ChapterScore_helpThreadId_fkey" FOREIGN KEY ("helpThreadId") REFERENCES "HelpThread"("id") ON DELETE SET NULL ON UPDATE CASCADE;
