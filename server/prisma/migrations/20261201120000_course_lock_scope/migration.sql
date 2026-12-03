-- CreateEnum
CREATE TYPE "LockScope" AS ENUM ('COURSE', 'MODULE');

-- AlterTable
ALTER TABLE "Course" ADD COLUMN     "lockScope" "LockScope" NOT NULL DEFAULT 'COURSE';
