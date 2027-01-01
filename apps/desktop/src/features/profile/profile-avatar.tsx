import { cn } from "cn";
import { UserIcon } from "lucide-react";

import { useImageUrl } from "#shared/hooks/use-image-url";
import { initials } from "#utils/initials";
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from "@mora/ui/components/avatar";

import { useProfile } from "./use-profile";

/** Photo of a person, or their initials. */
export function PersonAvatar({
  firstName,
  lastName,
  photoUrl,
  className,
}: {
  firstName: string;
  lastName: string;
  photoUrl: string | undefined;
  className?: string;
}) {
  return (
    <Avatar className={className}>
      <AvatarImage src={photoUrl} alt="" />
      <AvatarFallback className="text-[0.8125rem] font-semibold text-foreground">
        {initials(firstName, lastName) || (
          <UserIcon className="size-1/3 text-muted-foreground" />
        )}
      </AvatarFallback>
    </Avatar>
  );
}

/** Avatar of the user. */
export function ProfileAvatar({ className }: { className?: string }) {
  const { data: profile } = useProfile();
  const photoUrl = useImageUrl(profile?.photoId ?? null);
  if (!profile) return null;
  const { firstName, lastName } = profile;
  return (
    <span>
      <span className="sr-only">{`${firstName} ${lastName}`}</span>
      <PersonAvatar
        firstName={firstName}
        lastName={lastName}
        photoUrl={photoUrl}
        className={cn("size-8", className)}
      />
    </span>
  );
}
