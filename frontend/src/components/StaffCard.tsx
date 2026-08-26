import {
  EMPLOYMENT_TYPE_LABELS,
  POSITION_LABELS,
  Staff,
  summarizeSchedule,
} from "../types/staff";

interface StaffCardProps {
  staff: Staff;
  onView: (staff: Staff) => void;
}

/** First two words of the full name, per the spec's truncation rule. */
function truncatedFullName(fullName: string): string {
  return fullName.split(" ").slice(0, 2).join(" ");
}

export default function StaffCard({ staff, onView }: StaffCardProps) {
  return (
    <div
      onClick={() => onView(staff)}
      className="bg-white rounded-lg border border-parang-outline/30 shadow-sm p-5 flex flex-col items-center text-center cursor-pointer hover:shadow-md transition-shadow"
    >
      <span
        className={`text-[10px] font-bold tracking-wide px-2.5 py-1 rounded-full mb-3 ${
          staff.employmentType === "FULL_TIME"
            ? "bg-status-instockBg text-status-instock"
            : "bg-amber-100 text-amber-800"
        }`}
      >
        {EMPLOYMENT_TYPE_LABELS[staff.employmentType].toUpperCase()}
      </span>

      <div className="w-16 h-16 rounded-full overflow-hidden bg-gray-100 mb-3 shrink-0">
        <img
          src={staff.photoUrl}
          alt={staff.nickname}
          className="w-full h-full object-cover"
        />
      </div>

      <h3 className="font-bold text-parang-text">{staff.nickname}</h3>
      <p className="text-sm text-parang-subtle mb-2">{truncatedFullName(staff.fullName)}</p>

      <p className="text-sm font-medium text-parang-text mb-1">
        {POSITION_LABELS[staff.position]}
      </p>
      <p className="text-xs text-parang-subtle">
        Schedule: {summarizeSchedule(staff.schedules)}
      </p>
    </div>
  );
}
