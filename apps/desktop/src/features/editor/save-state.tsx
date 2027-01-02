import {
  CircleAlertIcon,
  CircleCheckIcon,
  TriangleAlertIcon,
} from "lucide-react";
import { useTranslation } from "react-i18next";

import { Button } from "@mora/ui/components/button";
import { Spinner } from "@mora/ui/components/spinner";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@mora/ui/components/tooltip";

const icons = {
  saved: <CircleCheckIcon className="text-success" />,
  saving: (
    <Spinner
      role="presentation"
      aria-hidden="true"
      className="text-muted-foreground"
    />
  ),
  unsaved: <CircleAlertIcon className="text-destructive" />,
  themeDraft: <TriangleAlertIcon className="text-warning" />,
};

/** An icon that says if the project is saved, with its meaning at hand. */
export function SaveState({ state }: { state: keyof typeof icons }) {
  const { t } = useTranslation();
  const label = t(`editor.${state}`);
  return (
    <>
      <Tooltip>
        <TooltipTrigger
          render={<Button variant="ghost" size="icon-sm" aria-label={label} />}
        >
          {icons[state]}
        </TooltipTrigger>
        <TooltipContent side="bottom">{label}</TooltipContent>
      </Tooltip>
      {/* Announces each change, which an icon does not. */}
      <output className="sr-only">{label}</output>
    </>
  );
}
