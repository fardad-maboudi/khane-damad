import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarPlus, RefreshCw, Trash2 } from "lucide-react";
import { Btn, EmptyState, ErrorState, Spinner } from "@/components/salon/ui.jsx";
import { generateSlots, getCalendar } from "@/api/backoffice/bookings";
import { getBackend } from "@/api/joorchin.js";
import { staffRemove } from "@/lib/staff-data.js";
import { addDays, dateKey, dayRange, formatDateLong, formatPrice, formatTime, toFa, todayKey } from "@/lib/fa.js";
import { cn } from "@/lib/utils";
import {
  AdminModal,
  CheckboxField,
  Field,
  FormError,
  RowActions,
  SectionToolbar,
  WEEKDAYS_FA,
  fromDatetimeLocalValue,
  idOf,
  inputCls,
  toDatetimeLocalValue,
  useAdminCollection,
  weekdayLabel,
} from "../components.jsx";

/* -------------------------------------------------------------------------- */
/* Schedules (booking_schedule)                                               */
/* -------------------------------------------------------------------------- */

const EMPTY_SCHEDULE = {
  resource: "",
  service: "",
  weekday: 6,
  startTime: "10:00",
  endTime: "21:00",
  slotIntervalMinutes: 30,
  active: true,
};

export function SchedulesTab() {
  const queryClient = useQueryClient();
  const schedulesQ = useAdminCollection("booking_schedule", { limit: 500 });
  const resourcesQ = useAdminCollection("booking_resource", { limit: 200 });
  const servicesQ = useAdminCollection("booking_service", { limit: 200 });

  const [filterResource, setFilterResource] = useState("all");
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({ ...EMPTY_SCHEDULE, autoGenerate: true });
  const [formError, setFormError] = useState(null);
  const [genNotice, setGenNotice] = useState(null);

  const resourceById = useMemo(() => new Map(resourcesQ.items.map((r) => [idOf(r), r])), [resourcesQ.items]);
  const serviceById = useMemo(() => new Map(servicesQ.items.map((s) => [idOf(s), s])), [servicesQ.items]);

  const filtered = useMemo(
    () =>
      schedulesQ.items.filter(
        (row) => filterResource === "all" || idOf(row.resource ?? row.resourceId) === filterResource,
      ),
    [schedulesQ.items, filterResource],
  );

  const generateMutation = useMutation({
    mutationFn: (resourceId) => generateSlots({ daysAhead: 21, resourceId: resourceId || undefined }),
    onSuccess: (res) => {
      const count = res?.created ?? res?.count;
      setGenNotice(`اسلات‌های ۲۱ روز آینده تولید شد${count != null ? ` (${toFa(count)} اسلات جدید)` : ""}.`);
      queryClient.invalidateQueries({ queryKey: ["admin", "booking_slot"] });
      queryClient.invalidateQueries({ queryKey: ["salon"] });
    },
  });

  function openCreate() {
    setEditing("new");
    setFormError(null);
    setForm({
      ...EMPTY_SCHEDULE,
      resource: filterResource !== "all" ? filterResource : idOf(resourcesQ.items[0]),
      service: "",
      autoGenerate: true,
    });
  }

  function openEdit(row) {
    setEditing(idOf(row));
    setFormError(null);
    setForm({
      resource: idOf(row.resource ?? row.resourceId),
      service: idOf(row.service ?? row.serviceId),
      weekday: Number(row.weekday ?? 6),
      startTime: row.startTime || "10:00",
      endTime: row.endTime || "21:00",
      slotIntervalMinutes: Number(row.slotIntervalMinutes) || 30,
      active: row.active !== false,
      autoGenerate: true,
    });
  }

  async function submit(e) {
    e.preventDefault();
    setFormError(null);
    setGenNotice(null);
    const body = {
      resource: form.resource,
      ...(form.service ? { service: form.service } : {}),
      weekday: Number(form.weekday),
      startTime: form.startTime,
      endTime: form.endTime,
      slotIntervalMinutes: Math.max(5, Number(form.slotIntervalMinutes) || 30),
      active: Boolean(form.active),
    };
    try {
      if (editing === "new") await schedulesQ.createMutation.mutateAsync(body);
      else await schedulesQ.updateMutation.mutateAsync({ id: editing, body });
      if (form.autoGenerate && form.resource) {
        await generateMutation.mutateAsync(form.resource);
      }
      setEditing(null);
    } catch (err) {
      setFormError(err);
    }
  }

  if (schedulesQ.isLoading) return <Spinner label="در حال بارگذاری برنامه‌های کاری…" />;
  if (schedulesQ.isError) return <ErrorState title="خطا در دریافت برنامه‌ها" text="اتصال به سرور برقرار نشد." onRetry={() => schedulesQ.refetch()} />;

  return (
    <div>
      <SectionToolbar
        title="برنامه کاری هفتگی"
        subtitle="ساعت کاری هر آرایشگر در روزهای هفته (همگام با بخش زمان‌بندی Joorchin Studio)"
        count={filtered.length}
        onAdd={openCreate}
        addLabel="ساعت کاری جدید"
        extra={
          <div className="flex flex-wrap items-center gap-2">
            <select
              className="h-9 rounded-full border border-ivory-300 bg-ivory-50 px-3 text-xs font-bold text-forest-900"
              value={filterResource}
              onChange={(e) => setFilterResource(e.target.value)}
            >
              <option value="all">همه آرایشگرها</option>
              {resourcesQ.items.map((r) => (
                <option key={idOf(r)} value={idOf(r)}>{r.name}</option>
              ))}
            </select>
            <Btn
              size="sm"
              variant="outline"
              disabled={generateMutation.isPending}
              onClick={() => generateMutation.mutate(filterResource === "all" ? undefined : filterResource)}
            >
              {generateMutation.isPending ? <RefreshCw className="size-3.5 animate-spin" aria-hidden /> : <CalendarPlus className="size-3.5" aria-hidden />}
              تولید اسلات‌ها
            </Btn>
          </div>
        }
      />

      {genNotice ? <p className="mb-4 rounded-xl bg-forest-100 px-4 py-2.5 text-xs font-bold text-forest-900">{genNotice}</p> : null}
      <FormError error={generateMutation.error} />

      {!filtered.length ? (
        <EmptyState title="برنامه کاری ثبت نشده است" text="برای تولید اسلات‌های نوبت‌دهی، برنامه کاری اضافه کنید." />
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {filtered.map((row) => {
            const id = idOf(row);
            const res = resourceById.get(idOf(row.resource ?? row.resourceId));
            const srv = serviceById.get(idOf(row.service ?? row.serviceId));
            return (
              <article key={id} className={cn("flex items-center justify-between gap-3 rounded-2xl border bg-ivory-50 p-4", row.active === false ? "border-ivory-200 opacity-65" : "border-ivory-300")}>
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-forest-100 px-2.5 py-0.5 text-xs font-bold text-forest-900">
                      {weekdayLabel(row.weekday)}
                    </span>
                    <span className="text-sm font-extrabold text-forest-900">{res?.name || row.resource?.name || "آرایشگر"}</span>
                    {row.active === false ? (
                      <span className="rounded-full bg-danger-100 px-2 py-0.5 text-[0.68rem] font-bold text-danger-700">غیرفعال</span>
                    ) : null}
                  </div>
                  <p className="text-xs text-neutral-700">
                    {srv?.name || "همه خدمات"} · <span className="num font-semibold" dir="ltr">{row.startTime} - {row.endTime}</span> · گام <span className="num">{toFa(row.slotIntervalMinutes)}</span> دقیقه
                  </p>
                </div>
                <RowActions
                  onEdit={() => openEdit(row)}
                  deleting={schedulesQ.removeMutation.isPending}
                  onDelete={() => {
                    if (window.confirm("این برنامه کاری حذف شود؟")) schedulesQ.removeMutation.mutate(id);
                  }}
                />
              </article>
            );
          })}
        </div>
      )}

      {editing ? (
        <AdminModal title={editing === "new" ? "افزودن برنامه کاری" : "ویرایش برنامه کاری"} onClose={() => setEditing(null)}>
          <form onSubmit={submit} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="آرایشگر / منبع">
                <select className={inputCls} required value={form.resource} onChange={(e) => setForm({ ...form, resource: e.target.value })}>
                  <option value="">انتخاب کنید…</option>
                  {resourcesQ.items.map((r) => <option key={idOf(r)} value={idOf(r)}>{r.name}</option>)}
                </select>
              </Field>
              <Field label="خدمت (اختیاری)">
                <select className={inputCls} value={form.service} onChange={(e) => setForm({ ...form, service: e.target.value })}>
                  <option value="">همه خدمات این آرایشگر</option>
                  {servicesQ.items.map((s) => <option key={idOf(s)} value={idOf(s)}>{s.name}</option>)}
                </select>
              </Field>
            </div>
            <div className="grid gap-3 sm:grid-cols-4">
              <Field label="روز هفته" className="sm:col-span-2">
                <select className={inputCls} value={form.weekday} onChange={(e) => setForm({ ...form, weekday: Number(e.target.value) })}>
                  {WEEKDAYS_FA.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}
                </select>
              </Field>
              <Field label="شروع">
                <input type="time" dir="ltr" required className={inputCls} value={form.startTime} onChange={(e) => setForm({ ...form, startTime: e.target.value })} />
              </Field>
              <Field label="پایان">
                <input type="time" dir="ltr" required className={inputCls} value={form.endTime} onChange={(e) => setForm({ ...form, endTime: e.target.value })} />
              </Field>
            </div>
            <Field label="فاصله اسلات‌ها (دقیقه)">
              <input type="number" min="5" dir="ltr" required className={inputCls} value={form.slotIntervalMinutes} onChange={(e) => setForm({ ...form, slotIntervalMinutes: e.target.value })} />
            </Field>
            <div className="flex flex-wrap gap-5">
              <CheckboxField label="فعال" checked={form.active} onChange={(val) => setForm({ ...form, active: val })} />
              <CheckboxField label="تولید خودکار اسلات‌های ۲۱ روز آینده" checked={form.autoGenerate} onChange={(val) => setForm({ ...form, autoGenerate: val })} />
            </div>
            <FormError error={formError} />
            <div className="flex justify-end gap-2.5 pt-2">
              <Btn type="button" variant="outline" size="sm" onClick={() => setEditing(null)}>انصراف</Btn>
              <Btn type="submit" size="sm" disabled={schedulesQ.createMutation.isPending || schedulesQ.updateMutation.isPending || generateMutation.isPending}>ذخیره</Btn>
            </div>
          </form>
        </AdminModal>
      ) : null}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Time-off (booking_timeoff)                                                 */
/* -------------------------------------------------------------------------- */

const TIMEOFF_KINDS = {
  vacation: "مرخصی",
  holiday: "تعطیل رسمی",
  closure: "تعطیلی سالن",
  sick: "استعلاجی",
  maintenance: "تعمیرات",
  other: "سایر",
};

const EMPTY_TIMEOFF = {
  resource: "",
  startsAt: "",
  endsAt: "",
  allDay: true,
  kind: "vacation",
  recurrence: "none",
  reason: "",
};

export function TimeoffTab() {
  const timeoffQ = useAdminCollection("booking_timeoff", { limit: 500 });
  const resourcesQ = useAdminCollection("booking_resource", { limit: 200 });
  const resourceById = useMemo(() => new Map(resourcesQ.items.map((r) => [idOf(r), r])), [resourcesQ.items]);

  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_TIMEOFF);
  const [formError, setFormError] = useState(null);

  function openCreate() {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    const end = new Date(start);
    end.setHours(23, 59, 0, 0);
    setEditing("new");
    setFormError(null);
    setForm({
      ...EMPTY_TIMEOFF,
      resource: idOf(resourcesQ.items[0]),
      startsAt: toDatetimeLocalValue(start.toISOString()),
      endsAt: toDatetimeLocalValue(end.toISOString()),
    });
  }

  function openEdit(row) {
    setEditing(idOf(row));
    setFormError(null);
    setForm({
      resource: idOf(row.resource),
      startsAt: toDatetimeLocalValue(row.startsAt),
      endsAt: toDatetimeLocalValue(row.endsAt),
      allDay: row.allDay !== false,
      kind: row.kind || "vacation",
      recurrence: row.recurrence || "none",
      reason: row.reason || "",
    });
  }

  async function submit(e) {
    e.preventDefault();
    setFormError(null);
    const body = {
      resource: form.resource || undefined,
      startsAt: fromDatetimeLocalValue(form.startsAt),
      endsAt: fromDatetimeLocalValue(form.endsAt),
      allDay: Boolean(form.allDay),
      kind: form.kind,
      recurrence: form.recurrence,
      reason: form.reason.trim() || undefined,
    };
    try {
      if (editing === "new") await timeoffQ.createMutation.mutateAsync(body);
      else await timeoffQ.updateMutation.mutateAsync({ id: editing, body });
      setEditing(null);
    } catch (err) {
      setFormError(err);
    }
  }

  if (timeoffQ.isLoading) return <Spinner label="در حال بارگذاری مرخصی‌ها…" />;
  if (timeoffQ.isError) return <ErrorState title="خطا در دریافت مرخصی‌ها" text="اتصال به سرور برقرار نشد." onRetry={() => timeoffQ.refetch()} />;

  return (
    <div>
      <SectionToolbar
        title="مرخصی‌ها و تعطیلات"
        subtitle="ثبت روزهای تعطیل سالن یا مرخصی آرایشگرها برای بسته شدن اسلات‌ها"
        count={timeoffQ.items.length}
        onAdd={openCreate}
        addLabel="ثبت مرخصی"
      />

      {!timeoffQ.items.length ? (
        <EmptyState title="مرخصی یا تعطیلاتی ثبت نشده است" text="در صورت نیاز می‌توانید بازه عدم حضور ثبت کنید." />
      ) : (
        <div className="space-y-3">
          {timeoffQ.items.map((row) => {
            const id = idOf(row);
            const res = resourceById.get(idOf(row.resource));
            return (
              <article key={id} className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-ivory-300 bg-ivory-50 p-4">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-brass-200 px-2.5 py-0.5 text-xs font-bold text-brass-800">
                      {TIMEOFF_KINDS[row.kind] || row.kind}
                    </span>
                    <h3 className="font-extrabold text-forest-900">{res?.name || "کل استودیو"}</h3>
                  </div>
                  <p className="text-xs text-neutral-700 num">
                    از {row.startsAt ? `${formatDateLong(row.startsAt)} ${formatTime(row.startsAt)}` : "—"} تا{" "}
                    {row.endsAt ? `${formatDateLong(row.endsAt)} ${formatTime(row.endsAt)}` : "—"}
                  </p>
                  {row.reason ? <p className="text-xs text-neutral-600">{row.reason}</p> : null}
                </div>
                <RowActions
                  onEdit={() => openEdit(row)}
                  deleting={timeoffQ.removeMutation.isPending}
                  onDelete={() => {
                    if (window.confirm("این مرخصی حذف شود؟")) timeoffQ.removeMutation.mutate(id);
                  }}
                />
              </article>
            );
          })}
        </div>
      )}

      {editing ? (
        <AdminModal title={editing === "new" ? "ثبت مرخصی / تعطیلات" : "ویرایش مرخصی"} onClose={() => setEditing(null)}>
          <form onSubmit={submit} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="آرایشگر (خالی = کل استودیو)">
                <select className={inputCls} value={form.resource} onChange={(e) => setForm({ ...form, resource: e.target.value })}>
                  <option value="">همه / کل استودیو</option>
                  {resourcesQ.items.map((r) => <option key={idOf(r)} value={idOf(r)}>{r.name}</option>)}
                </select>
              </Field>
              <Field label="نوع">
                <select className={inputCls} value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })}>
                  {Object.entries(TIMEOFF_KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </Field>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="شروع">
                <input type="datetime-local" dir="ltr" required className={inputCls} value={form.startsAt} onChange={(e) => setForm({ ...form, startsAt: e.target.value })} />
              </Field>
              <Field label="پایان">
                <input type="datetime-local" dir="ltr" required className={inputCls} value={form.endsAt} onChange={(e) => setForm({ ...form, endsAt: e.target.value })} />
              </Field>
            </div>
            <Field label="توضیح / دلیل">
              <input className={inputCls} value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} />
            </Field>
            <CheckboxField label="تمام روز" checked={form.allDay} onChange={(val) => setForm({ ...form, allDay: val })} />
            <FormError error={formError} />
            <div className="flex justify-end gap-2.5 pt-2">
              <Btn type="button" variant="outline" size="sm" onClick={() => setEditing(null)}>انصراف</Btn>
              <Btn type="submit" size="sm" disabled={timeoffQ.createMutation.isPending || timeoffQ.updateMutation.isPending}>ذخیره</Btn>
            </div>
          </form>
        </AdminModal>
      ) : null}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Slots (booking_slot)                                                       */
/* -------------------------------------------------------------------------- */

export function SlotsTab() {
  const queryClient = useQueryClient();
  const resourcesQ = useAdminCollection("booking_resource", { limit: 200 });
  const servicesQ = useAdminCollection("booking_service", { limit: 200 });

  const slotsQ = useQuery({
    queryKey: ["admin", "booking_slot", "calendar"],
    queryFn: async () => {
      const from = dayRange(todayKey()).from;
      const to = dayRange(addDays(todayKey(), 45)).from;
      const cal = await getCalendar({ from, to });
      const list = Array.isArray(cal?.slots) ? cal.slots : [];
      return [...list].sort((a, b) => new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime());
    },
  });

  const deleteSlotMutation = useMutation({
    mutationFn: async (id) => {
      const client = await getBackend();
      if (client?.bookings?.deleteSlot) {
        try {
          return await client.bookings.deleteSlot(id, { force: true });
        } catch {
          return staffRemove("booking_slot", id);
        }
      }
      return staffRemove("booking_slot", id);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin", "booking_slot"] });
      queryClient.invalidateQueries({ queryKey: ["salon"] });
    },
  });

  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const [deleteProgress, setDeleteProgress] = useState(null);

  const deleteSelectedMutation = useMutation({
    mutationFn: async (idsToDelete) => {
      const ids = idsToDelete.filter(Boolean);
      if (!ids.length) return { deleted: 0 };
      const client = await getBackend();
      const removeOne = async (id) => {
        if (client?.bookings?.deleteSlot) {
          return client.bookings.deleteSlot(id, { force: true });
        }
        return staffRemove("booking_slot", id);
      };
      const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
      let deleted = 0;
      setDeleteProgress({ done: 0, total: ids.length });

      // Rate-limited batches of 2 with a 250ms pause to avoid 429 rate-limit responses.
      for (let i = 0; i < ids.length; i += 2) {
        const batch = ids.slice(i, i + 2);
        const results = await Promise.allSettled(batch.map(removeOne));
        deleted += results.filter((r) => r.status === "fulfilled").length;
        setDeleteProgress({ done: Math.min(i + batch.length, ids.length), total: ids.length });
        if (i + 2 < ids.length) await sleep(250);
      }
      return { deleted };
    },
    onSuccess: (res) => {
      setDeleteProgress(null);
      setSelectedIds(new Set());
      setNotice(`${toFa(res?.deleted ?? 0)} اسلات حذف شد.`);
      queryClient.invalidateQueries({ queryKey: ["admin", "booking_slot"] });
      queryClient.invalidateQueries({ queryKey: ["salon"] });
    },
    onError: () => {
      setDeleteProgress(null);
    },
  });

  const [daysAhead, setDaysAhead] = useState(21);
  const [genResource, setGenResource] = useState("");
  const [filterResource, setFilterResource] = useState("all");
  const [filterDate, setFilterDate] = useState("");
  const [visibleLimit, setVisibleLimit] = useState(120);
  const [notice, setNotice] = useState(null);

  const resourceById = useMemo(() => new Map(resourcesQ.items.map((r) => [idOf(r), r])), [resourcesQ.items]);
  const serviceById = useMemo(() => new Map(servicesQ.items.map((s) => [idOf(s), s])), [servicesQ.items]);

  const generateMutation = useMutation({
    mutationFn: () =>
      generateSlots({
        daysAhead: Math.max(1, Number(daysAhead) || 21),
        resourceId: genResource || undefined,
      }),
    onSuccess: (res) => {
      const count = res?.created ?? res?.count;
      setNotice(`تولید اسلات انجام شد${count != null ? ` (${toFa(count)} اسلات جدید)` : ""}.`);
      queryClient.invalidateQueries({ queryKey: ["admin", "booking_slot"] });
      queryClient.invalidateQueries({ queryKey: ["salon"] });
    },
  });

  const allSlots = slotsQ.data ?? [];
  const slots = useMemo(
    () =>
      allSlots.filter((s) => {
        if (filterResource !== "all" && idOf(s.resource) !== filterResource) return false;
        if (filterDate && s.startsAt && dateKey(s.startsAt) !== filterDate) return false;
        return true;
      }),
    [allSlots, filterResource, filterDate],
  );
  const visibleSlots = slots.slice(0, visibleLimit);

  function toggleSlotSelect(id) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function selectFirst100() {
    setSelectedIds(new Set(visibleSlots.slice(0, 100).map(idOf).filter(Boolean)));
  }

  if (slotsQ.isLoading) return <Spinner label="در حال بارگذاری اسلات‌ها…" />;
  if (slotsQ.isError) return <ErrorState title="خطا در دریافت اسلات‌ها" text="اتصال به سرور برقرار نشد." onRetry={() => slotsQ.refetch()} />;

  return (
    <div>
      <SectionToolbar
        title="اسلات‌های زمانی"
        subtitle="مشاهده اسلات‌های تولیدشده و ساخت اسلات جدید از روی برنامه‌های کاری"
        count={slots.length}
        extra={
          slots.length ? (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={deleteSelectedMutation.isPending}
                onClick={selectFirst100}
                className="inline-flex items-center gap-1.5 rounded-full border border-ivory-300 bg-ivory-50 px-3.5 py-2 text-xs font-bold text-forest-900 hover:border-brass-400 disabled:opacity-50"
              >
                انتخاب {toFa(Math.min(100, slots.length))} تای اول
              </button>
              {selectedIds.size > 0 ? (
                <>
                  <button
                    type="button"
                    disabled={deleteSelectedMutation.isPending}
                    onClick={() => setSelectedIds(new Set())}
                    className="inline-flex items-center rounded-full border border-ivory-300 bg-ivory-50 px-3 py-2 text-xs font-bold text-neutral-700 hover:bg-ivory-200 disabled:opacity-50"
                  >
                    لغو انتخاب
                  </button>
                  <button
                    type="button"
                    disabled={deleteSelectedMutation.isPending}
                    onClick={() => {
                      const ids = [...selectedIds];
                      if (window.confirm(`${toFa(ids.length)} اسلات انتخاب‌شده حذف شوند؟`)) {
                        deleteSelectedMutation.mutate(ids);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 rounded-full border border-danger-200 bg-danger-50 px-4 py-2 text-xs font-bold text-danger-700 hover:bg-danger-100 disabled:opacity-50"
                  >
                    <Trash2 className="size-3.5" aria-hidden />
                    {deleteProgress
                      ? `در حال حذف ${toFa(deleteProgress.done)} از ${toFa(deleteProgress.total)}…`
                      : `حذف انتخاب‌شده‌ها (${toFa(selectedIds.size)})`}
                  </button>
                </>
              ) : null}
            </div>
          ) : null
        }
      />

      <div className="mb-6 flex flex-wrap items-end gap-3 rounded-2xl border border-ivory-300 bg-ivory-50 p-4">
        <Field label="تعداد روز آینده" className="w-36">
          <input type="number" min="1" max="90" dir="ltr" className={inputCls} value={daysAhead} onChange={(e) => setDaysAhead(e.target.value)} />
        </Field>
        <Field label="آرایشگر (اختیاری)" className="min-w-[12rem] flex-1">
          <select className={inputCls} value={genResource} onChange={(e) => setGenResource(e.target.value)}>
            <option value="">همه آرایشگرها</option>
            {resourcesQ.items.map((r) => <option key={idOf(r)} value={idOf(r)}>{r.name}</option>)}
          </select>
        </Field>
        <Btn size="sm" disabled={generateMutation.isPending} onClick={() => generateMutation.mutate()}>
          {generateMutation.isPending ? <RefreshCw className="size-4 animate-spin" aria-hidden /> : <CalendarPlus className="size-4" aria-hidden />}
          تولید اسلات‌های جدید
        </Btn>
      </div>

      {notice ? <p className="mb-4 rounded-xl bg-forest-100 px-4 py-2.5 text-xs font-bold text-forest-900">{notice}</p> : null}
      <FormError error={generateMutation.error || deleteSelectedMutation.error} />

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <select
          aria-label="فیلتر آرایشگر"
          className="h-9 rounded-full border border-ivory-300 bg-ivory-50 px-3 text-xs font-bold text-forest-900"
          value={filterResource}
          onChange={(e) => {
            setFilterResource(e.target.value);
            setVisibleLimit(120);
          }}
        >
          <option value="all">همه آرایشگرها</option>
          {resourcesQ.items.map((r) => (
            <option key={idOf(r)} value={idOf(r)}>{r.name}</option>
          ))}
        </select>
        <input
          type="date"
          dir="ltr"
          aria-label="فیلتر تاریخ"
          className="h-9 rounded-full border border-ivory-300 bg-ivory-50 px-3 text-xs font-bold text-forest-900"
          value={filterDate}
          onChange={(e) => {
            setFilterDate(e.target.value);
            setVisibleLimit(120);
          }}
        />
        {filterResource !== "all" || filterDate ? (
          <button
            type="button"
            onClick={() => {
              setFilterResource("all");
              setFilterDate("");
              setVisibleLimit(120);
            }}
            className="text-xs font-bold text-forest-800 underline"
          >
            پاک‌کردن فیلتر
          </button>
        ) : null}
      </div>

      {!slots.length ? (
        <EmptyState title="اسلاتی وجود ندارد" text="از دکمه بالا برای تولید اسلات از روی برنامه‌های کاری استفاده کنید." />
      ) : (
        <>
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {visibleSlots.map((slot) => {
            const id = idOf(slot);
            const res = resourceById.get(idOf(slot.resource));
            const srv = serviceById.get(idOf(slot.service));
            const avail = slot.available !== false && Number(slot.capacity ?? 1) > 0;
            const checked = selectedIds.has(id);
            return (
              <div key={id} className={cn("flex items-center justify-between gap-2 rounded-xl border bg-ivory-50 px-3.5 py-2.5 text-xs", checked ? "border-forest-700 bg-forest-50/50" : "border-ivory-300")}>
                <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleSlotSelect(id)}
                    className="size-4 shrink-0 rounded border-ivory-300 accent-forest-800"
                  />
                  <div className="min-w-0">
                    <p className="font-bold text-forest-900 truncate">{srv?.name || slot.title || "اسلات"} · {res?.name || "—"}</p>
                    <p className="mt-0.5 text-neutral-600 num">
                      {slot.startsAt ? `${formatDateLong(slot.startsAt)} · ${formatTime(slot.startsAt)}` : "—"}
                      {slot.price ? ` · ${formatPrice(slot.price)}` : ""}
                    </p>
                  </div>
                </label>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span
                    className={cn(
                      "rounded-full px-2.5 py-1 text-[0.68rem] font-bold",
                      avail ? "bg-forest-100 text-forest-800" : "bg-danger-100 text-danger-700",
                    )}
                  >
                    {avail ? "آزاد" : "بسته"}
                  </span>
                  <RowActions
                    deleting={deleteSlotMutation.isPending}
                    onDelete={() => {
                      if (window.confirm("این اسلات زمانی حذف شود؟")) {
                        deleteSlotMutation.mutate(id);
                      }
                    }}
                  />
                </div>
              </div>
            );
          })}
          </div>
          {slots.length > visibleLimit ? (
            <div className="mt-5 flex justify-center">
              <Btn variant="outline" size="sm" onClick={() => setVisibleLimit((n) => n + 120)}>
                نمایش {toFa(Math.min(120, slots.length - visibleLimit))} اسلات دیگر (از {toFa(slots.length)})
              </Btn>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
