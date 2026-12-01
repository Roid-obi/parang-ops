import { useState } from "react";

/** Shown for every staff member who hasn't uploaded a profile photo
 * (or removed it), and whenever an uploaded photo fails to load. */
export const DEFAULT_AVATAR_URL = "/default-avatar.jpg";

/** Round staff photo. Size/margins come from `className`. */
export default function StaffAvatar({
  photoUrl,
  alt,
  className = "w-16 h-16",
}: {
  photoUrl: string;
  alt: string;
  className?: string;
}) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const src = photoUrl && photoUrl !== failedUrl ? photoUrl : DEFAULT_AVATAR_URL;

  return (
    <div className={`rounded-full overflow-hidden bg-black shrink-0 ${className}`}>
      <img
        src={src}
        alt={alt}
        className="w-full h-full object-cover"
        onError={() => {
          if (src !== DEFAULT_AVATAR_URL) setFailedUrl(src);
        }}
      />
    </div>
  );
}
