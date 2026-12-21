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
    const byId = new Map(rows.map(m => [m.id, m]));
    for (const [id, row] of pending) byId.set(id, row);
    burst = pending.size >= 10;
    if (pending.size >= 4) batchUntil = performance.now() + 400;
    cancel();
    const next = Array.from(byId.values()).sort((a, b) => a.id - b.id);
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
      else timer ??= setTimeout(flush, performance.now() < batchUntil ? 85 : 16);
    },
    // A reaction, edit, deletion or history response must observe earlier events.
    set(update: Message[] | ((previous: Message[]) => Message[])) {
      if (typeof update === 'function') publish(update(merge()));
      else {
        cancel();
        batchUntil = 0;
        burst = false;
        publish(update);
      }
    },
    cancel,
  };
}

export type ChatTimeline = ReturnType<typeof createTimeline>;
