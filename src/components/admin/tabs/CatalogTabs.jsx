import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Sparkles } from "lucide-react";
import { Btn, EmptyState, ErrorState, Spinner } from "@/components/salon/ui.jsx";
import { createService, updateService } from "@/api/backoffice/bookings";
import { formatDuration, formatPrice, toFa } from "@/lib/fa.js";
import { cn } from "@/lib/utils";
import {
  AdminModal,
  CheckboxField,
  Field,
  FormError,
  RowActions,
  SectionToolbar,
  idOf,
  inputCls,
  textareaCls,
  useAdminCollection,
} from "../components.jsx";

const EMPTY_SERVICE = {
  name: "",
  group: "کات و استایل",
  slug: "",
  description: "",
  kind: "solo",
  mode: "in_person",
  durationMinutes: 45,
  bufferBeforeMinutes: 0,
  bufferAfterMinutes: 0,
  price: 450000,
  currency: "IRT",
  depositAmount: 0,
  capacity: 1,
  image: "",
  resourceIds: [],
  packageEnabled: false,
  packageName: "",
  packageSessions: 4,
  packagePrice: 0,
  packageValidityDays: 90,
  requiresConfirmation: true,
  autoConfirm: false,
  sortOrder: 0,
  active: true,
};

export function ServicesTab() {
  const queryClient = useQueryClient();
  const servicesQ = useAdminCollection("booking_service", { limit: 200 });
  const resourcesQ = useAdminCollection("booking_resource", { limit: 200 });

  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_SERVICE);
  const [formError, setFormError] = useState(null);

  const saveMutation = useMutation({
    mutationFn: ({ id, body }) => (id === "new" ? createService(body) : updateService(id, body)),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin", "booking_service"] });
      queryClient.invalidateQueries({ queryKey: ["salon"] });
    },
  });

  function openCreate() {
    setEditing("new");
    setFormError(null);
    setForm({ ...EMPTY_SERVICE, sortOrder: servicesQ.items.length + 1 });
  }

  function openEdit(row) {
    setEditing(idOf(row));
    setFormError(null);
    setForm({
      name: row.name || "",
      group: row.group || "",
      slug: row.slug || "",
      description: row.description || "",
      kind: row.kind || "solo",
      mode: row.mode || "in_person",
      durationMinutes: Number(row.durationMinutes) || 30,
      bufferBeforeMinutes: Number(row.bufferBeforeMinutes) || 0,
      bufferAfterMinutes: Number(row.bufferAfterMinutes) || 0,
      price: Number(row.price) || 0,
      currency: row.currency || "IRT",
      depositAmount: Number(row.depositAmount) || 0,
      capacity: Number(row.capacity) || 1,
      image: row.image || "",
      resourceIds: (row.resourceIds || []).map(String),
      packageEnabled: Boolean(row.package?.enabled),
      packageName: row.package?.name || "",
      packageSessions: Number(row.package?.sessionCount) || 4,
      packagePrice: Number(row.package?.price) || 0,
      packageValidityDays: Number(row.package?.validityDays) || 90,
      requiresConfirmation: row.requiresConfirmation !== false,
      autoConfirm: Boolean(row.autoConfirm),
      sortOrder: Number(row.sortOrder) || 0,
      active: row.active !== false,
    });
  }

  function toggleResource(resId) {
    setForm((prev) => ({
      ...prev,
      resourceIds: prev.resourceIds.includes(resId)
        ? prev.resourceIds.filter((x) => x !== resId)
        : [...prev.resourceIds, resId],
    }));
  }

  async function submit(e) {
    e.preventDefault();
    setFormError(null);
    const body = {
      name: form.name.trim(),
      group: form.group.trim() || "سایر خدمات",
      slug: form.slug.trim() || undefined,
      description: form.description.trim(),
      kind: form.kind,
      mode: form.mode,
      durationMinutes: Math.max(5, Number(form.durationMinutes) || 30),
      bufferBeforeMinutes: Math.max(0, Number(form.bufferBeforeMinutes) || 0),
      bufferAfterMinutes: Math.max(0, Number(form.bufferAfterMinutes) || 0),
      price: Math.max(0, Number(form.price) || 0),
      currency: form.currency,
      depositAmount: Math.max(0, Number(form.depositAmount) || 0),
      capacity: Math.max(1, Number(form.capacity) || 1),
      image: form.image.trim() || undefined,
      resourceIds: form.resourceIds,
      package: form.packageEnabled
        ? {
            enabled: true,
            name: form.packageName.trim() || `بسته ${form.name.trim()}`,
            sessionCount: Math.max(2, Number(form.packageSessions) || 4),
            price: Math.max(0, Number(form.packagePrice) || 0),
            validityDays: Math.max(1, Number(form.packageValidityDays) || 90),
          }
        : { enabled: false },
      requiresConfirmation: Boolean(form.requiresConfirmation),
      autoConfirm: Boolean(form.autoConfirm),
      sortOrder: Number(form.sortOrder) || 0,
      active: Boolean(form.active),
    };
    try {
      await saveMutation.mutateAsync({ id: editing, body });
      setEditing(null);
    } catch (err) {
      setFormError(err);
    }
  }

  if (servicesQ.isLoading) return <Spinner label="در حال بارگذاری خدمات…" />;
  if (servicesQ.isError) return <ErrorState title="خطا در دریافت خدمات" text="اتصال به سرور برقرار نشد." onRetry={() => servicesQ.refetch()} />;

  return (
    <div>
      <SectionToolbar
        title="خدمات و پکیج‌ها"
        subtitle="مدیریت تعرفه‌ها، مدت زمان، تصاویر، آرایشگرهای مجاز و بسته‌های چندجلسه‌ای"
        count={servicesQ.items.length}
        onAdd={openCreate}
        addLabel="خدمت جدید"
      />

      {!servicesQ.items.length ? (
        <EmptyState title="خدمتی ثبت نشده است" text="اولین خدمت استودیو را اضافه کنید." />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {servicesQ.items.map((row) => {
            const id = idOf(row);
            return (
              <article key={id} className={cn("rounded-2xl border bg-ivory-50 p-4", row.active === false ? "border-ivory-200 opacity-70" : "border-ivory-300")}>
                <div className="flex items-start gap-3.5">
                  {row.image ? (
                    <img src={row.image} alt={row.name} className="size-16 shrink-0 rounded-xl border border-ivory-200 object-cover" />
                  ) : null}
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-extrabold text-forest-900">{row.name}</h3>
                      <span className="rounded-full bg-ivory-200 px-2.5 py-0.5 text-[0.7rem] font-semibold text-neutral-700">{row.group || "سایر"}</span>
                      {row.active === false ? (
                        <span className="rounded-full bg-danger-100 px-2 py-0.5 text-[0.68rem] font-bold text-danger-700">غیرفعال</span>
                      ) : null}
                      {row.package?.enabled ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-brass-200/80 px-2 py-0.5 text-[0.68rem] font-bold text-brass-800">
                          <Sparkles className="size-3" aria-hidden /> پکیج {toFa(row.package.sessionCount)} جلسه‌ای
                        </span>
                      ) : null}
                    </div>
                    <p className="mt-1 text-xs text-neutral-700 num">
                      {formatPrice(row.price, row.currency)} · {formatDuration(row.durationMinutes)}
                    </p>
                    {row.description ? <p className="mt-1.5 line-clamp-2 text-xs text-neutral-600">{row.description}</p> : null}
                  </div>
                </div>
                <div className="mt-4 flex items-center justify-between border-t border-ivory-200 pt-3">
                  <span className="text-[0.72rem] text-neutral-500 num">
                    ترتیب: {toFa(row.sortOrder ?? 0)} · {(row.resourceIds || []).length ? `${toFa(row.resourceIds.length)} آرایشگر` : "بدون آرایشگر"}
                  </span>
                  <RowActions
                    onEdit={() => openEdit(row)}
                    deleting={servicesQ.removeMutation.isPending}
                    onDelete={() => {
                      if (window.confirm(`خدمت «${row.name}» حذف شود؟`)) servicesQ.removeMutation.mutate(id);
                    }}
                  />
                </div>
              </article>
            );
          })}
        </div>
      )}

      {editing ? (
        <AdminModal title={editing === "new" ? "افزودن خدمت جدید" : "ویرایش خدمت"} onClose={() => setEditing(null)} maxWidth="sm:max-w-2xl">
          <form onSubmit={submit} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="نام خدمت">
                <input className={inputCls} required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
              </Field>
              <Field label="دسته‌بندی">
                <input className={inputCls} value={form.group} onChange={(e) => setForm({ ...form, group: e.target.value })} />
              </Field>
            </div>

            <Field label="توضیحات">
              <textarea rows={2} className={textareaCls} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
            </Field>

            <Field label="نشانی تصویر (URL)" hint="لینک تصویر از Joorchin Assets یا URL مستقیم">
              <input className={inputCls} dir="ltr" value={form.image} onChange={(e) => setForm({ ...form, image: e.target.value })} placeholder="https://api.joorchin.site/assets/..." />
            </Field>

            <div className="grid gap-3 sm:grid-cols-4">
              <Field label="قیمت">
                <input type="number" dir="ltr" required className={inputCls} value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} />
              </Field>
              <Field label="واحد پول">
                <select className={inputCls} value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value })}>
                  <option value="IRT">تومان (IRT)</option>
                  <option value="IRR">ریال (IRR)</option>
                </select>
              </Field>
              <Field label="مدت (دقیقه)">
                <input type="number" dir="ltr" required className={inputCls} value={form.durationMinutes} onChange={(e) => setForm({ ...form, durationMinutes: e.target.value })} />
              </Field>
              <Field label="ترتیب نمایش">
                <input type="number" dir="ltr" className={inputCls} value={form.sortOrder} onChange={(e) => setForm({ ...form, sortOrder: e.target.value })} />
              </Field>
            </div>

            <div className="grid gap-3 sm:grid-cols-4">
              <Field label="نوع">
                <select className={inputCls} value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })}>
                  <option value="solo">تک‌نفره</option>
                  <option value="group">گروهی</option>
                </select>
              </Field>
              <Field label="نحوه ارائه">
                <select className={inputCls} value={form.mode} onChange={(e) => setForm({ ...form, mode: e.target.value })}>
                  <option value="in_person">حضوری</option>
                  <option value="phone">تلفنی</option>
                  <option value="google_meet">آنلاین</option>
                </select>
              </Field>
              <Field label="تنفس بعد (دقیقه)">
                <input type="number" dir="ltr" className={inputCls} value={form.bufferAfterMinutes} onChange={(e) => setForm({ ...form, bufferAfterMinutes: e.target.value })} />
              </Field>
              <Field label="ظرفیت">
                <input type="number" min="1" dir="ltr" className={inputCls} value={form.capacity} onChange={(e) => setForm({ ...form, capacity: e.target.value })} />
              </Field>
            </div>

            <div className="rounded-2xl border border-ivory-300 bg-ivory-100/60 p-4">
              <p className="mb-2.5 text-xs font-bold text-forest-900">آرایشگرها / منابع ارائه‌دهنده</p>
              <div className="flex flex-wrap gap-3">
                {resourcesQ.items.map((r) => {
                  const rid = idOf(r);
                  return (
                    <CheckboxField
                      key={rid}
                      label={r.name}
                      checked={form.resourceIds.includes(rid)}
                      onChange={() => toggleResource(rid)}
                    />
                  );
                })}
              </div>
            </div>

            <div className="rounded-2xl border border-ivory-300 bg-ivory-100/60 p-4 space-y-3">
              <CheckboxField
                label="فعال‌سازی بسته چندجلسه‌ای (پکیج)"
                checked={form.packageEnabled}
                onChange={(val) => setForm({ ...form, packageEnabled: val })}
              />
              {form.packageEnabled ? (
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5 pt-2">
                  <Field label="نام پکیج" className="sm:col-span-2">
                    <input className={inputCls} value={form.packageName} onChange={(e) => setForm({ ...form, packageName: e.target.value })} />
                  </Field>
                  <Field label="تعداد جلسات">
                    <input type="number" min="2" dir="ltr" className={inputCls} value={form.packageSessions} onChange={(e) => setForm({ ...form, packageSessions: e.target.value })} />
                  </Field>
                  <Field label="قیمت پکیج">
                    <input type="number" dir="ltr" className={inputCls} value={form.packagePrice} onChange={(e) => setForm({ ...form, packagePrice: e.target.value })} />
                  </Field>
                  <Field label="اعتبار (روز)">
                    <input type="number" min="1" dir="ltr" className={inputCls} value={form.packageValidityDays} onChange={(e) => setForm({ ...form, packageValidityDays: e.target.value })} />
                  </Field>
                </div>
              ) : null}
            </div>

            <div className="flex flex-wrap gap-5">
              <CheckboxField label="فعال در سایت" checked={form.active} onChange={(val) => setForm({ ...form, active: val })} />
              <CheckboxField label="تأیید خودکار نوبت" checked={form.autoConfirm} onChange={(val) => setForm({ ...form, autoConfirm: val })} />
            </div>

            <FormError error={formError} />
            <div className="flex justify-end gap-2.5 pt-2">
              <Btn type="button" variant="outline" size="sm" onClick={() => setEditing(null)}>انصراف</Btn>
              <Btn type="submit" size="sm" disabled={saveMutation.isPending}>ذخیره خدمت</Btn>
            </div>
          </form>
        </AdminModal>
      ) : null}
    </div>
  );
}

const RESOURCE_KINDS = {
  staff: "پرسنل / آرایشگر",
  chair: "صندلی",
  room: "اتاق",
  table: "میز",
  court: "زمین",
  equipment: "تجهیزات",
  other: "سایر",
};

const EMPTY_RESOURCE = {
  name: "",
  kind: "staff",
  title: "",
  bio: "",
  avatar: "",
  color: "#1B3B2B",
  capacity: 1,
  sortOrder: 0,
  workingHoursNote: "",
  active: true,
};

export function ResourcesTab() {
  const resourcesQ = useAdminCollection("booking_resource", { limit: 200 });
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_RESOURCE);
  const [formError, setFormError] = useState(null);

  function openCreate() {
    setEditing("new");
    setFormError(null);
    setForm({ ...EMPTY_RESOURCE, sortOrder: resourcesQ.items.length + 1 });
  }

  function openEdit(row) {
    setEditing(idOf(row));
    setFormError(null);
    setForm({
      name: row.name || "",
      kind: row.kind || "staff",
      title: row.title || "",
      bio: row.bio || "",
      avatar: row.avatar || "",
      color: row.color || "#1B3B2B",
      capacity: Number(row.capacity) || 1,
      sortOrder: Number(row.sortOrder) || 0,
      workingHoursNote: row.workingHoursNote || "",
      active: row.active !== false,
    });
  }

  async function submit(e) {
    e.preventDefault();
    setFormError(null);
    const body = {
      name: form.name.trim(),
      kind: form.kind,
      title: form.title.trim() || undefined,
      bio: form.bio.trim() || undefined,
      avatar: form.avatar.trim() || undefined,
      color: form.color.trim() || undefined,
      capacity: Math.max(1, Number(form.capacity) || 1),
      sortOrder: Number(form.sortOrder) || 0,
      workingHoursNote: form.workingHoursNote.trim() || undefined,
      active: Boolean(form.active),
    };
    try {
      if (editing === "new") await resourcesQ.createMutation.mutateAsync(body);
      else await resourcesQ.updateMutation.mutateAsync({ id: editing, body });
      setEditing(null);
    } catch (err) {
      setFormError(err);
    }
  }

  if (resourcesQ.isLoading) return <Spinner label="در حال بارگذاری آرایشگرها…" />;
  if (resourcesQ.isError) return <ErrorState title="خطا در دریافت آرایشگرها" text="اتصال به سرور برقرار نشد." onRetry={() => resourcesQ.refetch()} />;

  return (
    <div>
      <SectionToolbar
        title="آرایشگرها و منابع"
        subtitle="مدیریت استادکاران، تصویر پروفایل، معرفی و وضعیت نمایش"
        count={resourcesQ.items.length}
        onAdd={openCreate}
        addLabel="آرایشگر جدید"
      />

      {!resourcesQ.items.length ? (
        <EmptyState title="منبعی ثبت نشده است" text="اولین آرایشگر یا صندلی را اضافه کنید." />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {resourcesQ.items.map((row) => {
            const id = idOf(row);
            return (
              <article key={id} className={cn("rounded-2xl border bg-ivory-50 p-4", row.active === false ? "border-ivory-200 opacity-70" : "border-ivory-300")}>
                <div className="flex items-start gap-3">
                  {row.avatar ? (
                    <img src={row.avatar} alt={row.name} className="size-14 shrink-0 rounded-full border border-ivory-200 object-cover" />
                  ) : (
                    <span className="grid size-14 shrink-0 place-items-center rounded-full bg-forest-800 text-lg font-extrabold text-brass-300">
                      {(row.name || "آ").slice(0, 1)}
                    </span>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-extrabold text-forest-900">{row.name}</h3>
                      {row.active === false ? (
                        <span className="rounded-full bg-danger-100 px-2 py-0.5 text-[0.68rem] font-bold text-danger-700">غیرفعال</span>
                      ) : null}
                    </div>
                    <p className="text-xs font-semibold text-brass-700">{row.title || RESOURCE_KINDS[row.kind] || row.kind}</p>
                    {row.bio ? <p className="mt-1.5 line-clamp-2 text-xs text-neutral-600">{row.bio}</p> : null}
                  </div>
                </div>
                <div className="mt-4 flex items-center justify-between border-t border-ivory-200 pt-3">
                  <span className="text-[0.72rem] text-neutral-500 num">ظرفیت: {toFa(row.capacity ?? 1)} · ترتیب: {toFa(row.sortOrder ?? 0)}</span>
                  <RowActions
                    onEdit={() => openEdit(row)}
                    deleting={resourcesQ.removeMutation.isPending}
                    onDelete={() => {
                      if (window.confirm(`«${row.name}» حذف شود؟`)) resourcesQ.removeMutation.mutate(id);
                    }}
                  />
                </div>
              </article>
            );
          })}
        </div>
      )}

      {editing ? (
        <AdminModal title={editing === "new" ? "افزودن آرایشگر / منبع" : "ویرایش آرایشگر / منبع"} onClose={() => setEditing(null)}>
          <form onSubmit={submit} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="نام">
                <input className={inputCls} required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
              </Field>
              <Field label="نوع منبع">
                <select className={inputCls} value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })}>
                  {Object.entries(RESOURCE_KINDS).map(([k, v]) => (
                    <option key={k} value={k}>{v}</option>
                  ))}
                </select>
              </Field>
            </div>
            <Field label="سمت / تخصص">
              <input className={inputCls} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
            </Field>
            <Field label="معرفی کوتاه">
              <textarea rows={2} className={textareaCls} value={form.bio} onChange={(e) => setForm({ ...form, bio: e.target.value })} />
            </Field>
            <Field label="نشانی تصویر پروفایل (URL)">
              <input className={inputCls} dir="ltr" value={form.avatar} onChange={(e) => setForm({ ...form, avatar: e.target.value })} placeholder="https://api.joorchin.site/assets/..." />
            </Field>
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="رنگ تقویم">
                <input type="color" className="h-11 w-full cursor-pointer rounded-xl border border-ivory-300 bg-ivory-50 p-1" value={form.color} onChange={(e) => setForm({ ...form, color: e.target.value })} />
              </Field>
              <Field label="ظرفیت هم‌زمان">
                <input type="number" min="1" dir="ltr" className={inputCls} value={form.capacity} onChange={(e) => setForm({ ...form, capacity: e.target.value })} />
              </Field>
              <Field label="ترتیب نمایش">
                <input type="number" dir="ltr" className={inputCls} value={form.sortOrder} onChange={(e) => setForm({ ...form, sortOrder: e.target.value })} />
              </Field>
            </div>
            <Field label="یادداشت ساعت کاری">
              <input className={inputCls} value={form.workingHoursNote} onChange={(e) => setForm({ ...form, workingHoursNote: e.target.value })} />
            </Field>
            <CheckboxField label="فعال در رزرو آنلاین" checked={form.active} onChange={(val) => setForm({ ...form, active: val })} />
            <FormError error={formError} />
            <div className="flex justify-end gap-2.5 pt-2">
              <Btn type="button" variant="outline" size="sm" onClick={() => setEditing(null)}>انصراف</Btn>
              <Btn type="submit" size="sm" disabled={resourcesQ.createMutation.isPending || resourcesQ.updateMutation.isPending}>ذخیره</Btn>
            </div>
          </form>
        </AdminModal>
      ) : null}
    </div>
  );
}
