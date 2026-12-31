/** Types for the upload recovery raw API (not in the OpenAPI spec). */

export interface StuckSession {
  uploadId: string;
  userId: number;
  fileId?: string;
  status: "pending" | "retrying" | "failed" | "stuck" | "orphan" | "abandoned";
  attempts: number;
  lastError?: string;
  partsCount: number;
  totalSize: number;
  createdAt: string;
  nextAttemptAt?: string | null;
}

export interface StuckUploadsResponse {
  sessions: StuckSession[];
  staging: {
    totalBytes: number;
    totalSessions: number;
  };
}

export interface AbandonResponse {
  bytesFreed: number;
  partsRemoved: number;
}

const headers = { "Content-Type": "application/json" };

export interface CatalogueIssue {
  id: string;
  name: string;
  version: string;
  reason: string;
  canRepair: boolean;
  unavailable?: boolean;
}

const catalogue = "/api/uploads/recovery/catalogue";

export async function scanPage(after: string, deep: boolean, signal: AbortSignal) {
  const params = new URLSearchParams({ after, deep: deep ? "1" : "0" });
  return jsonOrThrow<{ checked: number; items: CatalogueIssue[]; next?: string }>(
    await fetch(`${catalogue}?${params}`, { signal, cache: "no-store" }),
  );
}

export async function repairFile({ id, version }: CatalogueIssue) {
  return jsonOrThrow<{ source: string }>(
    await fetch(catalogue, {
      method: "POST",
      headers,
      body: JSON.stringify({ id, version }),
    }),
  );
}

async function jsonOrThrow<T>(res: Response): Promise<T> {
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(text || `HTTP ${res.status}`);
  }
  return res.json() as Promise<T>;
}

export async function fetchStuckUploads(): Promise<StuckUploadsResponse> {
  return jsonOrThrow(await fetch("/api/uploads/recovery/stuck", { headers }));
}

export function downloadStagedUrl(uploadId: string): string {
  return `/api/uploads/recovery/${encodeURIComponent(uploadId)}/download`;
}

export async function retryUpload(
  uploadId: string,
): Promise<{ status: "completed" | "pending" }> {
  return jsonOrThrow(
    await fetch(`/api/uploads/recovery/${encodeURIComponent(uploadId)}/retry`, {
      method: "POST",
      headers,
    }),
  );
}

export async function abandonUpload(
  uploadId: string,
): Promise<AbandonResponse> {
  return jsonOrThrow(
    await fetch(`/api/uploads/recovery/${encodeURIComponent(uploadId)}/abandon`, {
      method: "POST",
      headers,
    }),
  );
}
