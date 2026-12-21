import { Prisma } from "@prisma/client";
import { z } from "zod";
import prisma from "../lib/prisma";
import { UserDataError } from "./userDataError";

// ---------------------------------------------------------------------------
// Digital Tasbeeh — per-user, user-created dhikr entries.
//
// There is deliberately no bundled/preset dhikr data on the server: every
// entry's text comes from the authenticated user. All lookups are scoped by
// `userId` from the session token; a client-supplied id is only ever a stable
// `clientId` used for idempotency, never an ownership credential.
// ---------------------------------------------------------------------------

export const clientIdSchema = z
  .string()
  .min(1, "معرف الذكر مطلوب")
  .max(120, "معرف الذكر طويل جداً")
  .regex(/^[A-Za-z0-9_-]+$/, "معرف الذكر غير صالح");

export const eventIdSchema = z
  .string()
  .min(1, "معرف العملية مطلوب")
  .max(120, "معرف العملية طويل جداً")
  .regex(/^[A-Za-z0-9_-]+$/, "معرف العملية غير صالح");

export const upsertTasbeehEntrySchema = z.object({
  text: z
    .string()
    .trim()
    .min(1, "نص الذكر مطلوب")
    .max(500, "نص الذكر طويل جداً"),
  // null means an unlimited counter.
  targetCount: z
    .number()
    .int("الهدف يجب أن يكون رقماً صحيحاً")
    .min(1, "الهدف يجب أن يكون أكبر من صفر")
    .max(1_000_000, "الهدف كبير جداً")
    .nullable(),
  // Used only by guest→account migration to carry a previously counted value.
  // Normal client sync never sends it. A lower incoming value is never applied.
  count: z
    .number()
    .int("العدد غير صالح")
    .min(0, "العدد غير صالح")
    .max(1_000_000, "العدد كبير جداً")
    .optional(),
});

export const tasbeehEventSchema = z.object({
  eventId: eventIdSchema,
});

export type UpsertTasbeehEntryInput = z.infer<
  typeof upsertTasbeehEntrySchema
>;

type PrismaTasbeehDhikr = {
  id: string;
  clientId: string;
  text: string;
  targetCount: number | null;
  count: number;
  createdAt: Date;
  updatedAt: Date;
};

export type SerializedTasbeehEntry = {
  clientId: string;
  text: string;
  targetCount: number | null;
  count: number;
  createdAt: number;
  updatedAt: number;
};

/** Serialise a row into the frontend store shape. */
export function serializeTasbeehEntry(
  entry: PrismaTasbeehDhikr,
): SerializedTasbeehEntry {
  return {
    clientId: entry.clientId,
    text: entry.text,
    targetCount: entry.targetCount,
    count: entry.count,
    createdAt: entry.createdAt.getTime(),
    updatedAt: entry.updatedAt.getTime(),
  };
}

// ---------------------------------------------------------------------------
// Service functions
// ---------------------------------------------------------------------------

/** All Tasbeeh entries owned by the authenticated user. */
export async function listMyTasbeehEntries(
  userId: string,
): Promise<SerializedTasbeehEntry[]> {
  const entries = await prisma.tasbeehDhikr.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
  });
  return entries.map(serializeTasbeehEntry);
}

/**
 * Create or update one of the current user's entries, identified by its stable
 * client id. Ownership is always taken from the session, never from the body.
 */
export async function upsertMyTasbeehEntry(
  userId: string,
  clientId: string,
  input: UpsertTasbeehEntryInput,
): Promise<SerializedTasbeehEntry> {
  const existing = await prisma.tasbeehDhikr.findUnique({
    where: { userId_clientId: { userId, clientId } },
  });

  const base = { text: input.text, targetCount: input.targetCount };
  const updateData: Prisma.TasbeehDhikrUncheckedUpdateInput = { ...base };
  if (input.count !== undefined) {
    // Migration only: never reduce a count that already reached the server.
    updateData.count = Math.max(existing?.count ?? 0, input.count);
  }
  const createData: Prisma.TasbeehDhikrUncheckedCreateInput = {
    ...base,
    userId,
    clientId,
    count: input.count ?? 0,
  };

  const entry = await prisma.tasbeehDhikr.upsert({
    where: { userId_clientId: { userId, clientId } },
    update: updateData,
    create: createData,
  });
  return serializeTasbeehEntry(entry);
}

/** Delete one of the current user's entries (other users' rows are invisible). */
export async function deleteMyTasbeehEntry(
  userId: string,
  clientId: string,
): Promise<{ ok: true }> {
  await prisma.tasbeehDhikr.deleteMany({ where: { userId, clientId } });
  return { ok: true };
}

/** Apply one idempotent counter event (`increment` or `reset`). */
export async function applyMyTasbeehEvent(
  userId: string,
  clientId: string,
  eventId: string,
  type: "increment" | "reset",
): Promise<SerializedTasbeehEntry> {
  const apply = () =>
    prisma.$transaction(async (tx) => {
      const entry = await tx.tasbeehDhikr.findFirst({
        where: { userId, clientId },
      });
      if (!entry) {
        throw new UserDataError("لم يتم العثور على الذكر", 404);
      }

      const duplicate = await tx.tasbeehEvent.findUnique({
        where: { userId_eventId: { userId, eventId } },
      });
      if (duplicate) {
        // Same tap replayed after a reconnect — return the current value.
        return serializeTasbeehEntry(entry);
      }

      await tx.tasbeehEvent.create({
        data: { userId, eventId, entryId: entry.id, type },
      });

      const count =
        type === "increment"
          ? entry.targetCount === null
            ? entry.count + 1
            : Math.min(entry.targetCount, entry.count + 1)
          : 0;
      if (count === entry.count) {
        return serializeTasbeehEntry(entry);
      }
      const updated = await tx.tasbeehDhikr.update({
        where: { id: entry.id },
        data: { count },
      });
      return serializeTasbeehEntry(updated);
    });

  try {
    return await apply();
  } catch (err) {
    // Concurrent replay of the same event: converge on the winner instead of
    // crediting the tap twice (same pattern as Pomodoro session idempotency).
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === "P2002"
    ) {
      const entry = await prisma.tasbeehDhikr.findFirst({
        where: { userId, clientId },
      });
      if (entry) return serializeTasbeehEntry(entry);
    }
    throw err;
  }
}
