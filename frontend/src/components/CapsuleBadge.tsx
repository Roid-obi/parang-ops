type BadgeTone = "success" | "warning" | "danger" | "neutral" | "primary";

interface CapsuleBadgeProps {
  text: string;
  tone: BadgeTone;
  icon?: React.ReactNode;
}

const TONE_CLASSES: Record<BadgeTone, string> = {
  success: "bg-emerald-50 text-emerald-700",
  warning: "bg-amber-50 text-amber-700",
  danger: "bg-red-50 text-red-700",
  neutral: "bg-gray-100 text-parang-subtle",
  primary: "bg-blue-50 text-blue-700",
};

/** iOS capsule label — status badges shared across the Dashboard
 * (and meant to extend to every other page's own status badges). */
export default function CapsuleBadge({ text, tone, icon }: CapsuleBadgeProps) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 text-xs font-bold tracking-wide px-3 py-1.5 rounded-full whitespace-nowrap ${TONE_CLASSES[tone]}`}
    >
      {icon}
      {text}
    </span>
  );
}
