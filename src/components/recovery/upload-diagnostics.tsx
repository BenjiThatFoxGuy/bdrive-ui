import { useCallback, useEffect, useState } from "react";
import { Button } from "@tw-material/react";
import toast from "react-hot-toast";

import { formatBytes, formatClock } from "@/components/activity/format";
import {
  type DiagnosticSession,
  type UploadDiagnosticsReport,
  abandonUpload,
  fetchDiagnostics,
} from "@/utils/recovery-api";

import { DiscardControl } from "./discard-control";

function describe(s: DiagnosticSession) {
  if (s.commit?.state === "running") {
    return `Sending to Telegram (${s.sentParts} of ${s.parts} sent)`;
  }
  if (s.commit?.state === "failed") return "Last attempt to save it failed";
  if (s.missingParts.length) return "Incomplete: earlier parts never stayed here";
  return "Waiting for the uploader to save the file";
}

const list = (numbers: number[]) =>
  numbers.length > 12
    ? `${numbers.slice(0, 12).join(", ")} and ${numbers.length - 12} more`
    : numbers.join(", ");

export function UploadDiagnostics() {
  const [report, setReport] = useState<UploadDiagnosticsReport | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");

  const refresh = useCallback(async () => {
    try {
      setReport(await fetchDiagnostics());
      setError("");
    } catch (err) {
      setError(String(err));
    }
  }, []);

  useEffect(() => {
    refresh();
    const timer = setInterval(refresh, 5000);
    return () => clearInterval(timer);
  }, [refresh]);

  const discard = async (id: string) => {
    setBusy(id);
    try {
      await abandonUpload(id, true);
      toast.success("Upload discarded");
    } catch (err) {
      toast.error(`Could not discard it: ${String(err)}`);
    } finally {
      setBusy("");
      refresh();
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(report, null, 2));
      toast.success("Report copied");
    } catch {
      toast.error("Could not copy the report");
    }
  };

  const server = report?.server;
  return (
    <section
      aria-label="Uploads held by the server"
      className="space-y-3 rounded-xl border border-outline-variant p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">Uploads held by the server</h2>
        <Button size="sm" variant="outlined" isDisabled={!report} onPress={copy}>
          Copy report
        </Button>
      </div>
      {server && (
        <p className="text-xs text-on-surface-variant">
          {formatBytes(server.stagedBytes)} waiting on disk
          {server.diskTotalBytes
            ? ` · ${formatBytes(server.diskFreeBytes ?? 0)} free of ${formatBytes(server.diskTotalBytes)}`
            : ""}
        </p>
      )}
      {error && <p className="text-sm text-error">{error}</p>}
      {report && report.sessions.length === 0 && (
        <p className="text-sm text-on-surface-variant">Nothing is being held.</p>
      )}
      <div className="max-h-[32rem] overflow-y-auto divide-y divide-outline-variant">
        {report?.sessions.map((s) => (
          <div key={s.uploadId} className="flex flex-col gap-1 py-3">
            <p className="text-sm [overflow-wrap:anywhere]">{s.name || s.uploadId}</p>
            <p className="text-xs">{describe(s)}</p>
            <p className="text-xs text-on-surface-variant">
              {s.parts} {s.parts === 1 ? "part" : "parts"} · {formatBytes(s.bytes)} · last part{" "}
              {formatClock(s.idleSeconds)} ago
              {s.commit ? ` · attempt ${s.commit.attempts}` : ""}
            </p>
            {s.missingParts.length > 0 && (
              <p className="text-xs text-error">Missing parts {list(s.missingParts)}</p>
            )}
            {s.unreadableParts.length > 0 && (
              <p className="text-xs text-error">
                Cannot read parts {list(s.unreadableParts)} from disk
              </p>
            )}
            {s.commit?.error && (
              <p className="text-xs text-error [overflow-wrap:anywhere]">{s.commit.error}</p>
            )}
            <DiscardControl
              what={`${s.name || "This upload"} (${s.parts} ${s.parts === 1 ? "part" : "parts"}, ${formatBytes(s.bytes)})`}
              running={s.commit?.state === "running"}
              busy={busy === s.uploadId}
              onDiscard={() => discard(s.uploadId)}
            />
          </div>
        ))}
      </div>
    </section>
  );
}
