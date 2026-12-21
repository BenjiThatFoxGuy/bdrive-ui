import { createFileRoute } from "@tanstack/react-router";
import { Spinner } from "@tw-material/react";

import { RecoveryView } from "@/components/recovery/recovery-view";
import { center } from "@/utils/classes";

export const Route = createFileRoute("/_authed/recovery")({
  component: RecoveryView,
  wrapInSuspense: true,
  pendingComponent: () => <Spinner className={center} />,
});
