import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod/v4";
import { HttpError } from "../lib/http-error";

export const geocodeInput = z.strictObject({
  street: z.string().trim().min(1).max(150),
  houseNumber: z.string().trim().min(1).max(20),
  postalCode: z.string().regex(/^\d{5}$/),
  city: z.string().trim().min(1).max(100),
});

const providerResult = z.object({
  lat: z.number().min(-90).max(90), lon: z.number().min(-180).max(180),
  formatted: z.string().max(512), result_type: z.string(), country_code: z.string(),
  street: z.string().optional(), city: z.string().optional(), postcode: z.string().optional(),
  housenumber: z.string().optional(),
  district: z.string().optional(), suburb: z.string().optional(),
  rank: z.object({ confidence_building_level: z.number().optional() }).optional(),
});

const normalize = (value: string | undefined) => value?.normalize("NFKC").toLocaleLowerCase("de-DE").replace(/\s+/gu, "").trim();

type Address = z.infer<typeof geocodeInput>;

function signature(key: string, orgId: string, address: Address, latitude: number, longitude: number, expiry: number) {
  return createHmac("sha256", key).update(JSON.stringify([
    orgId, address.street.trim(), address.houseNumber.trim(), address.postalCode, address.city.trim(),
    latitude, longitude, expiry,
  ])).digest("hex");
}

export function confirmsBuilding(orgId: string, address: Address, latitude: number, longitude: number, token: string) {
  const key = process.env.GEOAPIFY_API_KEY?.trim();
  const match = /^(\d{13})\.([a-f0-9]{64})$/.exec(token);
  if (!key || !match || Number(match[1]) < Date.now()) return false;
  const expected = signature(key, orgId, address, latitude, longitude, Number(match[1]));
  return timingSafeEqual(Buffer.from(match[2]!, "hex"), Buffer.from(expected, "hex"));
}

export async function geocodeAddress(orgId: string, address: Address) {
  const apiKey = process.env.GEOAPIFY_API_KEY?.trim();
  if (!apiKey) throw new HttpError(503, "Automatische Adressprüfung ist derzeit nicht eingerichtet.", "GEOCODER_UNAVAILABLE");
  const url = new URL("https://api.geoapify.com/v1/geocode/search");
  url.search = new URLSearchParams({
    text: `${address.street} ${address.houseNumber}, ${address.postalCode} ${address.city}, Deutschland`,
    filter: "countrycode:de", lang: "de", limit: "5", format: "json", apiKey,
  }).toString();
  let payload: unknown;
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(3500), redirect: "error" });
    if (!response.ok) throw new Error("Geocoder request failed");
    payload = await response.json();
  } catch {
    throw new HttpError(503, "Die Adressprüfung ist gerade nicht erreichbar.", "GEOCODER_UNAVAILABLE");
  }
  const parsed = z.object({ results: z.array(z.unknown()).max(5) }).safeParse(payload);
  if (!parsed.success) throw new HttpError(503, "Die Adressprüfung ist gerade nicht erreichbar.", "GEOCODER_UNAVAILABLE");
  const matches = parsed.data.results.flatMap((item) => {
    const candidate = providerResult.safeParse(item);
    if (!candidate.success) return [];
    const result = candidate.data;
    if (result.result_type !== "building" || result.country_code !== "de" || result.postcode !== address.postalCode
      || normalize(result.street) !== normalize(address.street) || normalize(result.city) !== normalize(address.city)
      || normalize(result.housenumber) !== normalize(address.houseNumber) || (result.rank?.confidence_building_level ?? 0) < 0.8) return [];
    const expiry = Date.now() + 15 * 60_000;
    const token = `${expiry}.${signature(apiKey, orgId, address, result.lat, result.lon, expiry)}`;
    return [{ latitude: result.lat, longitude: result.lon, label: result.formatted, quality: "building" as const, token }];
  });
  return { matches };
}

export const suggestionInput = geocodeInput.pick({ street: true, houseNumber: true, postalCode: true }).extend({
  street: z.string().trim().min(3).max(150),
  houseNumber: z.string().trim().max(20).default(""),
});

export async function suggestAddresses(orgId: string, search: z.infer<typeof suggestionInput>) {
  const apiKey = process.env.GEOAPIFY_API_KEY?.trim();
  if (!apiKey) throw new HttpError(503, "Automatische Adressvorschläge sind derzeit nicht eingerichtet.", "GEOCODER_UNAVAILABLE");
  const url = new URL("https://api.geoapify.com/v1/geocode/autocomplete");
  url.search = new URLSearchParams({
    text: [search.street, search.houseNumber, search.postalCode].filter(Boolean).join(" "),
    filter: "countrycode:de", lang: "de", format: "json", limit: "5", apiKey,
  }).toString();
  let payload: unknown;
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(3500), redirect: "error" });
    if (!response.ok) throw new Error("Geocoder request failed");
    payload = await response.json();
  } catch {
    throw new HttpError(503, "Adressvorschläge sind gerade nicht erreichbar.", "GEOCODER_UNAVAILABLE");
  }
  const parsed = z.object({ results: z.array(z.unknown()).max(5) }).safeParse(payload);
  if (!parsed.success) throw new HttpError(503, "Adressvorschläge sind gerade nicht erreichbar.", "GEOCODER_UNAVAILABLE");
  const candidates = parsed.data.results.flatMap((item) => {
    const parsedResult = providerResult.safeParse(item);
    if (!parsedResult.success) return [];
    const result = parsedResult.data;
    const address = geocodeInput.omit({ houseNumber: true }).safeParse({
      street: result.street, postalCode: result.postcode, city: result.city,
    });
    if (!address.success || address.data.postalCode !== search.postalCode || result.country_code !== "de"
      || !["street", "building"].includes(result.result_type)) return [];
    const exact = result.result_type === "building" && !!search.houseNumber
      && normalize(result.housenumber) === normalize(search.houseNumber)
      && normalize(result.street) === normalize(search.street)
      && (result.rank?.confidence_building_level ?? 0) >= 0.8;
    return [{ ...address.data, houseNumber: exact ? result.housenumber!.trim() : search.houseNumber,
      district: (result.suburb || result.district || "").trim().slice(0, 100),
      result, exact }];
  });
  const distinctBuildings = new Set(candidates.filter(({ exact }) => exact).map(({ result }) => JSON.stringify([result.lat, result.lon])));
  const suggestions = new Map<string, Address & { district: string; label: string; position?: { latitude: number; longitude: number; token: string } }>();
  for (const { result, exact, district, ...address } of candidates) {
    const id = JSON.stringify([address.postalCode, address.city, district, address.street, address.houseNumber]);
    if (suggestions.get(id)?.position) continue;
    const label = [address.street + (exact ? " " + address.houseNumber : ""), address.postalCode + " " + address.city, district].filter(Boolean).join(" · ");
    const expiry = Date.now() + 15 * 60_000;
    const position = exact && distinctBuildings.size === 1 ? {
      latitude: result.lat, longitude: result.lon,
      token: `${expiry}.${signature(apiKey, orgId, address, result.lat, result.lon, expiry)}`,
    } : undefined;
    suggestions.set(id, { ...address, district, label, position });
  }
  return [...suggestions.values()];
}
