import { useMemo, useRef, useState } from "react";
import { Image as ImageIcon, Loader2, Upload } from "lucide-react";
import { Btn, EmptyState, ErrorState, Spinner } from "@/components/salon/ui.jsx";
import { portfolioCategories } from "@/content/salon.js";
import { toFa } from "@/lib/fa.js";
import { staffUploadMedia } from "@/lib/staff-data.js";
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
  useAdminCollection,
} from "../components.jsx";

const CATEGORY_OPTIONS = portfolioCategories.filter((c) => c.key !== "all");

const categoryLabelOf = (key) =>
  CATEGORY_OPTIONS.find((c) => c.key === key)?.label ?? "سایر";

const EMPTY_PORTFOLIO = {
  title: "",
  category: "haircut",
  image: "",
  alt: "",
  width: 4000,
  height: 6000,
  sortOrder: 0,
  active: true,
};

function readImageDimensions(file) {
  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve({ width: img.naturalWidth || 4000, height: img.naturalHeight || 6000 });
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(null);
    };
    img.src = objectUrl;
  });
}

export function PortfolioTab() {
  const portfolioQ = useAdminCollection("portfolio", { sort: "created_at", limit: 200 });
  const [filterCategory, setFilterCategory] = useState("all");
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_PORTFOLIO);
  const [formError, setFormError] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState(null);
  const fileInputRef = useRef(null);

  const visibleItems = useMemo(() => {
    const sorted = [...portfolioQ.items].sort((a, b) => (Number(a?.sortOrder) || 0) - (Number(b?.sortOrder) || 0));
    if (filterCategory === "all") return sorted;
    return sorted.filter((item) => item.category === filterCategory);
  }, [portfolioQ.items, filterCategory]);

  function openCreate() {
    setEditing("new");
    setFormError(null);
    setUploadError(null);
    setForm({
      ...EMPTY_PORTFOLIO,
      category: filterCategory === "all" ? "haircut" : filterCategory,
      sortOrder: portfolioQ.items.length + 1,
    });
  }

  function openEdit(row) {
    setEditing(idOf(row));
    setFormError(null);
    setUploadError(null);
    setForm({
      title: row.title || "",
      category: row.category || "haircut",
      image: row.image || "",
      alt: row.alt || "",
      width: Number(row.width) || 4000,
      height: Number(row.height) || 6000,
      sortOrder: Number(row.sortOrder) || 0,
      active: row.active !== false,
    });
  }

  async function handleFileSelect(e) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setUploadError(new Error("لطفاً یک فایل تصویری معتبر انتخاب کنید."));
      return;
    }
    setUploadError(null);
    setUploading(true);
    try {
      const [dims, uploaded] = await Promise.all([
        readImageDimensions(file),
        staffUploadMedia(file, form.alt.trim() || form.title.trim() || file.name),
      ]);
      setForm((prev) => ({
        ...prev,
        image: uploaded.url,
        width: dims?.width ?? prev.width,
        height: dims?.height ?? prev.height,
      }));
    } catch (err) {
      setUploadError(err);
    } finally {
      setUploading(false);
    }
  }

  async function submit(e) {
    e.preventDefault();
    setFormError(null);
    const body = {
      title: form.title.trim(),
      category: form.category,
      image: form.image.trim(),
      alt: form.alt.trim() || form.title.trim(),
      width: Math.max(1, Number(form.width) || 4000),
      height: Math.max(1, Number(form.height) || 6000),
      sortOrder: Number(form.sortOrder) || 0,
      active: Boolean(form.active),
    };
    try {
      if (editing === "new") await portfolioQ.createMutation.mutateAsync(body);
      else await portfolioQ.updateMutation.mutateAsync({ id: editing, body });
      setEditing(null);
    } catch (err) {
      setFormError(err);
    }
  }

  if (portfolioQ.isLoading) return <Spinner label="در حال بارگذاری نمونه‌کارها…" />;
  if (portfolioQ.isError) {
    return (
      <ErrorState
        title="خطا در دریافت نمونه‌کارها"
        text="اتصال به سرور برقرار نشد."
        onRetry={() => portfolioQ.refetch()}
      />
    );
  }

  const saving = portfolioQ.createMutation.isPending || portfolioQ.updateMutation.isPending;

  return (
    <div>
      <SectionToolbar
        title="گالری نمونه‌کارها"
        subtitle="مدیریت تصاویر صفحه /portfolio، دسته‌بندی و ترتیب نمایش"
        count={portfolioQ.items.length}
        onAdd={openCreate}
        addLabel="نمونه‌کار جدید"
        extra={
          <div className="flex flex-wrap gap-1.5">
            {portfolioCategories.map((c) => {
              const active = filterCategory === c.key;
              return (
                <button
                  key={c.key}
                  type="button"
                  onClick={() => setFilterCategory(c.key)}
                  className={cn(
                    "rounded-full border px-3 py-1 text-xs font-bold transition-colors",
                    active
                      ? "border-forest-800 bg-forest-800 text-ivory-50"
                      : "border-ivory-300 bg-ivory-50 text-forest-900 hover:border-brass-400",
                  )}
                >
                  {c.label}
                </button>
              );
            })}
          </div>
        }
      />

      {!visibleItems.length ? (
        <EmptyState
          title="نمونه‌کاری ثبت نشده است"
          text="اولین نمونه‌کار استودیو را اضافه کنید تا در صفحه /portfolio نمایش داده شود."
          action={
            <Btn size="sm" onClick={openCreate}>
              افزودن اولین نمونه‌کار
            </Btn>
          }
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {visibleItems.map((row) => {
            const id = idOf(row);
            return (
              <article
                key={id}
                className="flex flex-col overflow-hidden rounded-2xl border border-ivory-300 bg-ivory-50"
              >
                <div className="relative aspect-[4/3] w-full overflow-hidden bg-ivory-200">
                  {row.image ? (
                    <img
                      src={row.image}
                      alt={row.alt || row.title}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="grid h-full w-full place-items-center text-neutral-400">
                      <ImageIcon className="size-8" aria-hidden />
                    </div>
                  )}
                  <span className="absolute start-3 top-3 rounded-full bg-forest-900/85 px-2.5 py-0.5 text-[0.7rem] font-bold text-brass-200">
                    {categoryLabelOf(row.category)}
                  </span>
                  {row.active === false ? (
                    <span className="absolute end-3 top-3 rounded-full bg-red-600/90 px-2.5 py-0.5 text-[0.7rem] font-bold text-white">
                      غیرفعال
                    </span>
                  ) : null}
                </div>
                <div className="flex flex-1 flex-col justify-between gap-3 p-4">
                  <div>
                    <h3 className="font-bold text-forest-900">{row.title}</h3>
                    <p className="mt-1 text-xs text-neutral-500 num">
                      ترتیب نمایش: {toFa(Number(row.sortOrder) || 0)}
                    </p>
                  </div>
                  <div className="flex items-center justify-end border-t border-ivory-200 pt-3">
                    <RowActions
                      onEdit={() => openEdit(row)}
                      onDelete={() => {
                        if (window.confirm(`نمونه‌کار «${row.title || "بدون عنوان"}» حذف شود؟`)) {
                          portfolioQ.removeMutation.mutate(id);
                        }
                      }}
                      deleting={portfolioQ.removeMutation.isPending}
                    />
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {editing ? (
        <AdminModal
          title={editing === "new" ? "افزودن نمونه‌کار" : "ویرایش نمونه‌کار"}
          onClose={() => setEditing(null)}
        >
          <form onSubmit={submit} className="space-y-4">
            <Field label="عنوان نمونه‌کار">
              <input
                type="text"
                required
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                placeholder="مثلاً: فید کلاسیک با حالت‌دهی"
                className={inputCls}
              />
            </Field>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="دسته‌بندی">
                <select
                  value={form.category}
                  onChange={(e) => setForm({ ...form, category: e.target.value })}
                  className={inputCls}
                >
                  {CATEGORY_OPTIONS.map((c) => (
                    <option key={c.key} value={c.key}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </Field>

              <Field label="ترتیب نمایش">
                <input
                  type="number"
                  value={form.sortOrder}
                  onChange={(e) => setForm({ ...form, sortOrder: e.target.value })}
                  className={inputCls}
                />
              </Field>
            </div>

            <Field label="تصویر نمونه‌کار" hint="فایل تصویر را مستقیم آپلود کنید یا نشانی URL آن را وارد نمایید">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleFileSelect}
                  className="hidden"
                />
                <Btn
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={uploading}
                  onClick={() => fileInputRef.current?.click()}
                  className="shrink-0"
                >
                  {uploading ? (
                    <>
                      <Loader2 className="size-4 animate-spin" aria-hidden />
                      در حال آپلود…
                    </>
                  ) : (
                    <>
                      <Upload className="size-4" aria-hidden />
                      آپلود تصویر
                    </>
                  )}
                </Btn>
                <input
                  type="url"
                  required
                  dir="ltr"
                  value={form.image}
                  onChange={(e) => setForm({ ...form, image: e.target.value })}
                  placeholder="https://..."
                  className={inputCls}
                />
              </div>
            </Field>

            <FormError error={uploadError} />

            {form.image.trim() ? (
              <div className="overflow-hidden rounded-xl border border-ivory-300 bg-ivory-100">
                <img
                  src={form.image.trim()}
                  alt={form.alt || form.title || "پیش‌نمایش"}
                  className="max-h-48 w-full object-cover"
                />
              </div>
            ) : null}

            <Field label="توضیح تصویر (Alt)" hint="برای سئو و متن جایگزین تصویر">
              <input
                type="text"
                value={form.alt}
                onChange={(e) => setForm({ ...form, alt: e.target.value })}
                placeholder="توضیح کوتاه درباره عکس"
                className={inputCls}
              />
            </Field>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="عرض تصویر (پیکسل)">
                <input
                  type="number"
                  min={1}
                  value={form.width}
                  onChange={(e) => setForm({ ...form, width: e.target.value })}
                  className={inputCls}
                />
              </Field>

              <Field label="ارتفاع تصویر (پیکسل)">
                <input
                  type="number"
                  min={1}
                  value={form.height}
                  onChange={(e) => setForm({ ...form, height: e.target.value })}
                  className={inputCls}
                />
              </Field>
            </div>

            <CheckboxField
              label="فعال (نمایش در صفحه نمونه‌کارها)"
              checked={form.active}
              onChange={(val) => setForm({ ...form, active: val })}
            />

            <FormError error={formError} />

            <div className="flex justify-end gap-2 pt-2">
              <Btn type="button" variant="outline" size="sm" onClick={() => setEditing(null)}>
                انصراف
              </Btn>
              <Btn type="submit" size="sm" disabled={saving || uploading}>
                {saving ? "در حال ذخیره…" : "ذخیره"}
              </Btn>
            </div>
          </form>
        </AdminModal>
      ) : null}
    </div>
  );
}
