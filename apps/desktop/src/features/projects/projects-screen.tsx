import { useTranslation } from "react-i18next";

import { Screen } from "#shared/components/screen";

/** Every project of the user. */
export function ProjectsScreen() {
  const { t } = useTranslation();
  return <Screen title={t("navigation.projects")} />;
}
