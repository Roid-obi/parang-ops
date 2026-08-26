/**
 * Self-check for pageWindow — no test framework, no config. Run it with
 * the Node already required to build this project:
 *
 *   node --experimental-strip-types src/utils/pageWindow.check.ts
 *
 * Silence means every assertion held; it throws on the first failure.
 */
import assert from "node:assert/strict";
import { pageWindow } from "./pageWindow.ts";

// Under the 7-slot budget: every page is listed, no gaps.
assert.deepEqual(pageWindow(1, 1), [1]);
assert.deepEqual(pageWindow(3, 7), [1, 2, 3, 4, 5, 6, 7]);

// The Low Stock Watchlist's own shape — 96 items at 10 per page.
assert.deepEqual(pageWindow(1, 10), [1, 2, null, 10]);
assert.deepEqual(pageWindow(5, 10), [1, null, 4, 5, 6, null, 10]);
assert.deepEqual(pageWindow(10, 10), [1, null, 9, 10]);

// Adjacent to an edge: no gap where there is nothing to elide.
assert.deepEqual(pageWindow(2, 10), [1, 2, 3, null, 10]);
assert.deepEqual(pageWindow(3, 10), [1, 2, 3, 4, null, 10]);
assert.deepEqual(pageWindow(9, 10), [1, null, 8, 9, 10]);

// Never wider than seven slots, never duplicated, always ascending.
for (let total = 1; total <= 40; total++) {
  for (let page = 1; page <= total; page++) {
    const slots = pageWindow(page, total);
    const numbers = slots.filter((s): s is number => s !== null);
    assert.ok(slots.length <= 7, `too wide at page ${page} of ${total}: ${slots.length}`);
    assert.equal(new Set(numbers).size, numbers.length, `duplicate page at ${page}/${total}`);
    assert.deepEqual(numbers, [...numbers].sort((a, b) => a - b), `unsorted at ${page}/${total}`);
    assert.ok(numbers.includes(page), `current page missing at ${page}/${total}`);
    assert.ok(numbers.includes(1) && numbers.includes(total), `edges missing at ${page}/${total}`);
    // A gap must stand for at least one page actually being skipped.
    slots.forEach((slot, i) => {
      if (slot !== null) return;
      const before = slots[i - 1] as number;
      const after = slots[i + 1] as number;
      assert.ok(after - before > 1, `empty gap between ${before} and ${after}`);
    });
  }
}

console.log("pageWindow: all assertions passed");
