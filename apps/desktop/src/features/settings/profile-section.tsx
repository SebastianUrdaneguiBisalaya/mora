import { zodResolver } from "@hookform/resolvers/zod";
import { useId, useState } from "react";
import { useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { z } from "zod";

import {
  PhotoButton,
  ProfileAvatar,
  useUpdateProfile,
} from "#features/profile";
import { SettingRow } from "#shared/components/setting-row";
import { type Profile, profileSchema } from "@mora/core";
import { Input } from "@mora/ui/components/input";

const nameFormSchema = z.object({ name: profileSchema.shape.firstName });

/** A name, saved when the user leaves it or presses Enter. */
function NameRow({
  label,
  value,
  onSave,
}: {
  label: string;
  value: string;
  onSave: (name: string) => void;
}) {
  const { t } = useTranslation();
  const id = useId();
  const { register, handleSubmit, formState } = useForm({
    resolver: zodResolver(nameFormSchema),
    values: { name: value },
    // It is also checked on leaving, when taking the focus back would trap the user.
    shouldFocusError: false,
  });
  const save = handleSubmit(({ name }) => {
    if (name !== value) onSave(name);
  });
  const invalid = !!formState.errors.name;
  return (
    <form noValidate onSubmit={(event) => void save(event)}>
      <SettingRow
        label={label}
        controlId={id}
        error={invalid && t("common.required")}
      >
        <Input
          id={id}
          className="h-9 w-60 px-3"
          maxLength={120}
          autoComplete="off"
          aria-invalid={invalid}
          {...register("name", { onBlur: () => void save() })}
        />
      </SettingRow>
    </form>
  );
}

/** Photo and names. */
export function ProfileSection({ profile }: { profile: Profile }) {
  const { t } = useTranslation();
  const { mutate } = useUpdateProfile();
  const [photoFailed, setPhotoFailed] = useState(false);
  return (
    <div className="flex flex-col">
      <SettingRow
        label={t("settings.photo")}
        hint={t("settings.optional")}
        error={photoFailed && t("profile.photoError")}
      >
        <div className="flex items-center gap-3">
          <ProfileAvatar className="size-10" />
          <PhotoButton
            onPhoto={(newPhoto) => {
              setPhotoFailed(false);
              mutate({ newPhoto });
            }}
            onInvalid={() => setPhotoFailed(true)}
          >
            {t("settings.change")}
          </PhotoButton>
        </div>
      </SettingRow>
      <NameRow
        label={t("profile.firstName")}
        value={profile.firstName}
        onSave={(firstName) => mutate({ firstName })}
      />
      <NameRow
        label={t("profile.lastName")}
        value={profile.lastName}
        onSave={(lastName) => mutate({ lastName })}
      />
    </div>
  );
}
