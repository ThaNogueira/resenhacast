import type { Message } from './community';

// One instance per workspace. Only the active chat subscribes to incoming rows.
export function createTimeline(onTrim: () => void) {
  let rows: Message[] = [];
  const listeners = new Set<() => void>();
  const pending = new Map<number, Message>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let limit = 120;
  let batchUntil = 0;
  let burst = false;
  let sampleStart = 0;
  let sampleSize = 0;

  function batchDelay() {
    if (performance.now() >= batchUntil) return 16;
    if (burst && typeof document !== 'undefined') {
      const root = document.documentElement;
      if (document.hidden || root.hasAttribute('data-window-occluded')) return 240;
      if (root.hasAttribute('data-game-background')) return 180;
    }
    return 85;
  }

  function publish(next: Message[]) {
    rows = next;
    for (const listener of listeners) listener();
  }

  function cancel() {
    clearTimeout(timer);
    timer = undefined;
    pending.clear();
  }

  function merge() {
    if (!pending.size) return rows;
    // A stream of small packets is still a flood. Keep the same short
    // render window across uneven packets until the chat goes quiet.
    const now = performance.now();
    if (now - sampleStart >= 280) {
      sampleStart = now;
      sampleSize = 0;
    }
    sampleSize += pending.size;
    burst = sampleSize >= 10 || (burst && now < batchUntil);
    if (sampleSize >= 10 || pending.size >= 4) batchUntil = now + 400;

    // Normal delivery is strictly increasing. History overlap, replays
    // and out-of-order packets still need the full merge by id.
    const incoming = Array.from(pending.values());
    let next: Message[];
    if (incoming.every((row, i) => row.id > (i ? incoming[i - 1].id : rows.at(-1)?.id ?? -1))) {
      next = rows.concat(incoming);
    } else {
      const byId = new Map(rows.map(m => [m.id, m]));
      for (const [id, row] of pending) byId.set(id, row);
      next = Array.from(byId.values()).sort((a, b) => a.id - b.id);
    }
    cancel();
    if (next.length <= limit + 15) return next;
    onTrim();
    return next.slice(-limit);
  }

  function flush() {
    if (pending.size) publish(merge());
  }

  return {
    get: () => rows,
    isBurst: () => burst,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    push(message: Message, messageLimit: number, immediate = false) {
      limit = messageLimit;
      pending.set(message.id, message);
      if (immediate || pending.size >= 512) flush();
      else timer ??= setTimeout(flush, batchDelay());
    },
    // A reaction, edit, deletion or history response must observe earlier events.
    set(update: Message[] | ((previous: Message[]) => Message[])) {
      if (typeof update === 'function') publish(update(merge()));
      else {
        cancel();
        batchUntil = sampleStart = sampleSize = 0;
        burst = false;
        publish(update);
      }
    },
    cancel,
  };
}

export type ChatTimeline = ReturnType<typeof createTimeline>;
