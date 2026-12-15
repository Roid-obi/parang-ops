import { ArrowLeft } from "lucide-react";
import { BREAKPOINTS, useMediaQuery } from "../../hooks/useMediaQuery";

/** Every size here is in design pixels measured off the 1920×1080
 * reference comp used by the old PIN screen; `--u` is one of those
 * pixels, scaled so the composition fits the viewport. */
export const u = (n: number) => `calc(var(--u) * ${n})`;

const CARD_LEFT = "59.06%";
export const INK = "#1D1202";

/**
 * The split cover from the login design: full-bleed artwork with the
 * brand headline on the left, a rounded white card on the right holding
 * the form. On phones the card fills the screen. Shared by the login
 * screen and the forced "change your temporary password" screen.
 */
export default function AuthLayout({
  children,
  onBack,
  backLabel = "Kembali",
}: {
  children: React.ReactNode;
  /** Shows a left arrow in the card's top-left corner. */
  onBack?: () => void;
  /** What the arrow does, for screen readers and the hover tooltip. */
  backLabel?: string;
}) {
  const compact = !useMediaQuery(BREAKPOINTS.md);

  return (
    <div
      className="fixed inset-0 z-[100] overflow-hidden bg-white animate-fade-in"
      style={{
        ["--u" as string]: compact
          ? "min(100vw / 720, 100dvh / 1080)"
          : "min(100vw / 1920, 100vh / 1080)",
        fontFamily: '"Plus Jakarta Sans", system-ui, sans-serif',
      }}
    >
      {!compact && (
        <>
          <img
            src="/login-background.jpg"
            alt=""
            aria-hidden="true"
            className="absolute inset-0 h-full w-full select-none object-cover object-left"
          />
          <img
            src="/parang-logo.png"
            alt="Parang"
            className="absolute select-none"
            style={{ top: u(65), left: u(65), width: u(95) }}
          />
          <div className="absolute text-white" style={{ left: u(65), bottom: u(61.5), maxWidth: u(760) }}>
            <h2
              className="font-extrabold italic"
              style={{ fontSize: u(86), lineHeight: u(95), letterSpacing: "-0.015em" }}
            >
              Manage Smarter.
              <br />
              Work Faster.
            </h2>
            <p
              className="font-semibold italic"
              style={{ fontSize: u(32), lineHeight: u(41), marginTop: u(22), maxWidth: u(760) }}
            >
              Stay organized, stay efficient, and keep every operation under control.
            </p>
          </div>
        </>
      )}

      <div
        className="absolute inset-y-0 right-0 overflow-y-auto bg-white"
        style={{
          left: compact ? 0 : CARD_LEFT,
          borderTopLeftRadius: compact ? 0 : u(50),
          borderBottomLeftRadius: compact ? 0 : u(50),
          boxShadow: compact ? "none" : "0 0 80px rgba(29, 18, 2, 0.14)",
        }}
      >
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            aria-label={backLabel}
            title={backLabel}
            className="absolute left-3 top-8 flex h-14 w-14 items-center justify-center rounded-full hover:bg-[#1D1202]/5"
            style={{ color: INK }}
          >
            <ArrowLeft className="h-9 w-9" />
          </button>
        )}
        <div
          className={`flex min-h-full flex-col items-center justify-center px-6 ${onBack ? "py-24" : "py-10"}`}
          style={{ color: INK }}
        >
          <div className="w-full max-w-sm">{children}</div>
        </div>
      </div>
    </div>
  );
}
