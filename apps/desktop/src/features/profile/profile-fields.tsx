import { UploadIcon } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { imageUrl } from "#utils/read-photo";
import type { NewImage } from "@mora/database";
import { FieldError } from "@mora/ui/components/field";

import { PhotoButton } from "./photo-button";
import { PersonAvatar } from "./profile-avatar";

/** Photo of the profile, or the initials while there is none. */
export function PhotoField({
  value,
  onValueChange,
  firstName,
  lastName,
}: {
  value: NewImage | null;
  onValueChange: (photo: NewImage) => void;
  firstName: string;
  lastName: string;
}) {
  const { t } = useTranslation();
  const [failed, setFailed] = useState(false);

  return (
    <div className="flex items-center gap-4">
      <PersonAvatar
        firstName={firstName}
        lastName={lastName}
        photoUrl={value ? imageUrl(value) : undefined}
        className="size-16 *:data-[slot=avatar-fallback]:text-lg *:data-[slot=avatar-fallback]:font-medium"
      />
      <div className="flex flex-col items-start gap-1">
        <PhotoButton
          onPhoto={(photo) => {
            setFailed(false);
            onValueChange(photo);
          }}
          onInvalid={() => setFailed(true)}
        >
          <UploadIcon data-icon="inline-start" />
          {t("profile.uploadPhoto")}
        </PhotoButton>
        {failed ? (
          <FieldError className="text-[0.8125rem]">
            {t("profile.photoError")}
          </FieldError>
        ) : (
          <span className="text-[0.8125rem] text-muted-foreground">
            {t("profile.photoHint")}
          </span>
        )}
      </div>
    </div>
  );
}
