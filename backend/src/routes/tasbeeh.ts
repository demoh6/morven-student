import { Router, Request, Response } from "express";
import {
  applyMyTasbeehEvent,
  clientIdSchema,
  deleteMyTasbeehEntry,
  listMyTasbeehEntries,
  tasbeehEventSchema,
  upsertMyTasbeehEntry,
  upsertTasbeehEntrySchema,
} from "../services/tasbeeh.service";
import { UserDataError } from "../services/userDataError";
import { authenticate } from "../middleware/auth";

const router = Router();

function handleTasbeehError(err: unknown, res: Response): void {
  if (err instanceof UserDataError) {
    res.status(err.status).json({ error: err.message });
    return;
  }
  console.error("Tasbeeh error:", err);
  res.status(500).json({ error: "حدث خطأ في الخادم" });
}

function parseClientId(param: string, res: Response): string | null {
  const parsed = clientIdSchema.safeParse(param);
  if (!parsed.success) {
    res.status(400).json({ error: "معرف الذكر غير صالح" });
    return null;
  }
  return parsed.data;
}

// GET /api/tasbeeh/entries — the current user's user-created dhikr entries.
router.get("/api/tasbeeh/entries", authenticate, async (req, res) => {
  try {
    if (!req.user) {
      res.status(401).json({ error: "غير مصرح" });
      return;
    }
    const entries = await listMyTasbeehEntries(req.user.sub);
    res.json({ entries });
  } catch (err) {
    handleTasbeehError(err, res);
  }
});

// PUT /api/tasbeeh/entries/:clientId — create/update one entry. The client id
// is stable across offline retries, so repeated calls never create duplicates.
router.put(
  "/api/tasbeeh/entries/:clientId",
  authenticate,
  async (req: Request<{ clientId: string }>, res: Response) => {
    try {
      if (!req.user) {
        res.status(401).json({ error: "غير مصرح" });
        return;
      }
      const clientId = parseClientId(req.params.clientId, res);
      if (!clientId) return;

      const parsed = upsertTasbeehEntrySchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || "بيانات غير صالحة" });
        return;
      }

      const entry = await upsertMyTasbeehEntry(
        req.user.sub,
        clientId,
        parsed.data,
      );
      res.json({ entry });
    } catch (err) {
      handleTasbeehError(err, res);
    }
  },
);

// DELETE /api/tasbeeh/entries/:clientId
router.delete(
  "/api/tasbeeh/entries/:clientId",
  authenticate,
  async (req: Request<{ clientId: string }>, res: Response) => {
    try {
      if (!req.user) {
        res.status(401).json({ error: "غير مصرح" });
        return;
      }
      const clientId = parseClientId(req.params.clientId, res);
      if (!clientId) return;

      const result = await deleteMyTasbeehEntry(req.user.sub, clientId);
      res.json(result);
    } catch (err) {
      handleTasbeehError(err, res);
    }
  },
);

function eventHandler(type: "increment" | "reset") {
  return async (req: Request<{ clientId: string }>, res: Response) => {
    try {
      if (!req.user) {
        res.status(401).json({ error: "غير مصرح" });
        return;
      }
      const clientId = parseClientId(req.params.clientId, res);
      if (!clientId) return;

      const parsed = tasbeehEventSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || "بيانات غير صالحة" });
        return;
      }

      const entry = await applyMyTasbeehEvent(
        req.user.sub,
        clientId,
        parsed.data.eventId,
        type,
      );
      res.json({ entry });
    } catch (err) {
      handleTasbeehError(err, res);
    }
  };
}

// POST /api/tasbeeh/entries/:clientId/increment|reset — idempotent by eventId.
router.post(
  "/api/tasbeeh/entries/:clientId/increment",
  authenticate,
  eventHandler("increment"),
);
router.post(
  "/api/tasbeeh/entries/:clientId/reset",
  authenticate,
  eventHandler("reset"),
);

export default router;
