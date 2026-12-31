/**
 * Resolves only grid-mode thumbnails. Cold probes use a small cancellable worker
 * queue so a folder cannot flood Telegram-backed reads with one request per file.
 */

import { type QueueTaskState, runBounded } from "@/utils/run-bounded";
import { hasEnclosedTransparency } from "@/utils/transparent-interior";
import type { FileData } from "@tw-material/file-browser";
import { useEffect, useState, useMemo } from "react";
import toast from "react-hot-toast";

const MAX_RETRIES = 2;
const BASE_DELAY_MS = 2_000;
const MAX_CONCURRENT_PROBES = 4;

type ThumbnailProbe = { url: string; whiteBackground: boolean };

// Successful results are shared between file browser mounts for this session.
const resolved = new Map<string, ThumbnailProbe>();

// URLs that exhausted all retries. Prevents re-queuing the same broken URL on
// every effect cycle. Cleared when navigating away from grid view (effect
// cleanup) so a later visit can retry.
const failed = new Set<string>();

// One global progress toast covers queued and active thumbnail probes.
const TOAST_ID = "thumbnail-loading";
let queuedCount = 0;
let runningCount = 0;

function updateLoadingToast() {
  const pending = queuedCount + runningCount;
  if (pending > 0) {
    toast.loading(`Loading thumbnails: ${runningCount} active, ${queuedCount} queued`, {
      id: TOAST_ID,
      duration: Number.POSITIVE_INFINITY,
    });
  } else {
    toast.dismiss(TOAST_ID);
  }
}

function updateQueueCounts(state: QueueTaskState, previous?: QueueTaskState) {
  if (previous === "queued") queuedCount = Math.max(0, queuedCount - 1);
  if (previous === "running") runningCount = Math.max(0, runningCount - 1);
  if (state === "queued") queuedCount++;
  if (state === "running") runningCount++;
  updateLoadingToast();
}

function abortError() {
  return new DOMException("Aborted", "AbortError");
}

function wait(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(abortError());
      return;
    }
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(abortError());
    };
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

function probeImage(url: string, signal: AbortSignal): Promise<ThumbnailProbe> {
  return new Promise<ThumbnailProbe>((resolve, reject) => {
    const load = (cors: boolean) => {
      if (signal.aborted) {
        reject(abortError());
        return;
      }
      const img = new Image();
      if (cors) img.crossOrigin = "anonymous";
      const onAbort = () => {
        img.onload = null;
        img.onerror = null;
        img.removeAttribute("src");
        reject(abortError());
      };
      const cleanup = () => signal.removeEventListener("abort", onAbort);
      signal.addEventListener("abort", onAbort, { once: true });
      img.onload = () => {
        cleanup();
        let whiteBackground = false;
        try {
          const width = img.naturalWidth;
          const height = img.naturalHeight;
          if (width > 0 && height > 0) {
            const scale = Math.min(1, 128 / Math.max(width, height));
            const sampleWidth = Math.max(1, Math.round(width * scale));
            const sampleHeight = Math.max(1, Math.round(height * scale));
            const canvas = document.createElement("canvas");
            canvas.width = sampleWidth;
            canvas.height = sampleHeight;
            const context = canvas.getContext("2d", { willReadFrequently: true });
            if (context) {
              context.drawImage(img, 0, 0, sampleWidth, sampleHeight);
              whiteBackground = hasEnclosedTransparency(
                context.getImageData(0, 0, sampleWidth, sampleHeight).data,
                sampleWidth,
                sampleHeight,
              );
            }
          }
        } catch {
          // If the resizer disallows pixel reads, keep the image visible on the
          // regular surface background rather than breaking thumbnail loading.
        }
        resolve({ url, whiteBackground });
      };
      img.onerror = () => {
        cleanup();
        if (cors && !signal.aborted) {
          // A CORS-less resizer can still serve an ordinary <img>.
          load(false);
        } else {
          reject(new Error("thumbnail unavailable"));
        }
      };
      img.src = url;
    };
    load(true);
  });
}

async function fetchWithRetry(url: string, signal: AbortSignal): Promise<ThumbnailProbe> {
  let lastError: unknown = new Error("thumbnail unavailable");
  for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
    try {
      return await probeImage(url, signal);
    } catch (error) {
      if (signal.aborted || (error instanceof DOMException && error.name === "AbortError")) {
        throw abortError();
      }
      lastError = error;
      if (attempt < MAX_RETRIES - 1) {
        await wait(BASE_DELAY_MS * 2 ** attempt, signal);
      }
    }
  }
  // Mark as failed so the effect doesn't re-queue this URL on the next cycle.
  failed.add(url);
  throw lastError;
}

/**
 * Takes the files array from the query and blanks unresolved URLs. Probes only
 * run while grid view is active, with bounded concurrency and cancellation.
 */
export function useResolvedThumbnails<T extends (FileData | null)[]>(
  files: T,
  enabled?: boolean,
): T;
export function useResolvedThumbnails<T extends (FileData | null)[]>(
  files: T | undefined,
  enabled?: boolean,
): T | undefined;
export function useResolvedThumbnails<T extends (FileData | null)[]>(
  files: T | undefined,
  enabled = true,
): T | undefined {
  const [revision, setRevision] = useState(0);

  // Leaving grid view is what re-arms the thumbnails that failed.
  useEffect(() => {
    if (!enabled) failed.clear();
  }, [enabled]);

  useEffect(() => {
    if (!enabled || !files) return;
    const pending = Array.from(
      new Set(
        files
          .map((file) => file?.thumbnailUrl)
          .filter(
            (url): url is string => !!url && !resolved.has(url) && !failed.has(url),
          ),
      ),
    );
    if (pending.length === 0) return;

    let cancelled = false;
    const controller = new AbortController();
    void runBounded(
      pending,
      MAX_CONCURRENT_PROBES,
      async (url, signal) => {
        const result = await fetchWithRetry(url, signal);
        resolved.set(url, result);
        if (!cancelled) setRevision((revision) => revision + 1);
        return result;
      },
      controller.signal,
      (_url, state, previous) => updateQueueCounts(state, previous),
    ).then((results) => {
      const realFailures = results.filter(
        (result) =>
          result.status === "rejected" &&
          !(result.reason instanceof DOMException && result.reason.name === "AbortError"),
      ).length;
      if (!cancelled && realFailures > 0) {
        toast.error(
          `${realFailures} thumbnail${realFailures === 1 ? "" : "s"} failed to load. Re-enter grid view to retry.`,
        );
      }
    });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [files, enabled]);

  // A stable result: a new array on every render makes the file browser
  // rebuild its whole list.
  return useMemo(() => {
    if (!files) return files;
    return files.map((file) => {
      if (!file?.thumbnailUrl) return file;
      const probe = enabled ? resolved.get(file.thumbnailUrl) : undefined;
      if (probe) {
        return {
          ...file,
          thumbnailBackground: probe.whiteBackground ? "white" : "surface",
        } as T[number];
      }
      return {
        ...file,
        thumbnailUrl: "",
        thumbnailBackground: "surface",
      } as T[number];
    }) as T;
  }, [files, enabled, revision]);
}
