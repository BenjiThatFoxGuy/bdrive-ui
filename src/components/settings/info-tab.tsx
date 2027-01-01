import { $api } from "@/utils/api";
import { memo, useState } from "react";
import { Button } from "@tw-material/react";
import toast from "react-hot-toast";
import IcRoundDesktopWindows from "~icons/ic/round-desktop-windows";
import IcRoundDns from "~icons/ic/round-dns";
import clsx from "clsx";
import { scrollbarClasses } from "@/utils/classes";

// Releases report their tag; other builds report git describe output, e.g. 1.14.1-5-g3a95d8a.
const serverVersionUrl = (version: string) => {
  const commit = /-g([0-9a-f]+)$/.exec(version)?.[1];
  const path = commit ? `commit/${commit}` : `releases/tag/${version}`;
  return `https://github.com/BenjiThatFoxGuy/bdrive/${path}`;
};

export const InfoTab = memo(() => {
  const { data: version } = $api.useQuery("get", "/version");
  const uiVersion = import.meta.env.UI_VERSION || "development";
  const [clearing, setClearing] = useState<string | null>(null);

  const clearCache = async (endpoint: string, label: string) => {
    setClearing(endpoint);
    try {
      const res = await fetch(`/api/settings/cache/${endpoint}/clear`, { method: "POST" });
      if (!res.ok) throw new Error(res.status === 403 ? "admins only" : "failed");
      toast.success(`${label} cleared`);
    } catch (error) {
      toast.error(`Could not clear ${label}: ${(error as Error).message}`);
    } finally {
      setClearing(null);
    }
  };

  return (
    <div className={clsx("flex flex-col gap-6 p-4 h-full overflow-y-auto", scrollbarClasses)}>
      <div className="bg-surface-container-low rounded-3xl p-6 border border-outline-variant/50">
        <div className="flex items-start gap-4">
          <div className="p-3 rounded-2xl bg-secondary-container">
            <IcRoundDesktopWindows className="size-6 text-on-secondary-container" />
          </div>
          <div className="flex-1 min-w-0">
            <h3 className="text-xl font-semibold mb-1">UI Information</h3>
            <div className="mt-4 space-y-3">
              <div className="flex justify-between items-center py-2 border-b border-outline-variant/30 last:border-0">
                <span className="text-sm font-medium text-on-surface-variant">Version</span>
                {uiVersion === "development" ? (
                  <span className="text-base font-semibold">Development</span>
                ) : (
                  <a
                    href={`https://github.com/BenjiThatFoxGuy/bdrive-ui/commit/${uiVersion}`}
                    rel="noopener noreferrer"
                    target="_blank"
                    className="text-base font-semibold text-primary hover:underline decoration-2 underline-offset-4"
                  >
                    {uiVersion.substring(0, 7)}
                  </a>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="bg-surface-container-low rounded-3xl p-6 border border-outline-variant/50">
        <div className="flex items-start gap-4">
          <div className="p-3 rounded-2xl bg-secondary-container">
            <IcRoundDns className="size-6 text-on-secondary-container" />
          </div>
          <div className="flex-1 min-w-0">
            <h3 className="text-xl font-semibold mb-1">Server Information</h3>
            {version ? (
              <div className="mt-4 space-y-3">
                {Object.entries(version).map(([key, val]) => (
                  <div
                    key={key}
                    className="flex justify-between items-center py-2 border-b border-outline-variant/30 last:border-0"
                  >
                    <span className="text-sm font-medium text-on-surface-variant capitalize">
                      {key}
                    </span>
                    {key === "version" && val && val !== "development" ? (
                      <a
                        href={serverVersionUrl(val as string)}
                        rel="noopener noreferrer"
                        target="_blank"
                        className="text-base font-semibold text-primary hover:underline decoration-2 underline-offset-4"
                      >
                        {val as string}
                      </a>
                    ) : (
                      <span className="text-base font-semibold">
                        {(val as React.ReactNode) || "N/A"}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <div className="mt-4">
                <p className="text-sm text-on-surface-variant">Could not load server version.</p>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Cache Management */}
      <div className="bg-surface-container-low rounded-3xl p-6 border border-outline-variant/50">
        <h3 className="text-xl font-semibold mb-4">Cache Management</h3>
        <div className="space-y-4">
          <div>
            <p className="text-sm font-medium mb-2">Read Cache</p>
            <p className="text-xs text-on-surface-variant mb-3">
              Cached file content from Telegram. Clearing forces re-fetches from Telegram on next access.
            </p>
            <div className="flex gap-2">
              <Button
                variant="outlined"
                size="sm"
                isDisabled={clearing !== null}
                onPress={() => clearCache("read-memory", "Read memory cache")}
              >
                {clearing === "read-memory" ? "Clearing..." : "Clear Memory"}
              </Button>
              <Button
                variant="outlined"
                size="sm"
                isDisabled={clearing !== null}
                onPress={() => clearCache("read-disk", "Read disk cache")}
              >
                {clearing === "read-disk" ? "Clearing..." : "Clear Disk"}
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
});
