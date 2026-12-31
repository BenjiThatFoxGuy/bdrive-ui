import { memo, useCallback, useEffect, useState } from "react";
import { Button } from "@tw-material/react";
import { CatalogueRepair } from "./catalogue-repair";
import clsx from "clsx";
import toast from "react-hot-toast";

import {
  type StuckSession,
  type StuckUploadsResponse,
  abandonUpload,
  downloadStagedUrl,
  fetchStuckUploads,
  retryUpload,
} from "@/utils/recovery-api";

function formatBytes(bytes: number): string {
  if (bytes === 0) return "0 B";
  const k = 1024;
  const sizes = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${(bytes / k ** i).toFixed(1)} ${sizes[i]}`;
}

function timeAgo(iso: string): string {
  const ms = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(ms / 60000);
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

function timeUntil(iso: string | null): string | null {
  if (!iso) return null;
  const ms = new Date(iso).getTime() - Date.now();
  if (ms <= 0) return "now";
  const mins = Math.ceil(ms / 60000);
  if (mins < 60) return `in ${mins}m`;
  const hours = Math.ceil(mins / 60);
  return `in ${hours}h`;
}

const statusColors: Record<string, string> = {
  pending: "bg-blue-500/20 text-blue-400",
  retrying: "bg-amber-500/20 text-amber-400",
  failed: "bg-red-500/20 text-red-400",
  stuck: "bg-zinc-500/20 text-zinc-400",
  abandoned: "bg-zinc-500/20 text-zinc-400",
};

const SessionRow = memo(
  ({
    session,
    onRetry,
    onAbandon,
    selected,
    onSelect,
  }: {
    session: StuckSession;
    selected: boolean;
    onSelect: (id: string, selected: boolean) => void;
    onRetry: (id: string) => void;
    onAbandon: (id: string) => void;
  }) => {
    const [confirmingAbandon, setConfirmingAbandon] = useState(false);
    const retryDisabled =
      session.status === "pending" &&
      !!session.nextAttemptAt &&
      new Date(session.nextAttemptAt).getTime() > Date.now();
    const nextRetry = timeUntil(session.nextAttemptAt ?? null);

    return (
      <div className="flex flex-col gap-2 p-4 rounded-xl bg-surface-container">
        {/* Header */}
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <input
              type="checkbox"
              aria-label={`Select upload ${session.uploadId}`}
              checked={selected}
              onChange={(event) => onSelect(session.uploadId, event.target.checked)}
              className="h-4 w-4 accent-primary shrink-0"
            />
            <span className="text-lg">📄</span>
            <div className="min-w-0">
              <p className="font-medium truncate">{session.uploadId}</p>
              <p className="text-xs text-on-surface-variant">
                {formatBytes(session.totalSize)} · {session.partsCount} staged parts
              </p>
            </div>
          </div>
          <span
            className={clsx(
              "text-xs font-medium px-2 py-0.5 rounded-full shrink-0",
              statusColors[session.status] ?? statusColors.stuck,
            )}
          >
            {session.status}
            {session.attempts > 0 && ` (attempt ${session.attempts})`}
          </span>
        </div>

        {/* Error */}
        {session.lastError && (
          <p className="text-sm text-error" title={session.lastError}>
            ⚠{" "}
            {session.lastError.length > 80
              ? `${session.lastError.slice(0, 80)}...`
              : session.lastError}
          </p>
        )}

        {/* Info line */}
        <div className="flex items-center gap-3 text-xs text-on-surface-variant">
          <span>Started {timeAgo(session.createdAt)}</span>
          {nextRetry && session.status !== "failed" && <span>Next retry: {nextRetry}</span>}
          {session.status === "failed" && (
            <span className="text-error">Automatic retries exhausted</span>
          )}
          {session.status === "stuck" && <span>No error recorded (pre-async failure)</span>}
        </div>

        {/* Actions */}
        <div className="flex items-center gap-2 pt-1">
          <Button
            as="a"
            href={downloadStagedUrl(session.uploadId)}
            variant="outlined"
            size="sm"
            className="text-xs"
          >
            Download
          </Button>
          <Button
            variant="outlined"
            size="sm"
            className="text-xs"
            isDisabled={retryDisabled}
            onPress={() => onRetry(session.uploadId)}
          >
            Retry Now
          </Button>
          {confirmingAbandon ? (
            <div className="flex items-center gap-2 ml-auto">
              <span className="text-xs text-error">Delete staged data permanently?</span>
              <Button
                variant="text"
                size="sm"
                className="text-xs"
                onPress={() => setConfirmingAbandon(false)}
              >
                Cancel
              </Button>
              <Button
                variant="filled"
                size="sm"
                className="text-xs bg-error text-on-error"
                onPress={() => {
                  setConfirmingAbandon(false);
                  onAbandon(session.uploadId);
                }}
              >
                Abandon
              </Button>
            </div>
          ) : (
            <Button
              variant="text"
              size="sm"
              className="text-xs text-error ml-auto"
              onPress={() => setConfirmingAbandon(true)}
            >
              Abandon
            </Button>
          )}
        </div>
      </div>
    );
  },
);

SessionRow.displayName = "SessionRow";

export const RecoveryView = memo(() => {
  const [data, setData] = useState<StuckUploadsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkAction, setBulkAction] = useState<"retry" | "abandon" | null>(null);

  const refresh = useCallback(async () => {
    try {
      const result = await fetchStuckUploads();
      setData(result);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
    const interval = setInterval(refresh, 5000);
    return () => clearInterval(interval);
  }, [refresh]);

  const handleRetry = useCallback(
    async (uploadId: string) => {
      try {
        const { status } = await retryUpload(uploadId);
        toast.success(
          status === "completed"
            ? "Recovered into your drive. Check the size of any partial file."
            : "Still sending to Telegram; it will finish on its own",
        );
        refresh();
      } catch (error) {
        const reason = error instanceof Error ? error.message.trim() : "";
        toast.error(
          `Retry failed${reason ? `: ${reason}` : ""}. Staged data was not deleted.`,
        );
      }
    },
    [refresh],
  );

  const handleRetrySelected = useCallback(async () => {
    const ids = [...selectedIds];
    if (ids.length === 0) return;
    setBulkAction("retry");
    let succeeded = 0;
    let failed = 0;
    for (const id of ids) {
      try {
        await retryUpload(id);
        succeeded++;
      } catch {
        failed++;
      }
    }
    setBulkAction(null);
    setSelectedIds(new Set());
    const message = `Retried ${succeeded}/${ids.length}${failed ? ` · ${failed} failed` : ""}`;
    if (failed > 0) toast.error(message);
    else toast.success(message);
    refresh();
  }, [selectedIds, refresh]);

  const handleDownloadSelected = useCallback(() => {
    const ids = [...selectedIds];
    if (ids.length === 0) return;
    // Start every download synchronously within the user gesture. Browsers may
    // ask once to allow multiple downloads; each response remains an attachment.
    for (const id of ids) {
      const link = document.createElement("a");
      link.href = downloadStagedUrl(id);
      link.download = "";
      link.style.display = "none";
      document.body.appendChild(link);
      link.click();
      link.remove();
    }
    setSelectedIds(new Set());
  }, [selectedIds]);

  const handleAbandonSelected = useCallback(async () => {
    const ids = [...selectedIds];
    if (ids.length === 0) return;
    if (
      !window.confirm(
        `Abandon ${ids.length} selected uploads? This permanently deletes their staged data.`,
      )
    )
      return;
    setBulkAction("abandon");
    let succeeded = 0;
    let failed = 0;
    let bytesFreed = 0;
    for (const id of ids) {
      try {
        const result = await abandonUpload(id);
        bytesFreed += result.bytesFreed;
        succeeded++;
      } catch {
        failed++;
      }
    }
    setBulkAction(null);
    setSelectedIds(new Set());
    const message = `Abandoned ${succeeded}/${ids.length} · freed ${formatBytes(bytesFreed)}${failed ? ` · ${failed} failed` : ""}`;
    if (failed > 0) toast.error(message);
    else toast.success(message);
    refresh();
  }, [selectedIds, refresh]);

  const handleAbandon = useCallback(
    async (uploadId: string) => {
      try {
        const result = await abandonUpload(uploadId);
        toast.success(`Freed ${formatBytes(result.bytesFreed)} (${result.partsRemoved} parts)`);
        refresh();
      } catch (err) {
        toast.error(`Abandon failed: ${err instanceof Error ? err.message : "unknown"}`);
      }
    },
    [refresh],
  );

  const sessions = data?.sessions ?? [];
  const allSelected =
    sessions.length > 0 && sessions.every((session) => selectedIds.has(session.uploadId));

  const handleSelectAll = useCallback(
    (checked: boolean) => {
      setSelectedIds(checked ? new Set(sessions.map((session) => session.uploadId)) : new Set());
    },
    [sessions],
  );

  const handleSelect = useCallback((uploadId: string, checked: boolean) => {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (checked) next.add(uploadId);
      else next.delete(uploadId);
      return next;
    });
  }, []);

  return (
    <div className="container max-w-4xl mx-auto p-4 space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold">Upload Recovery</h1>
          {data && (
            <p className="text-sm text-on-surface-variant">
              {data.staging?.totalSessions ?? sessions.length} stuck upload
              {(data.staging?.totalSessions ?? sessions.length) !== 1 ? "s" : ""} ·{" "}
              {formatBytes(data.staging?.totalBytes ?? 0)} staged
            </p>
          )}
        </div>
        {sessions.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-2 text-sm mr-2">
              <input
                type="checkbox"
                aria-label="Select all uploads"
                checked={allSelected}
                onChange={(event) => handleSelectAll(event.target.checked)}
                className="h-4 w-4 accent-primary"
              />
              Select all
            </label>
            <span className="text-xs text-on-surface-variant mr-1">
              {selectedIds.size} selected
            </span>
            <Button
              variant="outlined"
              size="sm"
              isDisabled={selectedIds.size === 0 || bulkAction !== null}
              onPress={handleDownloadSelected}
            >
              Download selected
            </Button>
            <Button
              variant="outlined"
              size="sm"
              isDisabled={selectedIds.size === 0 || bulkAction !== null}
              onPress={handleRetrySelected}
            >
              {bulkAction === "retry" ? "Retrying..." : "Retry selected"}
            </Button>
            <Button
              variant="text"
              size="sm"
              className="text-error"
              isDisabled={selectedIds.size === 0 || bulkAction !== null}
              onPress={handleAbandonSelected}
            >
              {bulkAction === "abandon" ? "Abandoning..." : "Abandon selected"}
            </Button>
            {selectedIds.size > 0 && (
              <Button
                variant="text"
                size="sm"
                isDisabled={bulkAction !== null}
                onPress={() => setSelectedIds(new Set())}
              >
                Clear
              </Button>
            )}
          </div>
        )}
      </div>

      {/* Error */}
      {error && (
        <div className="p-3 rounded-lg bg-error-container/30 text-error text-sm">{error}</div>
      )}

      {/* Loading */}
      {loading && !data && (
        <div className="text-center py-12 text-on-surface-variant">Loading...</div>
      )}

      <CatalogueRepair />

      {/* Empty */}
      {data && sessions.length === 0 && (
        <div className="text-center py-12">
          <span className="text-4xl">✅</span>
          <p className="text-on-surface-variant mt-2">
            No stalled upload sessions to show.
          </p>
        </div>
      )}

      {/* Sessions */}
      {sessions.length > 0 && (
        <div className="flex flex-col gap-3">
          {sessions.map((session) => (
            <SessionRow
              key={session.uploadId}
              session={session}
              selected={selectedIds.has(session.uploadId)}
              onSelect={handleSelect}
              onRetry={handleRetry}
              onAbandon={handleAbandon}
            />
          ))}
        </div>
      )}
    </div>
  );
});

RecoveryView.displayName = "RecoveryView";
