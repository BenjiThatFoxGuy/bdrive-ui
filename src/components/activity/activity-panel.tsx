import { memo, useState } from "react";
import { Button, Popover, PopoverContent, PopoverTrigger } from "@tw-material/react";
import clsx from "clsx";

import { useActivityStream } from "@/hooks/useActivityStream";
import { CacheStats } from "./cache-stats";
import { OperationRow } from "./operation-row";

export const ActivityPanel = memo(() => {
  const [open, setOpen] = useState(false);
  const { snapshot, connected } = useActivityStream({ enabled: open });
  const opCount = snapshot?.operations?.length ?? 0;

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
        {/* Header */}
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold">Activity</h2>
          <div className="flex items-center gap-2">
            <span
              className={clsx(
                "size-2 rounded-full",
                connected ? "bg-primary" : "bg-error",
              )}
            />
            <span className="text-xs text-on-surface-variant">
              {connected ? "Live" : "Disconnected"}
            </span>
          </div>
        </div>

        {/* Operations */}
        {opCount > 0 ? (
          <div className="flex flex-col gap-2">
            {snapshot!.operations.map((op) => (
              <OperationRow key={op.id} op={op} />
            ))}
          </div>
        ) : (
          <p className="text-sm text-on-surface-variant text-center py-4">
            No active transfers
          </p>
        )}

        {/* Cache stats */}
        {snapshot?.cache && <CacheStats stats={snapshot.cache} />}
      </PopoverContent>
    </Popover>
  );
});

ActivityPanel.displayName = "ActivityPanel";
