import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";

interface PasswordInputProps {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete: "current-password" | "new-password";
  autoFocus?: boolean;
  disabled?: boolean;
  invalid?: boolean;
  hint?: string;
}

/** Password field with a large show/hide button (48 px touch target),
 * so a mistyped password on a tablet can be checked before submitting. */
export default function PasswordInput({
  id,
  label,
  value,
  onChange,
  autoComplete,
  autoFocus,
  disabled,
  invalid,
  hint,
}: PasswordInputProps) {
  const [visible, setVisible] = useState(false);
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-semibold text-[#1D1202]">
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          type={visible ? "text" : "password"}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          autoComplete={autoComplete}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          autoFocus={autoFocus}
          disabled={disabled}
          aria-invalid={invalid}
          className={`h-12 w-full rounded-lg border-2 bg-white pl-4 pr-14 text-base text-[#1D1202] outline-none transition focus:ring-4 focus:ring-[#1D1202]/10 disabled:opacity-60 ${
            invalid ? "border-red-600" : "border-[#1D1202]/70 focus:border-[#1D1202]"
          }`}
        />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          className="absolute inset-y-0 right-0 flex w-12 items-center justify-center text-[#1D1202]/70 hover:text-[#1D1202]"
          aria-label={visible ? "Sembunyikan password" : "Tampilkan password"}
        >
          {visible ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
        </button>
      </div>
      {hint && <p className="mt-1.5 text-sm text-[#1D1202]/70">{hint}</p>}
    </div>
  );
}
