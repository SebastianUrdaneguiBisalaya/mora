import { z } from "zod";

import { profileSchema } from "@mora/core";

/** What the onboarding asks for. The photo is stored with the profile, at the end. */
export const onboardingSchema = profileSchema
  .omit({ photoId: true, createdAt: true, updatedAt: true })
  .extend({
    photo: z
      .object({
        mediaType: z.enum(["image/png", "image/jpeg", "image/svg+xml"]),
        content: z.string().min(1),
      })
      .nullable(),
  });
export type OnboardingValues = z.infer<typeof onboardingSchema>;

/** Fields of each step. Going forward checks only the ones in sight. */
export const steps = [
  {
    title: "onboarding.welcomeTitle",
    description: "onboarding.welcomeDescription",
    fields: ["language", "appearance"],
  },
  {
    title: "onboarding.profileTitle",
    description: "onboarding.profileDescription",
    fields: ["photo", "firstName", "lastName"],
  },
  {
    title: "onboarding.formatsTitle",
    description: "onboarding.formatsDescription",
    fields: ["numberFormat", "timeZone", "timeFormat"],
  },
] as const satisfies readonly {
  title: string;
  description: string;
  fields: readonly (keyof OnboardingValues)[];
}[];
