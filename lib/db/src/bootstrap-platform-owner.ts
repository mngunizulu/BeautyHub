import { createHash } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { z } from "zod/v4";

const clerkId = process.argv[2];
const key = process.env.CLERK_SECRET_KEY;
const database = process.env.DATABASE_URL;
if (!/^user_[A-Za-z0-9]{1,120}$/.test(clerkId ?? "") || !key?.startsWith("sk_test_") || !database ||
  !["localhost", "127.0.0.1", "[::1]", "db"].includes(new URL(database).hostname)) {
  throw new Error("Provide a dedicated Clerk Development user ID, a Development secret and a local test database.");
}

const profileResponse = await fetch("https://api.clerk.com/v1/users/" + clerkId, {
  headers: { Authorization: "Bearer " + key }, signal: AbortSignal.timeout(10000), redirect: "error",
});
if (!profileResponse.ok) throw new Error("Clerk identity lookup failed with HTTP " + profileResponse.status);
const profile = z.object({
  id: z.string(),
  primary_email_address_id: z.string().nullable(),
  email_addresses: z.array(z.object({ id: z.string(), verification: z.object({ status: z.string() }).nullable() })),
  first_name: z.string().nullable(), last_name: z.string().nullable(), username: z.string().nullable(),
  public_metadata: z.record(z.string(), z.unknown()),
}).parse(await profileResponse.json());
if (profile.id !== clerkId || profile.public_metadata.beautyhubBusinessInvitation ||
  !profile.email_addresses.some((address) => address.id === profile.primary_email_address_id && address.verification?.status === "verified")) {
  throw new Error("The Clerk identity must be dedicated to platform operations and have a verified primary email.");
}
const { db, pool, users, platformStaff, platformStaffAudit } = await import("./index");
try {
  const result = await db.transaction(async (tx) => {
    const digest = createHash("sha256").update(clerkId).digest("hex");
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${digest}, 0))`);
    const [existing] = await tx.select({ id: users.id }).from(users).where(eq(users.externalIdentityId, clerkId));
    if (existing) throw new Error("This Clerk identity is already a marketplace account.");
    const [created] = await tx.insert(platformStaff).values({
      providerId: clerkId, isOwner: true,
      displayName: [profile.first_name, profile.last_name].filter(Boolean).join(" ") || profile.username || "Plattform-Owner",
    }).onConflictDoNothing().returning({ id: platformStaff.id });
    if (!created) {
      const [owner] = await tx.select({ providerId: platformStaff.providerId }).from(platformStaff).where(eq(platformStaff.isOwner, true));
      if (owner?.providerId === clerkId) return "Platform owner already bootstrapped.";
      throw new Error("An owner already exists or this identity has another internal account.");
    }
    await tx.insert(platformStaffAudit).values({ actorId: created.id, targetId: created.id, action: "owner_bootstrapped", roles: [], active: true });
    return "Platform owner bootstrapped and audited.";
  });
  console.log(result);
} finally {
  await pool.end();
}

