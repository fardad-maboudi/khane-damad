/**
 * Staff membership, read through `client.backoffice.team`.
 */
import { getBackend } from "@/api/joorchin.js";

export async function getMyMembership() {
  const client = await getBackend();
  if (!client) throw Object.assign(new Error("Backend is not configured"), { status: 0 });
  return client.backoffice.team.myMembership();
}

/** Capability check used by /salon/appointments, /salon/setup, /bookings/manage, and /admin. */
export function canManageBookings(membership) {
  const member = membership?.membership ?? membership;
  const capabilities = member?.capabilities ?? member?.role?.capabilities ?? [];
  const role = typeof member?.role === "string" ? member.role : member?.role?.key;
  return (
    member?.isOwner === true ||
    role === "owner" ||
    capabilities.includes("booking:manage") ||
    capabilities.includes("*")
  );
}
