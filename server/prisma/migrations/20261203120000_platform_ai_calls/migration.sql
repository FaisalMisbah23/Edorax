-- CreateTable
CREATE TABLE "PlatformAiCall" (
    "id" TEXT NOT NULL,
    "feature" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "inputTokens" INTEGER NOT NULL DEFAULT 0,
    "outputTokens" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PlatformAiCall_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PlatformAiCall_feature_createdAt_idx" ON "PlatformAiCall"("feature", "createdAt");

-- CreateIndex
CREATE INDEX "PlatformAiCall_userId_feature_createdAt_idx" ON "PlatformAiCall"("userId", "feature", "createdAt");

-- AddForeignKey
ALTER TABLE "PlatformAiCall" ADD CONSTRAINT "PlatformAiCall_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
