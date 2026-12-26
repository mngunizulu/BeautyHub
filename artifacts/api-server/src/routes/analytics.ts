import { csvLabel } from "../lib/csv";
import { Router, type IRouter } from "express";
import { sql } from "drizzle-orm";
import { z } from "zod/v4";
import { db } from "@workspace/db";
import { input, tenantId } from "../lib/input";
import { HttpError } from "../lib/http-error";
import { allowRoles, requireAuthentication, requireOrganization } from "../middlewares/authentication";
import { reportPermissions } from "./staff-access";
import { capacityCtes } from "../services/report-capacity";
import { dateNumber } from "../services/booking-time";

import { assertTariffAccess, loadSaasEntitlements } from "../services/saas-entitlements";

export const analyticsRouter: IRouter = Router();
const path = "/organizations/:organizationId/analytics";

analyticsRouter.get([path, path + "/export"], requireAuthentication, requireOrganization, allowRoles("owner", "manager", "employee"), async (req, res) => {
  const organizationId = tenantId(req);
  const { from, to, locationId, locationIds, status } = input(z.strictObject({
    from: z.iso.date(), to: z.iso.date(), locationId: z.uuid().optional(), locationIds: z.string().max(3700).transform((value) => [...new Set(value.split(","))]).pipe(z.array(z.uuid()).min(1).max(100)).optional(), status: z.enum(["confirmed", "completed", "cancelled", "no_show"]).optional(),
  }), req.query);
  const days = (dateNumber(to) - dateNumber(from)) / 86400000;
  if (!Number.isFinite(days) || days < 0 || days >= 366 || from < "0001-01-01") {
    throw new HttpError(400, "Bitte wähle einen Zeitraum von höchstens 366 Tagen.");
  }

  const entitlements = await loadSaasEntitlements(organizationId);
  const { staffAnalytics, advancedExports, multiLocationAnalytics, revenueAnalytics, utilizationAnalytics, customerAnalytics, marketingAnalytics } = entitlements;
  if (locationId && locationIds) throw new HttpError(400, "Wähle entweder einen Standort oder eine Standortauswahl.");
  const exporting = req.path.endsWith("/export");
  let canExportSelected = advancedExports !== "upgrade";
  const delegated = req.organizationRole === "employee";
  let selectedIds = locationIds ?? (locationId ? [locationId] : undefined);
  if (delegated) {
    const permissions = await reportPermissions(organizationId, req.identity!.id);
    const readable = permissions.filter(({ permission }) => permission === "reports.read").map(({ locationId }) => locationId);
    const exportable = new Set(permissions.filter(({ permission }) => permission === "reports.export").map(({ locationId }) => locationId));
    const permitted = new Set(exporting ? readable.filter((id) => exportable.has(id)) : readable);
    selectedIds ??= readable;
    canExportSelected &&= selectedIds.every((id) => exportable.has(id));
    if (!selectedIds.length || selectedIds.some((id) => !permitted.has(id))) {
      throw new HttpError(403, "Für diese Standorte fehlt die Berichtsfreigabe.", "FORBIDDEN");
    }
  }
  if (selectedIds && selectedIds.length > 1) assertTariffAccess(entitlements, exporting ? "multiLocationExports" : "multiLocationAnalytics");
  if (exporting) {
    assertTariffAccess(entitlements, "advancedExports");
    assertTariffAccess(entitlements, "revenueAnalytics");
    if (!selectedIds && multiLocationAnalytics !== "upgrade") assertTariffAccess(entitlements, "multiLocationExports");
  }
  const result = await db.execute(sql`
    WITH scope AS (
      SELECT id, name, timezone,
        (${from}::date::timestamp AT TIME ZONE timezone) AS starts,
        ((${to}::date + 1)::timestamp AT TIME ZONE timezone) AS ends
      FROM locations WHERE organization_id = ${organizationId}
      ${selectedIds ? sql`AND id IN (${sql.join(selectedIds.map((id) => sql`${id}`), sql`, `)})` : sql``}
      ${!selectedIds && multiLocationAnalytics === "upgrade" ? sql`ORDER BY created_at, id LIMIT 1` : sql``}
    ), ${capacityCtes}, visits AS (
      SELECT b.id, b.location_id, b.status, b.user_id, b.starts_at, b.employee_id, b.items, b.duration_minutes, b.ends_at, b.price_cents, b.bundle_checkout FROM bookings b
      JOIN scope s ON s.id = b.location_id AND b.starts_at >= s.starts AND b.starts_at < s.ends
      ${status ? sql`WHERE b.status = ${status}` : sql``}
    ), booking_totals AS (
      SELECT location_id, count(*)::int AS bookings,
        count(*) FILTER (WHERE status = 'completed')::int AS completed,
        count(*) FILTER (WHERE status = 'cancelled')::int AS cancelled,
        count(*) FILTER (WHERE status = 'no_show')::int AS "noShows"
      FROM visits GROUP BY location_id
    ), visit_payments AS (
      SELECT p.booking_id, sum(p.amount_cents) AS paid, sum(p.discount_cents) AS discounts,
        sum(p.discount_cents) FILTER (WHERE p.voucher_id IS NOT NULL) AS pos_voucher
      FROM visits v JOIN appointment_payments p ON p.booking_id = v.id GROUP BY p.booking_id
    ), visit_values AS (
      SELECT v.location_id,
        sum(v.price_cents) AS "bookedValueCents",
        coalesce(sum(v.price_cents) FILTER (WHERE v.status = 'completed'), 0) AS "completedValueCents",
        sum(floor(extract(epoch FROM v.ends_at - v.starts_at) / 60)) AS "reservedMinutes",
        coalesce(sum(coalesce(line.minutes, v.duration_minutes)) FILTER (WHERE v.status = 'completed'), 0) AS "completedServiceMinutes",
        coalesce(sum(greatest(v.price_cents - coalesce(p.paid, 0) - coalesce(p.discounts, 0)
          - coalesce(u.covered_cents, 0) - coalesce((v.bundle_checkout->'voucher'->>'appliedCents')::int, 0), 0))
          FILTER (WHERE v.status in ('confirmed', 'completed')), 0) AS "outstandingCents",
        coalesce(sum(coalesce(p.pos_voucher, 0) + greatest(coalesce((v.bundle_checkout->'voucher'->>'appliedCents')::int, 0)
          - coalesce(credit.amount_cents, 0), 0)) FILTER (WHERE v.status <> 'cancelled'), 0)
          + coalesce(sum(greatest(coalesce((v.bundle_checkout->'voucher'->>'appliedCents')::int, 0)
          - coalesce(credit.amount_cents, 0), 0))
          FILTER (WHERE v.status = 'cancelled' AND v.bundle_checkout->'voucher'->>'remainingGiftCents' IS NOT NULL), 0) AS "voucherAppliedCents",
        sum(coalesce(credit.amount_cents, 0)) AS "voucherRestoredCents",
        sum(coalesce(no_show.estimated_fee_cents, 0)) AS "estimatedNoShowFeesCents"
      FROM visits v LEFT JOIN visit_payments p ON p.booking_id = v.id
      LEFT JOIN package_uses u ON u.booking_id = v.id
      LEFT JOIN booking_voucher_credits credit ON credit.booking_id = v.id
      LEFT JOIN LATERAL (
        SELECT e.estimated_fee_cents FROM booking_events e
        WHERE v.status = 'no_show' AND e.booking_id = v.id AND e.kind = 'no_show'
        ORDER BY e.created_at DESC, e.id DESC LIMIT 1
      ) no_show ON true
      LEFT JOIN LATERAL (
        SELECT sum((item.value->>'durationMinutes')::int) AS minutes
        FROM jsonb_array_elements(v.items) item(value) WHERE v.status = 'completed'
      ) line ON true
      GROUP BY v.location_id
    ), appointment_movements AS (
      SELECT s.id AS location_id, b.id AS booking_id, p.amount_cents AS received, 0 AS refunded
      FROM scope s JOIN bookings b ON b.location_id = s.id
      JOIN appointment_payments p ON p.booking_id = b.id AND p.created_at >= s.starts AND p.created_at < s.ends
      ${status ? sql`WHERE b.status = ${status}` : sql``}
      UNION ALL
      SELECT s.id, b.id, 0, r.amount_cents FROM scope s JOIN bookings b ON b.location_id = s.id
      JOIN appointment_payments p ON p.booking_id = b.id
      JOIN appointment_refunds r ON r.payment_id = p.id AND r.created_at >= s.starts AND r.created_at < s.ends
      ${status ? sql`WHERE b.status = ${status}` : sql``}
    ), appointment_totals AS (
      SELECT booking_id, sum(received) AS received, sum(refunded) AS refunded FROM appointment_movements GROUP BY booking_id
    ), movements AS (
      SELECT location_id, received, refunded FROM appointment_movements
      ${status ? sql`` : sql`UNION ALL
      SELECT s.id, sale.amount_cents, 0 FROM scope s
      JOIN retail_sales sale ON sale.location_id = s.id AND sale.created_at >= s.starts AND sale.created_at < s.ends
      UNION ALL
      SELECT s.id, 0, r.amount_cents FROM scope s JOIN retail_sales sale ON sale.location_id = s.id
      JOIN retail_refunds r ON r.sale_id = sale.id AND r.created_at >= s.starts AND r.created_at < s.ends`}
    ), cash_totals AS (
      SELECT location_id, sum(received) AS received, sum(refunded) AS refunded FROM movements GROUP BY location_id
    ), ancillary AS (
      SELECT s.id AS location_id,
        sum(r.amount_cents) FILTER (WHERE r.voucher_id IS NOT NULL) AS gifts,
        sum(r.amount_cents) FILTER (WHERE r.booking_id IS NOT NULL) AS fees
      FROM scope s JOIN ancillary_receipts r ON r.location_id = s.id AND r.created_at >= s.starts AND r.created_at < s.ends
      ${status ? status === "no_show" ? sql`WHERE r.booking_id IS NOT NULL` : sql`WHERE false` : sql``}
      GROUP BY s.id
    ), inventory AS (
      SELECT p.location_id, count(*) FILTER (WHERE p.stock <= p.reorder_at)::int AS "lowStock",
        sum(p.stock) AS units, sum(p.stock::bigint * p.purchase_cost_cents) AS "inventoryValueCents",
        sum(p.stock) FILTER (WHERE p.purchase_cost_cents IS NULL) AS "unpricedUnits"
      FROM inventory_products p JOIN scope s ON s.id = p.location_id WHERE NOT p.archived GROUP BY p.location_id
    ), breakdown AS (
      SELECT s.id, s.name, coalesce(b.bookings, 0) AS bookings, coalesce(b.completed, 0) AS completed,
        coalesce(b.cancelled, 0) AS cancelled, coalesce(b."noShows", 0) AS "noShows",
        coalesce(v."bookedValueCents", 0) AS "bookedValueCents",
        coalesce(v."completedValueCents", 0) AS "completedValueCents",
        coalesce(v."reservedMinutes", 0) AS "reservedMinutes",
        coalesce(v."completedServiceMinutes", 0) AS "completedServiceMinutes",
        coalesce(v."outstandingCents", 0) AS "outstandingCents",
        coalesce(v."voucherAppliedCents", 0) AS "voucherAppliedCents",
        coalesce(v."voucherRestoredCents", 0) AS "voucherRestoredCents",
        coalesce(v."estimatedNoShowFeesCents", 0) AS "estimatedNoShowFeesCents",
        coalesce(ar.gifts, 0) AS "giftSaleReceivedCents", coalesce(ar.fees, 0) AS "noShowReceivedCents",
        coalesce(c.received, 0) AS "receivedCents", coalesce(c.refunded, 0) AS "refundedCents",
        coalesce(i."lowStock", 0) AS "lowStock", coalesce(i.units, 0) AS units,
        coalesce(i."inventoryValueCents", 0) AS "inventoryValueCents", coalesce(i."unpricedUnits", 0) AS "unpricedUnits",
        coalesce(ct."capacityMinutes", 0) AS "capacityMinutes", coalesce(ct."occupiedMinutes", 0) AS "occupiedMinutes"
      FROM scope s LEFT JOIN booking_totals b ON b.location_id = s.id
      LEFT JOIN cash_totals c ON c.location_id = s.id LEFT JOIN inventory i ON i.location_id = s.id
      LEFT JOIN capacity_totals ct ON ct.location_id = s.id
      LEFT JOIN visit_values v ON v.location_id = s.id
      LEFT JOIN ancillary ar ON ar.location_id = s.id
    ), included AS (
      SELECT id, location_id, employee_id, items, duration_minutes FROM visits
      UNION
      SELECT b.id, b.location_id, b.employee_id, b.items, b.duration_minutes FROM bookings b JOIN appointment_totals t ON t.booking_id = b.id
    ), lines AS (
      SELECT b.id, b.location_id, coalesce((item.value->>'employeeId')::uuid, b.employee_id) AS employee_id,
        (item.value->>'serviceId')::uuid AS service_id, item.value->>'name' AS name,
        coalesce((item.value->>'durationMinutes')::int, b.duration_minutes) AS minutes,
        coalesce((item.value->>'priceCents')::numeric, 0) AS price, coalesce(item.position, 1) AS position,
        v.status IS NOT DISTINCT FROM 'completed' AS completed,
        coalesce(v.price_cents, 0) AS booked,
        coalesce(t.received, 0) AS received, coalesce(t.refunded, 0) AS refunded
      FROM included b LEFT JOIN visits v ON v.id = b.id LEFT JOIN appointment_totals t ON t.booking_id = b.id
      LEFT JOIN LATERAL jsonb_array_elements(b.items) WITH ORDINALITY item(value, position) ON true
    ), weights AS (
      SELECT *, sum(price) OVER (PARTITION BY id) AS total_price,
        sum(price) OVER (PARTITION BY id ORDER BY position) AS running_price
      FROM lines
    ), allocated AS (
      SELECT *,
        CASE WHEN total_price > 0 THEN floor(booked * running_price / total_price)
          - floor(booked * (running_price - price) / total_price) WHEN position = 1 THEN booked ELSE 0 END AS line_booked,
        CASE WHEN total_price > 0 THEN floor(received * running_price / total_price)
          - floor(received * (running_price - price) / total_price) WHEN position = 1 THEN received ELSE 0 END AS line_received,
        CASE WHEN total_price > 0 THEN floor(refunded * running_price / total_price)
          - floor(refunded * (running_price - price) / total_price) WHEN position = 1 THEN refunded ELSE 0 END AS line_refunded
      FROM weights
    ) ${staffAnalytics === "upgrade" ? sql`` : sql`, staff_at_location AS (
      SELECT e.id, e.display_name AS name, s.id AS "locationId", s.name AS location,
        count(DISTINCT a.id) FILTER (WHERE a.completed)::int AS completed,
        coalesce(sum(a.minutes) FILTER (WHERE a.completed), 0) AS minutes,
        coalesce(sum(a.line_booked), 0) AS "bookedValueCents",
        coalesce(sum(a.line_received), 0) AS "receivedCents", coalesce(sum(a.line_refunded), 0) AS "refundedCents",
        coalesce(c."capacityMinutes", 0) AS "capacityMinutes", coalesce(c."occupiedMinutes", 0) AS "occupiedMinutes"
      FROM (
        SELECT location_id, employee_id FROM allocated
        UNION SELECT location_id, employee_id FROM staff_capacity_totals
      ) present
      JOIN scope s ON s.id = present.location_id
      JOIN employees e ON e.id = present.employee_id AND e.organization_id = ${organizationId}
      LEFT JOIN allocated a ON a.employee_id = e.id AND a.location_id = s.id
      LEFT JOIN staff_capacity_totals c ON c.employee_id = e.id AND c.location_id = s.id
      GROUP BY e.id, s.id, s.name, c."capacityMinutes", c."occupiedMinutes"
    ), team AS (
      SELECT id, name, sum(completed) AS completed, sum(minutes) AS minutes,
        sum("receivedCents") AS "receivedCents", sum("refundedCents") AS "refundedCents"
      FROM staff_at_location GROUP BY id, name
    )`}, service_report AS (
      SELECT coalesce(service_id::text, 'unassigned') AS id, coalesce(min(name), 'Unbekannte Leistung') AS name,
        count(*) FILTER (WHERE completed)::int AS completed,
        sum(line_received) AS "receivedCents", sum(line_refunded) AS "refundedCents"
      FROM allocated WHERE completed OR received <> 0 OR refunded <> 0 GROUP BY service_id
    ), customers AS (
      SELECT count(*) FILTER (WHERE period_visit)::int AS new,
        count(*) FILTER (WHERE NOT period_visit)::int AS repeat
      FROM (
        SELECT selected.user_id, EXISTS (SELECT 1 FROM visits v WHERE v.id = first_visit.id) AS period_visit
        FROM (SELECT DISTINCT user_id FROM visits WHERE status = 'completed' AND user_id IS NOT NULL) selected
        CROSS JOIN LATERAL (
          SELECT b.id FROM bookings b JOIN locations l ON l.id = b.location_id
          WHERE b.user_id = selected.user_id AND b.status = 'completed' AND l.organization_id = ${organizationId}
          ORDER BY b.starts_at, b.id LIMIT 1
        ) first_visit
      ) classification
    ), campaign_capture AS (
      SELECT count(*)::int AS captures, coalesce(sum(c.count), 0) AS recipients
      FROM marketing_captures c JOIN marketing_campaigns m ON m.id = c.campaign_id
      WHERE m.organization_id = ${organizationId}
        AND c.created_at >= (${from}::date::timestamp AT TIME ZONE 'Europe/Berlin')
        AND c.created_at < ((${to}::date + 1)::timestamp AT TIME ZONE 'Europe/Berlin')
    )
    SELECT coalesce((SELECT jsonb_agg(b ORDER BY name, id) FROM breakdown b), '[]') AS locations,
      ${staffAnalytics === "upgrade" ? sql`'[]'::jsonb`
        : sql`coalesce((SELECT jsonb_agg(t ORDER BY completed DESC, name, id) FROM team t), '[]')`} AS staff,
      ${staffAnalytics === "upgrade" ? sql`'[]'::jsonb`
        : sql`coalesce((SELECT jsonb_agg(t ORDER BY location, completed DESC, name, id) FROM staff_at_location t), '[]')`} AS "staffByLocation",
      coalesce((SELECT jsonb_agg(s ORDER BY completed DESC, name, id) FROM service_report s), '[]') AS services,
      ${delegated ? sql`'{"new":0,"repeat":0}'::jsonb` : sql`(SELECT to_jsonb(c) FROM customers c)`} AS customers,
      ${delegated ? sql`'{"captures":0,"recipients":0}'::jsonb` : sql`(SELECT to_jsonb(c) FROM campaign_capture c)`} AS marketing
  `);
  const report = result.rows[0]!;
  // Keep the basic report shape for existing clients while withholding restricted metrics.
  const redact = (rows: unknown, keys: string[]) => (rows as Record<string, unknown>[]).map((row) => {
    const safe = { ...row };
    for (const key of keys) if (key in safe) safe[key] = 0;
    return safe;
  });
  const monetary = ["bookedValueCents", "completedValueCents", "outstandingCents", "receivedCents", "refundedCents",
    "voucherAppliedCents", "voucherRestoredCents", "estimatedNoShowFeesCents", "giftSaleReceivedCents", "noShowReceivedCents"];
  const capacity = ["reservedMinutes", "completedServiceMinutes", "availableMinutes", "capacityMinutes", "occupiedMinutes", "utilization"];
  const hidden = [...(revenueAnalytics === "upgrade" ? monetary : []), ...(utilizationAnalytics === "upgrade" ? capacity : [])];
  if (hidden.length) {
    report.locations = redact(report.locations, hidden);
    report.staffByLocation = redact(report.staffByLocation, hidden);
    report.staff = redact(report.staff, hidden);
    report.services = redact(report.services, hidden);
  }
  if (customerAnalytics === "upgrade") report.customers = { new: 0, repeat: 0 };
  if (marketingAnalytics === "upgrade") report.marketing = { captures: 0, recipients: 0 };
  if (selectedIds && Array.isArray(report.locations) && report.locations.length !== selectedIds.length) throw new HttpError(404, "Standort nicht gefunden.");
  if (exporting) {
    const rows = report.locations as Array<{
      name: string; bookings: number; completed: number; cancelled: number;
      noShows: number; receivedCents: number; refundedCents: number;
      bookedValueCents: number; completedValueCents: number; reservedMinutes: number; completedServiceMinutes: number; outstandingCents: number; voucherAppliedCents: number; voucherRestoredCents: number; estimatedNoShowFeesCents: number; giftSaleReceivedCents: number; noShowReceivedCents: number;
    }>;
    const lines = ["Standort;Termine;Abgeschlossen;Storniert;Nicht erschienen;Eingänge (Cent);Erstattungen (Cent);Buchungswert (Cent);Leistungswert abgeschlossen (Cent);Reservierte Minuten;Abgeschlossene Leistungsminuten;Offen (Cent);Gutscheinabzug (Cent);Gutscheinrückbuchung (Cent);Geschätzte No-Show-Gebühren (Cent);Gutscheinverkauf Zahlungseingang (Cent);No-Show Zahlungseingang (Cent)",
      ...rows.map((row) => [csvLabel(row.name), row.bookings, row.completed, row.cancelled,
        row.noShows, row.receivedCents, row.refundedCents, row.bookedValueCents, row.completedValueCents, row.reservedMinutes, row.completedServiceMinutes, row.outstandingCents, row.voucherAppliedCents, row.voucherRestoredCents, row.estimatedNoShowFeesCents, row.giftSaleReceivedCents, row.noShowReceivedCents].join(";"))];
    res.setHeader("Content-Disposition", `attachment; filename="bookity-standortbericht-${from}-${to}.csv"`);
    res.type("text/csv").send("\uFEFF" + lines.join("\r\n") + "\r\n");
    return;
  }
  res.json({ ...report, staffAnalytics, advancedExports: canExportSelected ? advancedExports : "upgrade", multiLocationAnalytics, from, to, currency: "EUR" });
});
