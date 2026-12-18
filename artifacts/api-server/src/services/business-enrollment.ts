import { clerkClient } from "@clerk/express";
import { z } from "zod/v4";
import { HttpError } from "../lib/http-error";

export const businessInvitationMetadata = z.object({
  kind: z.enum(["application", "staff"]), hash: z.string().regex(/^[a-f0-9]{64}$/),
});

export function onboardingOrigin() {
  const value = process.env.BEAUTYHUB_ONBOARDING_APP_URL ?? process.env.BEAUTYHUB_BOOKING_EMAIL_APP_URL;
  const url = value && URL.canParse(value) ? new URL(value) : undefined;
  if (!url || url.username || url.password || url.search || url.hash ||
      !(url.protocol === "https:" || url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname))) {
    throw new HttpError(503, "Die URL für die Geschäftsregistrierung ist nicht eingerichtet.");
  }
  return url;
}

export async function clerkBusinessInvitation(emailAddress: string, marker: z.infer<typeof businessInvitationMetadata>) {
  const redirect = new URL("/geschaeftsregistrierung", onboardingOrigin());
  const existing = await clerkClient.users.getUserList({ emailAddress: [emailAddress], limit: 1 });
  if (existing.data.length) throw new HttpError(409, "Für diese Adresse besteht bereits ein Clerk-Konto. Melde dich mit einem bestehenden Geschäftskonto an oder lasse eine separate Geschäftsadresse einladen.");
  const invitation = await clerkClient.invitations.createInvitation({
    emailAddress, redirectUrl: redirect.href, notify: false, ignoreExisting: true, expiresInDays: 1,
    publicMetadata: { beautyhubBusinessInvitation: marker },
  });
  const url = invitation.url;
  if (!url || !URL.canParse(url) || new URL(url).protocol !== "https:") throw new HttpError(502, "Clerk konnte die Registrierung nicht öffnen.");
  return { url };
}
