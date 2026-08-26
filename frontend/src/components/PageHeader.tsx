/**
 * Pins a page's whole header block to the top of the viewport while
 * only the content beneath it scrolls — breadcrumb, title, search,
 * filter, action buttons and any tab bar all travel together.
 *
 * `-mx-10 px-10 -mt-8 pt-8` cancels the padding of the <main> this
 * sits in and re-applies it here. A sticky element only spans its
 * parent's CONTENT box, so without that it would leave transparent
 * gutters left, right and above, and scrolling rows would show through
 * them. Cancelling and re-applying keeps the header's own alignment
 * identical while letting its background cover the full width.
 *
 * Requires no ancestor to have a `transform` or `overflow: hidden`:
 * the animation utilities use `animation-fill-mode: backwards` for
 * exactly that reason — see index.css.
 */
export default function PageHeader({ children }: { children: React.ReactNode }) {
  return (
    <div className="sticky top-0 z-30 -mx-10 px-10 -mt-8 pt-8 mb-6 bg-white border-b border-parang-divider">
      {children}
    </div>
  );
}
