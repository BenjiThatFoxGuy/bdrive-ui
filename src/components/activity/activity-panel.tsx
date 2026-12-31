import { Link } from "@tanstack/react-router";
import { memo, type ReactNode, useState } from "react";
import { Button, Popover, PopoverContent, PopoverTrigger } from "@tw-material/react";
import clsx from "clsx";

import { useActivityStream } from "@/hooks/useActivityStream";
import { CacheStats } from "./cache-stats";
import { formatBytes, formatClock } from "./format";
import { OperationRow } from "./operation-row";

const Section = ({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) => (
  <div className="flex flex-col gap-2 shrink-0">
    <h3 className="text-xs font-medium text-on-surface-variant">{title}</h3>
    {children}
  </div>
);

export const ActivityPanel = memo(() => {
  const [open, setOpen] = useState(false);
  const { snapshot, connected } = useActivityStream({ enabled: open });
  const active = snapshot?.operations ?? [];
  const opCount = active.length;
  // A failure stays among the running rows for a few seconds; list it once.
  const recent = (snapshot?.recent ?? []).filter(
    (op) => !active.some((running) => running.id === op.id),
  );

  return (
    <Popover
      isOpen={open}
      onOpenChange={setOpen}
      placement="bottom-end"
      offset={8}
      classNames={{
        content: clsx(
          "w-96 max-w-[calc(100vw-2rem)] max-h-[min(32rem,calc(100dvh-5rem))] overflow-y-auto",
          "bg-surface-container-low shadow-lg border border-outline-variant/20",
          "p-4 flex flex-col items-stretch justify-start gap-3",
        ),
      }}
    >
      <PopoverTrigger>
        <Button
          isIconOnly
          variant="text"
          size="md"
          className="relative text-on-surface-variant !overflow-visible"
          aria-label="Activity monitor"
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="size-5 pointer-events-none"
          >
            <path d="M22 12h-4l-3 9L9 3l-3 9H2" />
          </svg>
          {opCount > 0 && (
            <span className="absolute -top-0.5 -right-0.5 size-4 rounded-full bg-primary text-on-primary text-[10px] flex items-center justify-center font-medium pointer-events-none">
              {opCount > 9 ? "9+" : opCount}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent>
        <div className="flex items-center justify-between shrink-0">
          <h2 className="text-sm font-semibold">Activity</h2>
          <div className="flex items-center gap-2">
            <span
              className={clsx(
                "size-2 rounded-full",
                connected ? "bg-primary" : "bg-error",
              )}
            />
            <span className="text-xs text-on-surface-variant">
              {connected ? "Live" : "Connecting…"}
            </span>
          </div>
        </div>

        <Section title="Now">
          {active.length > 0 ? (
            active.map((op) => <OperationRow key={op.id} op={op} />)
          ) : (
            <p className="text-sm text-on-surface-variant text-center py-2">
              Nothing is running
            </p>
          )}
        </Section>

        {!!snapshot?.pending?.length && (
          <Section title="Parts waiting for the file to be saved">
            <Link
              to="/recovery"
              className="text-xs text-primary underline self-start"
            >
              See why, or discard
            </Link>
            {snapshot.pending.map((upload) => (
              <div
                key={upload.uploadId}
                className="rounded-lg bg-surface-container p-3 shrink-0"
              >
                <div className="text-sm truncate" title={upload.fileName}>
                  {upload.fileName}
                </div>
                <div className="text-xs text-on-surface-variant">
                  {upload.parts} {upload.parts === 1 ? "part" : "parts"} ·{" "}
                  {formatBytes(upload.bytes)} · last one{" "}
                  {formatClock(upload.idleSeconds)} ago
                </div>
              </div>
            ))}
          </Section>
        )}

        {recent.length > 0 && (
          <Section title="Recent">
            {recent.map((op) => (
              <OperationRow key={op.id} op={op} />
            ))}
          </Section>
        )}

        {!!snapshot?.connections?.length && (
          <Section title="Telegram connections">
            {snapshot.connections.map((c) => (
              <div
                key={c.botId ?? "user"}
                className={clsx(
                  "flex justify-between gap-x-2 text-xs shrink-0",
                  c.state === "failed" && "flex-col",
                )}
              >
                <span className="truncate">
                  {c.botId
                    ? c.botUsername
                      ? `@${c.botUsername}`
                      : `bot ${c.botId}`
                    : "Your account"}
                </span>
                <span
                  className={clsx(
                    c.state === "failed"
                      ? "text-error [overflow-wrap:anywhere]"
                      : "shrink-0 text-on-surface-variant",
                  )}
                >
                  {c.state === "failed"
                    ? (c.error ?? "failed")
                    : c.state === "connecting"
                      ? "connecting"
                      : c.inUse > 0
                        ? `busy (${c.inUse})`
                        : `idle ${formatClock(c.idleSeconds)}`}
                </span>
              </div>
            ))}
          </Section>
        )}

        {snapshot?.cache && <CacheStats stats={snapshot.cache} />}
      </PopoverContent>
    </Popover>
  );
});

ActivityPanel.displayName = "ActivityPanel";
