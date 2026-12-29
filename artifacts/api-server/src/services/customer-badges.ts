import { and, eq, gt, gte, inArray, isNotNull, isNull, lte, ne, or, sql } from "drizzle-orm";
import { customerBadgeRules, customerClubMemberships, customerClubs, customerPublicProfiles, customerVipBadges, db, locations, organizations, reservations, users } from "@workspace/db";
import type { BookingTransaction } from "./booking-quote";

export const badgeKey = (badge: { organizationId: string; kind: "regular" | "vip" | "club"; clubId?: string }) =>
  badge.organizationId + "/" + badge.kind + (badge.kind === "club" ? "/" + badge.clubId : "");
export const windowStart = (months: number | typeof customerBadgeRules.months) =>
  sql`now() - make_interval(months => ${months})`;
export const completed = and(eq(reservations.status, "completed"), lte(reservations.endsAt, sql`now()`));

async function badgesForUsers(userIds: string[], database: Pick<BookingTransaction, "select">) {
  const [regular, vip, club] = await Promise.all([
    database.select({ userId: reservations.userId, motif: customerBadgeRules.motif, organizationId: organizations.id, name: organizations.name, kind: sql<"regular">`'regular'` })
      .from(reservations).innerJoin(locations, eq(locations.id, reservations.locationId))
      .innerJoin(organizations, eq(organizations.id, locations.organizationId))
      .innerJoin(customerBadgeRules, eq(customerBadgeRules.organizationId, organizations.id))
      .where(and(inArray(reservations.userId, userIds), completed, eq(customerBadgeRules.enabled, true),
        isNull(organizations.suspendedAt), gte(reservations.endsAt, windowStart(customerBadgeRules.months))))
      .groupBy(reservations.userId, organizations.id, customerBadgeRules.visits, customerBadgeRules.motif).having(sql`count(*) >= ${customerBadgeRules.visits}`),
    database.select({ userId: customerVipBadges.userId, motif: customerVipBadges.motif, organizationId: organizations.id, name: organizations.name, kind: sql<"vip">`'vip'` })
      .from(customerVipBadges).innerJoin(organizations, eq(organizations.id, customerVipBadges.organizationId))
      .where(and(inArray(customerVipBadges.userId, userIds), isNull(organizations.suspendedAt), ne(organizations.name, ""))),
    database.select({ userId: customerClubMemberships.userId, motif: customerClubs.motif, organizationId: organizations.id, name: organizations.name, kind: sql<"club">`'club'`,
      clubId: customerClubs.id, label: sql<string>`${customerClubs.badgeLabel}` })
      .from(customerClubMemberships).innerJoin(customerClubs, eq(customerClubs.id, customerClubMemberships.clubId))
      .innerJoin(organizations, eq(organizations.id, customerClubs.organizationId))
      .where(and(inArray(customerClubMemberships.userId, userIds), eq(customerClubMemberships.state, "active"),
        isNotNull(customerClubs.badgeLabel), isNull(organizations.suspendedAt),
        or(isNull(customerClubMemberships.expiresAt), gt(customerClubMemberships.expiresAt, sql`now()`)))),
  ]);
  return [...regular, ...vip, ...club].sort((a, b) => a.name.localeCompare(b.name, "de") || a.kind.localeCompare(b.kind));
}

export async function listCustomerBadges(userId: string, database: Pick<BookingTransaction, "select"> = db) {
  return (await badgesForUsers([userId], database)).map(({ userId: _userId, ...badge }) => badge);
}

type EarnedBadge = Awaited<ReturnType<typeof badgesForUsers>>[number];

export function publicBadge(badge: Omit<EarnedBadge, "userId"> & { label?: string }) {
  return { name: badge.name, kind: badge.kind, motif: badge.motif,
    ...(badge.label ? { label: badge.label } : {}) };
}

export async function sharedCustomerBadges(userIds: string[], database: Pick<BookingTransaction, "select">) {
  const shared = new Map<string, ReturnType<typeof publicBadge>[]>();
  if (!userIds.length) return shared;
  const profiles = await database.select({ userId: customerPublicProfiles.userId, badges: customerPublicProfiles.badges })
    .from(customerPublicProfiles).innerJoin(users, eq(users.id, customerPublicProfiles.userId))
    .where(and(inArray(customerPublicProfiles.userId, userIds), eq(customerPublicProfiles.enabled, true),
      sql`jsonb_array_length(${customerPublicProfiles.badges}) > 0`,
      sql`${users.externalIdentityId} not like 'erased:%'`, sql`${users.accountDomain} is distinct from 'business'`));
  if (!profiles.length) return shared;
  const grants = new Map(profiles.map(({ userId, badges }) => [userId, new Set(badges.map(badgeKey))]));
  for (const badge of await badgesForUsers(profiles.map(({ userId }) => userId), database)) {
    if (!badge.userId || !grants.get(badge.userId)?.has(badgeKey(badge))) continue;
    const entries = shared.get(badge.userId) ?? [];
    entries.push(publicBadge(badge));
    shared.set(badge.userId, entries);
  }
  return shared;
}
