/**
 * Visitor booking seam — uses the `bookings` plugin when installed, and
 * seamlessly falls back to `client.entities` when models are seeded directly
 * from `models.json` in Joorchin Studio.
 */
import {
  isUnreachable,
  readBookingSession,
  rememberBookingSession,
  statusOf,
  withBookingsFallback,
} from "@/api/joorchin.js";

const PLUGIN = "bookings";

const idOf = (row) => (row && typeof row === "object" ? String(row._id ?? row.id ?? "") : String(row ?? ""));

const asList = (payload) =>
  Array.isArray(payload) ? payload : (payload?.items ?? payload?.rows ?? payload?.records ?? payload?.data ?? []);

const listIn = (payload) =>
  Array.isArray(payload)
    ? payload
    : (payload?.slots ?? payload?.items ?? payload?.rows ?? payload?.records ?? payload?.data ?? null);

const toIso = (value) => {
  if (value == null || value === "") return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value.toISOString();
  if (typeof value === "number") return new Date(value).toISOString();
  // BSON/Mongo wrappers such as `{ $date: … }` or `{ iso: … }`.
  if (typeof value === "object") return toIso(value.$date ?? value.iso ?? value.value ?? null);
  const text = String(value);
  const parsed = new Date(text.length <= 10 ? `${text}T00:00:00.000Z` : text);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
};

/** `service`/`resource` arrive as an id, a populated row, or a wrapped id. */
const refId = (value) => {
  if (value == null) return "";
  if (typeof value === "object") return String(value._id ?? value.id ?? value.$id ?? "");
  return String(value);
};

/**
 * Slots are normalised here rather than trusted.
 *
 * `client.bookings.listAvailability` hands the whole body to a strict Zod
 * contract; a slot without `capacity`, a BSON `$date`, or an enveloped body makes
 * it throw, and a perfectly good 200 turns into "دریافت زمان‌ها ممکن نشد" in the
 * UI with nothing red in the network tab. The calendar only needs a start, an
 * end and a capacity, so we keep the rows that have those and drop the rest.
 */
function normalizeSlots(payload) {
  let rows = listIn(payload);
  if (rows && !Array.isArray(rows)) rows = listIn(rows); // one level of { data: { slots } }
  if (!Array.isArray(rows)) {
    if (import.meta.env?.DEV && payload != null) {
      console.warn("[joorchin] availability: no slot array in payload", payload);
    }
    return [];
  }
  const slots = [];
  for (const row of rows) {
    const startsAt = toIso(row?.startsAt ?? row?.start);
    const endsAt = toIso(row?.endsAt ?? row?.end);
    if (!startsAt || !endsAt) continue;
    const capacity = Number(row.capacity ?? row.capacityTotal ?? row.remaining ?? 1);
    slots.push({
      ...row,
      id: String(row.id ?? row._id ?? ""),
      _id: String(row._id ?? row.id ?? ""),
      startsAt,
      endsAt,
      capacity: Number.isFinite(capacity) ? capacity : 1,
      available: row.available !== false,
      service: refId(row.service),
      resource: refId(row.resource),
    });
  }
  if (import.meta.env?.DEV && slots.length !== rows.length) {
    console.warn("[joorchin] availability: kept", slots.length, "of", rows.length, "rows; sample:", rows[0]);
  }
  if (import.meta.env?.DEV && slots.length && !globalThis.__joorchinSlotSample) {
    globalThis.__joorchinSlotSample = true;
    console.info("[joorchin] availability sample slot:", slots[0]);
  }
  return slots;
}

function ensureGuestSession(explicit) {
  const existing = explicit ?? readBookingSession();
  if (existing) return existing;
  const generated =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `guest-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  rememberBookingSession(generated);
  return generated;
}

/*
 * The plugin answers catalogue reads both as a service action
 * (`/plugins/bookings/services`) and as plugin records
 * (`/plugins/bookings/data/booking_service`). Probe once and keep the winner.
 */
const routeCache = new Map();

async function firstPluginRoute(client, key, routes) {
  const plugin = client.site.plugin(PLUGIN);
  const winner = routeCache.get(key);
  const ordered = winner
    ? [...routes].sort((a, b) => (a.name === winner ? -1 : b.name === winner ? 1 : 0))
    : routes;
  let failure;
  for (const route of ordered) {
    try {
      const value = await route.run(plugin);
      routeCache.set(key, route.name);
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

/* ---------------------------------------------------------------- catalogue */

export function listServices() {
  return withBookingsFallback(
    (client) =>
      firstPluginRoute(client, "services", [
        { name: "action", run: (p) => p.action("services", { query: { active: true } }) },
        { name: "records", run: (p) => p.records("booking_service").list({ filter: { active: true }, limit: 200 }) },
      ]).then(asList),
    (client) => client.entities.booking_service.filter({ active: true }, "sortOrder", 200).then(asList),
  );
}

export function listResources() {
  return withBookingsFallback(
    (client) =>
      firstPluginRoute(client, "resources", [
        { name: "records", run: (p) => p.records("booking_resource").list({ filter: { active: true }, limit: 200 }) },
        { name: "action", run: (p) => p.action("resources", { query: { active: true } }) },
      ]).then(asList),
    (client) => client.entities.booking_resource.filter({ active: true }, "sortOrder", 200).then(asList),
  );
}

/* -------------------------------------------------------------- availability */

export function listAvailability(query = {}) {
  const { from, to, serviceId, resourceId } = query;
  const params = { from, to, serviceId, resourceId };
  return withBookingsFallback(
    async (client) => {
      // Raw route first: no contract validation, so a newer shape still renders.
      const plugin = client.site.plugin(PLUGIN);
      try {
        return normalizeSlots(await plugin.action("availability", { query: params }));
      } catch (error) {
        if (![400, 404, 405].includes(statusOf(error))) throw error;
        return normalizeSlots(await client.bookings.listAvailability(params));
      }
    },
    async (client) => {
      const filter = {};
      if (serviceId) filter.service = serviceId;
      if (resourceId) filter.resource = resourceId;
      const rows = Object.keys(filter).length
        ? await client.entities.booking_slot.filter(filter, "startsAt", 5000)
        : await client.entities.booking_slot.list("startsAt", 5000);
      const fromMs = from ? new Date(from).getTime() : -Infinity;
      const toMs = to ? new Date(to).getTime() : Infinity;
      return normalizeSlots(rows).filter((slot) => {
        const startMs = new Date(slot.startsAt).getTime();
        if (startMs < fromMs || startMs >= toMs) return false;
        if (serviceId && idOf(slot.service) !== String(serviceId)) return false;
        if (resourceId && idOf(slot.resource) !== String(resourceId)) return false;
        return true;
      });
    },
  );
}

/* ------------------------------------------------------------------ bookings */

export async function bookSlot(input = {}) {
  const { slotId, session, ...rest } = input;
  if (!slotId) throw Object.assign(new Error("slotId is required"), { status: 400 });
  return withBookingsFallback(
    async (client) => {
      const booking = await client.bookings.bookSlot(slotId, rest, {
        session: session ?? readBookingSession() ?? undefined,
      });
      if (booking?.guestSession) rememberBookingSession(booking.guestSession);
      return booking;
    },
    async (client) => {
      const slot = await client.entities.booking_slot.get(slotId);
      const seats = Math.max(1, Number(rest.seats ?? rest.partySize ?? 1));
      const remaining = Number(slot?.capacity ?? 1);
      if (slot?.available === false || remaining < seats) {
        throw Object.assign(new Error("ظرفیت این زمان تکمیل شده است."), { status: 409 });
      }
      const guestSession = ensureGuestSession(session);
      const serviceId = idOf(slot.service);
      const resourceId = idOf(slot.resource);
      const booking = await client.entities.booking.create({
        slotId,
        service: serviceId || undefined,
        resource: resourceId || undefined,
        startsAt: slot.startsAt,
        endsAt: slot.endsAt,
        price: slot.price,
        seats,
        status: "pending",
        paymentStatus: rest.creditId ? "credit" : "unpaid",
        source: "web",
        guestSession,
        ...rest,
      });
      const nextCap = Math.max(0, remaining - seats);
      await client.entities.booking_slot.update(slotId, {
        capacity: nextCap,
        available: nextCap > 0,
      });
      if (rest.creditId) {
        try {
          const credit = await client.entities.booking_credit.get(rest.creditId);
          const nextRem = Math.max(0, Number(credit.remainingSessions ?? 0) - 1);
          await client.entities.booking_credit.update(rest.creditId, {
            remainingSessions: nextRem,
            usedSessions: Number(credit.usedSessions ?? 0) + 1,
            status: nextRem === 0 ? "exhausted" : credit.status || "active",
          });
        } catch {
          // Do not fail the booking if credit counter update is restricted.
        }
      }
      return booking;
    },
  );
}

export function listMyBookings() {
  return withBookingsFallback(
    (client) => client.bookings.listMyBookings({ session: readBookingSession() ?? undefined }),
    (client) => {
      const guestSession = readBookingSession();
      if (!guestSession) return [];
      return client.entities.booking.filter({ guestSession }, "-startsAt", 100).then(asList);
    },
  );
}

export function cancelMyBooking(id, reason) {
  const payload = typeof reason === "string" ? { reason } : (reason ?? {});
  return withBookingsFallback(
    (client) => client.bookings.cancelBooking(id, payload, { session: readBookingSession() ?? undefined }),
    async (client) => {
      const updated = await client.entities.booking.update(id, {
        status: "cancelled",
        cancelReason: payload.reason || undefined,
        cancelledAt: new Date().toISOString(),
        cancelledBy: "customer",
      });
      const slotId = idOf(updated?.slotId);
      if (slotId) {
        try {
          const slot = await client.entities.booking_slot.get(slotId);
          const restored = Number(slot?.capacity ?? 0) + Math.max(1, Number(updated?.seats ?? 1));
          await client.entities.booking_slot.update(slotId, {
            capacity: restored,
            available: restored > 0,
          });
        } catch {
          // Ignore if slot was removed.
        }
      }
      return updated;
    },
  );
}

/* ------------------------------------------------------------- credits/packs */

export function myCredits(query = {}) {
  return withBookingsFallback(
    (client) => client.bookings.listMyCredits(query, { session: readBookingSession() ?? undefined }),
    (client) => {
      if (query?.phone) {
        return client.entities.booking_credit.filter({ clientPhone: query.phone }, undefined, 100).then(asList);
      }
      const guestSession = readBookingSession();
      if (!guestSession) return [];
      return client.entities.booking_credit.filter({ clientId: guestSession }, undefined, 100).then(asList);
    },
  );
}

export function purchaseServicePackage(serviceId, input = {}) {
  return withBookingsFallback(
    async (client) => {
      const credit = await client.bookings.purchaseServicePackage(serviceId, input, {
        session: readBookingSession() ?? undefined,
      });
      if (credit?.guestSession) rememberBookingSession(credit.guestSession);
      return credit;
    },
    async (client) => {
      const service = await client.entities.booking_service.get(serviceId);
      const totalSessions = Number(service?.package?.sessionCount ?? 4);
      const validityDays = Number(service?.package?.validityDays ?? 0);
      const expiresAt = validityDays > 0 ? new Date(Date.now() + validityDays * 86_400_000).toISOString() : undefined;
      return client.entities.booking_credit.create({
        clientId: input.clientId || ensureGuestSession(),
        clientPhone: input.customerPhone || undefined,
        packageName: service?.package?.name || service?.name || "بسته اعتباری",
        serviceIds: [serviceId],
        totalSessions,
        remainingSessions: totalSessions,
        usedSessions: 0,
        status: "active",
        grantedAt: new Date().toISOString(),
        ...(expiresAt ? { expiresAt } : {}),
      });
    },
  );
}

/* -------------------------------------------------------------------- events */

export function listEvents() {
  return withBookingsFallback(
    (client) => client.bookings.listEvents(),
    (client) => client.entities.booking_event.filter({ active: true }, "startsAt", 200).then(asList),
  );
}

export function bookEvent(input = {}) {
  const { eventId, ...rest } = input;
  return withBookingsFallback(
    (client) => client.bookings.bookEvent(eventId, rest, { session: readBookingSession() ?? undefined }),
    async (client) => {
      const seats = Math.max(1, Number(rest.seats ?? 1));
      const ev = await client.entities.booking_event.get(eventId);
      const remaining = Number(ev?.seatsRemaining ?? ev?.capacity ?? 0);
      if (remaining < seats) {
        throw Object.assign(new Error("ظرفیت این رویداد تکمیل شده است."), { status: 409 });
      }
      const reg = await client.entities.booking_event_registration.create({
        eventId,
        ...rest,
        seats,
        status: "confirmed",
        sessionId: ensureGuestSession(),
      });
      await client.entities.booking_event.update(eventId, {
        seatsRemaining: Math.max(0, remaining - seats),
      });
      return reg;
    },
  );
}

export function listMyEvents() {
  return withBookingsFallback(
    (client) => client.bookings.listMyEvents({ session: readBookingSession() ?? undefined }),
    (client) => {
      const sessionId = readBookingSession();
      if (!sessionId) return [];
      return client.entities.booking_event_registration.filter({ sessionId }, undefined, 100).then(asList);
    },
  );
}

export function cancelMyEventRegistration(id, reason) {
  const payload = typeof reason === "string" ? { reason } : (reason ?? {});
  return withBookingsFallback(
    (client) =>
      client.bookings.cancelEventRegistration(id, payload, { session: readBookingSession() ?? undefined }),
    async (client) => {
      const updated = await client.entities.booking_event_registration.update(id, {
        status: "cancelled",
        cancelledReason: payload.reason || undefined,
        cancelledAt: new Date().toISOString(),
        cancelledBy: "customer",
      });
      const eventId = idOf(updated?.eventId);
      if (eventId) {
        try {
          const ev = await client.entities.booking_event.get(eventId);
          const cap = Number(ev?.capacity ?? Infinity);
          const restored = Math.min(cap, Number(ev?.seatsRemaining ?? 0) + Math.max(1, Number(updated?.seats ?? 1)));
          await client.entities.booking_event.update(eventId, { seatsRemaining: restored });
        } catch {
          // Ignore if event was removed.
        }
      }
      return updated;
    },
  );
}

export { isUnreachable };
