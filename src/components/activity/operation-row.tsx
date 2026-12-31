import { memo, useState } from "react";
import type { components } from "@/lib/api";
import clsx from "clsx";

type ActivityOperation = components["schemas"]["ActivityOperation"];

function formatBytes(bytes: number): string {
  if (bytes === 0) return "0 B";
  const k = 1024;
  const sizes = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${(bytes / k ** i).toFixed(1)} ${sizes[i]}`;
}

function formatDuration(startedAt: string): string {
  const elapsed = Date.now() - new Date(startedAt).getTime();
  const seconds = Math.floor(elapsed / 1000);
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${minutes}m${secs.toString().padStart(2, "0")}s`;
}

function progressPercent(op: ActivityOperation): number | null {
  if (!op.bytesTotal || op.bytesTotal === 0) return null;
  return Math.min(100, (op.bytesDone / op.bytesTotal) * 100);
}

const kindLabels: Record<string, string> = {
  "upload-part": "Upload",
  download: "Download",
  stream: "Stream",
  "zip-download": "Zip download",
  "upstream-thumbnail": "Thumbnail",
  ffmpeg: "FFmpeg",
};

const sourceIcons: Record<string, string> = {
  web: "🌐",
  rclone: "🔄",
  api: "⚡",
  "file-share": "🔗",
  unknown: "❓",
};

export const OperationRow = memo(({ op }: { op: ActivityOperation }) => {
  const [canceling, setCanceling] = useState(false);
  const [cancelError, setCancelError] = useState("");
  const pct = progressPercent(op);
  const isPreload = op.phase.startsWith("preload-");
  const hasError = !!op.error;
  const cancelPreload = async () => {
    setCanceling(true);
    setCancelError("");
    try {
      const response = await fetch(`/api/cache/preload/${encodeURIComponent(op.id)}/cancel`, { method: "POST" });
      if (!response.ok) throw new Error(`cancel failed (${response.status})`);
    } catch (error) {
      setCancelError(error instanceof Error ? error.message : "cancel failed");
      setCanceling(false);
    }
  };

  return (
    <div
      className={clsx(
        "flex flex-col gap-1 p-3 rounded-lg",
        hasError ? "bg-error-container/30" : "bg-surface-container",
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-sm" title={op.source}>
            {sourceIcons[op.source] ?? "❓"}
          </span>
          <span className="text-sm font-medium truncate">
            {op.fileName ?? op.fileId ?? op.uploadId ?? op.id.slice(0, 8)}
          </span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {isPreload && !hasError && (
            <button
              type="button"
              onClick={cancelPreload}
              disabled={canceling}
              className="text-xs text-error hover:underline disabled:opacity-50"
              aria-label={`Cancel preload ${op.fileName ?? "file"}`}
            >
              {canceling ? "Cancelling…" : "Cancel"}
            </button>
          )}
          <span className="text-xs text-on-surface-variant px-1.5 py-0.5 rounded-full bg-secondary-container">
            {kindLabels[op.kind] ?? op.kind}
          </span>
          <span className="text-xs text-on-surface-variant">
            {formatDuration(op.startedAt)}
          </span>
        </div>
      </div>

      {/* Progress bar */}
      {pct !== null && (
        <div className="flex items-center gap-2">
          <div className="flex-1 h-1.5 rounded-full bg-surface-container-highest overflow-hidden">
            <div
              className={clsx(
                "h-full rounded-full transition-all duration-300",
                hasError ? "bg-error" : "bg-primary",
              )}
              style={{ width: `${pct}%` }}
            />
          </div>
          <span className="text-xs text-on-surface-variant w-10 text-right">
            {pct.toFixed(0)}%
          </span>
        </div>
      )}

      {/* Detail line */}
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-on-surface-variant [overflow-wrap:anywhere]">
        <span>{op.phase}</span>
        {op.bytesTotal ? (
          <span>
            {formatBytes(op.bytesDone)} / {formatBytes(op.bytesTotal)}
          </span>
        ) : null}
        {op.telegram && (
          <span className="flex items-center gap-1">
            📡 {op.telegram.direction}
            {op.telegram.botUsername ? ` @${op.telegram.botUsername}` : ""}
          </span>
        )}
        {op.cache && (
          <span>
            💾 {op.cache.cache} {op.cache.action}
          </span>
        )}
      </div>

      {cancelError && <div className="text-xs text-error font-medium">{cancelError}</div>}

      {/* Error */}
      {hasError && (
        <div className="text-xs text-error font-medium">{op.error}</div>
      )}
    </div>
  );
});

OperationRow.displayName = "OperationRow";
