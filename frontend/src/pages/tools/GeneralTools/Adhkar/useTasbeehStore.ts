import { v4 as uuid } from 'uuid';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { useAuthStore } from '@/pages/auth/useAuthStore';
import { userFacingMessage } from '@/services/apiError';
import { listMutations } from '@/services/offlineQueue';
import {
  fetchTasbeehEntries,
  type ServerTasbeehEntry,
} from '@/services/userDataApi';
import {
  syncTasbeehDelete,
  syncTasbeehEntry,
  syncTasbeehIncrement,
  syncTasbeehReset,
  tasbeehEntryIsSynced,
} from '@/services/syncService';
import { scopedStorage } from '@/storage/scopedStorage';

/**
 * Digital Tasbeeh state. Entries are created and named by the user — no preset
 * phrases. The store is local-first and account-scoped; every mutation starts
 * in the durable offline queue before its optimistic API attempt, so a tap is
 * never lost and an event replay is never double-counted.
 */
export interface TasbeehEntry {
  /** Stable device-generated id used by the API and the offline queue. */
  clientId: string;
  text: string;
  targetCount: number | null;
  count: number;
  createdAt: number;
  updatedAt: number;
  /** Local change not yet acknowledged by the server (kept on hydration). */
  dirty?: boolean;
}

interface TasbeehStore {
  entries: TasbeehEntry[];
  selectedId: string | null;
  loading: boolean;
  error: string | null;
  load: () => Promise<void>;
  select: (clientId: string) => void;
  add: (text: string, targetCount: number | null) => void;
  update: (clientId: string, text: string, targetCount: number | null) => void;
  remove: (clientId: string) => void;
  increment: (clientId: string) => void;
  reset: (clientId: string) => void;
  mergeServer: (
    entries: ServerTasbeehEntry[],
    pendingClientIds?: Set<string>,
  ) => void;
}

function normalizeText(text: string): string {
  return text.trim().replace(/\s+/g, ' ').slice(0, 500);
}

function normalizeTarget(targetCount: number | null): number | null {
  if (targetCount === null || !Number.isFinite(targetCount)) return null;
  const value = Math.floor(targetCount);
  return value >= 1 && value <= 1_000_000 ? value : null;
}

function isLoggedIn(): boolean {
  return !!useAuthStore.getState().user;
}

/** Pending queue payloads are account-scoped; collect their client ids. */
async function pendingClientIds(): Promise<Set<string>> {
  const pending = await listMutations().catch(() => []);
  const ids = new Set<string>();
  for (const record of pending) {
    if (!record.type.startsWith('tasbeeh.')) continue;
    const clientId = (record.payload as { clientId?: string } | null)?.clientId;
    if (clientId) ids.add(clientId);
  }
  return ids;
}

export const useTasbeehStore = create<TasbeehStore>()(
  persist(
    (set, get) => {
      /** Clear dirty only when the queue has no work left for this entry. */
      const clearDirty = (clientId: string) => {
        void tasbeehEntryIsSynced(clientId)
          .then((synced) => {
            if (!synced) return;
            set((s) => ({
              entries: s.entries.map((e) =>
                e.clientId === clientId && e.dirty
                  ? { ...e, dirty: false }
                  : e,
              ),
            }));
          })
          .catch(() => {});
      };

      return {
        entries: [],
        selectedId: null,
        loading: false,
        error: null,

        /** Load the account's entries; offline/guest users keep local data. */
        load: async () => {
          if (!isLoggedIn()) {
            set({ loading: false });
            return;
          }
          set({ loading: true, error: null });
          try {
            const server = await fetchTasbeehEntries();
            const pending = await pendingClientIds();
            const serverMap = new Map(
              server.map((entry) => [entry.clientId, entry]),
            );
            const merged: TasbeehEntry[] = [];

            for (const remote of server) {
              merged.push({ ...remote, dirty: false });
            }
            for (const local of get().entries) {
              const remote = serverMap.get(local.clientId);
              const hasPending = !!local.dirty || pending.has(local.clientId);
              if (!remote) {
                // Locally created and not yet synced — never discard it.
                if (hasPending) merged.push(local);
                continue;
              }
              if (hasPending) {
                merged.push({
                  ...local,
                  createdAt: remote.createdAt,
                  updatedAt: Math.max(local.updatedAt, remote.updatedAt),
                  dirty: true,
                });
              } else {
                merged.push({ ...remote, dirty: false });
              }
            }

            merged.sort((a, b) => b.createdAt - a.createdAt);
            const selectedId = get().selectedId;
            set({
              entries: merged,
              selectedId:
                selectedId && merged.some((e) => e.clientId === selectedId)
                  ? selectedId
                  : merged[0]?.clientId ?? null,
              loading: false,
              error: null,
            });
          } catch (err) {
            set({
              loading: false,
              error: userFacingMessage(err, 'تعذر تحميل المسبحة'),
            });
          }
        },

        select: (clientId) => set({ selectedId: clientId }),

        add: (text, targetCount) => {
          const clean = normalizeText(text);
          if (!clean) return;
          const now = Date.now();
          const clientId = uuid();
          const entry: TasbeehEntry = {
            clientId,
            text: clean,
            targetCount: normalizeTarget(targetCount),
            count: 0,
            createdAt: now,
            updatedAt: now,
            dirty: true,
          };
          set((s) => ({
            entries: [entry, ...s.entries],
            selectedId: clientId,
            error: null,
          }));
          void syncTasbeehEntry(clientId, entry.text, entry.targetCount).then(
            () => clearDirty(clientId),
          );
        },

        update: (clientId, text, targetCount) => {
          const clean = normalizeText(text);
          if (!clean) return;
          const now = Date.now();
          let changed = false;
          set((s) => ({
            entries: s.entries.map((e) => {
              if (e.clientId !== clientId) return e;
              const nextTarget = normalizeTarget(targetCount);
              if (e.text === clean && e.targetCount === nextTarget) return e;
              changed = true;
              return {
                ...e,
                text: clean,
                targetCount: nextTarget,
                updatedAt: now,
                dirty: true,
              };
            }),
          }));
          if (!changed) return;
          const entry = get().entries.find((e) => e.clientId === clientId);
          if (!entry) return;
          void syncTasbeehEntry(clientId, entry.text, entry.targetCount).then(
            () => clearDirty(clientId),
          );
        },

        remove: (clientId) => {
          const remaining = get().entries.filter((e) => e.clientId !== clientId);
          set({
            entries: remaining,
            selectedId:
              get().selectedId === clientId
                ? remaining[0]?.clientId ?? null
                : get().selectedId,
            error: null,
          });
          void syncTasbeehDelete(clientId);
        },

        increment: (clientId) => {
          const entry = get().entries.find((e) => e.clientId === clientId);
          if (!entry) return;
          if (entry.targetCount !== null && entry.count >= entry.targetCount) {
            return;
          }
          const now = Date.now();
          const eventId = uuid();
          set((s) => ({
            entries: s.entries.map((e) =>
              e.clientId === clientId
                ? {
                    ...e,
                    count:
                      e.targetCount === null
                        ? e.count + 1
                        : Math.min(e.targetCount, e.count + 1),
                    updatedAt: now,
                    dirty: true,
                  }
                : e,
            ),
          }));
          void syncTasbeehIncrement(clientId, eventId).then(() =>
            clearDirty(clientId),
          );
        },

        reset: (clientId) => {
          const eventId = uuid();
          const now = Date.now();
          set((s) => ({
            entries: s.entries.map((e) =>
              e.clientId === clientId
                ? { ...e, count: 0, updatedAt: now, dirty: true }
                : e,
            ),
          }));
          void syncTasbeehReset(clientId, eventId).then(() =>
            clearDirty(clientId),
          );
        },

        mergeServer: (server, pending) => {
          const serverMap = new Map(
            server.map((entry) => [entry.clientId, entry]),
          );
          const merged: TasbeehEntry[] = [];
          for (const remote of server) {
            const local = get().entries.find(
              (e) => e.clientId === remote.clientId,
            );
            if (local && (local.dirty || pending?.has(remote.clientId))) {
              merged.push({ ...local, dirty: true });
            } else {
              merged.push({ ...remote, dirty: false });
            }
          }
          for (const local of get().entries) {
            if (serverMap.has(local.clientId)) continue;
            if (local.dirty || pending?.has(local.clientId)) merged.push(local);
          }
          merged.sort((a, b) => b.createdAt - a.createdAt);
          const selectedId = get().selectedId;
          set({
            entries: merged,
            selectedId:
              selectedId && merged.some((e) => e.clientId === selectedId)
                ? selectedId
                : merged[0]?.clientId ?? null,
          });
        },
      };
    },
    {
      name: 'morven-tasbeeh',
      storage: createJSONStorage(() => scopedStorage),
      partialize: (s) => ({ entries: s.entries, selectedId: s.selectedId }),
      merge: (persisted, current) => {
        const saved = persisted as
          | Partial<Pick<TasbeehStore, 'entries' | 'selectedId'>>
          | undefined;
        const entries = Array.isArray(saved?.entries) ? saved!.entries! : [];
        return {
          ...current,
          entries,
          selectedId:
            saved?.selectedId && entries.some((e) => e.clientId === saved.selectedId)
              ? saved.selectedId
              : entries[0]?.clientId ?? null,
          loading: false,
          error: null,
        };
      },
    },
  ),
);
