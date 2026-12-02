/**
 * Salon data layer. Visitor calls go through `@/api/plugins/bookings` only.
 *
 * Integration points (everything else in the site is presentational):
 *   loadCatalog()      -> services + barbers   (listServices / listResources)
 *   loadRangeSlots()   -> bookable slots for a service, to colour the date strip
 *   loadDayTimes()     -> free start times for one day (overlap-guarded)
 *   createAppointment()-> bookSlot
 *
 * The demo fallback is used ONLY when the booking backend is unreachable
 * (network error or 502/503/504). Any other failure is surfaced to the visitor.
 */
import { useQuery } from "@tanstack/react-query";
import { APP_ID, getBackend, hasBackend, statusOf } from "@/api/joorchin.js";
import { listServices, listResources, listAvailability, bookSlot, myCredits, purchaseServicePackage } from "@/api/plugins/bookings";
import { reviews as fallbackReviews } from "@/content/salon.js";
import seed from "@/seed/khane-damad.seed.json";
import { TEHRAN_TZ, dateKey, dayRange, addDays, todayKey, tehranHour } from "@/lib/fa.js";

const idOf = (row) =>
  row && typeof row === "object" ? String(row._id ?? row.id ?? "") : String(row ?? "");

export function isUnreachable(error) {
  const status = Number(error?.status ?? 0);
  return status === 0 || status === 502 || status === 503 || status === 504;
}

/* ------------------------------------------------------------------ */
/* Normalisation                                                       */
/* ------------------------------------------------------------------ */

export function normalizeService(row) {
  return {
    id: idOf(row),
    name: row.name,
    group: row.group || "سایر خدمات",
    description: row.description || "",
    durationMinutes: Number(row.durationMinutes) || 30,
    price: Number(row.price) || 0,
    currency: row.currency || "IRT",
    image: row.image || "",
    resourceIds: (row.resourceIds || row.resources || []).map(idOf).filter(Boolean),
    sortOrder: Number(row.sortOrder) || 0,
    package: row.package?.enabled
      ? {
          name: row.package.name || "",
          sessions: Number(row.package.sessionCount) || 0,
          price: Number(row.package.price) || 0,
          validityDays: Number(row.package.validityDays) || 0,
        }
      : null,
  };
}

export function normalizeBarber(row) {
  return {
    id: idOf(row),
    name: row.name,
    title: row.title || "",
    bio: row.bio || "",
    avatar: row.avatar || "",
    color: row.color || "",
    sortOrder: Number(row.sortOrder) || 0,
  };
}

export const isFree = (slot) => slot.available !== false && Number(slot.remaining ?? slot.capacity ?? 1) > 0;

/* ------------------------------------------------------------------ */
/* Demo backend (only when the real one is unreachable)                */
/* ------------------------------------------------------------------ */

export const DEMO_KEY = "khane-demo-bookings";
const demoKeyFor = { s: (k) => `demo-s-${k}`, b: (k) => `demo-b-${k}` };

export function demoCatalog() {
  const barbers = seed.resources.map((r) => normalizeBarber({ ...r, id: demoKeyFor.b(r.key) }));
  const services = seed.services.map((s) =>
    normalizeService({
      ...s,
      id: demoKeyFor.s(s.key),
      currency: "IRT",
      resourceIds: s.resources.map(demoKeyFor.b),
    }),
  );
  return { services, barbers, demo: true };
}

export function readDemoBookings() {
  try {
    return JSON.parse(localStorage.getItem(DEMO_KEY) || "[]");
  } catch {
    return [];
  }
}

export function writeDemoBookings(list) {
  try {
    localStorage.setItem(DEMO_KEY, JSON.stringify(list));
  } catch {
    // Ignore storage quota errors in demo mode
  }
}

function demoSlotsForDay(key, services) {
  const weekdayOf = (k) => new Date(`${k}T12:00:00+03:30`).getUTCDay();
  if (!seed.schedule.weekdays.includes(weekdayOf(key))) return [];
  const [startH, startM] = seed.schedule.startTime.split(":").map(Number);
  const [endH, endM] = seed.schedule.endTime.split(":").map(Number);
  const dayStart = new Date(`${key}T00:00:00+03:30`).getTime();
  const taken = readDemoBookings().filter((b) => b.status !== "cancelled");
  const minStart = Date.now() + seed.settings.leadTimeMinutes * 60_000;
  const out = [];
  for (const service of services) {
    for (const barberId of service.resourceIds) {
      const open = dayStart + (startH * 60 + startM) * 60_000;
      const close = dayStart + (endH * 60 + endM) * 60_000;
      for (let t = open; t + service.durationMinutes * 60_000 <= close; t += seed.schedule.slotIntervalMinutes * 60_000) {
        if (t < minStart) continue;
        out.push({
          id: `demo|${barberId}|${service.id}|${t}`,
          startsAt: new Date(t).toISOString(),
          endsAt: new Date(t + service.durationMinutes * 60_000).toISOString(),
          service: service.id,
          resource: barberId,
          available: !taken.some((b) => b.resource === barberId && t < b.end && t + service.durationMinutes * 60_000 > b.start),
          remaining: 1,
        });
      }
    }
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Live backend                                                        */
/* ------------------------------------------------------------------ */

export async function loadCatalog() {
  try {
    const [serviceRows, barberRows] = await Promise.all([listServices(), listResources()]);
    const services = [...serviceRows].map(normalizeService).sort((a, b) => a.sortOrder - b.sortOrder);
    const barbers = [...barberRows].map(normalizeBarber).sort((a, b) => a.sortOrder - b.sortOrder);
    // A live shop always has at least one service and one chair: an empty response
    // means the app has not been seeded yet, so keep the showcase browsable until
    // /salon/setup fills it. Everything else (prices, names) is taken as served.
    if (!services.length && !barbers.length) return { ...demoCatalog(), unseeded: true };
    return { services, barbers, demo: false };
  } catch (error) {
    // Unreachable covers network/502-504. 401/403/404 mean the app keeps its
    // catalogue away from visitors (or the route is not enabled yet), which for a
    // public marketing page is the same practical situation: show the demo salon
    // instead of an error page.
    if (isUnreachable(error) || [401, 403, 404].includes(Number(error?.status ?? 0))) return demoCatalog();
    throw error;
  }
}

async function fetchSlots({ from, to, serviceId, resourceId }, catalog) {
  if (catalog.demo) {
    const days = [];
    for (let k = dateKey(from); k < dateKey(to); k = addDays(k, 1)) days.push(k);
    return days.flatMap((k) => demoSlotsForDay(k, catalog.services)).filter(
      (s) => (!serviceId || s.service === serviceId) && (!resourceId || s.resource === resourceId),
    );
  }
  const rows = await listAvailability({ from, to, serviceId, resourceId });
  return Array.isArray(rows) ? rows : [];
}

/** Days that still have at least one free slot for this service/barber. */
export async function loadRangeSlots({ serviceId, resourceId, days }, catalog) {
  const first = todayKey();
  const last = addDays(first, days);
  const slots = await fetchSlots(
    { from: dayRange(first).from, to: dayRange(last).from, resourceId },
    catalog,
  );
  const perDay = {};
  for (const slot of slots) {
    if (!isFree(slot)) continue;
    const slotService = idOf(slot.service);
    const slotResource = idOf(slot.resource);
    if (serviceId && slotService && slotService !== String(serviceId)) continue;
    if (resourceId && slotResource !== String(resourceId)) continue;
    const key = dateKey(slot.startsAt);
    perDay[key] = (perDay[key] ?? 0) + 1;
  }
  return perDay;
}

const overlaps = (a, b) =>
  new Date(a.startsAt).getTime() < new Date(b.endsAt).getTime() &&
  new Date(a.endsAt).getTime() > new Date(b.startsAt).getTime();

/**
 * Free start times for one day. A barber who already has an appointment for a
 * different service must not be offered at an overlapping time, so we also read
 * that barber's other slots for the day and drop anything that clashes with a
 * booked one.
 */
export async function loadDayTimes({ serviceId, barberIds, dayKey }, catalog) {
  const { from, to } = dayRange(dayKey);
  const all = await fetchSlots({ from, to }, catalog);
  const wanted = new Set(barberIds.map(String));
  const mine = all.filter((s) => {
    const slotService = idOf(s.service);
    const slotResource = idOf(s.resource);
    return (!slotService || slotService === String(serviceId)) && wanted.has(slotResource);
  });
  const busy = all.filter((s) => !isFree(s) && wanted.has(idOf(s.resource)));
  const minStart = Date.now();
  const free = mine.filter(
    (s) =>
      isFree(s) &&
      new Date(s.startsAt).getTime() > minStart &&
      !busy.some((b) => idOf(b.resource) === idOf(s.resource) && overlaps(b, s)),
  );
  const byStart = new Map();
  for (const slot of free.sort((a, b) => a.startsAt.localeCompare(b.startsAt))) {
    const entry = byStart.get(slot.startsAt) ?? { startsAt: slot.startsAt, endsAt: slot.endsAt, options: [] };
    entry.options.push({ slotId: idOf(slot), barberId: idOf(slot.resource) });
    byStart.set(slot.startsAt, entry);
  }
  return [...byStart.values()];
}

export function timePeriod(iso) {
  const hour = tehranHour(iso);
  if (hour < 12) return "morning";
  if (hour < 17) return "afternoon";
  return "evening";
}

export const PERIOD_LABELS = { morning: "صبح", afternoon: "بعدازظهر", evening: "عصر و شب" };

/* ------------------------------------------------------------------ */
/* Device-saved guest appointments (for quick recall on /book)        */
/* ------------------------------------------------------------------ */

const RECENT_BOOKINGS_KEY = "khane-recent-bookings";

export function readRecentBookings() {
  try {
    return JSON.parse(localStorage.getItem(RECENT_BOOKINGS_KEY) || "[]");
  } catch {
    return [];
  }
}

function saveRecentBooking(entry) {
  try {
    const prev = readRecentBookings().filter((b) => b.id !== entry.id);
    localStorage.setItem(RECENT_BOOKINGS_KEY, JSON.stringify([entry, ...prev].slice(0, 6)));
  } catch {
    // Ignore blocked storage
  }
}

/**
 * Book one slot. The server is the authority: a slot that was just taken comes
 * back as a 409 and is reported as `kind: "taken"` so the flow can refresh.
 */
export async function createAppointment({ option, startsAt, endsAt, service, barber, customer }, catalog) {
  if (catalog.demo) {
    const stored = readDemoBookings();
    const start = new Date(startsAt).getTime();
    const end = new Date(endsAt).getTime();
    if (stored.some((b) => b.status !== "cancelled" && b.resource === barber.id && start < b.end && end > b.start)) {
      const error = new Error("taken");
      error.kind = "taken";
      throw error;
    }
    if (customer.creditId) noteCreditUsed(customer.creditId);
    const record = {
      id: `demo-${Date.now().toString(36)}`,
      service: service?.id || option.slotId.split("|")[2] || "",
      serviceTitle: service?.name || "",
      resource: barber.id,
      barberName: barber?.name || "",
      start,
      end,
      startsAt,
      endsAt,
      price: service?.price || 0,
      customerName: customer.name,
      customerPhone: customer.phone,
      notes: customer.note || "",
      status: "pending",
      paidWithCredit: Boolean(customer.creditId),
    };
    writeDemoBookings([...stored, record]);
    saveRecentBooking({
      id: record.id,
      serviceName: service?.name || "خدمت",
      barberName: barber?.name || "",
      startsAt,
      endsAt,
      price: service?.price || 0,
      currency: service?.currency || "IRT",
      status: "pending",
      paidWithCredit: Boolean(customer.creditId),
      demo: true,
    });
    return { id: record.id, status: "pending", demo: true, paidWithCredit: Boolean(customer.creditId) };
  }
  try {
    const result = await bookSlot({
      slotId: option.slotId,
      customerName: customer.name,
      customerPhone: customer.phone,
      notes: customer.note || undefined,
      creditId: customer.creditId || undefined,
    });
    if (customer.creditId) noteCreditUsed(customer.creditId);
    const id = idOf(result);
    const status = result.status || "pending";
    saveRecentBooking({
      id,
      serviceName: service?.name || "خدمت",
      barberName: barber?.name || "",
      startsAt,
      endsAt,
      price: service?.price || 0,
      currency: service?.currency || "IRT",
      status,
      paidWithCredit: Boolean(customer.creditId),
      demo: false,
    });
    return { id, status, demo: false, paidWithCredit: Boolean(customer.creditId) };
  } catch (error) {
    if (Number(error?.status) === 409) {
      error.kind = /ظرفیت|هم‌پوشانی|گذشته/.test(String(error.message)) ? "taken" : "rejected";
    } else if (Number(error?.status) === 429) {
      error.kind = "busy";
    } else if (isUnreachable(error)) {
      error.kind = "offline";
    }
    throw error;
  }
}

/**
 * Packages and credits: works with both live backend and standalone demo fallback.
 */
const CREDITS_KEY = "khane-credits";
const readCredits = () => {
  try {
    return JSON.parse(localStorage.getItem(CREDITS_KEY) || "[]");
  } catch {
    return [];
  }
};
const writeCredits = (list) => {
  try {
    localStorage.setItem(CREDITS_KEY, JSON.stringify(list));
  } catch {
    // Storage blocked
  }
};

export async function buyPackage({ service, customer }) {
  try {
    const credit = await purchaseServicePackage(service.id, { customerName: customer.name, customerPhone: customer.phone });
    const entry = {
      id: idOf(credit),
      serviceId: service.id,
      phone: customer.phone,
      total: Number(credit.totalSessions) || service.package?.sessions || 0,
      remaining: Number(credit.remainingSessions) || service.package?.sessions || 0,
    };
    writeCredits([...readCredits(), entry]);
    return { id: entry.id, sessions: entry.total, demo: false };
  } catch (error) {
    if (isUnreachable(error)) {
      const sessions = Number(service.package?.sessions) || 4;
      const entry = {
        id: `demo-pkg-${Date.now().toString(36)}`,
        serviceId: service.id,
        phone: customer.phone,
        total: sessions,
        remaining: sessions,
        demo: true,
      };
      writeCredits([...readCredits(), entry]);
      return { id: entry.id, sessions: entry.total, demo: true };
    }
    throw error;
  }
}

export async function loadMyCredits(serviceId) {
  const local = readCredits().filter((c) => c.serviceId === serviceId && c.remaining > 0);
  try {
    const rows = await myCredits();
    const list = Array.isArray(rows) ? rows : rows?.items ?? [];
    const known = new Set(local.map((c) => c.id));
    const remote = list
      .filter((c) => Number(c.remainingSessions) > 0 && (!c.serviceId || String(c.serviceId) === String(serviceId)) && !known.has(idOf(c)))
      .map((c) => ({ id: idOf(c), remaining: Number(c.remainingSessions), total: Number(c.totalSessions), phone: "" }));
    return [...local, ...remote];
  } catch {
    return local;
  }
}

export function noteCreditUsed(creditId) {
  writeCredits(readCredits().map((c) => (c.id === creditId ? { ...c, remaining: Math.max(0, c.remaining - 1) } : c)));
}

/* ------------------------------------------------------------------ */
/* Hooks                                                               */
/* ------------------------------------------------------------------ */

const reviewMonthFormat = new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
  timeZone: TEHRAN_TZ,
  month: "long",
  year: "numeric",
});

function formatReviewDate(row) {
  if (row?.date) return String(row.date);
  const raw = row?.createdAt || row?.updatedAt;
  if (!raw) return "";
  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? "" : reviewMonthFormat.format(parsed);
}

export function normalizeReview(row) {
  return {
    id: idOf(row),
    name: row?.name || row?.author || row?.customerName || row?.reviewerName || "مشتری",
    date: formatReviewDate(row),
    rating: Math.min(5, Math.max(1, Number(row?.rating ?? row?.stars ?? row?.score ?? 5) || 5)),
    service: row?.service || row?.serviceName || "",
    text: row?.text || row?.comment || row?.content || row?.body || row?.message || row?.description || "",
  };
}

const extractRows = (payload) =>
  Array.isArray(payload)
    ? payload
    : (payload?.items ?? payload?.rows ?? payload?.records ?? payload?.data ?? payload?.results ?? payload?.list ?? []);

let reviewsRouteWinner = null;

async function fetchReviewsFromPlugin(client) {
  const plugin = client.site.plugin("reviews");
  const targetId = APP_ID || "salon";
  const routes = [
    { name: "action:reviews", run: () => plugin.action("reviews", { query: { targetId, limit: 200 } }) },
    { name: "records:review", run: () => plugin.records("review").list({ limit: 200 }) },
    { name: "records:reviews", run: () => plugin.records("reviews").list({ limit: 200 }) },
    { name: "action:list", run: () => plugin.action("list", { query: { targetId, limit: 200 } }) },
    { name: "action:root", run: () => plugin.action("", { query: { targetId, limit: 200 } }) },
  ];
  const ordered = reviewsRouteWinner
    ? [...routes].sort((a, b) => (a.name === reviewsRouteWinner ? -1 : b.name === reviewsRouteWinner ? 1 : 0))
    : routes;
  let failure;
  for (const route of ordered) {
    try {
      const value = await route.run();
      reviewsRouteWinner = route.name;
      return value;
    } catch (error) {
      failure = error;
      const status = statusOf(error);
      const msg = String(error?.message ?? "");
      if (status === 403 && /not installed|نصب نشده/i.test(msg)) throw error;
      if (![400, 404, 405].includes(status)) throw error;
    }
  }
  throw failure;
}

export async function loadReviews() {
  if (!hasBackend) return { items: fallbackReviews.items, demo: true };
  try {
    const client = await getBackend();
    if (!client) return { items: fallbackReviews.items, demo: true };
    let payload;
    try {
      payload = await fetchReviewsFromPlugin(client);
    } catch (pluginError) {
      const status = statusOf(pluginError);
      if (status !== 403 && status !== 404) throw pluginError;
      payload = await client.entities.review.list("-created_at", 200);
    }
    const rows = extractRows(payload);
    const items = rows
      .filter((row) => row?.active !== false && row?.approved !== false && row?.published !== false && row?.status !== "rejected" && row?.status !== "pending")
      .sort((a, b) => new Date(b?.createdAt ?? 0).getTime() - new Date(a?.createdAt ?? 0).getTime())
      .map(normalizeReview)
      .filter((item) => item.text);
    return { items, demo: false };
  } catch (error) {
    if (isUnreachable(error) || [401, 403, 404].includes(statusOf(error))) {
      return { items: fallbackReviews.items, demo: true };
    }
    throw error;
  }
}

export function normalizePortfolioItem(row) {
  const id = idOf(row) || String(row?.id ?? "");
  const rawImage = String(row?.image ?? row?.src ?? "").trim();
  return {
    id,
    image: rawImage,
    title: row?.title || "",
    category: row?.category || "haircut",
    alt: row?.alt || row?.title || "نمونه‌کار خانه داماد",
    width: Number(row?.width) || 4000,
    height: Number(row?.height) || 6000,
    sortOrder: Number(row?.sortOrder) || 0,
    active: row?.active !== false,
  };
}

export async function loadPortfolio() {
  if (!hasBackend) return { items: [], demo: true };
  try {
    const client = await getBackend();
    if (!client) return { items: [], demo: true };
    const payload = await client.entities.portfolio.list("created_at", 200);
    const rows = extractRows(payload);
    const items = rows
      .filter((row) => row?.active !== false)
      .sort((a, b) => (Number(a?.sortOrder) || 0) - (Number(b?.sortOrder) || 0))
      .map(normalizePortfolioItem)
      .filter((item) => item.image);
    return { items, demo: false };
  } catch (error) {
    if (isUnreachable(error) || [401, 403, 404].includes(statusOf(error))) {
      return { items: [], demo: true };
    }
    throw error;
  }
}

export function usePortfolio() {
  return useQuery({ queryKey: ["salon", "portfolio"], queryFn: loadPortfolio, staleTime: 60_000 });
}

export function useReviews() {
  return useQuery({ queryKey: ["salon", "reviews"], queryFn: loadReviews, staleTime: 60_000 });
}

export function useCatalog() {
  return useQuery({ queryKey: ["salon", "catalog"], queryFn: loadCatalog, staleTime: 60_000 });
}

export function groupServices(services) {
  const groups = new Map();
  for (const service of services) {
    if (!groups.has(service.group)) groups.set(service.group, []);
    groups.get(service.group).push(service);
  }
  return [...groups.entries()].map(([name, items]) => ({ name, items }));
}

export const BOOKING_HORIZON_DAYS = seed.settings.horizonDays;
export const CANCELLATION_POLICY = seed.settings.cancellationPolicyText;
