-- CreateEnum
CREATE TYPE "VoiceSessionMode" AS ENUM ('SCENARIO', 'INTERVIEW', 'EXERCISE', 'LEARN_NEW', 'RECALL');

-- CreateEnum
CREATE TYPE "VoiceSessionStatus" AS ENUM ('ACTIVE', 'FINISHED', 'ABANDONED');

-- AlterTable
ALTER TABLE "InstructorCouponRedemption" ALTER COLUMN "percentOff" DROP DEFAULT;

-- AlterTable
ALTER TABLE "InstructorWithdrawal" ALTER COLUMN "paymentIds" DROP DEFAULT;

-- CreateTable
CREATE TABLE "VoiceSession" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "mode" "VoiceSessionMode" NOT NULL,
    "status" "VoiceSessionStatus" NOT NULL DEFAULT 'ACTIVE',
    "title" VARCHAR(160) NOT NULL,
    "topic" VARCHAR(120),
    "courseId" TEXT,
    "chapterId" TEXT,
    "blockId" TEXT,
    "promptContext" TEXT,
    "transcript" JSONB NOT NULL DEFAULT '[]',
    "board" JSONB,
    "summary" JSONB,
    "turnCount" INTEGER NOT NULL DEFAULT 0,
    "maxTurns" INTEGER NOT NULL DEFAULT 10,
    "maxDurationSeconds" INTEGER NOT NULL DEFAULT 600,
    "model" VARCHAR(120),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "finishedAt" TIMESTAMP(3),

    CONSTRAINT "VoiceSession_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "VoiceSession_userId_mode_status_idx" ON "VoiceSession"("userId", "mode", "status");

-- CreateIndex
CREATE INDEX "VoiceSession_userId_chapterId_idx" ON "VoiceSession"("userId", "chapterId");

-- CreateIndex
CREATE INDEX "VoiceSession_userId_blockId_idx" ON "VoiceSession"("userId", "blockId");

-- AddForeignKey
ALTER TABLE "VoiceSession" ADD CONSTRAINT "VoiceSession_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
