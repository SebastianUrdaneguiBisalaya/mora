import { useQuery } from "@tanstack/react-query";
import { cn } from "cn";
import { UserIcon } from "lucide-react";

import { getDatabase } from "#lib/database";
import { initials } from "#utils/initials";
import { imageUrl } from "#utils/read-photo";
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
  const photoId = profile?.photoId ?? null;
  const { data: photo } = useQuery({
    queryKey: ["images", photoId],
    queryFn: async () =>
      photoId ? (await getDatabase()).images.get(photoId) : null,
    // Without the photo the initials are enough.
    throwOnError: false,
  });
  if (!profile) return null;
  const { firstName, lastName } = profile;
  return (
    <span>
      <span className="sr-only">{`${firstName} ${lastName}`}</span>
      <PersonAvatar
        firstName={firstName}
        lastName={lastName}
        photoUrl={photo ? imageUrl(photo) : undefined}
        className={cn("size-8", className)}
      />
    </span>
  );
}
