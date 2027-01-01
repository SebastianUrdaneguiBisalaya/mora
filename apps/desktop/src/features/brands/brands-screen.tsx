import { useTranslation } from "react-i18next";

import { Screen } from "#shared/components/screen";

/** Every brand of the user. */
export function BrandsScreen() {
  const { t } = useTranslation();
  return <Screen title={t("navigation.brands")} />;
}
