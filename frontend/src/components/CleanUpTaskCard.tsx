import { Check } from "lucide-react";
import { AREA_COLORS, AREA_LABELS, CleanUpTask } from "../types/cleanUpLog";

function formatTime(iso: string | null): string {
  if (!iso) return "Pending";
  return new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
}

interface CleanUpTaskCardProps {
  task: CleanUpTask;
  onToggle: (task: CleanUpTask) => void;
  onEdit: (task: CleanUpTask) => void;
  draggable?: boolean;
  onDragStart?: (e: React.DragEvent) => void;
  onDragOver?: (e: React.DragEvent) => void;
  onDrop?: (e: React.DragEvent) => void;
  isDragTarget?: boolean;
}

/**
 * One task's card — the colored bar on the right edge is the task's
 * AREA (see AREA_COLORS), always the exact hex values specified
 * rather than a Tailwind token, since these are fixed area colors,
 * not design-system colors. Clicking the checkbox toggles completion
 * for whichever date this card's view is currently showing (see
 * task.date); clicking the rest of the card opens it for editing.
 */
export default function CleanUpTaskCard({
  task,
  onToggle,
  onEdit,
  draggable,
  onDragStart,
  onDragOver,
  onDrop,
  isDragTarget,
}: CleanUpTaskCardProps) {
  return (
    <div
      draggable={draggable}
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDrop={onDrop}
      className={`relative flex items-start gap-3 bg-white rounded-lg border overflow-hidden pr-8 pl-3 py-2.5 cursor-grab active:cursor-grabbing transition-shadow ${
        isDragTarget ? "border-accent-primary shadow-md" : "border-parang-outline/30 hover:shadow-sm"
      }`}
    >
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onToggle(task);
        }}
        className={`mt-0.5 shrink-0 w-5 h-5 rounded flex items-center justify-center border-2 transition-colors ${
          task.completed
            ? "bg-accent-primary border-accent-primary"
            : "bg-white border-parang-outline"
        }`}
        aria-label={task.completed ? "Mark incomplete" : "Mark complete"}
      >
        {task.completed && <Check className="w-3.5 h-3.5 text-white" strokeWidth={3} />}
      </button>

      <button type="button" onClick={() => onEdit(task)} className="flex-1 min-w-0 text-left">
        <p
          className={`text-sm font-semibold ${
            task.completed ? "text-parang-subtle line-through" : "text-parang-text"
          }`}
        >
          {task.name}
        </p>
        <p className="text-xs text-parang-subtle mt-0.5">
          {AREA_LABELS[task.area]}
          {" • "}
          {task.completed ? formatTime(task.completedAt) : "Pending"}
          {task.notes && <> • {task.notes}</>}
        </p>
      </button>

      <span
        className="absolute right-0 top-0 bottom-0 w-5"
        style={{ backgroundColor: AREA_COLORS[task.area] }}
      />
    </div>
  );
}
