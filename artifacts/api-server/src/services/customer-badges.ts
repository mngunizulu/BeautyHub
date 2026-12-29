import { and, eq, gt, gte, isNotNull, isNull, lte, ne, or, sql } from "drizzle-orm";
import { customerBadgeRules, customerClubMemberships, customerClubs, customerVipBadges, db, locations, organizations, reservations } from "@workspace/db";
import type { BookingTransaction } from "./booking-quote";

export const badgeKey = (badge: { organizationId: string; kind: "regular" | "vip" | "club"; clubId?: string }) =>
  badge.organizationId + "/" + badge.kind + (badge.kind === "club" ? "/" + badge.clubId : "");
export const windowStart = (months: number | typeof customerBadgeRules.months) =>
  sql`now() - make_interval(months => ${months})`;
export const completed = and(eq(reservations.status, "completed"), lte(reservations.endsAt, sql`now()`));

export async function listCustomerBadges(userId: string, database: Pick<BookingTransaction, "select"> = db) {
  const [regular, vip, club] = await Promise.all([
    database.select({ organizationId: organizations.id, name: organizations.name, kind: sql<"regular">`'regular'` })
      .from(reservations).innerJoin(locations, eq(locations.id, reservations.locationId))
      .innerJoin(organizations, eq(organizations.id, locations.organizationId))
      .innerJoin(customerBadgeRules, eq(customerBadgeRules.organizationId, organizations.id))
      .where(and(eq(reservations.userId, userId), completed, eq(customerBadgeRules.enabled, true),
        isNull(organizations.suspendedAt), gte(reservations.endsAt, windowStart(customerBadgeRules.months))))
      .groupBy(organizations.id, customerBadgeRules.visits).having(sql`count(*) >= ${customerBadgeRules.visits}`),
    database.select({ organizationId: organizations.id, name: organizations.name, kind: sql<"vip">`'vip'` })
      .from(customerVipBadges).innerJoin(organizations, eq(organizations.id, customerVipBadges.organizationId))
      .where(and(eq(customerVipBadges.userId, userId), isNull(organizations.suspendedAt), ne(organizations.name, ""))),
    database.select({ organizationId: organizations.id, name: organizations.name, kind: sql<"club">`'club'`,
      clubId: customerClubs.id, label: sql<string>`${customerClubs.badgeLabel}` })
      .from(customerClubMemberships).innerJoin(customerClubs, eq(customerClubs.id, customerClubMemberships.clubId))
      .innerJoin(organizations, eq(organizations.id, customerClubs.organizationId))
      .where(and(eq(customerClubMemberships.userId, userId), eq(customerClubMemberships.state, "active"),
        isNotNull(customerClubs.badgeLabel), isNull(organizations.suspendedAt),
        or(isNull(customerClubMemberships.expiresAt), gt(customerClubMemberships.expiresAt, sql`now()`)))),
  ]);
  return [...regular, ...vip, ...club].sort((a, b) => a.name.localeCompare(b.name, "de") || a.kind.localeCompare(b.kind));
}
