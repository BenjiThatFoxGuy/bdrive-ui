import { useState } from "react";
import { Button, Switch } from "@tw-material/react";

/**
 * Giving up on an upload is permanent, so it sits under a lid: the first press
 * only opens it, and the switch has to be flipped before anything can happen.
 */
export function DiscardControl({
  what,
  running,
  busy,
  onDiscard,
}: {
  what: string;
  running?: boolean;
  busy?: boolean;
  onDiscard: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [armed, setArmed] = useState(false);
  const close = () => {
    setOpen(false);
    setArmed(false);
  };

  if (!open) {
    return (
      <Button
        variant="text"
        size="sm"
        className="text-xs text-error self-start"
        isDisabled={busy}
        onPress={() => setOpen(true)}
      >
        Discard…
      </Button>
    );
  }

  return (
    <div
      role="group"
      aria-label="Discard upload"
      className="w-full space-y-3 rounded-xl border border-error/60 bg-error-container/20 p-3"
    >
      <p className="text-sm font-medium text-error">Give up on this upload?</p>
      <p className="text-xs [overflow-wrap:anywhere]">
        {what} will be thrown away and cannot be brought back. Download it first if this might be
        your only copy.
        {running && " It is being sent right now, and that will be stopped."} If something is still
        uploading it, stop that too or it will return.
      </p>
      <Switch isSelected={armed} onValueChange={setArmed} size="sm">
        <span className="text-xs">I understand, this is permanent</span>
      </Switch>
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="text" size="sm" onPress={close}>
          Keep it
        </Button>
        <Button
          variant="filled"
          size="sm"
          // Red only once armed, so a locked button never looks live.
          className={armed ? "bg-error text-on-error" : ""}
          isDisabled={!armed || busy}
          onPress={() => {
            close();
            onDiscard();
          }}
        >
          Discard for good
        </Button>
      </div>
    </div>
  );
}
