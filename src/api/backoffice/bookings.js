/**
 * Back-office booking transport — uses the `bookings` plugin when installed,
 * falling back to `client.entities` when models are seeded directly.
 */
import { withBookingsFallback } from "@/api/joorchin.js";
import { addDays, todayKey } from "@/lib/fa.js";

const idOf = (v) => (v && typeof v === "object" ? String(v._id ?? v.id ?? "") : String(v ?? ""));

export const getCalendar = ({ from, to, resourceId, limit, skip } = {}) =>
  withBookingsFallback(
    (client) =>
      client.bookings.getCalendar({
        from,
        to,
        resourceId,
        ...(limit != null ? { limit } : {}),
        ...(skip != null ? { skip } : {}),
      }),
    async (client) => {
      const fromMs = from ? new Date(from).getTime() : -Infinity;
      const toMs = to ? new Date(to).getTime() : Infinity;
      const [allBookings, allSlots] = await Promise.all([
        client.entities.booking.list("-created_at", 1000),
        client.entities.booking_slot.list("startsAt", 2000),
      ]);
      const inWindow = (row) => {
        const t = new Date(row.startsAt).getTime();
        if (t < fromMs || t >= toMs) return false;
        if (resourceId && idOf(row.resource) !== String(resourceId)) return false;
        return true;
      };
      const filteredBookings = (Array.isArray(allBookings) ? allBookings : []).filter(inWindow);
      const filteredSlots = (Array.isArray(allSlots) ? allSlots : []).filter(inWindow);
      const start = Math.max(0, Number(skip) || 0);
      const end = limit != null ? start + Math.max(1, Number(limit)) : undefined;
      return {
        bookings: filteredBookings.slice(start, end),
        slots: filteredSlots.slice(start, end),
      };
    },
  );

export const confirmBooking = (id) =>
  withBookingsFallback(
    (client) => client.bookings.confirmBooking(id),
    (client) => client.entities.booking.update(id, { status: "confirmed" }),
  );

async function bumpEntityClient(client, booking, field) {
  const phone = String(booking?.customerPhone || "").trim();
  if (!phone) return;
  try {
    const found = await client.entities.booking_client.filter({ phoneNumber: phone }, undefined, 1);
    const existing = Array.isArray(found) ? found[0] : null;
    const nowIso = new Date().toISOString();
    if (existing && idOf(existing)) {
      await client.entities.booking_client.update(idOf(existing), {
        [field]: (Number(existing[field]) || 0) + 1,
        ...(field === "visitCount" ? { lastVisitAt: nowIso } : {}),
      });
    } else {
      await client.entities.booking_client.create({
        fullName: booking?.customerName || "مشتری",
        phoneNumber: phone,
        visitCount: field === "visitCount" ? 1 : 0,
        noShowCount: field === "noShowCount" ? 1 : 0,
        ...(field === "visitCount" ? { lastVisitAt: nowIso } : {}),
      });
    }
  } catch {
    // Do not fail status transition if client counter update is restricted.
  }
}

export const completeBooking = (id) =>
  withBookingsFallback(
    (client) => client.bookings.completeBooking(id),
    async (client) => {
      const updated = await client.entities.booking.update(id, {
        status: "completed",
        completedAt: new Date().toISOString(),
      });
      await bumpEntityClient(client, updated, "visitCount");
      return updated;
    },
  );

export const noShowBooking = (id) =>
  withBookingsFallback(
    (client) => client.bookings.noShowBooking(id),
    async (client) => {
      const updated = await client.entities.booking.update(id, {
        status: "no_show",
        noShowAt: new Date().toISOString(),
      });
      await bumpEntityClient(client, updated, "noShowCount");
      return updated;
    },
  );

export const cancelBooking = (id, input) => {
  const payload = typeof input === "string" ? { reason: input } : (input ?? {});
  return withBookingsFallback(
    (client) => client.bookings.cancelBooking(id, payload),
    async (client) => {
      const updated = await client.entities.booking.update(id, {
        status: "cancelled",
        cancelReason: payload.reason || undefined,
        cancelledAt: new Date().toISOString(),
        cancelledBy: "staff",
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
          // Ignore if slot was removed or manual.
        }
      }
      return updated;
    },
  );
};

export const rescheduleBooking = (id, input = {}) =>
  withBookingsFallback(
    (client) => client.bookings.rescheduleBooking(id, input),
    async (client) => {
      const slot = await client.entities.booking_slot.get(input.newSlotId);
      return client.entities.booking.update(id, {
        slotId: input.newSlotId,
        startsAt: slot.startsAt,
        endsAt: slot.endsAt,
        resource: idOf(slot.resource) || undefined,
        status: "confirmed",
      });
    },
  );

/*
 * Services go through the raw plugin action instead of `client.bookings.createService`
 * on purpose: that wrapper Zod-parses the body and `$strip`s every field it does not
 * know, which would silently drop the seed pack's embedded `package` block (the paid
 * multi-session offer). The route is the same one the wrapper posts to.
 */
export const createService = (body) =>
  withBookingsFallback(
    (client) => client.backoffice.plugin("bookings").action("services", { method: "POST", body }),
    (client) => client.entities.booking_service.create(body),
  );

export const updateService = (id, body) =>
  withBookingsFallback(
    (client) => client.backoffice.plugin("bookings").action(`services/${encodeURIComponent(id)}`, { method: "PUT", body }),
    (client) => client.entities.booking_service.update(id, body),
  );

async function generateEntitySlots(client, { daysAhead = 21, resourceId } = {}) {
  const [schedules, services, timeoffs, existingSlots] = await Promise.all([
    client.entities.booking_schedule.filter({ active: true }, undefined, 500),
    client.entities.booking_service.filter({ active: true }, undefined, 200),
    client.entities.booking_timeoff.list(undefined, 500),
    client.entities.booking_slot.list(undefined, 2000),
  ]);
  const serviceMap = new Map((services || []).map((s) => [idOf(s), s]));
  const existingKeys = new Set(
    (existingSlots || []).map((s) => s.generationKey || `${idOf(s.resource)}|${idOf(s.service)}|${new Date(s.startsAt).toISOString()}`),
  );
  const startDay = todayKey();
  const toCreate = [];

  for (let offset = 0; offset < daysAhead; offset++) {
    const day = addDays(startDay, offset);
    const weekday = new Date(`${day}T12:00:00+03:30`).getUTCDay();
    const dayStartMs = new Date(`${day}T00:00:00+03:30`).getTime();

    for (const sched of schedules || []) {
      const resId = idOf(sched.resource);
      const srvId = idOf(sched.service);
      if (resourceId && resId !== String(resourceId)) continue;
      if (Number(sched.weekday) !== weekday) continue;
      const service = serviceMap.get(srvId);
      if (!service) continue;

      const [sh, sm] = String(sched.startTime || "10:00").split(":").map(Number);
      const [eh, em] = String(sched.endTime || "21:00").split(":").map(Number);
      const durationMs = (Number(service.durationMinutes) || 30) * 60_000;
      const stepMs = (Number(sched.slotIntervalMinutes) || 30) * 60_000;
      const openMs = dayStartMs + (sh * 60 + sm) * 60_000;
      const closeMs = dayStartMs + (eh * 60 + em) * 60_000;

      for (let t = openMs; t + durationMs <= closeMs; t += stepMs) {
        const end = t + durationMs;
        const blocked = (timeoffs || []).some((off) => {
          const offRes = idOf(off.resource);
          if (offRes && offRes !== resId) return false;
          const os = new Date(off.startsAt).getTime();
          const oe = new Date(off.endsAt).getTime();
          return t < oe && end > os;
        });
        if (blocked) continue;
        const startsAt = new Date(t).toISOString();
        const generationKey = `${resId}|${srvId}|${startsAt}`;
        if (existingKeys.has(generationKey)) continue;
        existingKeys.add(generationKey);
        toCreate.push({
          startsAt,
          endsAt: new Date(end).toISOString(),
          service: srvId,
          resource: resId,
          capacity: Number(service.capacity) || 1,
          capacityTotal: Number(service.capacity) || 1,
          available: true,
          price: Number(service.price) || 0,
          generationKey,
        });
      }
    }
  }

  for (let i = 0; i < toCreate.length; i += 100) {
    await client.entities.booking_slot.bulkCreate(toCreate.slice(i, i + 100));
  }
  return { ok: true, count: toCreate.length };
}

export const generateSlots = (input) =>
  withBookingsFallback(
    (client) => client.bookings.generateSlots(input),
    (client) => generateEntitySlots(client, input),
  );
