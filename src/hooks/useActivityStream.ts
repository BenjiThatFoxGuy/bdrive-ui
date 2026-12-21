import { useCallback, useEffect, useRef, useState } from "react";
import type { components } from "@/lib/api";

type ActivitySnapshot = components["schemas"]["ActivitySnapshot"];

interface UseActivityStreamOptions {
  /** Whether to connect to the SSE stream. Default: false */
  enabled?: boolean;
  /** Reconnect delay in ms after an error. Default: 3000 */
  reconnectDelay?: number;
}

export function useActivityStream({
  enabled = false,
  reconnectDelay = 3000,
}: UseActivityStreamOptions = {}) {
  const [snapshot, setSnapshot] = useState<ActivitySnapshot | null>(null);
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const esRef = useRef<EventSource | null>(null);
  const reconnectTimer = useRef<ReturnType<typeof setTimeout>>();

  const connect = useCallback(() => {
    if (esRef.current) {
      esRef.current.close();
    }
    const es = new EventSource("/api/activity/stream", {
      withCredentials: true,
    });
    esRef.current = es;

    es.onopen = () => {
      setConnected(true);
      setError(null);
    };

    es.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data) as ActivitySnapshot;
        setSnapshot(data);
      } catch {
        // ignore malformed events
      }
    };

    es.onerror = () => {
      setConnected(false);
      es.close();
      esRef.current = null;
      setError("Connection lost");
      reconnectTimer.current = setTimeout(connect, reconnectDelay);
    };
  }, [reconnectDelay]);

  useEffect(() => {
    if (!enabled) {
      if (esRef.current) {
        esRef.current.close();
        esRef.current = null;
      }
      setConnected(false);
      setSnapshot(null);
      return;
    }
    connect();
    return () => {
      clearTimeout(reconnectTimer.current);
      if (esRef.current) {
        esRef.current.close();
        esRef.current = null;
      }
    };
  }, [enabled, connect]);

  return { snapshot, connected, error };
}
