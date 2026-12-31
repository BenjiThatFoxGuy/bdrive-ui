import { memo, useEffect, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Button } from "@tw-material/react";
import toast from "react-hot-toast";

import { BotInboxSection } from "./bot-inbox-section";
import { SettingsSection } from "./settings-section";

type AccountMode = "bots-only" | "prefer-user" | "user-only";

type TelegramAccountSettings = { writeMode: AccountMode; readMode: AccountMode };

const defaultSettings: TelegramAccountSettings = {
  writeMode: "bots-only",
  readMode: "bots-only",
};

const modeOptions: { value: AccountMode; label: string }[] = [
  { value: "bots-only", label: "Bots first (default)" },
  { value: "prefer-user", label: "Prefer user account, fall back to bots" },
  { value: "user-only", label: "User account only" },
];

export const TelegramAccountTab = memo(() => {
  const navigate = useNavigate();
  const [settings, setSettings] = useState(defaultSettings);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    fetch("/api/settings/telegram")
      .then(async (response) => {
        if (!response.ok) throw new Error("Could not load server settings");
        return (await response.json()) as TelegramAccountSettings;
      })
      .then((data) => {
        if (active) setSettings({ ...defaultSettings, ...data });
      })
      .catch(() => toast.error("Could not load server settings"))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, []);

  const update = async (key: keyof TelegramAccountSettings, value: AccountMode) => {
    const next = { ...settings, [key]: value };
    setSaving(true);
    try {
      const response = await fetch("/api/settings/telegram", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(next),
      });
      if (response.status === 403) {
        throw new Error("Only an admin can change this");
      }
      if (!response.ok) throw new Error("Could not save server settings");
      setSettings(next);
      toast.success("Server settings saved");
    } catch (error) {
      toast.error((error as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4 overflow-y-auto h-full pr-2">
      <SettingsSection
        title="Telegram account routing"
        description="Instance-wide routing policy, stored on the server. Read and write choices are independent; bots-first is the default (bot-less accounts still use the signed-in account)."
      >
        <div className="space-y-2 py-3 border-b border-outline-variant/30">
          <div>
            <p className="font-semibold">File reads</p>
            <p className="text-sm text-on-surface-variant">Reads try a bot if a user-account failure occurs before response data is sent.</p>
          </div>
          <select
            aria-label="File read account routing"
            className="w-full rounded-xl bg-surface-container px-4 py-3 text-on-surface disabled:opacity-50"
            value={settings.readMode}
            disabled={loading || saving}
            onChange={(event) => update("readMode", event.target.value as AccountMode)}
          >
            {modeOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
          </select>
        </div>
        <div className="space-y-2 py-3">
          <div>
            <p className="font-semibold">File writes</p>
            <p className="text-sm text-on-surface-variant">Writes fall back only when user authentication fails before an upload starts, to avoid duplicate Telegram messages.</p>
          </div>
          <select
            aria-label="File write account routing"
            className="w-full rounded-xl bg-surface-container px-4 py-3 text-on-surface disabled:opacity-50"
            value={settings.writeMode}
            disabled={loading || saving}
            onChange={(event) => update("writeMode", event.target.value as AccountMode)}
          >
            {modeOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
          </select>
        </div>
      </SettingsSection>
      <BotInboxSection />
      <SettingsSection
        title="Upload recovery"
        description="View and recover uploads that failed to materialise to Telegram. Staged file data is preserved on disk until you download or abandon it."
      >
        <Button
          variant="outlined"
          className="mt-2"
          onPress={() => navigate({ to: "/recovery" })}
        >
          Open Upload Recovery
        </Button>
      </SettingsSection>
    </div>
  );
});