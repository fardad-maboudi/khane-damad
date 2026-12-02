import { useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Ban, Check, CheckCheck, Phone, Plus, Search, UserX } from "lucide-react";
import { Btn, EmptyState, ErrorState, Spinner } from "@/components/salon/ui.jsx";
import {
  cancelBooking,
  completeBooking,
  confirmBooking,
  noShowBooking,
} from "@/api/backoffice/bookings";
import { formatDateLong, formatPrice, formatTime, toFa, toFaDigits } from "@/lib/fa.js";
import { cn } from "@/lib/utils";
import {
  AdminModal,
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

const STATUS = {
  pending: { label: "در انتظار تأیید", cls: "bg-brass-200 text-brass-800" },
  confirmed: { label: "تأییدشده", cls: "bg-forest-100 text-forest-800" },
  completed: { label: "انجام‌شده", cls: "bg-ivory-200 text-charcoal-800" },
  cancelled: { label: "لغوشده", cls: "bg-danger-100 text-danger-700" },
  no_show: { label: "غیبت", cls: "bg-danger-100 text-danger-700" },
  rescheduled: { label: "جابه‌جاشده", cls: "bg-ivory-200 text-charcoal-700" },
};

const PAYMENT_LABELS = {
  unpaid: "پرداخت‌نشده",
  deposit_paid: "بیعانه",
  paid: "پرداخت‌شده",
  credit: "اعتبار پکیج",
  refunded: "بازگشت وجه",
};

const SOURCE_LABELS = {
  web: "وب‌سایت",
  staff: "پنل مدیریت",
  walk_in: "حضوری",
  phone: "تلفنی",
  telegram: "تلگرام",
  miniapp: "مینی‌اپ",
};

const EMPTY_FORM = {
  customerName: "",
  customerPhone: "",
  customerEmail: "",
  service: "",
  resource: "",
  startsAt: "",
  endsAt: "",
  status: "confirmed",
  paymentStatus: "unpaid",
  price: 0,
  paidAmount: 0,
  seats: 1,
  source: "staff",
  notes: "",
  staffNotes: "",
};

export default function BookingsTab() {
  const queryClient = useQueryClient();
  const bookingsQ = useAdminCollection("booking", { sort: "-startsAt", limit: 500 });
  const servicesQ = useAdminCollection("booking_service", { limit: 200 });
  const resourcesQ = useAdminCollection("booking_resource", { limit: 200 });

  const [statusFilter, setStatusFilter] = useState("all");
  const [dateFilter, setDateFilter] = useState("");
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [formError, setFormError] = useState(null);

  const serviceById = useMemo(
    () => new Map(servicesQ.items.map((s) => [idOf(s), s])),
    [servicesQ.items],
  );
  const resourceById = useMemo(
    () => new Map(resourcesQ.items.map((r) => [idOf(r), r])),
    [resourcesQ.items],
  );

  const statusAction = useMutation({
    mutationFn: async ({ id, kind }) => {
      if (kind === "confirm") return confirmBooking(id);
      if (kind === "complete") return completeBooking(id);
      if (kind === "no_show") return noShowBooking(id);
      if (kind === "cancel") return cancelBooking(id, { reason: "لغو توسط مدیر" });
      throw new Error("Unknown action");
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin", "booking"] });
      queryClient.invalidateQueries({ queryKey: ["salon"] });
    },
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return bookingsQ.items
      .filter((row) => {
        if (statusFilter !== "all" && row.status !== statusFilter) return false;
        if (dateFilter && row.startsAt) {
          const d = new Date(row.startsAt);
          const localKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
          if (localKey !== dateFilter) return false;
        }
        if (!q) return true;
        return (
          String(row.customerName || "").toLowerCase().includes(q) ||
          String(row.customerPhone || "").toLowerCase().includes(q) ||
          String(row.notes || "").toLowerCase().includes(q)
        );
      })
      .sort((a, b) => new Date(b.startsAt || 0).getTime() - new Date(a.startsAt || 0).getTime());
  }, [bookingsQ.items, statusFilter, dateFilter, search]);

  function openCreate() {
    const defaultService = servicesQ.items[0];
    const defaultResource = resourcesQ.items[0];
    const now = new Date();
    now.setMinutes(0, 0, 0);
    now.setHours(now.getHours() + 1);
    const end = new Date(now.getTime() + (Number(defaultService?.durationMinutes) || 45) * 60_000);
    setEditing("new");
    setFormError(null);
    setForm({
      ...EMPTY_FORM,
      service: idOf(defaultService),
      resource: idOf(defaultResource),
      price: Number(defaultService?.price) || 0,
      startsAt: toDatetimeLocalValue(now.toISOString()),
      endsAt: toDatetimeLocalValue(end.toISOString()),
    });
  }

  function openEdit(row) {
    setEditing(idOf(row));
    setFormError(null);
    setForm({
      slotId: row.slotId || "",
      customerName: row.customerName || "",
      customerPhone: row.customerPhone || "",
      customerEmail: row.customerEmail || "",
      service: idOf(row.service),
      resource: idOf(row.resource),
      startsAt: toDatetimeLocalValue(row.startsAt),
      endsAt: toDatetimeLocalValue(row.endsAt),
      status: row.status || "pending",
      paymentStatus: row.paymentStatus || "unpaid",
      price: Number(row.price) || 0,
      paidAmount: Number(row.paidAmount) || 0,
      seats: Number(row.seats) || 1,
      source: row.source || "web",
      notes: row.notes || "",
      staffNotes: row.staffNotes || "",
    });
  }

  async function submit(e) {
    e.preventDefault();
    setFormError(null);
    const body = {
      slotId: form.slotId || (editing === "new" ? `staff-manual-${Date.now().toString(36)}` : undefined),
      customerName: form.customerName.trim(),
      customerPhone: form.customerPhone.trim(),
      customerEmail: form.customerEmail.trim() || undefined,
      service: form.service || undefined,
      resource: form.resource || undefined,
      startsAt: fromDatetimeLocalValue(form.startsAt),
      endsAt: fromDatetimeLocalValue(form.endsAt),
      status: form.status,
      paymentStatus: form.paymentStatus,
      price: Number(form.price) || 0,
      paidAmount: Number(form.paidAmount) || 0,
      seats: Math.max(1, Number(form.seats) || 1),
      source: form.source,
      notes: form.notes.trim() || undefined,
      staffNotes: form.staffNotes.trim() || undefined,
    };
    try {
      if (editing === "new") {
        await bookingsQ.createMutation.mutateAsync(body);
      } else {
        await bookingsQ.updateMutation.mutateAsync({ id: editing, body });
      }
      setEditing(null);
    } catch (err) {
      setFormError(err);
    }
  }

  if (bookingsQ.isLoading) return <Spinner label="در حال بارگذاری نوبت‌ها…" />;
  if (bookingsQ.isError) return <ErrorState title="خطا در دریافت نوبت‌ها" text="اتصال به سرور برقرار نشد." onRetry={() => bookingsQ.refetch()} />;

  return (
    <div>
      <SectionToolbar
        title="نوبت‌ها و رزروها"
        subtitle="مدیریت تمام رزروهای ثبت‌شده، تغییر وضعیت و ثبت نوبت حضوری/تلفنی"
        count={filtered.length}
        onAdd={openCreate}
        addLabel="ثبت نوبت جدید"
      />

      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-1.5">
          {[["all", "همه"], ["pending", "در انتظار"], ["confirmed", "تأییدشده"], ["completed", "انجام‌شده"], ["cancelled", "لغوشده"], ["no_show", "غیبت"]].map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setStatusFilter(key)}
              className={cn(
                "rounded-full border px-3.5 py-1.5 text-xs font-bold transition-colors",
                statusFilter === key
                  ? "border-forest-800 bg-forest-800 text-ivory-50"
                  : "border-ivory-300 bg-ivory-50 text-forest-900 hover:border-brass-400",
              )}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          <input
            type="date"
            dir="ltr"
            aria-label="فیلتر تاریخ"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            className="h-10 rounded-full border border-ivory-300 bg-ivory-50 px-3 text-xs text-forest-900 outline-none focus:border-brass-500"
          />
          {dateFilter ? (
            <button
              type="button"
              onClick={() => setDateFilter("")}
              className="text-xs font-bold text-forest-800 underline"
            >
              همه روزها
            </button>
          ) : null}
          <div className="relative flex-1 sm:w-64">
            <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-neutral-400" aria-hidden />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="جستجو نام یا موبایل…"
              className="h-10 w-full rounded-full border border-ivory-300 bg-ivory-50 pe-4 ps-9 text-xs text-forest-900 outline-none focus:border-brass-500"
            />
          </div>
        </div>
      </div>

      {!filtered.length ? (
        <EmptyState title="نوبتی یافت نشد" text="با فیلترهای فعلی نوبتی وجود ندارد." />
      ) : (
        <div className="space-y-3">
          {filtered.map((row) => {
            const id = idOf(row);
            const srv = serviceById.get(idOf(row.service));
            const res = resourceById.get(idOf(row.resource));
            const st = STATUS[row.status] ?? { label: row.status, cls: "bg-ivory-200 text-charcoal-700" };
            return (
              <article key={id} className="rounded-2xl border border-ivory-300 bg-ivory-50 p-4 sm:p-5">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={cn("rounded-full px-2.5 py-0.5 text-[0.72rem] font-bold", st.cls)}>
                        {st.label}
                      </span>
                      <span className="rounded-full bg-ivory-200 px-2.5 py-0.5 text-[0.7rem] font-semibold text-neutral-700">
                        {PAYMENT_LABELS[row.paymentStatus] || row.paymentStatus}
                      </span>
                      <span className="rounded-full bg-ivory-200 px-2.5 py-0.5 text-[0.7rem] text-neutral-600">
                        {SOURCE_LABELS[row.source] || row.source}
                      </span>
                    </div>
                    <h3 className="text-base font-extrabold text-forest-900">
                      {row.customerName || "مشتری"}
                      {row.customerPhone ? (
                        <a href={`tel:${row.customerPhone}`} dir="ltr" className="ms-2 inline-flex items-center gap-1 text-xs font-semibold text-brass-700 num hover:underline">
                          <Phone className="size-3" aria-hidden /> {toFaDigits(row.customerPhone)}
                        </a>
                      ) : null}
                    </h3>
                    <p className="text-xs text-neutral-700">
                      <span className="font-bold text-forest-900">{srv?.name || "خدمت"}</span>
                      {res?.name ? ` · ${res.name}` : ""}
                      {row.startsAt ? (
                        <span className="num">
                          {" · "}
                          {formatDateLong(row.startsAt)} ساعت {formatTime(row.startsAt)}
                        </span>
                      ) : null}
                      {row.price ? <span className="num"> · {formatPrice(row.price, srv?.currency || "IRT")}</span> : null}
                    </p>
                    {row.notes ? <p className="text-xs text-neutral-600">یادداشت مشتری: {row.notes}</p> : null}
                    {row.staffNotes ? <p className="text-xs text-forest-800">یادداشت پرسنل: {row.staffNotes}</p> : null}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {row.status === "pending" ? (
                      <Btn size="sm" disabled={statusAction.isPending} onClick={() => statusAction.mutate({ id, kind: "confirm" })}>
                        <Check className="size-3.5" aria-hidden /> تأیید
                      </Btn>
                    ) : null}
                    {row.status === "pending" || row.status === "confirmed" ? (
                      <>
                        <Btn size="sm" variant="outline" disabled={statusAction.isPending} onClick={() => statusAction.mutate({ id, kind: "complete" })}>
                          <CheckCheck className="size-3.5" aria-hidden /> انجام شد
                        </Btn>
                        <button
                          type="button"
                          disabled={statusAction.isPending}
                          onClick={() => statusAction.mutate({ id, kind: "no_show" })}
                          className="inline-flex items-center gap-1 rounded-full border border-ivory-300 px-3 py-1.5 text-xs font-bold text-neutral-700 hover:bg-ivory-200"
                        >
                          <UserX className="size-3.5" aria-hidden /> غیبت
                        </button>
                        <button
                          type="button"
                          disabled={statusAction.isPending}
                          onClick={() => statusAction.mutate({ id, kind: "cancel" })}
                          className="inline-flex items-center gap-1 rounded-full border border-danger-200 px-3 py-1.5 text-xs font-bold text-danger-700 hover:bg-danger-50"
                        >
                          <Ban className="size-3.5" aria-hidden /> لغو
                        </button>
                      </>
                    ) : null}
                    <RowActions
                      onEdit={() => openEdit(row)}
                      deleting={bookingsQ.removeMutation.isPending}
                      onDelete={() => {
                        if (window.confirm("این نوبت حذف شود؟")) bookingsQ.removeMutation.mutate(id);
                      }}
                    />
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {editing ? (
        <AdminModal title={editing === "new" ? "ثبت نوبت جدید" : "ویرایش نوبت"} onClose={() => setEditing(null)}>
          <form onSubmit={submit} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="نام مشتری">
                <input className={inputCls} required value={form.customerName} onChange={(e) => setForm({ ...form, customerName: e.target.value })} />
              </Field>
              <Field label="شماره موبایل">
                <input className={inputCls} dir="ltr" required value={form.customerPhone} onChange={(e) => setForm({ ...form, customerPhone: e.target.value })} />
              </Field>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="خدمت">
                <select
                  className={inputCls}
                  value={form.service}
                  onChange={(e) => {
                    const srv = serviceById.get(e.target.value);
                    setForm({ ...form, service: e.target.value, price: srv ? Number(srv.price) || 0 : form.price });
                  }}
                >
                  <option value="">انتخاب کنید…</option>
                  {servicesQ.items.map((s) => (
                    <option key={idOf(s)} value={idOf(s)}>
                      {s.name} ({toFa(s.price)} تومان)
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="آرایشگر / منبع">
                <select className={inputCls} value={form.resource} onChange={(e) => setForm({ ...form, resource: e.target.value })}>
                  <option value="">انتخاب کنید…</option>
                  {resourcesQ.items.map((r) => (
                    <option key={idOf(r)} value={idOf(r)}>
                      {r.name}
                    </option>
                  ))}
                </select>
              </Field>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="شروع نوبت">
                <input type="datetime-local" dir="ltr" className={inputCls} required value={form.startsAt} onChange={(e) => setForm({ ...form, startsAt: e.target.value })} />
              </Field>
              <Field label="پایان نوبت">
                <input type="datetime-local" dir="ltr" className={inputCls} value={form.endsAt} onChange={(e) => setForm({ ...form, endsAt: e.target.value })} />
              </Field>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="وضعیت">
                <select className={inputCls} value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                  {Object.entries(STATUS).map(([k, v]) => (
                    <option key={k} value={k}>{v.label}</option>
                  ))}
                </select>
              </Field>
              <Field label="وضعیت پرداخت">
                <select className={inputCls} value={form.paymentStatus} onChange={(e) => setForm({ ...form, paymentStatus: e.target.value })}>
                  {Object.entries(PAYMENT_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>{v}</option>
                  ))}
                </select>
              </Field>
              <Field label="منبع ثبت">
                <select className={inputCls} value={form.source} onChange={(e) => setForm({ ...form, source: e.target.value })}>
                  {Object.entries(SOURCE_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>{v}</option>
                  ))}
                </select>
              </Field>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="مبلغ (تومان)">
                <input type="number" dir="ltr" className={inputCls} value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} />
              </Field>
              <Field label="پرداختی">
                <input type="number" dir="ltr" className={inputCls} value={form.paidAmount} onChange={(e) => setForm({ ...form, paidAmount: e.target.value })} />
              </Field>
              <Field label="تعداد نفر">
                <input type="number" min="1" dir="ltr" className={inputCls} value={form.seats} onChange={(e) => setForm({ ...form, seats: e.target.value })} />
              </Field>
            </div>

            <Field label="یادداشت مشتری">
              <textarea rows={2} className={textareaCls} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
            </Field>
            <Field label="یادداشت داخلی پرسنل">
              <textarea rows={2} className={textareaCls} value={form.staffNotes} onChange={(e) => setForm({ ...form, staffNotes: e.target.value })} />
            </Field>

            <FormError error={formError} />
            <div className="flex justify-end gap-2.5 pt-2">
              <Btn type="button" variant="outline" size="sm" onClick={() => setEditing(null)}>انصراف</Btn>
              <Btn type="submit" size="sm" disabled={bookingsQ.createMutation.isPending || bookingsQ.updateMutation.isPending}>
                ذخیره نوبت
              </Btn>
            </div>
          </form>
        </AdminModal>
      ) : null}
    </div>
  );
}
