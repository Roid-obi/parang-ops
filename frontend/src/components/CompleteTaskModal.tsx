import { useState } from "react";
import { X } from "lucide-react";
import { CleanUpTask } from "../types/cleanUpLog";
import { Staff } from "../types/staff";
import Combobox from "./Combobox";

interface CompleteTaskModalProps {
  task: CleanUpTask;
  staff: Staff[];
  onClose: () => void;
  onConfirm: (data: { completedBy: string; notes: string }) => void;
  submitting?: boolean;
}

/**
 * Opens when checking off a task with requiresNotes = true — the log
 * book's own distinction between a bare "Jam:" column (just stamp the
 * time — see the direct-toggle path in CleanUpLog.tsx) and a specific
 * data column ("Yield: ___ Waktu: ___", "Isu: ___", "Jml Tabung: ___")
 * that needs a person to actually type something.
 */
export default function CompleteTaskModal({
  task,
  staff,
  onClose,
  onConfirm,
  submitting,
}: CompleteTaskModalProps) {
  const [completedBy, setCompletedBy] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);

  const staffOptions = staff.map((s) => ({ value: s.nickname, label: s.nickname, meta: s.fullName }));

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!notes.trim()) {
      setError(task.notesLabel ? `${task.notesLabel} is required.` : "Notes are required.");
      return;
    }
    if (!completedBy) {
      setError("Select who completed this from Team & Attendance.");
      return;
    }
    onConfirm({ completedBy, notes: notes.trim() });
  }

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-3 sm:p-4 animate-fade-in">
      <div className="bg-white rounded-lg shadow-xl w-full max-w-md animate-scale-in">
        <div className="flex items-center justify-between px-4 sm:px-6 py-4 border-b border-parang-divider">
          <h2 className="text-lg font-semibold text-parang-text">{task.name}</h2>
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
          <label className="block">
            <span className="block text-sm font-medium text-parang-text mb-1.5">
              {task.notesLabel || "Notes"}
              <span className="text-status-low"> *</span>
            </span>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={task.notesLabel ? `e.g. ${task.notesLabel}` : "Enter data..."}
              className="input"
              autoFocus
            />
          </label>

          <label className="block">
            <span className="block text-sm font-medium text-parang-text mb-1.5">
              Completed By <span className="text-status-low">*</span>
            </span>
            <Combobox
              options={staffOptions}
              value={completedBy}
              onChange={setCompletedBy}
              placeholder="Select staff member..."
              emptyMessage="No staff match"
            />
          </label>

          {error && (
            <p className="text-sm text-status-low bg-status-lowBg rounded-md px-3 py-2">{error}</p>
          )}

          <div className="flex justify-end gap-3 pt-2">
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
              {submitting ? "Saving..." : "Mark Complete"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
