// A fixed rotation of pastel bg/text pairs, picked deterministically
// from the category name's own characters — so "Coffee Beans" always
// renders the same color everywhere it appears (Select Stock Items,
// Linked Inventory Items, Supplier Details), rather than a random one
// per render. Reference screenshots show category pills in a handful
// of different pastel tones; this reproduces that variety without
// hand-mapping every possible category name to a specific color.
const PALETTE = [
  { bg: "bg-emerald-100", text: "text-emerald-700" },
  { bg: "bg-amber-100", text: "text-amber-700" },
  { bg: "bg-blue-100", text: "text-blue-700" },
  { bg: "bg-rose-100", text: "text-rose-700" },
  { bg: "bg-purple-100", text: "text-purple-700" },
  { bg: "bg-cyan-100", text: "text-cyan-700" },
  { bg: "bg-orange-100", text: "text-orange-700" },
  { bg: "bg-lime-100", text: "text-lime-700" },
];

export function categoryPillClasses(categoryName: string | null | undefined): string {
  if (!categoryName) return "bg-gray-100 text-parang-subtle";
  let hash = 0;
  for (let i = 0; i < categoryName.length; i++) {
    hash = (hash * 31 + categoryName.charCodeAt(i)) | 0;
  }
  const { bg, text } = PALETTE[Math.abs(hash) % PALETTE.length];
  return `${bg} ${text}`;
}
