import { AppearanceField } from "#features/preferences";
import { useUpdateProfile } from "#features/profile";
import type { Profile } from "@mora/core";

/** Light, dark or the one of the system. */
export function AppearanceSection({ profile }: { profile: Profile }) {
  const { mutate } = useUpdateProfile();
  return (
    <AppearanceField
      value={profile.appearance}
      onValueChange={(appearance) => mutate({ appearance })}
      size="lg"
      labelHidden
    />
  );
}
