import { useMemo, useState } from "react";
import { Ban, CheckCircle2, Search } from "lucide-react";
import { Btn, EmptyState, ErrorState, Spinner } from "@/components/salon/ui.jsx";
import { formatDateLong, toFa, toFaDigits } from "@/lib/fa.js";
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
/* Clients (booking_client)                                                   */
/* -------------------------------------------------------------------------- */

const EMPTY_CLIENT = {
  fullName: "",
  phoneNumber: "",
  email: "",
  gender: "male",
  notes: "",
  visitCount: 0,
  noShowCount: 0,
  blockReason: "",
};

export function ClientsTab() {
  const clientsQ = useAdminCollection("booking_client", { limit: 500 });
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_CLIENT);
  const [formError, setFormError] = useState(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return clientsQ.items;
    return clientsQ.items.filter(
      (c) =>
        String(c.fullName || "").toLowerCase().includes(q) ||
        String(c.phoneNumber || "").toLowerCase().includes(q),
    );
  }, [clientsQ.items, search]);

  function openCreate() {
    setEditing("new");
    setFormError(null);
    setForm(EMPTY_CLIENT);
  }

  function openEdit(row) {
    setEditing(idOf(row));
    setFormError(null);
    setForm({
      fullName: row.fullName || "",
      phoneNumber: row.phoneNumber || "",
      email: row.email || "",
      gender: row.gender || "male",
      notes: row.notes || "",
      visitCount: Number(row.visitCount) || 0,
      noShowCount: Number(row.noShowCount) || 0,
      blockReason: row.blockReason || "",
    });
  }

  async function submit(e) {
    e.preventDefault();
    setFormError(null);
    const body = {
      fullName: form.fullName.trim(),
      phoneNumber: form.phoneNumber.trim(),
      email: form.email.trim() || undefined,
      gender: form.gender,
      notes: form.notes.trim() || undefined,
      visitCount: Math.max(0, Number(form.visitCount) || 0),
      noShowCount: Math.max(0, Number(form.noShowCount) || 0),
      blockReason: form.blockReason.trim() || undefined,
    };
    try {
      if (editing === "new") await clientsQ.createMutation.mutateAsync(body);
      else await clientsQ.updateMutation.mutateAsync({ id: editing, body });
      setEditing(null);
    } catch (err) {
      setFormError(err);
    }
  }

  if (clientsQ.isLoading) return <Spinner label="در حال بارگذاری مشتریان…" />;
  if (clientsQ.isError) return <ErrorState title="خطا در دریافت مشتریان" text="اتصال به سرور برقرار نشد." onRetry={() => clientsQ.refetch()} />;

  return (
    <div>
      <SectionToolbar
        title="مشتریان سالن"
        subtitle="مشاهده پروفایل مشتریان، تعداد مراجعات، یادداشت‌ها و مسدودسازی"
        count={filtered.length}
        onAdd={openCreate}
        addLabel="مشتری جدید"
        extra={
          <div className="relative w-56">
            <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-neutral-400" aria-hidden />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="جستجو نام یا موبایل…"
              className="h-9 w-full rounded-full border border-ivory-300 bg-ivory-50 pe-3 ps-9 text-xs text-forest-900 outline-none focus:border-brass-500"
            />
          </div>
        }
      />

      {!filtered.length ? (
        <EmptyState title="مشتری یافت نشد" text="هنوز پرونده مشتری ثبت نشده است." />
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {filtered.map((row) => {
            const id = idOf(row);
            const blocked = Boolean(row.blockedAt);
            return (
              <article key={id} className={cn("rounded-2xl border bg-ivory-50 p-4", blocked ? "border-danger-200 bg-danger-50/30" : "border-ivory-300")}>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="font-extrabold text-forest-900">{row.fullName}</h3>
                      {blocked ? <span className="rounded-full bg-danger-100 px-2 py-0.5 text-[0.68rem] font-bold text-danger-700">مسدود</span> : null}
                    </div>
                    <p className="mt-0.5 text-xs text-brass-700 num" dir="ltr">{toFaDigits(row.phoneNumber)}</p>
                    <p className="mt-1.5 text-xs text-neutral-600 num">
                      مراجعه: {toFa(row.visitCount ?? 0)} · غیبت: {toFa(row.noShowCount ?? 0)}
                      {row.lastVisitAt ? ` · آخرین مراجعه: ${formatDateLong(row.lastVisitAt)}` : ""}
                    </p>
                    {row.notes ? <p className="mt-1.5 text-xs text-neutral-700">{row.notes}</p> : null}
                  </div>
                  <div className="flex flex-col items-end gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        clientsQ.updateMutation.mutate({
                          id,
                          body: { blockedAt: blocked ? null : new Date().toISOString() },
                        })
                      }
                      className={cn(
                        "inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[0.7rem] font-bold",
                        blocked ? "border-forest-300 text-forest-800 hover:bg-forest-50" : "border-danger-200 text-danger-700 hover:bg-danger-50",
                      )}
                    >
                      {blocked ? <><CheckCircle2 className="size-3" aria-hidden /> رفع مسدودی</> : <><Ban className="size-3" aria-hidden /> مسدود</>}
                    </button>
                    <RowActions
                      onEdit={() => openEdit(row)}
                      deleting={clientsQ.removeMutation.isPending}
                      onDelete={() => {
                        if (window.confirm(`مشتری «${row.fullName}» حذف شود؟`)) clientsQ.removeMutation.mutate(id);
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
        <AdminModal title={editing === "new" ? "افزودن مشتری" : "ویرایش مشتری"} onClose={() => setEditing(null)}>
          <form onSubmit={submit} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="نام کامل">
                <input className={inputCls} required value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} />
              </Field>
              <Field label="شماره موبایل">
                <input className={inputCls} dir="ltr" required value={form.phoneNumber} onChange={(e) => setForm({ ...form, phoneNumber: e.target.value })} />
              </Field>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="ایمیل">
                <input type="email" dir="ltr" className={inputCls} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
              </Field>
              <Field label="تعداد مراجعه">
                <input type="number" min="0" dir="ltr" className={inputCls} value={form.visitCount} onChange={(e) => setForm({ ...form, visitCount: e.target.value })} />
              </Field>
              <Field label="تعداد غیبت">
                <input type="number" min="0" dir="ltr" className={inputCls} value={form.noShowCount} onChange={(e) => setForm({ ...form, noShowCount: e.target.value })} />
              </Field>
            </div>
            <Field label="یادداشت">
              <textarea rows={2} className={textareaCls} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
            </Field>
            <FormError error={formError} />
            <div className="flex justify-end gap-2.5 pt-2">
              <Btn type="button" variant="outline" size="sm" onClick={() => setEditing(null)}>انصراف</Btn>
              <Btn type="submit" size="sm" disabled={clientsQ.createMutation.isPending || clientsQ.updateMutation.isPending}>ذخیره</Btn>
            </div>
          </form>
        </AdminModal>
      ) : null}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Credits (booking_credit)                                                   */
/* -------------------------------------------------------------------------- */

const CREDIT_STATUS = {
  active: { label: "فعال", cls: "bg-forest-100 text-forest-800" },
  exhausted: { label: "مصرف‌شده", cls: "bg-ivory-200 text-neutral-700" },
  expired: { label: "منقضی", cls: "bg-danger-100 text-danger-700" },
  revoked: { label: "لغوشده", cls: "bg-danger-100 text-danger-700" },
};

const EMPTY_CREDIT = {
  clientPhone: "",
  packageName: "",
  serviceIds: [],
  totalSessions: 4,
  remainingSessions: 4,
  usedSessions: 0,
  status: "active",
  expiresAt: "",
  grantReason: "",
};

export function CreditsTab() {
  const creditsQ = useAdminCollection("booking_credit", { limit: 500 });
  const servicesQ = useAdminCollection("booking_service", { limit: 200 });
  const clientsQ = useAdminCollection("booking_client", { limit: 500 });

  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_CREDIT);
  const [formError, setFormError] = useState(null);

  function openCreate() {
    setEditing("new");
    setFormError(null);
    const in90 = new Date(Date.now() + 90 * 86_400_000);
    setForm({ ...EMPTY_CREDIT, expiresAt: toDatetimeLocalValue(in90.toISOString()) });
  }

  function openEdit(row) {
    setEditing(idOf(row));
    setFormError(null);
    setForm({
      clientId: row.clientId || "",
      clientPhone: row.clientPhone || "",
      packageName: row.packageName || "",
      serviceIds: (row.serviceIds || []).map(String),
      totalSessions: Number(row.totalSessions) || 1,
      remainingSessions: Number(row.remainingSessions) || 0,
      usedSessions: Number(row.usedSessions) || 0,
      status: row.status || "active",
      expiresAt: toDatetimeLocalValue(row.expiresAt),
      grantReason: row.grantReason || "",
    });
  }

  function toggleService(sid) {
    setForm((prev) => ({
      ...prev,
      serviceIds: prev.serviceIds.includes(sid) ? prev.serviceIds.filter((x) => x !== sid) : [...prev.serviceIds, sid],
    }));
  }

  async function submit(e) {
    e.preventDefault();
    setFormError(null);
    const phone = form.clientPhone.trim();
    const matchedClient = clientsQ.items.find((c) => String(c.phoneNumber || "").trim() === phone);
    const clientId = form.clientId || (matchedClient ? idOf(matchedClient) : "") || phone;
    const body = {
      clientId,
      clientPhone: phone,
      packageName: form.packageName.trim(),
      serviceIds: form.serviceIds,
      totalSessions: Math.max(1, Number(form.totalSessions) || 1),
      remainingSessions: Math.max(0, Number(form.remainingSessions) || 0),
      usedSessions: Math.max(0, Number(form.usedSessions) || 0),
      status: form.status,
      expiresAt: fromDatetimeLocalValue(form.expiresAt),
      grantReason: form.grantReason.trim() || undefined,
      grantedAt: editing === "new" ? new Date().toISOString() : undefined,
    };
    try {
      if (editing === "new") await creditsQ.createMutation.mutateAsync(body);
      else await creditsQ.updateMutation.mutateAsync({ id: editing, body });
      setEditing(null);
    } catch (err) {
      setFormError(err);
    }
  }

  if (creditsQ.isLoading) return <Spinner label="در حال بارگذاری بسته‌های اعتباری…" />;
  if (creditsQ.isError) return <ErrorState title="خطا در دریافت اعتبارها" text="اتصال به سرور برقرار نشد." onRetry={() => creditsQ.refetch()} />;

  return (
    <div>
      <SectionToolbar
        title="بسته‌های اعتباری مشتریان"
        subtitle="اعطا و مدیریت جلسات باقی‌مانده پکیج‌های چندجلسه‌ای"
        count={creditsQ.items.length}
        onAdd={openCreate}
        addLabel="اعطای بسته اعتباری"
      />

      {!creditsQ.items.length ? (
        <EmptyState title="بسته اعتباری ثبت نشده است" text="می‌توانید به صورت دستی به مشتری بسته جلسه هدیه یا اعتبار دهید." />
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {creditsQ.items.map((row) => {
            const id = idOf(row);
            const st = CREDIT_STATUS[row.status] ?? { label: row.status, cls: "bg-ivory-200 text-neutral-700" };
            return (
              <article key={id} className="rounded-2xl border border-ivory-300 bg-ivory-50 p-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={cn("rounded-full px-2.5 py-0.5 text-[0.7rem] font-bold", st.cls)}>{st.label}</span>
                      <h3 className="font-extrabold text-forest-900">{row.packageName || "بسته اعتباری"}</h3>
                    </div>
                    <p className="mt-1 text-xs text-brass-700 num" dir="ltr">{toFaDigits(row.clientPhone)}</p>
                    <p className="mt-1 text-xs text-neutral-700 num">
                      باقی‌مانده: {toFa(row.remainingSessions ?? 0)} از {toFa(row.totalSessions ?? 0)} جلسه
                      {row.expiresAt ? ` · انقضا: ${formatDateLong(row.expiresAt)}` : ""}
                    </p>
                    {row.grantReason ? <p className="mt-1 text-xs text-neutral-500">{row.grantReason}</p> : null}
                  </div>
                  <RowActions
                    onEdit={() => openEdit(row)}
                    deleting={creditsQ.removeMutation.isPending}
                    onDelete={() => {
                      if (window.confirm("این بسته اعتباری حذف شود؟")) creditsQ.removeMutation.mutate(id);
                    }}
                  />
                </div>
              </article>
            );
          })}
        </div>
      )}

      {editing ? (
        <AdminModal title={editing === "new" ? "اعطای بسته اعتباری" : "ویرایش بسته اعتباری"} onClose={() => setEditing(null)}>
          <form onSubmit={submit} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="شماره موبایل مشتری">
                <input className={inputCls} dir="ltr" required value={form.clientPhone} onChange={(e) => setForm({ ...form, clientPhone: e.target.value })} />
              </Field>
              <Field label="نام بسته">
                <input className={inputCls} required value={form.packageName} onChange={(e) => setForm({ ...form, packageName: e.target.value })} />
              </Field>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="کل جلسات">
                <input type="number" min="1" dir="ltr" className={inputCls} value={form.totalSessions} onChange={(e) => setForm({ ...form, totalSessions: e.target.value })} />
              </Field>
              <Field label="باقی‌مانده">
                <input type="number" min="0" dir="ltr" className={inputCls} value={form.remainingSessions} onChange={(e) => setForm({ ...form, remainingSessions: e.target.value })} />
              </Field>
              <Field label="وضعیت">
                <select className={inputCls} value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                  {Object.entries(CREDIT_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
                </select>
              </Field>
            </div>
            <Field label="تاریخ انقضا">
              <input type="datetime-local" dir="ltr" className={inputCls} value={form.expiresAt} onChange={(e) => setForm({ ...form, expiresAt: e.target.value })} />
            </Field>
            <div className="rounded-2xl border border-ivory-300 bg-ivory-100/60 p-3.5">
              <p className="mb-2 text-xs font-bold text-forest-900">خدمات مجاز</p>
              <div className="flex flex-wrap gap-3">
                {servicesQ.items.map((s) => (
                  <CheckboxField key={idOf(s)} label={s.name} checked={form.serviceIds.includes(idOf(s))} onChange={() => toggleService(idOf(s))} />
                ))}
              </div>
            </div>
            <Field label="دلیل / توضیح">
              <input className={inputCls} value={form.grantReason} onChange={(e) => setForm({ ...form, grantReason: e.target.value })} />
            </Field>
            <FormError error={formError} />
            <div className="flex justify-end gap-2.5 pt-2">
              <Btn type="button" variant="outline" size="sm" onClick={() => setEditing(null)}>انصراف</Btn>
              <Btn type="submit" size="sm" disabled={creditsQ.createMutation.isPending || creditsQ.updateMutation.isPending}>ذخیره</Btn>
            </div>
          </form>
        </AdminModal>
      ) : null}
    </div>
  );
}
