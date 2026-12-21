import { describe, expect, it } from "bun:test";
import { createDownloadQueue } from "./download-queue";

describe("createDownloadQueue", () => {
  it("starts downloads in order and reports the launch lifecycle", async () => {
    const started: string[] = [];
    const snapshots: Array<{ started: number; queued: number }> = [];
    const queue = createDownloadQueue(
      ["a", "b", "c"],
      (url) => started.push(url),
      0,
      (state) => snapshots.push({ started: state.started, queued: state.queued }),
    );

    expect(started).toEqual(["a"]);
    const result = await queue.done;
    expect(started).toEqual(["a", "b", "c"]);
    expect(result).toEqual({ total: 3, started: 3, queued: 0, active: 0, failed: 0, cancelled: 0 });
    expect(snapshots.some((state) => state.queued === 2)).toBe(true);
  });

  it("cancels items that have not been launched", async () => {
    const started: string[] = [];
    const queue = createDownloadQueue(["a", "b", "c"], (url) => started.push(url), 10_000);

    expect(started).toEqual(["a"]);
    queue.cancel();
    const result = await queue.done;
    expect(started).toEqual(["a"]);
    expect(result).toEqual({ total: 3, started: 1, queued: 0, active: 0, failed: 0, cancelled: 2 });
  });
});
