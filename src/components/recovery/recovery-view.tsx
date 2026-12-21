import { memo, useCallback, useEffect, useState } from "react";
import { Button } from "@tw-material/react";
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
  }: {
    session: StuckSession;
    onRetry: (id: string) => void;
    onAbandon: (id: string) => void;
  }) => {
    const [confirmingAbandon, setConfirmingAbandon] = useState(false);
    const retryDisabled =
      session.status === "pending" &&
      !!session.nextRetryAt &&
      new Date(session.nextRetryAt).getTime() > Date.now();
    const nextRetry = timeUntil(session.nextRetryAt);

    return (
      <div className="flex flex-col gap-2 p-4 rounded-xl bg-surface-container">
        {/* Header */}
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-lg">📄</span>
            <div className="min-w-0">
              <p className="font-medium truncate">{session.fileName}</p>
              <p className="text-xs text-on-surface-variant">
                {formatBytes(session.fileSize)} · {session.stagedParts}/
                {session.totalParts} parts staged
                {session.encrypted && " · 🔒 encrypted"}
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
            ⚠ {session.lastError.length > 80 ? `${session.lastError.slice(0, 80)}...` : session.lastError}
          </p>
        )}

        {/* Info line */}
        <div className="flex items-center gap-3 text-xs text-on-surface-variant">
          <span>Started {timeAgo(session.createdAt)}</span>
          {nextRetry && session.status !== "failed" && (
            <span>Next retry: {nextRetry}</span>
          )}
          {session.status === "failed" && (
            <span className="text-error">Automatic retries exhausted</span>
          )}
          {session.status === "stuck" && (
            <span>No error recorded (pre-async failure)</span>
          )}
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
              <span className="text-xs text-error">
                Delete staged data permanently?
              </span>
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
        await retryUpload(uploadId);
        toast.success("Retry queued");
        refresh();
      } catch (err) {
        toast.error(
          `Retry failed: ${err instanceof Error ? err.message : "unknown"}`,
        );
      }
    },
    [refresh],
  );

  const handleRetryAll = useCallback(async () => {
    if (!data) return;
    const eligible = data.sessions.filter((s) => s.status !== "pending");
    let ok = 0;
    for (const s of eligible) {
      try {
        await retryUpload(s.uploadId);
        ok++;
      } catch {
        /* continue */
      }
    }
    toast.success(`Retried ${ok}/${eligible.length} sessions`);
    refresh();
  }, [data, refresh]);

  const handleAbandon = useCallback(
    async (uploadId: string) => {
      try {
        const result = await abandonUpload(uploadId);
        toast.success(
          `Freed ${formatBytes(result.bytesFreed)} (${result.partsRemoved} parts)`,
        );
        refresh();
      } catch (err) {
        toast.error(
          `Abandon failed: ${err instanceof Error ? err.message : "unknown"}`,
        );
      }
    },
    [refresh],
  );

  const sessions = data?.sessions ?? [];

  return (
    <div className="container max-w-4xl mx-auto p-4 space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold">Upload Recovery</h1>
          {data && (
            <p className="text-sm text-on-surface-variant">
              {data.staging.totalSessions} stuck upload
              {data.staging.totalSessions !== 1 ? "s" : ""} ·{" "}
              {formatBytes(data.staging.totalBytes)} staged
            </p>
          )}
        </div>
        {sessions.length > 0 && (
          <Button variant="outlined" size="sm" onPress={handleRetryAll}>
            Retry All
          </Button>
        )}
      </div>

      {/* Error */}
      {error && (
        <div className="p-3 rounded-lg bg-error-container/30 text-error text-sm">
          {error}
        </div>
      )}

      {/* Loading */}
      {loading && !data && (
        <div className="text-center py-12 text-on-surface-variant">
          Loading...
        </div>
      )}

      {/* Empty */}
      {data && sessions.length === 0 && (
        <div className="text-center py-12">
          <span className="text-4xl">✅</span>
          <p className="text-on-surface-variant mt-2">
            No stuck uploads. All staged data has been materialised to Telegram.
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
