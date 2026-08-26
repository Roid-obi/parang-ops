import { useEffect, useState, useCallback, useRef } from "react";
import { ChevronLeft, ChevronRight, History, Plus, Sun, Sunrise, Moon, Calendar } from "lucide-react";
import Sidebar from "../components/Sidebar";
import TopBar from "../components/TopBar";
import CleanUpTaskCard from "../components/CleanUpTaskCard";
import CompleteTaskModal from "../components/CompleteTaskModal";
import NewCleanUpTaskModal from "../components/NewCleanUpTaskModal";
import CleanUpHistoryModal from "../components/CleanUpHistoryModal";
import {
  fetchCleanUpTasks,
  completeCleanUpTask,
  uncompleteCleanUpTask,
  reorderCleanUpTasks,
} from "../api/cleanUpLog";
import { fetchAllStaff } from "../api/staff";
import { CleanUpSession, CleanUpTask, SESSION_LABELS, SESSION_ORDER } from "../types/cleanUpLog";
import { Staff } from "../types/staff";
import { DatabaseTab } from "../types/navigation";

const SESSION_ICONS: Record<CleanUpSession, React.ReactNode> = {
  MORNING: <Sunrise className="w-5 h-5 text-amber-500" />,
  SHIFT_SWITCH: <Sun className="w-5 h-5 text-sky-500" />,
  CLOSING: <Moon className="w-5 h-5 text-indigo-500" />,
};

function todayStr() {
  return new Date().toISOString().slice(0, 10);
}

function shiftDate(dateStr: string, days: number): string {
  const d = new Date(dateStr);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function formatDateLabel(dateStr: string): string {
  if (dateStr === todayStr()) return "Today";
  return new Date(dateStr).toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

interface CleanUpLogPageProps {
  onNavigateTab: (page: DatabaseTab) => void;
}

/**
 * The Clean-up Log page — a daily checklist board across 3 fixed
 * sessions (Morning/Shift Switch/Closing, matching the physical log
 * book's own Opening/Switch Shift/Closing blocks), with per-area color
 * coding, drag-and-drop reordering, and a History audit view.
 *
 * Tasks are DEFINITIONS (see types/cleanUpLog.ts) that can repeat
 * every day (ROUTINE — most of the log book's own tasks), apply to
 * just one day (ONE_TIME), or a date range — completion is tracked
 * per-date, so switching days shows that day's own checked/unchecked
 * state, never a shared global toggle.
 */
export default function CleanUpLogPage({ onNavigateTab }: CleanUpLogPageProps) {
  const [selectedDate, setSelectedDate] = useState(todayStr());
  const [tasks, setTasks] = useState<CleanUpTask[]>([]);
  const [staff, setStaff] = useState<Staff[]>([]);
  const [loading, setLoading] = useState(true);

  const [notesTaskFor, setNotesTaskFor] = useState<CleanUpTask | null>(null);
  const [completingTaskId, setCompletingTaskId] = useState<string | null>(null);
  const [addTaskSession, setAddTaskSession] = useState<CleanUpSession | null>(null);
  const [editingTask, setEditingTask] = useState<CleanUpTask | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);

  const [draggedTaskId, setDraggedTaskId] = useState<string | null>(null);
  const [dragOverTaskId, setDragOverTaskId] = useState<string | null>(null);
  const [datePickerOpen, setDatePickerOpen] = useState(false);
  const datePickerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (datePickerRef.current && !datePickerRef.current.contains(e.target as Node)) {
        setDatePickerOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchCleanUpTasks(selectedDate);
      setTasks(data.items);
    } catch (err) {
      console.error("Failed to load clean-up tasks:", err);
    } finally {
      setLoading(false);
    }
  }, [selectedDate]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    fetchAllStaff()
      .then(setStaff)
      .catch((err) => console.error("Failed to load staff:", err));
  }, []);

  async function handleToggle(task: CleanUpTask) {
    if (task.completed) {
      // Optimistic — uncheck immediately, roll back on failure.
      setTasks((prev) =>
        prev.map((t) => (t.id === task.id ? { ...t, completed: false, completedAt: null, notes: null } : t))
      );
      try {
        await uncompleteCleanUpTask(task.id, selectedDate);
      } catch (err) {
        console.error("Failed to uncomplete task:", err);
        load();
      }
      return;
    }

    if (task.requiresNotes) {
      setNotesTaskFor(task);
      return;
    }

    setTasks((prev) =>
      prev.map((t) =>
        t.id === task.id ? { ...t, completed: true, completedAt: new Date().toISOString() } : t
      )
    );
    try {
      await completeCleanUpTask(task.id, selectedDate, {
        completedBy: task.assignedStaff || undefined,
      });
    } catch (err) {
      console.error("Failed to complete task:", err);
      load();
    }
  }

  async function handleConfirmNotes(data: { completedBy: string; notes: string }) {
    if (!notesTaskFor) return;
    setCompletingTaskId(notesTaskFor.id);
    try {
      await completeCleanUpTask(notesTaskFor.id, selectedDate, data);
      setNotesTaskFor(null);
      load();
    } catch (err) {
      window.alert(err instanceof Error ? err.message : "Failed to complete task.");
    } finally {
      setCompletingTaskId(null);
    }
  }

  function handleDragStart(taskId: string) {
    setDraggedTaskId(taskId);
  }

  function handleDragOverCard(e: React.DragEvent, targetTask: CleanUpTask) {
    e.preventDefault();
    if (targetTask.id !== draggedTaskId) setDragOverTaskId(targetTask.id);
  }

  /** Drops the dragged card just before `targetTask` (or at the end
   * of `targetSession` if targetTask is null — dropping on an empty
   * column's own drop zone) — reassigns sortOrder for every task in
   * that session sequentially, and moves `session` too if it changed,
   * which is what makes dragging between columns work as a move. */
  function handleDrop(targetSession: CleanUpSession, targetTask: CleanUpTask | null) {
    setDragOverTaskId(null);
    if (!draggedTaskId) return;
    const draggedTask = tasks.find((t) => t.id === draggedTaskId);
    if (!draggedTask) return;

    const sessionTasks = tasks
      .filter((t) => t.session === targetSession && t.id !== draggedTaskId)
      .sort((a, b) => a.sortOrder - b.sortOrder);
    const insertIndex = targetTask ? sessionTasks.findIndex((t) => t.id === targetTask.id) : sessionTasks.length;
    const safeIndex = insertIndex === -1 ? sessionTasks.length : insertIndex;
    const newOrder = [
      ...sessionTasks.slice(0, safeIndex),
      draggedTask,
      ...sessionTasks.slice(safeIndex),
    ];
    const updates = newOrder.map((t, i) => ({ id: t.id, session: targetSession, sortOrder: i }));

    setTasks((prev) =>
      prev.map((t) => {
        const update = updates.find((u) => u.id === t.id);
        return update ? { ...t, session: update.session, sortOrder: update.sortOrder } : t;
      })
    );
    setDraggedTaskId(null);

    reorderCleanUpTasks(updates).catch((err) => {
      console.error("Failed to reorder tasks:", err);
      load();
    });
  }

  return (
    <div className="flex min-h-screen bg-parang-bg">
      <Sidebar activePage="clean-up-log" onNavigate={onNavigateTab} />

      <main className="flex-1 min-w-0 px-10 py-8 animate-fade-in-up">
        <TopBar
          breadcrumb={
            <>
              Main <span className="mx-1">›</span> Operations
            </>
          }
        />
        <div className="flex items-center justify-between mb-6">
          <h1 className="text-3xl font-bold text-parang-text">Clean-up Log</h1>
          <div className="flex items-center gap-3 relative" ref={datePickerRef}>
            <button
              onClick={() => setDatePickerOpen((v) => !v)}
              className="flex items-center gap-2 px-4 py-2 rounded-md border border-parang-outline bg-white text-sm font-medium text-parang-text hover:bg-gray-50"
            >
              <Calendar className="w-4 h-4" />
              {formatDateLabel(selectedDate)}
            </button>
            <button
              onClick={() => setHistoryOpen(true)}
              className="flex items-center gap-2 px-4 py-2 rounded-md bg-accent-primary text-white text-sm font-medium hover:bg-accent-primaryDeep"
            >
              <History className="w-4 h-4" />
              History
            </button>

            {datePickerOpen && (
              <div className="absolute right-0 top-full mt-2 w-64 bg-white rounded-lg border border-parang-outline/40 shadow-xl z-20 p-4">
                <div className="flex items-center justify-between mb-3">
                  <button
                    type="button"
                    onClick={() => setSelectedDate((d) => shiftDate(d, -1))}
                    className="p-1.5 rounded-md border border-parang-outline hover:bg-gray-50"
                    aria-label="Previous day"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <span className="text-sm font-semibold text-parang-text">
                    {formatDateLabel(selectedDate)}
                  </span>
                  <button
                    type="button"
                    onClick={() => setSelectedDate((d) => shiftDate(d, 1))}
                    className="p-1.5 rounded-md border border-parang-outline hover:bg-gray-50"
                    aria-label="Next day"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
                <input
                  type="date"
                  value={selectedDate}
                  onChange={(e) => setSelectedDate(e.target.value)}
                  className="input w-full"
                />
                {selectedDate !== todayStr() && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedDate(todayStr());
                      setDatePickerOpen(false);
                    }}
                    className="w-full mt-2 text-xs font-medium text-parang-subtle hover:text-parang-text"
                  >
                    Jump to Today
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        {loading ? (
          <p className="text-sm text-parang-subtle">Loading tasks...</p>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {SESSION_ORDER.map((session) => {
              const sessionTasks = tasks
                .filter((t) => t.session === session)
                .sort((a, b) => a.sortOrder - b.sortOrder);
              const completedCount = sessionTasks.filter((t) => t.completed).length;
              const isComplete = sessionTasks.length > 0 && completedCount === sessionTasks.length;

              return (
                <div key={session}>
                  <div className="flex items-center justify-between mb-3">
                    <span className="flex items-center gap-2">
                      {SESSION_ICONS[session]}
                      <h2 className="text-lg font-bold text-parang-text">
                        {SESSION_LABELS[session]}
                      </h2>
                    </span>
                    {sessionTasks.length > 0 && (
                      <span
                        className={`text-[10px] font-bold tracking-wide px-2.5 py-1 rounded-full ${
                          isComplete
                            ? "bg-status-instockBg text-status-instock"
                            : "bg-indigo-100 text-indigo-600"
                        }`}
                      >
                        {isComplete ? "COMPLETE" : "IN PROGRESS"} ({completedCount}/
                        {sessionTasks.length})
                      </span>
                    )}
                  </div>

                  <div
                    className="space-y-1.5 min-h-[40px]"
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={() => handleDrop(session, null)}
                  >
                    {sessionTasks.map((task) => (
                      <CleanUpTaskCard
                        key={task.id}
                        task={task}
                        onToggle={handleToggle}
                        onEdit={setEditingTask}
                        draggable
                        onDragStart={() => handleDragStart(task.id)}
                        onDragOver={(e) => handleDragOverCard(e, task)}
                        onDrop={(e) => {
                          e.stopPropagation();
                          handleDrop(session, task);
                        }}
                        isDragTarget={dragOverTaskId === task.id}
                      />
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={() => setAddTaskSession(session)}
                    className="w-full mt-2.5 flex items-center justify-center gap-2 border border-dashed border-parang-outline rounded-lg py-3 text-sm font-medium text-parang-subtle hover:bg-white hover:text-parang-text"
                  >
                    <Plus className="w-4 h-4" />
                    Add Task
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </main>

      {notesTaskFor && (
        <CompleteTaskModal
          task={notesTaskFor}
          staff={staff}
          onClose={() => setNotesTaskFor(null)}
          onConfirm={handleConfirmNotes}
          submitting={completingTaskId === notesTaskFor.id}
        />
      )}

      {addTaskSession && (
        <NewCleanUpTaskModal
          defaultSession={addTaskSession}
          staff={staff}
          onClose={() => setAddTaskSession(null)}
          onSaved={load}
        />
      )}

      {editingTask && (
        <NewCleanUpTaskModal
          task={editingTask}
          staff={staff}
          onClose={() => setEditingTask(null)}
          onSaved={load}
        />
      )}

      {historyOpen && (
        <CleanUpHistoryModal
          onClose={() => setHistoryOpen(false)}
          onSelectDate={setSelectedDate}
        />
      )}
    </div>
  );
}
