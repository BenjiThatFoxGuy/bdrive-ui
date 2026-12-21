import { type QueueTaskState, runBounded } from "./run-bounded";

export type DownloadQueueSnapshot = {
  total: number;
  started: number;
  queued: number;
  active: number;
  failed: number;
  cancelled: number;
};

export type DownloadQueueHandle = {
  cancel: () => void;
  done: Promise<DownloadQueueSnapshot>;
};

function wait(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new DOMException("Aborted", "AbortError"));
      return;
    }
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException("Aborted", "AbortError"));
    };
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

/** Launches browser download requests in order; cancellation stops queued URLs. */
export function createDownloadQueue(
  urls: string[],
  start: (url: string) => void,
  delayMs = 300,
  onChange?: (snapshot: DownloadQueueSnapshot) => void,
): DownloadQueueHandle {
  const controller = new AbortController();
  const counts: DownloadQueueSnapshot = {
    total: urls.length,
    started: 0,
    queued: 0,
    active: 0,
    failed: 0,
    cancelled: 0,
  };

  const notify = () => onChange?.({ ...counts });
  const update = (_url: string, state: QueueTaskState, previous?: QueueTaskState) => {
    if (previous === "queued") counts.queued--;
    if (previous === "running") counts.active--;
    if (state === "queued") counts.queued++;
    if (state === "running") counts.active++;
    if (state === "failed") counts.failed++;
    if (state === "cancelled" && previous === "queued") counts.cancelled++;
    notify();
  };

  const done = runBounded(
    urls,
    1,
    async (url, signal) => {
      start(url);
      counts.started++;
      notify();
      if (counts.started < urls.length) {
        try {
          await wait(delayMs, signal);
        } catch (error) {
          if (signal.aborted) return;
          throw error;
        }
      }
    },
    controller.signal,
    update,
  ).then(() => ({ ...counts }));

  return {
    cancel: () => controller.abort(),
    done,
  };
}
