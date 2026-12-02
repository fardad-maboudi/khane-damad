import { useEffect, useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Users } from "lucide-react";
import { Btn, EmptyState, ErrorState, Spinner } from "@/components/salon/ui.jsx";
import { staffSaveSettings } from "@/lib/staff-data.js";
import { formatDateLong, formatPrice, formatTime, toFa, toFaDigits } from "@/lib/fa.js";
import { cn } from "@/lib/utils";
import {
  AdminModal,
  CheckboxField,
  Field,
  FormError,
  RowActions,
  SectionToolbar,
  fromDatetimeLocalValue,
  idOf,
  inputCls,
  textareaCls,
  toDatetimeLocalValue,
  useAdminCollection,
} from "../components.jsx";

/* -------------------------------------------------------------------------- */
/* Events & Registrations (booking_event + booking_event_registration)        */
/* -------------------------------------------------------------------------- */

const EVENT_STATUS = {
  scheduled: { label: "برنامه‌ریزی‌شده", cls: "bg-forest-100 text-forest-800" },
  completed: { label: "برگزارشده", cls: "bg-ivory-200 text-neutral-700" },
  cancelled: { label: "لغوشده", cls: "bg-danger-100 text-danger-700" },
};

const EMPTY_EVENT = {
  title: "",
  description: "",
  kind: "group",
  place: "",
  price: 0,
  currency: "IRT",
  capacity: 15,
  seatsRemaining: 15,
  startsAt: "",
  endsAt: "",
  status: "scheduled",
  image: "",
  active: true,
};

export function EventsTab() {
  const eventsQ = useAdminCollection("booking_event", { limit: 200 });
  const regsQ = useAdminCollection("booking_event_registration", { limit: 500 });

  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_EVENT);
  const [formError, setFormError] = useState(null);
  const [selectedEventId, setSelectedEventId] = useState(null);

  const regsByEvent = useMemo(() => {
    const map = new Map();
    for (const r of regsQ.items) {
      const eid = idOf(r.eventId);
      if (!map.has(eid)) map.set(eid, []);
      map.get(eid).push(r);
    }
    return map;
  }, [regsQ.items]);

  function openCreate() {
    const start = new Date(Date.now() + 7 * 86_400_000);
    start.setHours(16, 0, 0, 0);
    const end = new Date(start.getTime() + 2 * 3_600_000);
    setEditing("new");
    setFormError(null);
    setForm({
      ...EMPTY_EVENT,
      startsAt: toDatetimeLocalValue(start.toISOString()),
      endsAt: toDatetimeLocalValue(end.toISOString()),
    });
  }

  function openEdit(row) {
    setEditing(idOf(row));
    setFormError(null);
    setForm({
      title: row.title || "",
      description: row.description || "",
      kind: row.kind || "group",
      place: row.place || "",
      price: Number(row.price) || 0,
      currency: row.currency || "IRT",
      capacity: Number(row.capacity) || 15,
      seatsRemaining: Number(row.seatsRemaining ?? row.capacity ?? 15),
      startsAt: toDatetimeLocalValue(row.startsAt),
      endsAt: toDatetimeLocalValue(row.endsAt),
      status: row.status || "scheduled",
      image: row.image || "",
      active: row.active !== false,
    });
  }

  async function submit(e) {
    e.preventDefault();
    setFormError(null);
    const body = {
      title: form.title.trim(),
      description: form.description.trim() || undefined,
      kind: form.kind,
      place: form.place.trim() || undefined,
      price: Math.max(0, Number(form.price) || 0),
      currency: form.currency,
      capacity: Math.max(1, Number(form.capacity) || 1),
      seatsRemaining: Math.max(0, Number(form.seatsRemaining) || 0),
      startsAt: fromDatetimeLocalValue(form.startsAt),
      endsAt: fromDatetimeLocalValue(form.endsAt),
      status: form.status,
      image: form.image.trim() || undefined,
      active: Boolean(form.active),
    };
    try {
      if (editing === "new") await eventsQ.createMutation.mutateAsync(body);
      else await eventsQ.updateMutation.mutateAsync({ id: editing, body });
      setEditing(null);
    } catch (err) {
      setFormError(err);
    }
  }

  if (eventsQ.isLoading) return <Spinner label="در حال بارگذاری رویدادها…" />;
  if (eventsQ.isError) return <ErrorState title="خطا در دریافت رویدادها" text="اتصال به سرور برقرار نشد." onRetry={() => eventsQ.refetch()} />;

  return (
    <div>
      <SectionToolbar
        title="رویدادها و ورکشاپ‌ها"
        subtitle="مدیریت رویدادهای آموزشی و لیست ثبت‌نام‌کنندگان"
        count={eventsQ.items.length}
        onAdd={openCreate}
        addLabel="رویداد جدید"
      />

      {!eventsQ.items.length ? (
        <EmptyState title="رویدادی ثبت نشده است" text="برای برگزاری ورکشاپ یا رویداد، مورد جدید اضافه کنید." />
      ) : (
        <div className="space-y-4">
          {eventsQ.items.map((row) => {
            const id = idOf(row);
            const st = EVENT_STATUS[row.status] ?? { label: row.status, cls: "bg-ivory-200 text-neutral-700" };
            const regs = regsByEvent.get(id) ?? [];
            const expanded = selectedEventId === id;
            return (
              <article key={id} className="rounded-2xl border border-ivory-300 bg-ivory-50 p-4 sm:p-5">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={cn("rounded-full px-2.5 py-0.5 text-[0.7rem] font-bold", st.cls)}>{st.label}</span>
                      <h3 className="font-extrabold text-forest-900">{row.title}</h3>
                    </div>
                    <p className="text-xs text-neutral-700 num">
                      {row.startsAt ? `${formatDateLong(row.startsAt)} · ${formatTime(row.startsAt)}` : "—"}
                      {row.place ? ` · ${row.place}` : ""}
                      {row.price ? ` · ${formatPrice(row.price, row.currency)}` : " · رایگان"}
                    </p>
                    <p className="text-xs text-neutral-500 num">
                      ظرفیت: {toFa(row.capacity ?? 0)} · باقی‌مانده: {toFa(row.seatsRemaining ?? 0)} · ثبت‌نام‌ها: {toFa(regs.length)}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedEventId(expanded ? null : id)}
                      className="inline-flex items-center gap-1.5 rounded-full border border-ivory-300 bg-ivory-100 px-3 py-1.5 text-xs font-bold text-forest-900 hover:border-brass-400"
                    >
                      <Users className="size-3.5" aria-hidden />
                      ثبت‌نام‌ها ({toFa(regs.length)})
                    </button>
                    <RowActions
                      onEdit={() => openEdit(row)}
                      deleting={eventsQ.removeMutation.isPending}
                      onDelete={() => {
                        if (window.confirm(`رویداد «${row.title}» حذف شود؟`)) eventsQ.removeMutation.mutate(id);
                      }}
                    />
                  </div>
                </div>

                {expanded ? (
                  <div className="mt-4 border-t border-ivory-200 pt-3">
                    {!regs.length ? (
                      <p className="text-xs text-neutral-500">هنوز کسی در این رویداد ثبت‌نام نکرده است.</p>
                    ) : (
                      <div className="space-y-2">
                        {regs.map((reg) => {
                          const rid = idOf(reg);
                          return (
                            <div key={rid} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-ivory-100 px-3.5 py-2 text-xs">
                              <div>
                                <span className="font-bold text-forest-900">{reg.customerName}</span>
                                <span className="ms-2 text-brass-700 num" dir="ltr">{toFaDigits(reg.customerPhone)}</span>
                                <span className="ms-2 text-neutral-600 num">({toFa(reg.seats ?? 1)} صندلی)</span>
                                <span className={cn("ms-2 rounded-full px-2 py-0.5 text-[0.68rem] font-bold", reg.status === "cancelled" ? "bg-danger-100 text-danger-700" : "bg-forest-100 text-forest-800")}>
                                  {reg.status === "cancelled" ? "لغوشده" : "قطعی"}
                                </span>
                              </div>
                              <div className="flex items-center gap-1.5">
                                {reg.status !== "cancelled" ? (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      regsQ.updateMutation.mutate({
                                        id: rid,
                                        body: { status: "cancelled", cancelledAt: new Date().toISOString(), cancelledBy: "staff" },
                                      })
                                    }
                                    className="rounded-full border border-danger-200 px-2.5 py-1 text-[0.68rem] font-bold text-danger-700 hover:bg-danger-50"
                                  >
                                    لغو ثبت‌نام
                                  </button>
                                ) : null}
                                <RowActions
                                  deleting={regsQ.removeMutation.isPending}
                                  onDelete={() => {
                                    if (window.confirm(`ثبت‌نام «${reg.customerName || "مشتری"}» حذف شود؟`)) {
                                      regsQ.removeMutation.mutate(rid);
                                    }
                                  }}
                                />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                ) : null}
              </article>
            );
          })}
        </div>
      )}

      {editing ? (
        <AdminModal title={editing === "new" ? "افزودن رویداد" : "ویرایش رویداد"} onClose={() => setEditing(null)}>
          <form onSubmit={submit} className="space-y-4">
            <Field label="عنوان رویداد">
              <input className={inputCls} required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
            </Field>
            <Field label="توضیحات">
              <textarea rows={2} className={textareaCls} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="محل برگزاری">
                <input className={inputCls} required value={form.place} onChange={(e) => setForm({ ...form, place: e.target.value })} />
              </Field>
              <Field label="وضعیت">
                <select className={inputCls} value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                  {Object.entries(EVENT_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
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
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="هزینه (تومان)">
                <input type="number" min="0" dir="ltr" className={inputCls} value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} />
              </Field>
              <Field label="ظرفیت کل">
                <input type="number" min="1" dir="ltr" className={inputCls} value={form.capacity} onChange={(e) => setForm({ ...form, capacity: e.target.value })} />
              </Field>
              <Field label="صندلی باقی‌مانده">
                <input type="number" min="0" dir="ltr" className={inputCls} value={form.seatsRemaining} onChange={(e) => setForm({ ...form, seatsRemaining: e.target.value })} />
              </Field>
            </div>
            <CheckboxField label="فعال در سایت" checked={form.active} onChange={(val) => setForm({ ...form, active: val })} />
            <FormError error={formError} />
            <div className="flex justify-end gap-2.5 pt-2">
              <Btn type="button" variant="outline" size="sm" onClick={() => setEditing(null)}>انصراف</Btn>
              <Btn type="submit" size="sm" disabled={eventsQ.createMutation.isPending || eventsQ.updateMutation.isPending}>ذخیره</Btn>
            </div>
          </form>
        </AdminModal>
      ) : null}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Settings (booking_setting)                                                 */
/* -------------------------------------------------------------------------- */

export function SettingsTab() {
  const queryClient = useQueryClient();
  const settingsQ = useAdminCollection("booking_setting", { limit: 1 });
  const current = settingsQ.items[0] ?? {};

  const [form, setForm] = useState(null);
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    if (settingsQ.data && !form) {
      setForm({
        businessName: current.businessName || "خانه داماد",
        timezone: current.timezone || "Asia/Tehran",
        leadTimeMinutes: Number(current.leadTimeMinutes ?? 60),
        horizonDays: Number(current.horizonDays ?? 21),
        slotIntervalMinutes: Number(current.slotIntervalMinutes ?? 30),
        cancellationWindowHours: Number(current.cancellationWindowHours ?? 12),
        rescheduleWindowHours: Number(current.rescheduleWindowHours ?? 12),
        maxActivePerClient: Number(current.maxActivePerClient ?? 5),
        allowGuestBooking: current.allowGuestBooking !== false,
        requirePhone: current.requirePhone !== false,
        autoConfirm: Boolean(current.autoConfirm),
        depositRequired: Boolean(current.depositRequired),
        cancellationPolicyText: current.cancellationPolicyText || "",
        workingHoursNote: current.workingHoursNote || "",
      });
    }
  }, [settingsQ.data]);

  const saveMutation = useMutation({
    mutationFn: (body) => staffSaveSettings(body),
    onSuccess: () => {
      setSavedNotice(true);
      queryClient.invalidateQueries({ queryKey: ["admin", "booking_setting"] });
      queryClient.invalidateQueries({ queryKey: ["salon"] });
    },
  });

  if (settingsQ.isLoading) return <Spinner label="در حال بارگذاری تنظیمات…" />;
  if (settingsQ.isError) return <ErrorState title="خطا در دریافت تنظیمات" text="اتصال به سرور برقرار نشد." onRetry={() => settingsQ.refetch()} />;
  if (!form) return <Spinner label="در حال بارگذاری تنظیمات…" />;

  function submit(e) {
    e.preventDefault();
    setSavedNotice(false);
    saveMutation.mutate({
      ...form,
      leadTimeMinutes: Number(form.leadTimeMinutes) || 0,
      horizonDays: Math.max(1, Number(form.horizonDays) || 21),
      slotIntervalMinutes: Math.max(5, Number(form.slotIntervalMinutes) || 30),
      cancellationWindowHours: Math.max(0, Number(form.cancellationWindowHours) || 0),
      rescheduleWindowHours: Math.max(0, Number(form.rescheduleWindowHours) || 0),
      maxActivePerClient: Math.max(1, Number(form.maxActivePerClient) || 5),
    });
  }

  return (
    <div>
      <SectionToolbar title="تنظیمات رزرو" subtitle="قوانین نوبت‌دهی آنلاین، پنجره لغو، فاصله زمانی و تأیید خودکار" />
      <form onSubmit={submit} className="space-y-5 rounded-2xl border border-ivory-300 bg-ivory-50 p-5 sm:p-6">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="نام کسب‌وکار">
            <input className={inputCls} value={form.businessName} onChange={(e) => setForm({ ...form, businessName: e.target.value })} />
          </Field>
          <Field label="منطقه زمانی">
            <input className={inputCls} dir="ltr" value={form.timezone} onChange={(e) => setForm({ ...form, timezone: e.target.value })} />
          </Field>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="حداقل زمان پیش از نوبت (دقیقه)">
            <input type="number" min="0" dir="ltr" className={inputCls} value={form.leadTimeMinutes} onChange={(e) => setForm({ ...form, leadTimeMinutes: e.target.value })} />
          </Field>
          <Field label="افق تقویم رزرو (روز)">
            <input type="number" min="1" dir="ltr" className={inputCls} value={form.horizonDays} onChange={(e) => setForm({ ...form, horizonDays: e.target.value })} />
          </Field>
          <Field label="گام پیش‌فرض اسلات (دقیقه)">
            <input type="number" min="5" dir="ltr" className={inputCls} value={form.slotIntervalMinutes} onChange={(e) => setForm({ ...form, slotIntervalMinutes: e.target.value })} />
          </Field>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="مهلت لغو (ساعت قبل)">
            <input type="number" min="0" dir="ltr" className={inputCls} value={form.cancellationWindowHours} onChange={(e) => setForm({ ...form, cancellationWindowHours: e.target.value })} />
          </Field>
          <Field label="مهلت جابه‌جایی (ساعت قبل)">
            <input type="number" min="0" dir="ltr" className={inputCls} value={form.rescheduleWindowHours} onChange={(e) => setForm({ ...form, rescheduleWindowHours: e.target.value })} />
          </Field>
          <Field label="حداکثر نوبت فعال هر مشتری">
            <input type="number" min="1" dir="ltr" className={inputCls} value={form.maxActivePerClient} onChange={(e) => setForm({ ...form, maxActivePerClient: e.target.value })} />
          </Field>
        </div>

        <div className="flex flex-wrap gap-5 pt-1">
          <CheckboxField label="رزرو مهمان بدون ورود" checked={form.allowGuestBooking} onChange={(val) => setForm({ ...form, allowGuestBooking: val })} />
          <CheckboxField label="الزام شماره موبایل" checked={form.requirePhone} onChange={(val) => setForm({ ...form, requirePhone: val })} />
          <CheckboxField label="تأیید خودکار نوبت‌ها" checked={form.autoConfirm} onChange={(val) => setForm({ ...form, autoConfirm: val })} />
          <CheckboxField label="الزام بیعانه" checked={form.depositRequired} onChange={(val) => setForm({ ...form, depositRequired: val })} />
        </div>

        <Field label="متن قوانین لغو نوبت">
          <textarea rows={2} className={textareaCls} value={form.cancellationPolicyText} onChange={(e) => setForm({ ...form, cancellationPolicyText: e.target.value })} />
        </Field>
        <Field label="یادداشت ساعت کاری">
          <input className={inputCls} value={form.workingHoursNote} onChange={(e) => setForm({ ...form, workingHoursNote: e.target.value })} />
        </Field>

        {savedNotice ? <p className="rounded-xl bg-forest-100 px-4 py-2.5 text-xs font-bold text-forest-900">تنظیمات با موفقیت ذخیره شد و با Joorchin Studio همگام است.</p> : null}
        <FormError error={saveMutation.error} />

        <div className="flex justify-end">
          <Btn type="submit" size="md" disabled={saveMutation.isPending}>ذخیره تنظیمات</Btn>
        </div>
      </form>
    </div>
  );
}
