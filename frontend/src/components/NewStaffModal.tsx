import { useRef, useState } from "react";
import { UserRound, Trash2, Plus, X } from "lucide-react";
import {
  DAYS_OF_WEEK,
  DAY_LABELS,
  DayOfWeek,
  EMPLOYMENT_TYPE_LABELS,
  EmploymentType,
  NewScheduleRow,
  NewStaffForm,
  POSITION_GROUPS,
  Staff,
  StaffPosition,
} from "../types/staff";
import { createStaff, updateStaff } from "../api/staff";
import { useAuth } from "../context/AuthContext";

let rowIdCounter = 0;
function nextRowId() {
  rowIdCounter += 1;
  return `sched-row-${rowIdCounter}`;
}

function emptyRow(): NewScheduleRow {
  return { rowId: nextRowId(), day: "MONDAY", startTime: "09:00", endTime: "17:00" };
}

const EMPTY_FORM: NewStaffForm = {
  fullName: "",
  nickname: "",
  position: "",
  employmentType: "",
  photoUrl: "",
  pin: "",
  schedules: [emptyRow()],
};

/** Pre-fills the form from an existing staff member for Edit mode. The
 * PIN starts empty — the API never returns it — and stays unchanged
 * unless a new one is typed. */
function formFromStaff(staff: Staff): NewStaffForm {
  return {
    fullName: staff.fullName,
    nickname: staff.nickname,
    position: staff.position,
    employmentType: staff.employmentType,
    photoUrl: staff.photoUrl,
    pin: "",
    schedules: staff.schedules.map((s) => ({
      rowId: nextRowId(),
      day: s.day,
      startTime: s.startTime,
      endTime: s.endTime,
    })),
  };
}

interface NewStaffModalProps {
  /** When given, the modal edits this staff member instead of adding
   * a new one. */
  staff?: Staff;
  onClose: () => void;
  onSaved: (staff: Staff) => void;
}

export default function NewStaffModal({ staff, onClose, onSaved }: NewStaffModalProps) {
  const isEdit = Boolean(staff);
  const auth = useAuth();
  const [form, setForm] = useState<NewStaffForm>(() =>
    staff ? formFromStaff(staff) : EMPTY_FORM
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  function updateField<K extends keyof NewStaffForm>(key: K, value: NewStaffForm[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  function updateRow(rowId: string, patch: Partial<NewScheduleRow>) {
    setForm((prev) => ({
      ...prev,
      schedules: prev.schedules.map((row) =>
        row.rowId === rowId ? { ...row, ...patch } : row
      ),
    }));
  }

  function addRow() {
    setForm((prev) => ({ ...prev, schedules: [...prev.schedules, emptyRow()] }));
  }

  function removeRow(rowId: string) {
    setForm((prev) => ({
      ...prev,
      schedules: prev.schedules.filter((row) => row.rowId !== rowId),
    }));
  }

  function handleImageSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setError("Please select an image file.");
      return;
    }
    if (file.size > 3 * 1024 * 1024) {
      setError("Photo must be smaller than 3MB.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      updateField("photoUrl", reader.result as string);
      setError(null);
    };
    reader.readAsDataURL(file);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();

    // A photo is required when adding staff; in Edit mode it can be
    // removed (the avatar then shows a placeholder icon).
    if (!isEdit && !form.photoUrl) {
      setError("A profile photo is required.");
      return;
    }
    if (!form.fullName || !form.nickname) {
      setError("Full name and nickname are required.");
      return;
    }
    if (!form.position) {
      setError("Please select a position.");
      return;
    }
    if (!form.employmentType) {
      setError("Please select an employment type.");
      return;
    }
    // In Edit mode an empty PIN means "keep the current one".
    if ((!isEdit || form.pin !== "") && !/^\d{4}$/.test(form.pin)) {
      setError("PIN must be exactly 4 digits.");
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const saved = staff ? await updateStaff(staff.id, form) : await createStaff(form);
      // Editing whoever is currently unlocked on this device: refresh
      // the name/photo shown for them across the app right away.
      if (auth.staff && auth.staff.id === saved.id) {
        auth.unlock({
          id: saved.id,
          nickname: saved.nickname,
          fullName: saved.fullName,
          photoUrl: saved.photoUrl,
        });
      }
      onSaved(saved);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-3 sm:p-4 animate-fade-in">
      <div className="bg-white rounded-lg shadow-xl w-full max-w-xl animate-scale-in max-h-[calc(100dvh-1.5rem)] sm:max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between px-4 sm:px-6 py-4 border-b border-parang-divider sticky top-0 bg-white z-10">
          <h2 className="text-lg font-semibold text-parang-text">
            {isEdit ? "Edit Staff" : "Add New Staff"}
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

        <form onSubmit={handleSubmit} className="px-4 sm:px-6 py-5 space-y-5">
          {/* Photo */}
          <Field label="Staff Photograph" required={!isEdit}>
            <div className="flex items-center gap-4">
              <div className="w-16 h-16 rounded-full bg-gray-50 border border-dashed border-parang-outline flex items-center justify-center overflow-hidden shrink-0">
                {form.photoUrl ? (
                  <img
                    src={form.photoUrl}
                    alt="Staff preview"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <UserRound className="w-6 h-6 text-parang-outline" />
                )}
              </div>
              <div className="flex flex-col gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleImageSelect}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="px-3 py-1.5 rounded-md border border-parang-outline text-sm font-medium text-parang-text hover:bg-gray-50 w-fit"
                >
                  {form.photoUrl ? "Change photo" : "Upload photo"}
                </button>
                {isEdit && form.photoUrl && (
                  <button
                    type="button"
                    onClick={() => {
                      updateField("photoUrl", "");
                      // Let the same file be picked again after removing it.
                      if (fileInputRef.current) fileInputRef.current.value = "";
                    }}
                    className="flex items-center gap-1.5 text-sm font-medium text-status-low hover:underline w-fit"
                  >
                    <Trash2 className="w-4 h-4" />
                    Remove photo
                  </button>
                )}
              </div>
            </div>
          </Field>

          {/* Names */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Full Name" required>
              <input
                type="text"
                value={form.fullName}
                onChange={(e) => updateField("fullName", e.target.value)}
                placeholder="e.g., Jonathan Herlambang"
                className="input"
              />
            </Field>
            <Field label="Nickname" required>
              <input
                type="text"
                value={form.nickname}
                onChange={(e) => updateField("nickname", e.target.value)}
                placeholder="e.g., Jo"
                className="input"
              />
            </Field>
          </div>

          {/* Position */}
          <Field label="Position" required>
            <select
              value={form.position}
              onChange={(e) => updateField("position", e.target.value as StaffPosition)}
              className="input"
            >
              <option value="">Select position...</option>
              {POSITION_GROUPS.map((group) => (
                <optgroup key={group.label} label={group.label}>
                  {group.positions.map((pos) => (
                    <option key={pos} value={pos}>
                      {pos.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </Field>

          {/* Employment type */}
          <Field label="Employment Type" required>
            <select
              value={form.employmentType}
              onChange={(e) => updateField("employmentType", e.target.value as EmploymentType)}
              className="input"
            >
              <option value="">Select type...</option>
              {(Object.entries(EMPLOYMENT_TYPE_LABELS) as [EmploymentType, string][]).map(
                ([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                )
              )}
            </select>
          </Field>

          {/* Security PIN — added beyond the reference screenshot; see README */}
          <Field
            label={isEdit ? "Change 4-Digit Security PIN" : "Set 4-Digit Security PIN"}
            required={!isEdit}
            hint={
              isEdit
                ? "Leave empty to keep the current PIN. Must not match another staff member's PIN."
                : "Used to verify this staff member's identity during check-in/check-out."
            }
          >
            <input
              type="text"
              inputMode="numeric"
              maxLength={4}
              value={form.pin}
              onChange={(e) => updateField("pin", e.target.value.replace(/[^0-9]/g, ""))}
              placeholder={isEdit ? "••••" : "e.g., 1234"}
              className="input tracking-widest font-mono"
            />
          </Field>

          {/* Flexible schedule */}
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-parang-subtle mb-2">
              Flexible Schedule
            </p>
            <div className="space-y-3">
              {form.schedules.map((row) => (
                <div
                  key={row.rowId}
                  className="flex items-end gap-3 bg-gray-50/60 border border-parang-divider rounded-lg p-3"
                >
                  <div className="flex-1 min-w-0">
                    <span className="block text-xs text-parang-subtle mb-1">Day</span>
                    <select
                      value={row.day}
                      onChange={(e) =>
                        updateRow(row.rowId, { day: e.target.value as DayOfWeek })
                      }
                      className="input"
                    >
                      {DAYS_OF_WEEK.map((day) => (
                        <option key={day} value={day}>
                          {DAY_LABELS[day]}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="w-28 shrink-0">
                    <span className="block text-xs text-parang-subtle mb-1">Start</span>
                    <input
                      type="time"
                      value={row.startTime}
                      onChange={(e) => updateRow(row.rowId, { startTime: e.target.value })}
                      className="input"
                    />
                  </div>
                  <div className="w-28 shrink-0">
                    <span className="block text-xs text-parang-subtle mb-1">End</span>
                    <input
                      type="time"
                      value={row.endTime}
                      onChange={(e) => updateRow(row.rowId, { endTime: e.target.value })}
                      className="input"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => removeRow(row.rowId)}
                    className="p-2 text-parang-subtle hover:text-status-low shrink-0"
                    aria-label="Remove shift"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
            <button
              type="button"
              onClick={addRow}
              className="mt-3 flex items-center gap-2 text-sm font-medium text-parang-text hover:text-parang-textDeep"
            >
              <Plus className="w-4 h-4" />
              Add Shift
            </button>
          </div>

          {error && (
            <p className="text-sm text-status-low bg-status-lowBg rounded-md px-3 py-2">
              {error}
            </p>
          )}

          <div className="flex justify-end gap-3 pt-2 border-t border-parang-divider">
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
              {submitting ? "Saving..." : isEdit ? "Save Changes" : "Save Staff"}
            </button>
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
      <span className="block text-xs font-semibold uppercase tracking-wide text-parang-subtle mb-1.5">
        {label}
        {required && <span className="text-status-low"> *</span>}
      </span>
      {children}
      {hint && <span className="block text-xs text-parang-subtle mt-1">{hint}</span>}
    </label>
  );
}
