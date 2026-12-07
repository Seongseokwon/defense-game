import { COMBOS, type ComboId, type Completion } from '../sim/combinations.ts';

type Discovery = { date: string; wave: number };
export type Meta = { version: 1; summonStones: number; discoveries: Partial<Record<ComboId, Discovery>> };
const DB = 'crystal-lane';
const STORE = 'meta';
const KEY = 'profile';

export const emptyMeta = (): Meta => ({ version: 1, summonStones: 0, discoveries: {} });

function parseMeta(raw: unknown): Meta {
  if (raw === undefined) return emptyMeta();
  if (typeof raw !== 'string') throw new Error('Invalid meta save');
  const meta = JSON.parse(raw) as Meta;
  if (meta.version !== 1 || !meta.discoveries || !Number.isSafeInteger(meta.summonStones)) {
    throw new Error('Unsupported meta save');
  }
  return meta;
}

function openMeta(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

// A single read/write transaction preserves discoveries from overlapping saves,
// including another tab recording the same combo before this write commits.
export async function saveDiscoveries(completed: readonly Completion[] = []): Promise<{ meta: Meta; awarded: ComboId[] }> {
  const db = await openMeta();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, completed.length ? 'readwrite' : 'readonly');
      const store = tx.objectStore(STORE);
      let result: Meta;
      const awarded: ComboId[] = [];
      const get = store.get(KEY);
      get.onsuccess = () => {
        try {
          result = parseMeta(get.result);
          for (const { id, wave } of completed) {
            if (result.discoveries[id] || !COMBOS.some((combo) => combo.id === id)) continue;
            result.discoveries[id] = { date: new Date().toISOString(), wave };
            result.summonStones += 100;
            awarded.push(id);
          }
          if (completed.length) store.put(JSON.stringify(result), KEY);
        } catch (error) {
          reject(error);
          tx.abort();
        }
      };
      tx.oncomplete = () => resolve({ meta: result, awarded });
      tx.onabort = () => reject(tx.error ?? new Error('Meta transaction aborted'));
    });
  } finally {
    db.close();
  }
}
