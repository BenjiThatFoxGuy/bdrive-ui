export type QueueTaskState = "queued" | "running" | "succeeded" | "failed" | "cancelled";

export type QueueStateChange<T> = (
  item: T,
  state: QueueTaskState,
  previous: QueueTaskState | undefined,
) => void;

/** Runs bounded work in input order and cancels items that have not started. */
export async function runBounded<T, R>(
  items: T[],
  concurrency: number,
  run: (item: T, signal: AbortSignal) => Promise<R>,
  signal: AbortSignal = new AbortController().signal,
  onState?: QueueStateChange<T>,
): Promise<Array<PromiseSettledResult<R>>> {
  if (!Number.isInteger(concurrency) || concurrency < 1) {
    throw new RangeError("concurrency must be a positive integer");
  }

  const results = new Array<PromiseSettledResult<R>>(items.length);
  const states = new Array<QueueTaskState | undefined>(items.length);
  const setState = (index: number, state: QueueTaskState) => {
    const previous = states[index];
    states[index] = state;
    onState?.(items[index]!, state, previous);
  };

  for (let index = 0; index < items.length; index++) {
    setState(index, "queued");
  }

  let next = 0;
  const worker = async () => {
    while (!signal.aborted) {
      const index = next;
      if (index >= items.length) return;
      next++;
      setState(index, "running");
      try {
        const value = await run(items[index]!, signal);
        results[index] = { status: "fulfilled", value };
        setState(index, signal.aborted ? "cancelled" : "succeeded");
      } catch (reason) {
        results[index] = { status: "rejected", reason };
        setState(index, signal.aborted ? "cancelled" : "failed");
      }
    }
  };

  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, () => worker()));

  for (let index = next; index < items.length; index++) {
    results[index] = {
      status: "rejected",
      reason: new DOMException("Aborted", "AbortError"),
    };
    setState(index, "cancelled");
  }
  return results;
}
