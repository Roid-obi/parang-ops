import { useEffect, useState } from "react";
import { X, Trash2 } from "lucide-react";
import {
  AREA_LABELS,
  CleanUpArea,
  CleanUpSession,
  CleanUpTask,
  NewCleanUpTaskForm,
  RECURRENCE_LABELS,
  SESSION_LABELS,
  SESSION_ORDER,
  TaskRecurrence,
} from "../types/cleanUpLog";
import { Staff } from "../types/staff";
import { createCleanUpTask, updateCleanUpTask, deleteCleanUpTask } from "../api/cleanUpLog";
import Combobox from "./Combobox";

const AREA_ORDER: CleanUpArea[] = [
  "BAR",
  "GUEST",
  "TOILET",
  "OUTSIDE",
  "KITCHEN",
  "CASHIER",
  "DATA",
  "MUSHOLA",
];

function todayStr() {
  return new Date().toISOString().slice(0, 10);
}

const EMPTY_FORM = (defaultSession: CleanUpSession): NewCleanUpTaskForm => ({
  name: "",
  session: defaultSession,
  area: "BAR",
  requiresNotes: false,
  notesLabel: "",
  assignedStaff: "",
  recurrence: "ROUTINE",
  specificDate: todayStr(),
  rangeStart: todayStr(),
  rangeEnd: todayStr(),
});

function taskToForm(task: CleanUpTask): NewCleanUpTaskForm {
  return {
    name: task.name,
    session: task.session,
    area: task.area,
    requiresNotes: task.requiresNotes,
    notesLabel: task.notesLabel ?? "",
    assignedStaff: task.assignedStaff ?? "",
    recurrence: task.recurrence,
    specificDate: task.specificDate?.slice(0, 10) ?? todayStr(),
    rangeStart: task.rangeStart?.slice(0, 10) ?? todayStr(),
    rangeEnd: task.rangeEnd?.slice(0, 10) ?? todayStr(),
  };
}

interface NewCleanUpTaskModalProps {
  onClose: () => void;
  onSaved: () => void;
  staff: Staff[];
  /** Which session's "+ Add Task" button was clicked — pre-selects
   * that column, still changeable. Ignored in edit mode. */
  defaultSession?: CleanUpSession;
  /** Pass an existing task to switch into edit mode. */
  task?: CleanUpTask;
}

export default function NewCleanUpTaskModal({
  onClose,
  onSaved,
  staff,
  defaultSession = "MORNING",
  task,
}: NewCleanUpTaskModalProps) {
  const isEditMode = Boolean(task);
  const [form, setForm] = useState<NewCleanUpTaskForm>(
    task ? taskToForm(task) : EMPTY_FORM(defaultSession)
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (task) setForm(taskToForm(task));
  }, [task]);

  const staffOptions = staff.map((s) => ({ value: s.nickname, label: s.nickname, meta: s.fullName }));

  function updateField<K extends keyof NewCleanUpTaskForm>(key: K, value: NewCleanUpTaskForm[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.name.trim()) {
      setError("Task name is required.");
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      if (isEditMode) {
        await updateCleanUpTask(task!.id, form);
      } else {
        await createCleanUpTask(form);
      }
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDelete() {
    if (!task) return;
    const confirmed = window.confirm(
      `Delete "${task.name}"? ${
        task.recurrence === "ROUTINE" ? "This removes it from every day, including its full completion history. " : ""
      }This can't be undone.`
    );
    if (!confirmed) return;

    setSubmitting(true);
    try {
      await deleteCleanUpTask(task.id);
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete task.");
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-3 sm:p-4 animate-fade-in">
      <div className="bg-white rounded-lg shadow-xl w-full max-w-lg animate-scale-in max-h-[calc(100dvh-1.5rem)] sm:max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between px-4 sm:px-6 py-4 border-b border-parang-divider sticky top-0 bg-white">
          <h2 className="text-lg font-semibold text-parang-text">
            {isEditMode ? "Edit Task" : "Add Task"}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="text-parang-subtle hover:text-parang-text"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="px-4 sm:px-6 py-5 space-y-4">
          <Field label="Task Name" required>
            <input
              type="text"
              value={form.name}
              onChange={(e) => updateField("name", e.target.value)}
              placeholder="e.g., Lap semua meja bar, lap showcase croissant"
              className="input"
            />
          </Field>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Session" required>
              <select
                value={form.session}
                onChange={(e) => updateField("session", e.target.value as CleanUpSession)}
                className="input"
              >
                {SESSION_ORDER.map((s) => (
                  <option key={s} value={s}>
                    {SESSION_LABELS[s]}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Area" required hint="Sets the card's color bar.">
              <select
                value={form.area}
                onChange={(e) => updateField("area", e.target.value as CleanUpArea)}
                className="input"
              >
                {AREA_ORDER.map((a) => (
                  <option key={a} value={a}>
                    {AREA_LABELS[a]}
                  </option>
                ))}
              </select>
            </Field>
          </div>

          <Field label="Assign Staff" hint="Optional — from Team & Attendance only.">
            <Combobox
              options={staffOptions}
              value={form.assignedStaff}
              onChange={(v) => updateField("assignedStaff", v)}
              placeholder="Select staff member..."
              emptyMessage="No staff match"
            />
          </Field>

          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={form.requiresNotes}
              onChange={(e) => updateField("requiresNotes", e.target.checked)}
              className="w-4 h-4 rounded border-parang-outline"
            />
            <span className="text-sm font-medium text-parang-text">
              Requires data entry to complete (not just a timestamp)
            </span>
          </label>
          {form.requiresNotes && (
            <Field
              label="What data?"
              hint='e.g. "Yield / Waktu", "Isu", "Jml Tabung" — shown as a hint when checking this off.'
            >
              <input
                type="text"
                value={form.notesLabel}
                onChange={(e) => updateField("notesLabel", e.target.value)}
                placeholder="e.g., Yield / Waktu"
                className="input"
              />
            </Field>
          )}

          <Field label="Recurrence" required>
            <select
              value={form.recurrence}
              onChange={(e) => updateField("recurrence", e.target.value as TaskRecurrence)}
              className="input"
            >
              {(Object.entries(RECURRENCE_LABELS) as [TaskRecurrence, string][]).map(
                ([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                )
              )}
            </select>
          </Field>

          {form.recurrence === "ONE_TIME" && (
            <Field label="Date" required>
              <input
                type="date"
                value={form.specificDate}
                onChange={(e) => updateField("specificDate", e.target.value)}
                className="input"
              />
            </Field>
          )}
          {form.recurrence === "DATE_RANGE" && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Field label="From" required>
                <input
                  type="date"
                  value={form.rangeStart}
                  onChange={(e) => updateField("rangeStart", e.target.value)}
                  className="input"
                />
              </Field>
              <Field label="To" required>
                <input
                  type="date"
                  value={form.rangeEnd}
                  onChange={(e) => updateField("rangeEnd", e.target.value)}
                  className="input"
                />
              </Field>
            </div>
          )}

          {error && (
            <p className="text-sm text-status-low bg-status-lowBg rounded-md px-3 py-2">{error}</p>
          )}

          <div className="flex items-center justify-between pt-2 border-t border-parang-divider">
            {isEditMode ? (
              <button
                type="button"
                onClick={handleDelete}
                disabled={submitting}
                className="flex items-center gap-2 text-sm font-medium text-status-error hover:bg-status-lowBg px-3 py-2 rounded-md disabled:opacity-50"
              >
                <Trash2 className="w-4 h-4" />
                Delete Task
              </button>
            ) : (
              <span />
            )}
            <div className="flex gap-3">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-md border border-parang-outline text-parang-text text-sm font-medium hover:bg-gray-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-2 rounded-md bg-accent-primary text-white text-sm font-medium hover:bg-accent-primaryDeep disabled:opacity-50"
              >
                {submitting ? "Saving..." : isEditMode ? "Save Changes" : "Add Task"}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}

function Field({
  label,
  required,
  hint,
  children,
}: {
  label: string;
  required?: boolean;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="block text-sm font-medium text-parang-text mb-1.5">
        {label}
        {required && <span className="text-status-low"> *</span>}
      </span>
      {children}
      {hint && <span className="block text-xs text-parang-subtle mt-1">{hint}</span>}
    </label>
  );
}
