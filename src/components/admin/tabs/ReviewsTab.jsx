import { useMemo, useState } from "react";
import { Star } from "lucide-react";
import { Btn, EmptyState, ErrorState, Spinner } from "@/components/salon/ui.jsx";
import { toFa } from "@/lib/fa.js";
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

const EMPTY_REVIEW = {
  name: "",
  rating: 5,
  service: "",
  date: "",
  text: "",
  active: true,
};

const FILTERS = [
  { key: "all", label: "همه" },
  { key: "active", label: "فعال" },
  { key: "inactive", label: "غیرفعال" },
];

export function ReviewsTab() {
  const reviewsQ = useAdminCollection("review", { sort: "-created_at", limit: 500 });
  const [filterStatus, setFilterStatus] = useState("all");
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_REVIEW);
  const [formError, setFormError] = useState(null);

  const visibleItems = useMemo(() => {
    const sorted = [...reviewsQ.items].sort(
      (a, b) => new Date(b?.createdAt ?? 0).getTime() - new Date(a?.createdAt ?? 0).getTime(),
    );
    if (filterStatus === "active") return sorted.filter((item) => item.active !== false);
    if (filterStatus === "inactive") return sorted.filter((item) => item.active === false);
    return sorted;
  }, [reviewsQ.items, filterStatus]);

  function openCreate() {
    setEditing("new");
    setFormError(null);
    setForm(EMPTY_REVIEW);
  }

  function openEdit(row) {
    setEditing(idOf(row));
    setFormError(null);
    setForm({
      name: row.name || row.author || row.customerName || "",
      rating: Math.min(5, Math.max(1, Number(row.rating ?? 5) || 5)),
      service: row.service || row.serviceName || "",
      date: row.date || "",
      text: row.text || row.comment || row.content || row.body || "",
      active: row.active !== false,
    });
  }

  async function submit(e) {
    e.preventDefault();
    setFormError(null);
    const body = {
      name: form.name.trim(),
      rating: Math.min(5, Math.max(1, Number(form.rating) || 5)),
      service: form.service.trim(),
      date: form.date.trim(),
      text: form.text.trim(),
      active: Boolean(form.active),
    };
    try {
      if (editing === "new") await reviewsQ.createMutation.mutateAsync(body);
      else await reviewsQ.updateMutation.mutateAsync({ id: editing, body });
      setEditing(null);
    } catch (err) {
      setFormError(err);
    }
  }

  if (reviewsQ.isLoading) return <Spinner label="در حال بارگذاری نظرات مشتریان…" />;
  if (reviewsQ.isError) {
    return (
      <ErrorState
        title="خطا در دریافت نظرات"
        text="اتصال به سرور برقرار نشد یا مدل review در دیتابیس تعریف نشده است."
        onRetry={() => reviewsQ.refetch()}
      />
    );
  }

  const saving = reviewsQ.createMutation.isPending || reviewsQ.updateMutation.isPending;

  return (
    <div>
      <SectionToolbar
        title="نظرات مشتریان"
        subtitle="مدیریت، ویرایش، فعال‌سازی و حذف دیدگاه‌های صفحه /reviews و صفحه اصلی"
        count={reviewsQ.items.length}
        onAdd={openCreate}
        addLabel="افزودن نظر جدید"
        extra={
          <div className="flex flex-wrap gap-1.5">
            {FILTERS.map((f) => {
              const active = filterStatus === f.key;
              return (
                <button
                  key={f.key}
                  type="button"
                  onClick={() => setFilterStatus(f.key)}
                  className={cn(
                    "rounded-full border px-3 py-1 text-xs font-bold transition-colors",
                    active
                      ? "border-forest-800 bg-forest-800 text-ivory-50"
                      : "border-ivory-300 bg-ivory-50 text-forest-900 hover:border-brass-400",
                  )}
                >
                  {f.label}
                </button>
              );
            })}
          </div>
        }
      />

      {!visibleItems.length ? (
        <EmptyState
          title="نظری ثبت نشده است"
          text="اولین نظر مشتری را ثبت کنید تا در صفحه /reviews و صفحه اصلی نمایش داده شود."
          action={
            <Btn size="sm" onClick={openCreate}>
              افزودن اولین نظر
            </Btn>
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {visibleItems.map((row) => {
            const id = idOf(row);
            const rating = Math.min(5, Math.max(1, Number(row.rating ?? 5) || 5));
            const name = row.name || row.author || row.customerName || "مشتری";
            const text = row.text || row.comment || row.content || row.body || "";
            return (
              <article
                key={id}
                className="flex flex-col justify-between gap-4 rounded-2xl border border-ivory-300 bg-ivory-50 p-5"
              >
                <div className="space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h3 className="font-bold text-forest-900">{name}</h3>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-neutral-500">
                        {row.service ? (
                          <span className="rounded-full bg-ivory-200 px-2.5 py-0.5 font-semibold text-forest-800">
                            {row.service}
                          </span>
                        ) : null}
                        {row.date ? <span>{row.date}</span> : null}
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      {row.active === false ? (
                        <span className="rounded-full bg-red-600/90 px-2.5 py-0.5 text-[0.7rem] font-bold text-white">
                          غیرفعال
                        </span>
                      ) : null}
                      <div
                        className="flex items-center gap-0.5 text-brass-500"
                        aria-label={`امتیاز ${toFa(rating)} از ۵`}
                      >
                        {Array.from({ length: 5 }).map((_, i) => (
                          <Star
                            key={i}
                            className={cn("size-3.5", i < rating ? "fill-brass-500" : "text-ivory-300")}
                            aria-hidden
                          />
                        ))}
                      </div>
                    </div>
                  </div>

                  <p className="text-sm leading-relaxed text-neutral-700">{text}</p>
                </div>

                <div className="flex items-center justify-end border-t border-ivory-200 pt-3">
                  <RowActions
                    onEdit={() => openEdit(row)}
                    onDelete={() => {
                      if (window.confirm(`نظر «${name}» حذف شود؟`)) {
                        reviewsQ.removeMutation.mutate(id);
                      }
                    }}
                    deleting={reviewsQ.removeMutation.isPending}
                  />
                </div>
              </article>
            );
          })}
        </div>
      )}

      {editing ? (
        <AdminModal
          title={editing === "new" ? "افزودن نظر جدید" : "ویرایش نظر مشتری"}
          onClose={() => setEditing(null)}
        >
          <form onSubmit={submit} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="نام مشتری *">
                <input
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="مثلاً: علیرضا ک."
                  className={inputCls}
                />
              </Field>
              <Field label="امتیاز (۱ تا ۵) *">
                <select
                  value={form.rating}
                  onChange={(e) => setForm({ ...form, rating: Number(e.target.value) })}
                  className={inputCls}
                >
                  {[5, 4, 3, 2, 1].map((n) => (
                    <option key={n} value={n}>
                      {toFa(n)} ستاره
                    </option>
                  ))}
                </select>
              </Field>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="خدمت دریافت‌شده">
                <input
                  value={form.service}
                  onChange={(e) => setForm({ ...form, service: e.target.value })}
                  placeholder="مثلاً: پکیج داماد طلایی"
                  className={inputCls}
                />
              </Field>
              <Field label="تاریخ نمایشی" hint="در صورت خالی بودن، تاریخ ثبت نمایش داده می‌شود.">
                <input
                  value={form.date}
                  onChange={(e) => setForm({ ...form, date: e.target.value })}
                  placeholder="مثلاً: مهر ۱۴۰۵"
                  className={inputCls}
                />
              </Field>
            </div>

            <Field label="متن نظر *">
              <textarea
                required
                rows={4}
                value={form.text}
                onChange={(e) => setForm({ ...form, text: e.target.value })}
                placeholder="تجربه و دیدگاه مشتری را بنویسید…"
                className={textareaCls}
              />
            </Field>

            <CheckboxField
              label="فعال و قابل نمایش در سایت"
              checked={form.active}
              onChange={(v) => setForm({ ...form, active: v })}
            />

            <FormError error={formError} />

            <div className="flex justify-end gap-2 pt-2">
              <Btn type="button" variant="ghost" size="sm" onClick={() => setEditing(null)}>
                انصراف
              </Btn>
              <Btn type="submit" size="sm" disabled={saving}>
                {saving ? "در حال ذخیره…" : editing === "new" ? "ثبت نظر" : "ذخیره تغییرات"}
              </Btn>
            </div>
          </form>
        </AdminModal>
      ) : null}
    </div>
  );
}
