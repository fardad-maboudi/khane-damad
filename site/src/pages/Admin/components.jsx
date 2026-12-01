import { createPortal } from "react-dom";
import { useRef } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil, Plus, Trash2, X } from "lucide-react";
import { Btn, useDialogFocusTrap } from "@/components/salon/ui.jsx";
import { staffCreate, staffList, staffRemove, staffUpdate } from "@/lib/staff-data.js";
import { cn } from "@/lib/utils";

export const idOf = (row) =>
  row && typeof row === "object" ? String(row._id ?? row.id ?? "") : String(row ?? "");

export const asList = (payload) =>
  Array.isArray(payload)
    ? payload
    : (payload?.items ?? payload?.rows ?? payload?.records ?? payload?.data ?? payload?.results ?? []);

export const WEEKDAYS_FA = [
  { value: 6, label: "شنبه" },
  { value: 0, label: "یکشنبه" },
  { value: 1, label: "دوشنبه" },
  { value: 2, label: "سه‌شنبه" },
  { value: 3, label: "چهارشنبه" },
  { value: 4, label: "پنج‌شنبه" },
  { value: 5, label: "جمعه" },
];

export const weekdayLabel = (day) => WEEKDAYS_FA.find((d) => d.value === Number(day))?.label ?? String(day);

export function toDatetimeLocalValue(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function fromDatetimeLocalValue(val) {
  if (!val) return undefined;
  const d = new Date(val);
  return Number.isNaN(d.getTime()) ? undefined : d.toISOString();
}

export function useAdminCollection(entity, query = { limit: 500 }, options = {}) {
  const queryClient = useQueryClient();
  const listQuery = useQuery({
    queryKey: ["admin", entity, query],
    queryFn: async () => asList(await staffList(entity, query)),
    ...options,
  });

  const invalidate = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ["admin", entity] }),
      queryClient.invalidateQueries({ queryKey: ["salon"] }),
    ]);

  const createMutation = useMutation({
    mutationFn: (body) => staffCreate(entity, body),
    onSuccess: invalidate,
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, body }) => staffUpdate(entity, id, body),
    onSuccess: invalidate,
  });

  const removeMutation = useMutation({
    mutationFn: (id) => staffRemove(entity, id),
    onSuccess: invalidate,
  });

  return {
    ...listQuery,
    items: listQuery.data ?? [],
    createMutation,
    updateMutation,
    removeMutation,
    invalidate,
  };
}

export const inputCls =
  "h-11 w-full rounded-xl border border-ivory-300 bg-ivory-50 px-3.5 text-sm text-forest-900 outline-none transition-colors placeholder:text-neutral-400 focus:border-brass-500";
export const textareaCls =
  "w-full rounded-xl border border-ivory-300 bg-ivory-50 p-3.5 text-sm text-forest-900 outline-none transition-colors placeholder:text-neutral-400 focus:border-brass-500";

export function Field({ label, hint, children, className }) {
  return (
    <label className={cn("block space-y-1.5", className)}>
      <span className="block text-xs font-bold text-forest-900">{label}</span>
      {children}
      {hint ? <span className="block text-[0.7rem] text-neutral-500">{hint}</span> : null}
    </label>
  );
}

export function CheckboxField({ label, checked, onChange }) {
  return (
    <label className="inline-flex cursor-pointer items-center gap-2.5 text-sm font-semibold text-forest-900">
      <input
        type="checkbox"
        checked={Boolean(checked)}
        onChange={(e) => onChange(e.target.checked)}
        className="size-4 rounded border-ivory-300 accent-forest-800"
      />
      <span>{label}</span>
    </label>
  );
}

export function AdminModal({ title, onClose, children, maxWidth = "sm:max-w-xl" }) {
  const ref = useRef(null);
  useDialogFocusTrap(true, ref, onClose);
  return createPortal(
    <div
      className="fixed inset-0 z-50 grid place-items-end bg-forest-950/70 p-0 backdrop-blur-sm sm:place-items-center sm:p-6 page-enter"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        ref={ref}
        onClick={(e) => e.stopPropagation()}
        className={cn(
          "max-h-[92dvh] w-full overflow-y-auto rounded-t-3xl border border-ivory-300 bg-ivory-50 p-6 focus:outline-none sm:rounded-3xl",
          maxWidth,
        )}
      >
        <div className="mb-5 flex items-center justify-between gap-4 border-b border-ivory-200 pb-3.5">
          <h2 className="text-lg font-extrabold text-forest-900">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="بستن"
            className="btn-press grid size-10 place-items-center rounded-full border border-neutral-300 hover:border-forest-700"
          >
            <X className="size-4" aria-hidden />
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}

export function SectionToolbar({ title, subtitle, count, onAdd, addLabel = "افزودن مورد جدید", extra }) {
  return (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
      <div>
        <div className="flex items-center gap-2.5">
          <h2 className="text-xl font-extrabold text-forest-900">{title}</h2>
          {typeof count === "number" ? (
            <span className="num rounded-full bg-ivory-200 px-2.5 py-0.5 text-xs font-bold text-forest-900">
              {count.toLocaleString("fa-IR")}
            </span>
          ) : null}
        </div>
        {subtitle ? <p className="mt-1 text-xs text-neutral-600">{subtitle}</p> : null}
      </div>
      <div className="flex flex-wrap items-center gap-2.5">
        {extra}
        {onAdd ? (
          <Btn size="sm" onClick={onAdd}>
            <Plus className="size-4" aria-hidden /> {addLabel}
          </Btn>
        ) : null}
      </div>
    </div>
  );
}

export function RowActions({ onEdit, onDelete, deleting = false }) {
  return (
    <div className="flex items-center gap-1.5">
      {onEdit ? (
        <button
          type="button"
          onClick={onEdit}
          aria-label="ویرایش"
          className="inline-flex items-center gap-1 rounded-full border border-ivory-300 bg-ivory-50 px-3 py-1.5 text-xs font-bold text-forest-900 hover:border-brass-400 hover:bg-ivory-100"
        >
          <Pencil className="size-3.5" aria-hidden /> ویرایش
        </button>
      ) : null}
      {onDelete ? (
        <button
          type="button"
          disabled={deleting}
          onClick={onDelete}
          aria-label="حذف"
          className="inline-flex items-center gap-1 rounded-full border border-danger-200 bg-danger-50/70 px-3 py-1.5 text-xs font-bold text-danger-700 hover:bg-danger-100 disabled:opacity-50"
        >
          <Trash2 className="size-3.5" aria-hidden /> حذف
        </button>
      ) : null}
    </div>
  );
}

export function FormError({ error }) {
  if (!error) return null;
  return (
    <p role="alert" className="rounded-xl bg-danger-50 px-3.5 py-2.5 text-xs font-semibold text-danger-800">
      {error?.message || "عملیات انجام نشد؛ دوباره تلاش کنید."}
    </p>
  );
}
