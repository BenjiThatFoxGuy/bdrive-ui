import { useEffect, useRef, useState } from "react";
import { Button } from "@tw-material/react";
import { type CatalogueIssue, repairFile, scanPage } from "@/utils/recovery-api";

export function CatalogueRepair() {
  const [rows, setRows] = useState<CatalogueIssue[]>([]);
  const [checked, setChecked] = useState(0);
  const [selected, setSelected] = useState(new Set<string>());
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const scan = useRef<AbortController | null>(null);
  useEffect(() => () => scan.current?.abort(), []);

  async function inspect(deep: boolean) {
    if (busy || scan.current) return;
    const controller = new AbortController();
    scan.current = controller;
    setRows([]);
    setChecked(0);
    setSelected(new Set());
    setBusy(true);
    setStatus(deep ? "Checking Telegram messages" : "Checking file records");
    try {
      let cursor = "";
      let unavailable = 0;
      do {
        const page = await scanPage(cursor, deep, controller.signal);
        setChecked((n) => n + page.checked);
        const issues = page.items.filter((item) => !item.unavailable);
        unavailable += page.items.length - issues.length;
        if (issues.length) setRows((items) => [...items, ...issues]);
        if (unavailable >= 4) {
          setStatus(
            `Scan incomplete: ${unavailable} Telegram checks unavailable. Try again later.`,
          );
          return;
        }
        cursor = page.next ?? "";
      } while (cursor && !controller.signal.aborted);
      setStatus(
        controller.signal.aborted
          ? "Scan stopped"
          : unavailable
            ? `Scan incomplete: ${unavailable} checks unavailable`
            : "Scan complete",
      );
    } catch (err) {
      setStatus(controller.signal.aborted ? "Scan stopped" : `Scan incomplete: ${String(err)}`);
    } finally {
      scan.current = null;
      setBusy(false);
    }
  }

  const eligible = rows.filter((r) => r.canRepair);
  async function repair() {
    const targets = eligible.filter((r) => selected.has(r.id));
    if (
      busy ||
      !targets.length ||
      !window.confirm(
        `Verify and repair ${targets.length} file(s)? This downloads candidate copies on the server. Only exact matches replace file records. No Telegram messages will be deleted.`,
      )
    )
      return;
    setBusy(true);
    let repaired = 0;
    try {
      for (const [index, row] of targets.entries()) {
        setStatus(`Verifying ${index + 1} of ${targets.length}: ${row.name}`);
        let reason: string;
        try {
          const result = await repairFile(row);
          reason = `Repaired from ${result.source}`;
          repaired++;
        } catch (err) {
          reason = `Repair not confirmed. ${String(err)}. Scan again before retrying.`;
        }
        setRows((all) =>
          all.map((r) => (r.id === row.id ? { ...r, reason, canRepair: false } : r)),
        );
      }
      setStatus(`Repaired ${repaired} of ${targets.length}. Scan again to refresh the list.`);
    } finally {
      setSelected(new Set());
      setBusy(false);
    }
  }

  return (
    <section
      aria-label="File reconciliation"
      className="space-y-3 rounded-xl border border-outline-variant p-4"
    >
      <h2 className="text-lg font-semibold">Check existing files</h2>
      <p className="text-sm text-on-surface-variant">
        Admins only, for your own files. A quick scan checks file records. A Telegram scan also
        checks message IDs and sizes and may take a while. Neither scan changes files.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outlined" isDisabled={busy} onPress={() => void inspect(false)}>
          Quick scan
        </Button>
        <Button size="sm" variant="outlined" isDisabled={busy} onPress={() => void inspect(true)}>
          Check Telegram
        </Button>
        {busy && scan.current && (
          <Button size="sm" variant="text" onPress={() => scan.current?.abort()}>
            Stop scan
          </Button>
        )}
      </div>
      {status && (
        <p role="status" className="[overflow-wrap:anywhere] text-sm">
          {status} · {checked} examined · {rows.length} flagged
        </p>
      )}
      {!busy && eligible.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="text"
            onPress={() =>
              setSelected(
                new Set(selected.size === eligible.length ? [] : eligible.map((row) => row.id)),
              )
            }
          >
            {selected.size === eligible.length ? "Clear selection" : "Select eligible files"}
          </Button>
          <Button
            size="sm"
            variant="filled"
            isDisabled={!selected.size}
            onPress={() => void repair()}
          >
            Verify and repair ({selected.size})
          </Button>
        </div>
      )}
      {rows.length > 0 && (
        <div className="max-h-96 overflow-y-auto divide-y divide-outline-variant">
          {rows.map((row) => (
            <label key={row.id} className="flex items-start gap-3 py-3 text-sm">
              <input
                type="checkbox"
                className="mt-1"
                checked={row.canRepair && selected.has(row.id)}
                disabled={busy || !row.canRepair}
                onChange={(event) => {
                  const next = new Set(selected);
                  if (event.target.checked) next.add(row.id);
                  else next.delete(row.id);
                  setSelected(next);
                }}
              />
              <span className="min-w-0 [overflow-wrap:anywhere]">
                {row.name}
                <span className="block text-xs text-on-surface-variant">{row.id}</span>
                <span className="block">{row.reason}</span>
              </span>
            </label>
          ))}
        </div>
      )}
    </section>
  );
}
