/** Types for the upload recovery raw API (not in the OpenAPI spec). */

export interface StuckSession {
  uploadId: string;
  fileName: string;
  fileSize: number;
  totalParts: number;
  stagedParts: number;
  materialisedParts: number;
  encrypted: boolean;
  status: "pending" | "retrying" | "failed" | "stuck" | "abandoned";
  attempts: number;
  lastError: string;
  nextRetryAt: string | null;
  createdAt: string;
  fileId: string | null;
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

async function jsonOrThrow<T>(res: Response): Promise<T> {
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(text || `HTTP ${res.status}`);
  }
  return res.json() as Promise<T>;
}

export async function fetchStuckUploads(): Promise<StuckUploadsResponse> {
  return jsonOrThrow(await fetch("/api/uploads/stuck", { headers }));
}

export function downloadStagedUrl(uploadId: string): string {
  return `/api/uploads/${encodeURIComponent(uploadId)}/download`;
}

export async function retryUpload(uploadId: string): Promise<StuckSession> {
  return jsonOrThrow(
    await fetch(`/api/uploads/${encodeURIComponent(uploadId)}/retry`, {
      method: "POST",
      headers,
    }),
  );
}

export async function abandonUpload(
  uploadId: string,
): Promise<AbandonResponse> {
  return jsonOrThrow(
    await fetch(`/api/uploads/${encodeURIComponent(uploadId)}/abandon`, {
      method: "POST",
      headers,
    }),
  );
}
