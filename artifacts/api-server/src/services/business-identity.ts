import { eq } from "drizzle-orm";
import { users } from "@workspace/db";
import { HttpError } from "../lib/http-error";
import type { BookingTransaction } from "./booking-quote";

export async function activateBusinessIdentity(tx: BookingTransaction, id: string, preserveLegacy = false) {
  const [user] = await tx.select().from(users).where(eq(users.id, id)).for("update");
  if (!user || user.deletionRequestedAt) throw new HttpError(409, "Das Geschäftskonto ist nicht verfügbar.");
  if (user.accountDomain === "business" || (preserveLegacy && user.accountDomain === null)) return user;
  throw new HttpError(409, "Verwende ein separates, über die Geschäftseinladung registriertes Konto.", "SEPARATE_BUSINESS_ACCOUNT_REQUIRED");
}
