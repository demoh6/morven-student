-- Digital Tasbeeh: user-created dhikr entries and idempotent counter events.

-- CreateTable
CREATE TABLE "tasbeeh_dhikrs" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "client_id" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "target_count" INTEGER,
    "count" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "tasbeeh_dhikrs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tasbeeh_events" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "entry_id" TEXT NOT NULL,
    "event_id" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tasbeeh_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "tasbeeh_dhikrs_user_id_idx" ON "tasbeeh_dhikrs"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "tasbeeh_dhikrs_user_id_client_id_key" ON "tasbeeh_dhikrs"("user_id", "client_id");

-- CreateIndex
CREATE UNIQUE INDEX "tasbeeh_events_user_id_event_id_key" ON "tasbeeh_events"("user_id", "event_id");

-- CreateIndex
CREATE INDEX "tasbeeh_events_user_id_entry_id_idx" ON "tasbeeh_events"("user_id", "entry_id");

-- AddForeignKey
ALTER TABLE "tasbeeh_dhikrs" ADD CONSTRAINT "tasbeeh_dhikrs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tasbeeh_events" ADD CONSTRAINT "tasbeeh_events_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tasbeeh_events" ADD CONSTRAINT "tasbeeh_events_entry_id_fkey" FOREIGN KEY ("entry_id") REFERENCES "tasbeeh_dhikrs"("id") ON DELETE CASCADE ON UPDATE CASCADE;
