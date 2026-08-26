/**
 * Page numbers a pager should render, with `null` standing in for an
 * ellipsis gap. Always keeps the first and last page reachable plus a
 * one-page window either side of the current page, so the control never
 * grows past seven slots however many pages there are.
 *
 * Lives apart from the Pagination component so it can be exercised
 * on its own — see pageWindow.check.ts.
 */
export function pageWindow(page: number, totalPages: number): (number | null)[] {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }
  const wanted = new Set([1, totalPages, page, page - 1, page + 1]);
  const pages = [...wanted].filter((p) => p >= 1 && p <= totalPages).sort((a, b) => a - b);

  const withGaps: (number | null)[] = [];
  pages.forEach((p, i) => {
    if (i > 0 && p - pages[i - 1] > 1) withGaps.push(null);
    withGaps.push(p);
  });
  return withGaps;
}
