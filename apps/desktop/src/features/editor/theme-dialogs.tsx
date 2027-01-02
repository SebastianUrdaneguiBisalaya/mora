import { useTranslation } from "react-i18next";

import { NameDialog } from "#shared/components/name-dialog";
import { copyName } from "#utils/copy-name";

/** Asks for the name of a new theme, that starts from another one. */
export function NewThemeDialog({
  from,
  onSubmitName,
  onClose,
}: {
  /** Name of the theme it starts from. */
  from: string;
  onSubmitName: (name: string) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  return (
    <NameDialog
      title={t("editor.themePanel.newTitle")}
      label={t("editor.themePanel.name")}
      initialName={copyName(from, (name) =>
        t("editor.themePanel.copyName", { name }),
      )}
      savesInitialName
      open
      onSubmitName={onSubmitName}
      onClose={onClose}
    />
  );
}
