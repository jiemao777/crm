-- AlterTable
ALTER TABLE "user" ADD COLUMN     "disabledAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "accessPolicy" (
    "id" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "version" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "accessPolicy_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "accessRole" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "grants" JSONB NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "accessRole_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "accessMember" (
    "userId" TEXT NOT NULL,
    "roleIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "teamIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "version" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "accessMember_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "accessTeam" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "accessTeam_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "accessRecordShare" (
    "id" TEXT NOT NULL,
    "resource" TEXT NOT NULL,
    "recordId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "accessRecordShare_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "accessMailboxGrant" (
    "id" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "recipientId" TEXT NOT NULL,
    "canRead" BOOLEAN NOT NULL DEFAULT false,
    "canSend" BOOLEAN NOT NULL DEFAULT false,
    "canDownload" BOOLEAN NOT NULL DEFAULT false,
    "version" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "accessMailboxGrant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "accessInvitation" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "roleIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "teamIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "acceptedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "accessInvitation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "accessAudit" (
    "id" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "targetId" TEXT NOT NULL,
    "before" JSONB,
    "after" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "accessAudit_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "accessRole_name_key" ON "accessRole"("name");

-- CreateIndex
CREATE UNIQUE INDEX "accessTeam_name_key" ON "accessTeam"("name");

-- CreateIndex
CREATE INDEX "accessRecordShare_userId_resource_idx" ON "accessRecordShare"("userId", "resource");

-- CreateIndex
CREATE UNIQUE INDEX "accessRecordShare_resource_recordId_userId_key" ON "accessRecordShare"("resource", "recordId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "accessMailboxGrant_ownerId_recipientId_key" ON "accessMailboxGrant"("ownerId", "recipientId");

-- CreateIndex
CREATE UNIQUE INDEX "accessInvitation_email_key" ON "accessInvitation"("email");

-- CreateIndex
CREATE INDEX "accessAudit_createdAt_idx" ON "accessAudit"("createdAt");
