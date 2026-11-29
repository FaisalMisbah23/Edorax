-- CreateTable
CREATE TABLE "HelpAttachment" (
    "id" TEXT NOT NULL,
    "uploaderId" TEXT NOT NULL,
    "messageId" TEXT,
    "contentType" TEXT NOT NULL,
    "bytes" BYTEA NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "HelpAttachment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "HelpAttachment_messageId_idx" ON "HelpAttachment"("messageId");

-- CreateIndex
CREATE INDEX "HelpAttachment_uploaderId_createdAt_idx" ON "HelpAttachment"("uploaderId", "createdAt");

-- AddForeignKey
ALTER TABLE "HelpAttachment" ADD CONSTRAINT "HelpAttachment_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "HelpMessage"("id") ON DELETE CASCADE ON UPDATE CASCADE;
