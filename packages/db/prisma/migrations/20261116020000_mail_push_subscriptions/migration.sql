CREATE TABLE "mailPushSubscription" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "endpoint" TEXT NOT NULL,
    "p256dh" TEXT NOT NULL,
    "auth" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "userAgent" TEXT,
    "failures" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "mailPushSubscription_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "mailPushSubscription_endpoint_key" ON "mailPushSubscription"("endpoint");

CREATE INDEX "mailPushSubscription_userId_idx" ON "mailPushSubscription"("userId");

ALTER TABLE "mailPushSubscription" ADD CONSTRAINT "mailPushSubscription_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;
