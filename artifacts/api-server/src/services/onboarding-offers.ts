export type OnboardingOffer = { code: "starter" | "professional" | "enterprise"; name: string; amountCents: number; locationLimit: number };
export const standardOnboardingOffers: OnboardingOffer[] = [
  { code: "starter", name: "Starter", amountCents: 3999, locationLimit: 1 },
  { code: "professional", name: "Professional", amountCents: 8999, locationLimit: 3 },
];
export function onboardingOffers(enterprise: { amountCents: number; locationLimit: number } | null) {
  return enterprise ? [...standardOnboardingOffers, { code: "enterprise" as const, name: "Enterprise", ...enterprise }] : standardOnboardingOffers;
}
