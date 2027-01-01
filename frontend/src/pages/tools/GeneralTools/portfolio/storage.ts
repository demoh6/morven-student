import type { Department, DepartmentId, Entry, PortfolioData } from './sections';
import { departments, formSections } from './sections';

// Everything stays on the student's own device: no account, no server.
const DB_NAME = 'morven-portfolio';
const STORE = 'portfolios';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function loadPortfolio(id: DepartmentId): Promise<PortfolioData> {
  const db = await openDb();
  try {
    return await new Promise((resolve, reject) => {
      const req = db.transaction(STORE).objectStore(STORE).get(id);
      req.onsuccess = () => resolve(keepKnown(req.result, departments[id]));
      req.onerror = () => reject(req.error);
    });
  } finally {
    db.close();
  }
}

export async function savePortfolio(id: DepartmentId, data: PortfolioData): Promise<void> {
  const db = await openDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(data, id);
      tx.oncomplete = () => resolve();
      tx.onerror = tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

/** Moves answers from the older form (and the faculty site's backups) to the fields used now. */
function upgrade(section: string, from: Record<string, unknown>): Record<string, unknown> {
  if (section === 'case' && !from.title) return { ...from, title: from.sp };
  if (section === 'sdl' && !from.img) return { ...from, img: [from.map, from.card].flatMap((v) => (Array.isArray(v) ? v : [])) };
  return from;
}

/** Keeps only the department's own fields, each of the expected type. */
export function keepKnown(raw: unknown, department: Department): PortfolioData {
  const source = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const clean: PortfolioData = {};
  for (const s of formSections(department)) {
    const list = source[s.id];
    if (!Array.isArray(list)) continue;
    clean[s.id] = list.map((item) => {
      const entry: Entry = {};
      const from = upgrade(s.id, (item && typeof item === 'object' ? item : {}) as Record<string, unknown>);
      for (const f of s.fields) {
        const v = from[f.k];
        if (f.type === 'img') {
          if (Array.isArray(v)) entry[f.k] = v.filter((x): x is string => typeof x === 'string' && /^data:image\/(jpeg|png);base64,/.test(x));
        } else if (typeof v === 'string') entry[f.k] = v;
      }
      return entry;
    });
  }
  return clean;
}

/** Reads a backup file. Throws when it is not one. */
export function parseBackup(json: string, department: Department): PortfolioData {
  const clean = keepKnown(JSON.parse(json), department);
  if (!Object.keys(clean).length) throw new Error('not a backup');
  return clean;
}
