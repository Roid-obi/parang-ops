import { useEffect } from "react";

/**
 * Freezes the page behind an open modal.
 *
 * Every modal in this app is `fixed inset-0`, so it already stays put
 * visually — but the wheel still scrolls the page underneath it, which
 * reads as the modal drifting against a moving background. Locking
 * `overflow` on <body> for as long as the modal is mounted is the whole
 * fix; the cleanup restores whatever was there before, so nesting
 * (Select Stock Items opening over New Supplier) unwinds correctly.
 */
export default function useLockBodyScroll() {
  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);
}
