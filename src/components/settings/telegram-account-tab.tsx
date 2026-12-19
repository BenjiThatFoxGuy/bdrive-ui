import { memo, useEffect, useState } from "react";
import { Switch } from "@tw-material/react";
import toast from "react-hot-toast";

import { SettingsSection } from "./settings-section";

type TelegramAccountSettings = {
  userAccountWrites: boolean;
  userAccountReads: boolean;
};

const defaultSettings: TelegramAccountSettings = {
  userAccountWrites: false,
  userAccountReads: false,
};

export const TelegramAccountTab = memo(() => {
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

  const update = async (key: keyof TelegramAccountSettings, value: boolean) => {
    const next = { ...settings, [key]: value };
    setSaving(true);
    try {
      const response = await fetch("/api/settings/telegram", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(next),
      });
      if (!response.ok) throw new Error("Could not save server settings");
      setSettings(next);
      toast.success("Server settings saved");
    } catch {
      toast.error("Could not save server settings");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4 overflow-y-auto h-full pr-2">
      <SettingsSection
        title="Telegram account routing"
        description="Instance-wide controls. When enabled, the user's Telegram account is used instead of configured bots for that operation. Both options are off by default."
      >
        <div className="flex items-center justify-between gap-4 py-3 border-b border-outline-variant/30">
          <div>
            <p className="font-semibold">Use user account for reads</p>
            <p className="text-sm text-on-surface-variant">Read file content using the signed-in Telegram account.</p>
          </div>
          <Switch
            size="lg"
            isSelected={settings.userAccountReads}
            isDisabled={loading || saving}
            onChange={(event) => update("userAccountReads", event.target.checked)}
          />
        </div>
        <div className="flex items-center justify-between gap-4 py-3">
          <div>
            <p className="font-semibold">Use user account for writes</p>
            <p className="text-sm text-on-surface-variant">Upload file content using the signed-in Telegram account.</p>
          </div>
          <Switch
            size="lg"
            isSelected={settings.userAccountWrites}
            isDisabled={loading || saving}
            onChange={(event) => update("userAccountWrites", event.target.checked)}
          />
        </div>
      </SettingsSection>
    </div>
  );
});