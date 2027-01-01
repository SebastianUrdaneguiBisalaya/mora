import { useTheme } from "next-themes";
import { useEffect } from "react";

import type { Appearance as AppearanceValue } from "@mora/core";
import { setWindowTheme } from "@mora/ipc";

/**
 * Applies the appearance to the interface and to the title bar. Render it only
 * once the profile is known: until then the last one used stays, without a flash.
 */
export function Appearance({ value }: { value: AppearanceValue }) {
  const { setTheme } = useTheme();

  useEffect(() => setTheme(value), [value, setTheme]);

  useEffect(() => {
    // Only the title bar depends on it; the app works the same if it fails.
    setWindowTheme(value === "system" ? null : value).catch(console.error);
  }, [value]);

  return null;
}
