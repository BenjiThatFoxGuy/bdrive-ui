import { memo, useState } from "react";
import type { components } from "@/lib/api";
import clsx from "clsx";

import { formatBytes, formatClock } from "./format";

type ActivityOperation = components["schemas"]["ActivityOperation"];

const STALL_SECONDS = 30;

const kindLabels: Record<string, string> = {
  "upload-part": "Part",
  "upload-commit": "Upload",
  download: "Download",
  stream: "Stream",
  "zip-download": "Zip",
  "upstream-thumbnail": "Thumbnail",
  ffmpeg: "FFmpeg",
};

const phaseLabels: Record<string, string> = {
  "receiving-part": "Receiving from client",
  "staging-upload-part": "Saving part to disk",
  "telegram-upload": "Uploading to Telegram",
  "telegram-send": "Posting the message",
  "checking-duplicate": "Checking for a duplicate",
  "sending-to-telegram": "Sending to Telegram",
  "resolving-file": "Looking up the file",
  "telegram-download": "Downloading from Telegram",
  "preload-queued": "Waiting to preload",
  "preload-telegram-download": "Preloading from Telegram",
  "preload-cached": "Cached",
};

const sourceLabels: Record<string, string> = {
  web: "web",
  rclone: "rclone",
  api: "API",
  "file-share": "share",
};

export const OperationRow = memo(({ op }: { op: ActivityOperation }) => {
  const [canceling, setCanceling] = useState(false);
  const [cancelError, setCancelError] = useState("");
  const finished = !!op.finishedAt;
  const hasError = !!op.error;
  const running = !finished && !hasError;
  const stalled =
    running &&
    op.phase !== "preload-queued" &&
    (op.idleSeconds ?? 0) >= STALL_SECONDS;
  const isPreload = op.phase.startsWith("preload-");
  const pct =
    op.bytesTotal && !finished
      ? Math.min(100, (op.bytesDone / op.bytesTotal) * 100)
      : null;

  const elapsed =
    ((op.finishedAt ? Date.parse(op.finishedAt) : Date.now()) -
      Date.parse(op.startedAt)) /
    1000;
  const remaining =
    running && op.bytesPerSecond && op.bytesTotal
      ? (op.bytesTotal - op.bytesDone) / op.bytesPerSecond
      : null;

  const facts: string[] = [];
  if (!finished) {
    facts.push(phaseLabels[op.phase] ?? op.phase.replace(/-/g, " "));
  }
  if (op.totalParts && op.totalParts > 1) {
    facts.push(
      finished
        ? `${op.totalParts} parts`
        : `part ${op.partsDone ?? 0}/${op.totalParts}`,
    );
  } else if (op.partNo) {
    facts.push(`part ${op.partNo}`);
  }
  if (op.bytesTotal) {
    facts.push(
      finished
        ? formatBytes(op.bytesTotal)
        : `${formatBytes(op.bytesDone)} of ${formatBytes(op.bytesTotal)}`,
    );
  }
  if (running && op.bytesPerSecond && !stalled) {
    facts.push(`${formatBytes(op.bytesPerSecond)}/s`);
  }
  if (remaining !== null && !stalled && remaining > 1) {
    facts.push(`${formatClock(remaining)} left`);
  }
  if (op.telegram?.botUsername) facts.push(`@${op.telegram.botUsername}`);
  if (op.cache?.action === "hit") facts.push("from cache");
  if (op.source && sourceLabels[op.source]) {
    facts.push(sourceLabels[op.source]);
  }
  if (op.finishedAt) {
    facts.push(
      new Date(op.finishedAt).toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
      }),
    );
  }

  const cancelPreload = async () => {
    setCanceling(true);
    setCancelError("");
    try {
      const response = await fetch(
        `/api/cache/preload/${encodeURIComponent(op.id)}/cancel`,
        { method: "POST" },
      );
      if (!response.ok) throw new Error(`cancel failed (${response.status})`);
    } catch (error) {
      setCancelError(error instanceof Error ? error.message : "cancel failed");
      setCanceling(false);
    }
  };

  return (
    <div
      className={clsx(
        "flex flex-col gap-1 p-3 rounded-lg shrink-0",
        hasError
          ? "bg-error-container/30"
          : stalled
            ? "bg-tertiary-container/40"
            : "bg-surface-container",
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <span
          className="text-sm font-medium truncate min-w-0"
          title={op.fileName}
        >
          {op.fileName ?? op.fileId ?? op.uploadId ?? op.id}
        </span>
        <div className="flex items-center gap-2 shrink-0">
          {isPreload && running && (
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
          <span className="text-xs text-on-surface-variant tabular-nums">
            {formatClock(elapsed)}
          </span>
        </div>
      </div>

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
          <span className="text-xs text-on-surface-variant w-10 text-right tabular-nums">
            {pct.toFixed(0)}%
          </span>
        </div>
      )}

      <div className="text-xs text-on-surface-variant [overflow-wrap:anywhere]">
        {facts.join(" · ")}
      </div>

      {stalled && (
        <div className="text-xs font-medium text-error">
          No progress for {formatClock(op.idleSeconds ?? 0)}
        </div>
      )}
      {op.detail && (
        <div className="text-xs [overflow-wrap:anywhere]">{op.detail}</div>
      )}
      {cancelError && (
        <div className="text-xs text-error font-medium">{cancelError}</div>
      )}
      {hasError && (
        <div className="text-xs text-error font-medium [overflow-wrap:anywhere]">
          {op.error}
        </div>
      )}
    </div>
  );
});

OperationRow.displayName = "OperationRow";
