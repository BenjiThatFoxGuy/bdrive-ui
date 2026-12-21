import { describe, expect, it } from "bun:test";
import { runBounded } from "./run-bounded";

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

describe("runBounded", () => {
  it("limits active work and starts queued items as slots open", async () => {
    const gates = [deferred(), deferred(), deferred()];
    const started: number[] = [];
    let active = 0;
    let maxActive = 0;

    const result = runBounded([0, 1, 2], 2, async (item) => {
      started.push(item);
      active++;
      maxActive = Math.max(maxActive, active);
      await gates[item]!.promise;
      active--;
      return item;
    });

    expect(started).toEqual([0, 1]);
    gates[0]!.resolve();
    await Promise.resolve();
    await Promise.resolve();
    expect(started).toEqual([0, 1, 2]);
    gates[1]!.resolve();
    gates[2]!.resolve();
    const results = await result;
    expect(maxActive).toBe(2);
    expect(results.map((entry) => entry.status)).toEqual(["fulfilled", "fulfilled", "fulfilled"]);
  });

  it("cancels queued work without starting it", async () => {
    const controller = new AbortController();
    const started: number[] = [];
    const result = runBounded(
      [0, 1, 2],
      1,
      async (item, signal) => {
        started.push(item);
        if (item === 0) {
          await new Promise<void>((resolve) => {
            signal.addEventListener("abort", () => resolve(), { once: true });
          });
          throw new DOMException("Aborted", "AbortError");
        }
        return item;
      },
      controller.signal,
    );

    expect(started).toEqual([0]);
    controller.abort();
    const results = await result;
    expect(started).toEqual([0]);
    expect(results.map((entry) => entry.status)).toEqual(["rejected", "rejected", "rejected"]);
  });
});
