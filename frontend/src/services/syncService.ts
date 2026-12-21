/**
 * Fire-and-forget sync helpers. Every local mutation in the app should call
 * the corresponding sync function AFTER writing to localStorage/in-memory
 * store. If the user is offline or the API fails, the local data is preserved
 * and will be pushed on the next successful sync (or merged on boot via
 * hydrateFromServer).
 *
 * All functions are safe to call without await — errors are caught internally.
 */

import { useAuthStore } from '@/pages/auth/useAuthStore';
import * as api from '@/services/userDataApi';
import { writeScoped } from '@/storage/scope';
import {
  enqueueMutation,
  isAuthFailure,
  isConfirmedRejection,
  listMutations,
  registerMutationHandler,
  removeMutation,
} from '@/services/offlineQueue';

function isLoggedIn(): boolean {
  return !!useAuthStore.getState().user;
}

// ---------------------------------------------------------------------------
// Tasks
// ---------------------------------------------------------------------------

export interface SyncTaskData {
  title: string;
  description?: string | null;
  completed: boolean;
  priority: string;
  dueDate?: string | null;
  taskType?: string;
  dailyTime?: string | null;
}

/** Create a task on the server. Returns the server-assigned id. */
export async function syncCreateTask(
  localId: string,
  data: SyncTaskData,
): Promise<string | null> {
  if (!isLoggedIn()) return null;
  try {
    const serverTask = await api.createTask({
      title: data.title,
      description: data.description ?? null,
      completed: data.completed,
      priority: data.priority,
      dueDate: data.dueDate ?? null,
      taskType: data.taskType ?? 'normal',
      dailyTime: data.dailyTime ?? null,
      clientId: localId,
    });
    return serverTask.id;
  } catch {
    return null;
  }
}

export async function syncUpdateTask(
  id: string,
  data: Record<string, unknown>,
): Promise<void> {
  if (!isLoggedIn()) return;
  try {
    await api.updateTask(id, data);
  } catch { /* offline — local data preserved */ }
}

export async function syncDeleteTask(id: string): Promise<void> {
  if (!isLoggedIn()) return;
  try {
    await api.deleteTask(id);
  } catch { /* offline */ }
}

// ---------------------------------------------------------------------------
// Exams
// ---------------------------------------------------------------------------

export async function syncCreateExam(
  localId: string,
  data: { name: string; date: string; color: string },
): Promise<string | null> {
  if (!isLoggedIn()) return null;
  try {
    const serverExam = await api.createExam({ ...data, clientId: localId });
    return serverExam.id;
  } catch {
    return null;
  }
}

export async function syncUpdateExam(
  id: string,
  data: Record<string, unknown>,
): Promise<void> {
  if (!isLoggedIn()) return;
  try {
    await api.updateExam(id, data);
  } catch { /* offline */ }
}

export async function syncDeleteExam(id: string): Promise<void> {
  if (!isLoggedIn()) return;
  try {
    await api.deleteExam(id);
  } catch { /* offline */ }
}

// ---------------------------------------------------------------------------
// Flashcards
// ---------------------------------------------------------------------------

export async function syncCreateFlashcard(
  localId: string,
  data: { front: string; back: string; deck: string; type?: string; difficulty?: string },
): Promise<string | null> {
  if (!isLoggedIn()) return null;
  try {
    const serverFC = await api.createFlashcard({
      front: data.front,
      back: data.back,
      deck: data.deck,
      type: data.type ?? 'general',
      difficulty: data.difficulty ?? 'medium',
      clientId: localId,
    });
    return serverFC.id;
  } catch {
    return null;
  }
}

export async function syncUpdateFlashcard(
  id: string,
  data: Record<string, unknown>,
): Promise<void> {
  if (!isLoggedIn()) return;
  try {
    await api.updateFlashcard(id, data);
  } catch { /* offline */ }
}

export async function syncDeleteFlashcard(id: string): Promise<void> {
  if (!isLoggedIn()) return;
  try {
    await api.deleteFlashcard(id);
  } catch { /* offline */ }
}

// ---------------------------------------------------------------------------
// Notes
// ---------------------------------------------------------------------------

export async function syncCreateNote(
  localId: string,
  data: { title: string; content: string; pinned?: boolean; type?: string; category?: string | null },
): Promise<string | null> {
  if (!isLoggedIn()) return null;
  try {
    const serverNote = await api.createNote({
      title: data.title,
      content: data.content,
      pinned: data.pinned ?? false,
      type: data.type ?? 'general',
      category: data.category ?? null,
      clientId: localId,
    });
    return serverNote.id;
  } catch {
    return null;
  }
}

export async function syncUpdateNote(
  id: string,
  data: Record<string, unknown>,
): Promise<void> {
  if (!isLoggedIn()) return;
  try {
    await api.updateNote(id, data);
  } catch { /* offline */ }
}

export async function syncDeleteNote(id: string): Promise<void> {
  if (!isLoggedIn()) return;
  try {
    await api.deleteNote(id);
  } catch { /* offline */ }
}

// ---------------------------------------------------------------------------
// Pomodoro
// ---------------------------------------------------------------------------

export async function syncPomodoroSession(
  focusedSeconds: number,
): Promise<void> {
  if (!isLoggedIn()) return;
  try {
    await api.recordPomodoroSession(focusedSeconds);
  } catch { /* offline */ }
}

let pomodoroSettingsTimer: ReturnType<typeof setTimeout> | null = null;

/** Debounced pomodoro settings sync — coalesces consecutive settings/theme
 *  changes into a single PATCH so cross-device setups converge. */
export function syncPomodoroSettings(settings: {
  focusDuration: number;
  breakDuration: number;
  longBreakDuration: number;
  sessionsUntilLongBreak: number;
  theme: string;
  timerMode: string;
}): void {
  if (!isLoggedIn()) return;
  if (pomodoroSettingsTimer) clearTimeout(pomodoroSettingsTimer);
  pomodoroSettingsTimer = setTimeout(() => {
    api.updatePreferences({
      pomodoroFocusMinutes: settings.focusDuration,
      pomodoroBreakMinutes: settings.breakDuration,
      pomodoroLongBreakMinutes: settings.longBreakDuration,
      pomodoroSessionsUntilLongBreak: settings.sessionsUntilLongBreak,
      pomodoroTheme: settings.theme,
      pomodoroTimerMode: settings.timerMode,
    }).catch(() => {});
  }, 500);
}

// ---------------------------------------------------------------------------
// Adhkar
// ---------------------------------------------------------------------------

let adhkarTimer: ReturnType<typeof setTimeout> | null = null;

/** Debounced adhkar sync — batches rapid increments into a single PUT. */
export function syncAdhkarProgress(
  day: string,
  counts: Record<string, number>,
): void {
  if (!isLoggedIn()) return;
  if (adhkarTimer) clearTimeout(adhkarTimer);
  adhkarTimer = setTimeout(() => {
    api.saveAdhkarProgress(day, counts).catch(() => {});
  }, 800);
}

// ---------------------------------------------------------------------------
// Digital Tasbeeh
//
// Entries keep a client-generated id for their whole lifetime, so an entry
// created offline can receive increments before it has ever reached the server.
// Every change is written to the durable account-scoped queue first; a direct
// attempt is made for immediacy and the queued copy is removed only after the
// server confirms. Counter operations carry a unique eventId, so a replay after
// an uncertain failure can never double-count.
// ---------------------------------------------------------------------------

const TASBEEH_SAVE = 'tasbeeh.entry.save';
const TASBEEH_DELETE = 'tasbeeh.entry.delete';
const TASBEEH_INCREMENT = 'tasbeeh.increment';
const TASBEEH_RESET = 'tasbeeh.reset';

interface TasbeehEntryPayload {
  clientId: string;
  text: string;
  targetCount: number | null;
}

interface TasbeehEventPayload {
  clientId: string;
  eventId: string;
}

registerMutationHandler(TASBEEH_SAVE, (p) => {
  const { clientId, ...body } = p as TasbeehEntryPayload;
  return api.saveTasbeehEntry({ clientId, ...body });
});
registerMutationHandler(TASBEEH_DELETE, (p) =>
  api.deleteTasbeehEntry((p as { clientId: string }).clientId),
);
registerMutationHandler(TASBEEH_INCREMENT, (p) => {
  const { clientId, eventId } = p as TasbeehEventPayload;
  return api.sendTasbeehEvent(clientId, eventId, 'increment');
});
registerMutationHandler(TASBEEH_RESET, (p) => {
  const { clientId, eventId } = p as TasbeehEventPayload;
  return api.sendTasbeehEvent(clientId, eventId, 'reset');
});

/** Drop a confirmed-invalid queued record; keep auth/network failures. */
function shouldKeepQueued(err: unknown): boolean {
  return !isConfirmedRejection(err) || isAuthFailure(err);
}

/** Remove queued work for an entry that no longer exists locally. */
async function dropQueuedEntryWork(clientId: string): Promise<void> {
  const pending = await listMutations().catch(() => []);
  for (const record of pending) {
    if (!record.type.startsWith('tasbeeh.')) continue;
    const payload = record.payload as { clientId?: string };
    if (payload?.clientId === clientId) {
      await removeMutation(record.id).catch(() => {});
    }
  }
}

/** Clear an entry's dirty flag once nothing for it is left in the queue. */
export async function tasbeehEntryIsSynced(clientId: string): Promise<boolean> {
  const pending = await listMutations().catch(() => []);
  return !pending.some((record) => {
    if (!record.type.startsWith('tasbeeh.')) return false;
    return (record.payload as { clientId?: string })?.clientId === clientId;
  });
}

export async function syncTasbeehEntry(
  clientId: string,
  text: string,
  targetCount: number | null,
): Promise<void> {
  if (!isLoggedIn()) return;
  const payload: TasbeehEntryPayload = { clientId, text, targetCount };
  const record = await enqueueMutation({
    type: TASBEEH_SAVE,
    payload,
    idempotencyKey: `tasbeeh:entry:${clientId}`,
    replace: true,
  }).catch(() => null);
  try {
    await api.saveTasbeehEntry(payload);
    // Only drop the queue record if a newer edit did not replace its payload.
    if (record) {
      const pending = await listMutations().catch(() => []);
      const current = pending.find((m) => m.id === record.id);
      if (current && JSON.stringify(current.payload) === JSON.stringify(payload)) {
        await removeMutation(record.id).catch(() => {});
      }
    }
  } catch (err) {
    if (!shouldKeepQueued(err) && record) {
      await removeMutation(record.id).catch(() => {});
    }
  }
}

export async function syncTasbeehDelete(clientId: string): Promise<void> {
  if (!isLoggedIn()) return;
  // A pending save would otherwise recreate the entry just deleted.
  await dropQueuedEntryWork(clientId);
  const record = await enqueueMutation({
    type: TASBEEH_DELETE,
    payload: { clientId },
    idempotencyKey: `tasbeeh:delete:${clientId}`,
  }).catch(() => null);
  try {
    await api.deleteTasbeehEntry(clientId);
    if (record) await removeMutation(record.id).catch(() => {});
  } catch (err) {
    if (!shouldKeepQueued(err) && record) {
      await removeMutation(record.id).catch(() => {});
    }
  }
}

async function syncTasbeehOperation(
  clientId: string,
  eventId: string,
  type: 'increment' | 'reset',
): Promise<void> {
  if (!isLoggedIn()) return;
  const mutationType = type === 'increment' ? TASBEEH_INCREMENT : TASBEEH_RESET;
  const payload: TasbeehEventPayload = { clientId, eventId };
  const record = await enqueueMutation({
    type: mutationType,
    payload,
    idempotencyKey: `tasbeeh:${type}:${eventId}`,
  }).catch(() => null);
  try {
    await api.sendTasbeehEvent(clientId, eventId, type);
    if (record) await removeMutation(record.id).catch(() => {});
  } catch (err) {
    if (!shouldKeepQueued(err) && record) {
      await removeMutation(record.id).catch(() => {});
    }
  }
}

export function syncTasbeehIncrement(clientId: string, eventId: string): Promise<void> {
  return syncTasbeehOperation(clientId, eventId, 'increment');
}

export function syncTasbeehReset(clientId: string, eventId: string): Promise<void> {
  return syncTasbeehOperation(clientId, eventId, 'reset');
}

// ---------------------------------------------------------------------------
// ID replacement + boot-time push-up
// ---------------------------------------------------------------------------

/** Replace a local record's id inside the account-scoped localStorage key. */
function replaceAccountRecordId(
  userId: string,
  scopeKey: string,
  oldId: string,
  newId: string,
): void {
  const key = `morven:acct:${userId}:${scopeKey}`;
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(key);
  } catch { /* ignore */ }
  if (!raw) return;
  try {
    const parsed = JSON.parse(raw);
    const wrapped = parsed && typeof parsed === 'object' && 'state' in parsed;
    const data = wrapped ? parsed.state : parsed;
    if (!Array.isArray(data)) return;
    const updated = data.map((r: { id: string }) =>
      r.id === oldId ? { ...r, id: newId } : r,
    );
    localStorage.setItem(key, JSON.stringify(wrapped ? { ...parsed, state: updated } : updated));
  } catch { /* ignore malformed data */ }
}

/** Current-account alias for replaceAccountRecordId (used by stores). */
export function replaceRecordId(
  scopeKey: string,
  oldId: string,
  newId: string,
): void {
  const userId = useAuthStore.getState().user?.id;
  if (!userId) return;
  replaceAccountRecordId(userId, scopeKey, oldId, newId);
}

/** Current account-scoped local record ids for a logical key. */
function localRecordIds(userId: string, scopeKey: string): Record<string, object> {
  const key = `morven:acct:${userId}:${scopeKey}`;
  const map: Record<string, object> = {};
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return map;
    const parsed = JSON.parse(raw);
    const data = parsed && typeof parsed === 'object' && 'state' in parsed ? parsed.state : parsed;
    if (!Array.isArray(data)) return map;
    for (const r of data as Array<Record<string, unknown>>) {
      const id = r.id as string;
      if (id) map[id] = r;
    }
  } catch { /* ignore */ }
  return map;
}

/**
 * Boot-time push-up: any local account record the server does not have yet
 * (created offline, or a create-sync that failed transiently) is created with
 * the local id as the idempotent `clientId`; the local id is then replaced by
 * the server id in localStorage. Idempotent — createWithClientId returns the
 * existing row for a repeated (userId, clientId).
 */
export async function pushLocalRecordsUp(): Promise<void> {
  const user = useAuthStore.getState().user;
  if (!user || !isLoggedIn()) return;
  const userId = user.id;

  const taskById = localRecordIds(userId, 'tasks');
  if (Object.keys(taskById).length > 0) {
    const server = await api.fetchTasks().catch(() => null);
    if (server) {
      const have = new Set(server.map((t) => t.id));
      for (const [id, rec] of Object.entries(taskById)) {
        if (have.has(id)) continue;
        const t = rec as TaskShape;
        const serverId = await api
          .createTask({ ...t, clientId: id })
          .then((r) => r.id)
          .catch(() => null);
        if (serverId && serverId !== id) replaceAccountRecordId(userId, 'tasks', id, serverId);
      }
    }
  }

  const examById = localRecordIds(userId, 'exams');
  if (Object.keys(examById).length > 0) {
    const server = await api.fetchExams().catch(() => null);
    if (server) {
      const have = new Set(server.map((e) => e.id));
      for (const [id, rec] of Object.entries(examById)) {
        if (have.has(id)) continue;
        const e = rec as ExamShape;
        const serverId = await api
          .createExam({ ...e, clientId: id })
          .then((r) => r.id)
          .catch(() => null);
        if (serverId && serverId !== id) replaceAccountRecordId(userId, 'exams', id, serverId);
      }
    }
  }

  const fcById = localRecordIds(userId, 'flashcards');
  if (Object.keys(fcById).length > 0) {
    const server = await api.fetchFlashcards().catch(() => null);
    if (server) {
      const have = new Set(server.map((f) => f.id));
      for (const [id, rec] of Object.entries(fcById)) {
        if (have.has(id)) continue;
        const f = rec as FlashcardShape;
        const serverId = await api
          .createFlashcard({
            front: f.front,
            back: f.back,
            deck: f.deck,
            type: f.type ?? 'general',
            difficulty: f.difficulty ?? 'medium',
            clientId: id,
          })
          .then((r) => r.id)
          .catch(() => null);
        if (serverId && serverId !== id) replaceAccountRecordId(userId, 'flashcards', id, serverId);
      }
    }
  }

  const noteById = localRecordIds(userId, 'notes');
  if (Object.keys(noteById).length > 0) {
    const server = await api.fetchNotes().catch(() => null);
    if (server) {
      const have = new Set(server.map((n) => n.id));
      for (const [id, rec] of Object.entries(noteById)) {
        if (have.has(id)) continue;
        const n = rec as NoteShape;
        const serverId = await api
          .createNote({ title: n.title, content: n.content, pinned: n.pinned ?? false, clientId: id })
          .then((r) => r.id)
          .catch(() => null);
        if (serverId && serverId !== id) replaceAccountRecordId(userId, 'notes', id, serverId);
      }
    }
  }

  const medNoteById = localRecordIds(userId, 'medical-notes');
  if (Object.keys(medNoteById).length > 0) {
    const server = await api.fetchNotes('medical').catch(() => null);
    if (server) {
      const have = new Set(server.map((n) => n.id));
      for (const [id, rec] of Object.entries(medNoteById)) {
        if (have.has(id)) continue;
        const n = rec as MedicalNoteShape;
        const serverId = await api
          .createNote({
            title: n.title,
            content: n.content,
            pinned: false,
            type: 'medical',
            category: n.category ?? 'Other',
            clientId: id,
          })
          .then((r) => r.id)
          .catch(() => null);
        if (serverId && serverId !== id) replaceAccountRecordId(userId, 'medical-notes', id, serverId);
      }
    }
  }
}

interface TaskShape {
  id: string;
  title: string;
  description?: string | null;
  completed: boolean;
  priority: string;
  dueDate?: string | null;
  taskType?: string;
  dailyTime?: string | null;
}
interface ExamShape { id: string; name: string; date: string; color: string }
interface FlashcardShape {
  id: string;
  front: string;
  back: string;
  deck: string;
  type?: string;
  difficulty?: string;
}
interface NoteShape { id: string; title: string; content: string; pinned?: boolean }
interface MedicalNoteShape { id: string; title: string; content: string; category?: string }
