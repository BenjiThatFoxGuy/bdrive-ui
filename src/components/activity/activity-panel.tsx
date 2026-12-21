import { memo, useState } from "react";
import { Button } from "@tw-material/react";
import clsx from "clsx";
import { AnimatePresence, motion } from "framer-motion";

import { useActivityStream } from "@/hooks/useActivityStream";
import { CacheStats } from "./cache-stats";
import { OperationRow } from "./operation-row";

export const ActivityPanel = memo(() => {
  const [open, setOpen] = useState(false);
  const { snapshot, connected } = useActivityStream({ enabled: open });
  const opCount = snapshot?.operations?.length ?? 0;

  return (
    <div className="relative overflow-visible">
      <Button
        isIconOnly
        variant="text"
        size="md"
        onPress={() => setOpen((v) => !v)}
        className="relative text-on-surface-variant"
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
          className="size-5"
        >
          <path d="M22 12h-4l-3 9L9 3l-3 9H2" />
        </svg>
        {opCount > 0 && (
          <span className="absolute -top-0.5 -right-0.5 size-4 rounded-full bg-primary text-on-primary text-[10px] flex items-center justify-center font-medium">
            {opCount > 9 ? "9+" : opCount}
          </span>
        )}
      </Button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -8, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.95 }}
            transition={{ duration: 0.15 }}
            className={clsx(
              "absolute right-0 top-full mt-2 w-96 max-h-[32rem] overflow-y-auto",
              "rounded-xl bg-surface-container-low shadow-lg border border-outline-variant/20",
              "z-50 p-4 flex flex-col gap-3",
            )}
          >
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
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
});

ActivityPanel.displayName = "ActivityPanel";
