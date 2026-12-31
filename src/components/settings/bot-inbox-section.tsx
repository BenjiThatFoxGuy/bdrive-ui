import { memo, useCallback, useEffect, useState } from "react";
import toast from "react-hot-toast";

import { SettingsSection } from "./settings-section";

type InboxSettings = {
  botId: number;
  status: "off" | "connecting" | "listening" | "error";
  error?: string;
  bots: { botId: number; userName: string }[];
};

const statusText: Record<InboxSettings["status"], string> = {
  off: "Off",
  connecting: "Connecting…",
  listening: "Listening. Send the bot a file.",
  error: "Not listening, retrying",
};

export const BotInboxSection = memo(() => {
  const [settings, setSettings] = useState<InboxSettings | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    const response = await fetch("/api/settings/bot-inbox");
    // Admins only: the section stays hidden for everyone else.
    if (response.status === 403) return;
    if (!response.ok) throw new Error("Could not load the upload bot setting");
    setSettings((await response.json()) as InboxSettings);
  }, []);

  useEffect(() => {
    load().catch((error: Error) => toast.error(error.message));
  }, [load]);

  const connecting = settings?.status === "connecting";
  useEffect(() => {
    if (!connecting) return;
    const timer = setInterval(() => load().catch(() => {}), 3000);
    return () => clearInterval(timer);
  }, [connecting, load]);

  const choose = async (botId: number) => {
    setSaving(true);
    try {
      const response = await fetch("/api/settings/bot-inbox", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ botId }),
      });
      if (!response.ok) throw new Error("Could not save the upload bot setting");
      setSettings((await response.json()) as InboxSettings);
      toast.success("Server settings saved");
    } catch (error) {
      toast.error((error as Error).message);
    } finally {
      setSaving(false);
    }
  };

  if (!settings) return null;

  const known = settings.bots.some((bot) => bot.botId === settings.botId);

  return (
    <SettingsSection
      title="Upload by bot"
      description="Send this bot a file in a Telegram DM and pick a folder. The file is saved without uploading it again. It goes into the drive of whoever sent it, and only Telegram accounts that have signed in here are served."
    >
      <div className="space-y-2 py-3">
        <select
          aria-label="Upload bot"
          className="w-full rounded-xl bg-surface-container px-4 py-3 text-on-surface disabled:opacity-50"
          value={settings.botId}
          disabled={saving}
          onChange={(event) => choose(Number(event.target.value))}
        >
          <option value={0}>Off</option>
          {settings.botId !== 0 && !known && (
            <option value={settings.botId}>Bot {settings.botId}</option>
          )}
          {settings.bots.map((bot) => (
            <option key={bot.botId} value={bot.botId}>
              {bot.userName ? `@${bot.userName}` : `Bot ${bot.botId}`}
            </option>
          ))}
        </select>
        <p className="text-sm text-on-surface-variant">
          {statusText[settings.status]}
          {settings.error ? `: ${settings.error}` : ""}
        </p>
      </div>
    </SettingsSection>
  );
});
