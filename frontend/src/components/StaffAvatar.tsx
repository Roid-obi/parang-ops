import { UserRound } from "lucide-react";

/** Round staff photo with a placeholder icon for staff who removed
 * their photo (empty photoUrl). Size/margins come from `className`. */
export default function StaffAvatar({
  photoUrl,
  alt,
  className = "w-16 h-16",
}: {
  photoUrl: string;
  alt: string;
  className?: string;
}) {
  return (
    <div
      className={`rounded-full overflow-hidden bg-gray-100 shrink-0 flex items-center justify-center ${className}`}
    >
      {photoUrl ? (
        <img src={photoUrl} alt={alt} className="w-full h-full object-cover" />
      ) : (
        <UserRound className="w-1/2 h-1/2 text-parang-outline" aria-label={alt} />
      )}
    </div>
  );
}
