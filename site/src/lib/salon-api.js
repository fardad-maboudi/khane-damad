/**
 * Salon data layer. Visitor calls go through `@/api/plugins/bookings` and Joorchin SDK.
 */
import { useQuery } from "@tanstack/react-query";
import { APP_ID, getBackend, hasBackend, statusOf, withBookingsFallback } from "@/api/joorchin.js";
import { listServices, listResources, listAvailability, bookSlot, myCredits, purchaseServicePackage } from "@/api/plugins/bookings";
import { TEHRAN_TZ, dateKey, dayRange, addDays, todayKey, tehranHour } from "@/lib/fa.js";

const idOf = (row) =>
  row && typeof row === "object" ? String(row._id ?? row.id ?? "") : String(row ?? "");

export function isUnreachable(error) {
  const status = Number(error?.status ?? 0);
  return status === 0 || status === 502 || status === 503 || status === 504;
}

const DEFAULT_SETTINGS = {
  horizonDays: 21,
  cancellationPolicyText:
    "لغو یا جابه‌جایی نوبت تا ۱۲ ساعت قبل از موعد رایگان است. برای پکیج‌های داماد لطفاً حداقل ۴۸ ساعت قبل اطلاع دهید.",
};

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
/* Live backend                                                        */
/* ------------------------------------------------------------------ */

export async function loadCatalog() {
  const [serviceRows, barberRows] = await Promise.all([listServices(), listResources()]);
  const services = [...serviceRows].map(normalizeService).sort((a, b) => a.sortOrder - b.sortOrder);
  const barbers = [...barberRows].map(normalizeBarber).sort((a, b) => a.sortOrder - b.sortOrder);
  return { services, barbers };
}

async function fetchSlots({ from, to, serviceId, resourceId }) {
  const rows = await listAvailability({ from, to, serviceId, resourceId });
  return Array.isArray(rows) ? rows : [];
}

/** Days that still have at least one free slot for this service/barber. */
export async function loadRangeSlots({ serviceId, resourceId, days }) {
  const first = todayKey();
  const last = addDays(first, days);
  const slots = await fetchSlots({ from: dayRange(first).from, to: dayRange(last).from, serviceId, resourceId });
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
export async function loadDayTimes({ serviceId, barberIds, dayKey }) {
  const { from, to } = dayRange(dayKey);
  const all = await fetchSlots({ from, to });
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
export async function createAppointment({ option, startsAt, endsAt, service, barber, customer }) {
  try {
    const result = await bookSlot({
      slotId: option.slotId,
      customerName: customer.name,
      customerPhone: customer.phone,
      notes: customer.note || undefined,
      creditId: customer.creditId || undefined,
    });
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
    });
    return { id, status, paidWithCredit: Boolean(customer.creditId) };
  } catch (error) {
    const status = statusOf(error);
    if (status === 409) {
      error.kind = /ظرفیت|هم‌پوشانی|گذشته/.test(String(error.message)) ? "taken" : "rejected";
    } else if (status === 404) {
      error.kind = "stale";
    } else if (status === 429) {
      error.kind = "busy";
    } else if (isUnreachable(error)) {
      error.kind = "offline";
    }
    throw error;
  }
}

/* ------------------------------------------------------------------ */
/* Packages and credits                                                */
/* ------------------------------------------------------------------ */

export async function buyPackage({ service, customer }) {
  const credit = await purchaseServicePackage(service.id, {
    customerName: customer.name,
    customerPhone: customer.phone,
  });
  return {
    id: idOf(credit),
    sessions: Number(credit.totalSessions) || service.package?.sessions || 0,
  };
}

export async function loadMyCredits(serviceId, phone) {
  try {
    const rows = await myCredits(phone ? { phone } : {});
    const list = Array.isArray(rows) ? rows : rows?.items ?? [];
    return list
      .filter((c) => {
        if (Number(c.remainingSessions) <= 0) return false;
        const sids = Array.isArray(c.serviceIds)
          ? c.serviceIds.map(idOf).filter(Boolean)
          : c.serviceId
            ? [idOf(c.serviceId)]
            : [];
        return !sids.length || sids.includes(String(serviceId));
      })
      .map((c) => ({
        id: idOf(c),
        remaining: Number(c.remainingSessions),
        total: Number(c.totalSessions),
        phone: c.clientPhone || c.phone || "",
      }));
  } catch {
    return [];
  }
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
  if (!hasBackend) return { items: [] };
  const client = await getBackend();
  if (!client) return { items: [] };

  const [pluginRes, entityRes] = await Promise.allSettled([
    fetchReviewsFromPlugin(client),
    client.entities.review.list("-created_at", 200),
  ]);

  const rows = [];
  if (pluginRes.status === "fulfilled") {
    rows.push(...extractRows(pluginRes.value));
  } else {
    const status = statusOf(pluginRes.reason);
    if (![400, 401, 403, 404, 405].includes(status) && entityRes.status !== "fulfilled") {
      throw pluginRes.reason;
    }
  }

  if (entityRes.status === "fulfilled") {
    rows.push(...extractRows(entityRes.value));
  } else if (pluginRes.status !== "fulfilled") {
    const status = statusOf(entityRes.reason);
    if (![403, 404].includes(status)) {
      throw entityRes.reason;
    }
  }

  const seen = new Set();
  const items = rows
    .filter((row) => row?.active !== false && row?.approved !== false && row?.published !== false && row?.status !== "rejected" && row?.status !== "pending")
    .sort((a, b) => new Date(b?.createdAt ?? 0).getTime() - new Date(a?.createdAt ?? 0).getTime())
    .map(normalizeReview)
    .filter((item) => {
      if (!item.text) return false;
      if (item.id && seen.has(item.id)) return false;
      if (item.id) seen.add(item.id);
      return true;
    });
  return { items };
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
  if (!hasBackend) return { items: [] };
  const client = await getBackend();
  if (!client) return { items: [] };
  try {
    const payload = await client.entities.portfolio.list("created_at", 200);
    const rows = extractRows(payload);
    const items = rows
      .filter((row) => row?.active !== false)
      .sort((a, b) => (Number(a?.sortOrder) || 0) - (Number(b?.sortOrder) || 0))
      .map(normalizePortfolioItem)
      .filter((item) => item.image);
    return { items };
  } catch (error) {
    if ([403, 404].includes(statusOf(error))) return { items: [] };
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

export async function loadBookingSettings() {
  if (!hasBackend) return DEFAULT_SETTINGS;
  try {
    const row = await withBookingsFallback(
      (client) => client.site.plugin("bookings").action("settings"),
      async (client) => {
        const list = await client.entities.booking_setting.list(undefined, 1);
        return Array.isArray(list) ? list[0] : null;
      },
    );
    const data = row?.settings ?? row;
    if (!data || typeof data !== "object") return DEFAULT_SETTINGS;
    return {
      ...DEFAULT_SETTINGS,
      ...data,
      horizonDays: Math.max(1, Number(data.horizonDays) || DEFAULT_SETTINGS.horizonDays),
      cancellationPolicyText: data.cancellationPolicyText || DEFAULT_SETTINGS.cancellationPolicyText,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function useBookingSettings() {
  return useQuery({
    queryKey: ["salon", "settings"],
    queryFn: loadBookingSettings,
    staleTime: 60_000,
    initialData: DEFAULT_SETTINGS,
  });
}
