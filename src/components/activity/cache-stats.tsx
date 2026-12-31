import { memo } from "react";
import type { components } from "@/lib/api";

type ActivityCacheStats = components["schemas"]["ActivityCacheStats"];
type ActivityCacheTierStats = components["schemas"]["ActivityCacheTierStats"];

function formatBytes(bytes: number): string {
  if (bytes === 0) return "0 B";
  const k = 1024;
  const sizes = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${(bytes / k ** i).toFixed(1)} ${sizes[i]}`;
}

function usagePercent(tier: ActivityCacheTierStats): number | null {
  if (!tier.maxBytes || tier.maxBytes === 0) return null;
  return Math.min(100, (tier.bytes / tier.maxBytes) * 100);
}

const TierBar = memo(
  ({ label, tier }: { label: string; tier: ActivityCacheTierStats }) => {
    const pct = usagePercent(tier);
    return (
      <div className="flex flex-col gap-1">
        <div className="flex flex-wrap justify-between gap-x-2 text-xs text-on-surface-variant">
          <span>{label}</span>
          <span>
            {formatBytes(tier.bytes)}
            {tier.maxBytes ? ` / ${formatBytes(tier.maxBytes)}` : ""}
            {tier.entries ? ` (${tier.entries} files)` : ""}
          </span>
        </div>
        {pct !== null && (
          <div className="h-1 rounded-full bg-surface-container-highest overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                tier.overBudget ? "bg-error" : "bg-tertiary"
              }`}
              style={{ width: `${pct}%` }}
            />
          </div>
        )}
        {(tier.reservedBytes ?? 0) > 0 && (
          <span className="text-xs text-on-surface-variant">
            {formatBytes(tier.reservedBytes!)} reserved
          </span>
        )}
      </div>
    );
  },
);

TierBar.displayName = "TierBar";

const CacheSection = memo(
  ({
    title,
    usage,
  }: {
    title: string;
    usage: { memory: ActivityCacheTierStats; disk: ActivityCacheTierStats };
  }) => (
    <div className="flex flex-col gap-2">
      <h4 className="text-xs font-medium text-on-surface-variant uppercase tracking-wider">
        {title}
      </h4>
      <TierBar label="Memory" tier={usage.memory} />
      <TierBar label="Disk" tier={usage.disk} />
    </div>
  ),
);

CacheSection.displayName = "CacheSection";

export const CacheStats = memo(
  ({ stats }: { stats: ActivityCacheStats }) => (
    <div className="flex flex-col gap-4 p-3 rounded-lg bg-surface-container">
      <h3 className="text-sm font-semibold">Cache</h3>
      <CacheSection title="Read cache" usage={stats.read} />
      <CacheSection title="Upload staging" usage={stats.uploadStaging} />
    </div>
  ),
);

CacheStats.displayName = "CacheStats";
