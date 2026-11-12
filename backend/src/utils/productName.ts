/**
 * The key a product is tracked by between Majoo and Parang Ops.
 *
 * Products are linked by NAME (the owner keeps names identical on both
 * sides), so the comparison has to ignore what a person typing a name
 * won't notice: case, leading/trailing spaces, doubled spaces, and
 * look-alike Unicode forms. "AIR MINERAL", "Air Mineral" and
 * " air  mineral " all resolve to the same key.
 */
export function productNameKey(name: string | null | undefined): string {
  return String(name ?? "")
    .normalize("NFKC")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();
}
