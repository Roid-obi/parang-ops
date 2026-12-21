// xlsx, jspdf and jspdf-autotable are ~1 MB together and only needed
// once someone clicks Export, so each function imports its own on
// demand instead of every page shipping them up front.

/** How a number is shown. In Excel the cell stays a real number (or date),
 * so it can be added up, sorted and filtered. "percent" takes a share:
 * 0.25 is 25%. "date" takes anything `new Date` can read. */
type ExportKind = "rupiah" | "number" | "percent" | "date";

export interface ExportColumn {
  header: string;
  key: string;
  kind?: ExportKind;
  /** Adds this column up in a total row. Only for one and the same unit. */
  total?: boolean;
}

/** A number is an amount in Rupiah. */
export interface SummaryLine {
  label: string;
  value: string | number;
}

const EXCEL_FORMATS: Record<ExportKind, string> = {
  rupiah: "#,##0",
  number: "#,##0.##",
  percent: "0.0%",
  date: "dd/mm/yyyy",
};
const JAKARTA_DAY = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" });
const DAY_MS = 24 * 60 * 60 * 1000;
/** Excel counts days from here. */
const EXCEL_EPOCH = Date.UTC(1899, 11, 30);

function todayStamp() {
  return JAKARTA_DAY.format(new Date()); // YYYY-MM-DD
}

function excelDay(value: unknown) {
  return (Date.parse(JAKARTA_DAY.format(new Date(value as string))) - EXCEL_EPOCH) / DAY_MS;
}

function excelFormat(kind: ExportKind, value: number) {
  // "#,##0.##" alone would show a whole number as "5,".
  return kind === "number" && Number.isInteger(value) ? "#,##0" : EXCEL_FORMATS[kind];
}

function formatRupiah(value: number) {
  return `${value < 0 ? "-" : ""}Rp ${Math.abs(Math.round(value)).toLocaleString("id-ID")}`;
}

function cellText(value: unknown, kind?: ExportKind): string {
  if (value === null || value === undefined || value === "") return "";
  if (kind === "date") {
    return new Date(value as string).toLocaleDateString("en-GB", { timeZone: "Asia/Jakarta" });
  }
  if (typeof value !== "number") return String(value);
  if (kind === "rupiah") return formatRupiah(value);
  if (kind === "percent") {
    return `${(value * 100).toLocaleString("id-ID", { maximumFractionDigits: 1 })}%`;
  }
  return value.toLocaleString("id-ID", { maximumFractionDigits: 2 });
}

/** The total row, or null when no column asks for one. */
function totalRow(columns: ExportColumn[], rows: Record<string, unknown>[]) {
  if (rows.length === 0 || !columns.some((c) => c.total)) return null;
  const total: Record<string, unknown> = { [columns[0].key]: "Total" };
  for (const { key } of columns.filter((c) => c.total)) {
    total[key] = rows.reduce((sum, r) => sum + (typeof r[key] === "number" ? (r[key] as number) : 0), 0);
  }
  return total;
}

/**
 * Builds a one-sheet .xlsx workbook from column definitions + row
 * objects and triggers a browser download. Column order in the file
 * always matches `columns`, regardless of what other keys a row
 * object happens to carry (extra keys are simply ignored).
 *
 * `summaryLines`, when given, is prepended above the table as plain
 * label/value rows with a blank separator row before the real header.
 */
export async function exportToExcel(
  baseFilename: string,
  sheetName: string,
  columns: ExportColumn[],
  rows: Record<string, unknown>[],
  summaryLines: SummaryLine[] = []
) {
  const XLSX = await import("xlsx");
  const total = totalRow(columns, rows);
  const body = total ? [...rows, total] : rows;

  const toCell = (value: unknown, kind?: ExportKind) => {
    if (value === null || value === undefined) return "";
    if (kind === "date" && value !== "") {
      return { t: "n", v: excelDay(value), z: EXCEL_FORMATS.date };
    }
    if (typeof value !== "number" || !kind) return value;
    return { t: "n", v: value, z: excelFormat(kind, value) };
  };

  const aoa: unknown[][] = summaryLines.map((line) => [line.label, toCell(line.value, "rupiah")]);
  if (aoa.length > 0) aoa.push([]);
  const headerRow = aoa.length;
  aoa.push(columns.map((c) => c.header));
  for (const row of body) aoa.push(columns.map((c) => toCell(row[c.key], c.kind)));

  const worksheet = XLSX.utils.aoa_to_sheet(aoa);
  if (rows.length > 0) {
    worksheet["!autofilter"] = {
      ref: XLSX.utils.encode_range({
        s: { r: headerRow, c: 0 },
        e: { r: headerRow + rows.length, c: columns.length - 1 },
      }),
    };
  }
  // Rough auto-width so columns aren't all default-width — based on
  // the longest value (or header) in each column, capped so a single
  // long note doesn't blow out the whole sheet.
  worksheet["!cols"] = columns.map((col, i) => {
    const longest = [
      col.header,
      ...body.map((r) => cellText(r[col.key], col.kind)),
      ...(i < 2 ? summaryLines.map((l) => (i === 0 ? l.label : cellText(l.value, "rupiah"))) : []),
    ].reduce((max, text) => Math.max(max, text.length), 0);
    return { wch: Math.min(Math.max(longest + 2, 10), 40) };
  });

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, sheetName.slice(0, 31)); // Excel sheet-name limit
  XLSX.writeFile(workbook, `${baseFilename}-${todayStamp()}.xlsx`);
}

/**
 * Builds a landscape, single-table PDF from the same column
 * definitions + rows and triggers a browser download. Meant as a
 * fixed, printable snapshot — see exportToExcel for the editable
 * spreadsheet version of the same data.
 *
 * `summaryLines`, when given, is printed as a small block between the
 * title and the table.
 */
export async function exportToPdf(
  baseFilename: string,
  title: string,
  columns: ExportColumn[],
  rows: Record<string, unknown>[],
  summaryLines: SummaryLine[] = []
) {
  const [{ default: jsPDF }, { default: autoTable }] = await Promise.all([
    import("jspdf"),
    import("jspdf-autotable"),
  ]);
  const doc = new jsPDF({ orientation: "landscape" });

  doc.setFontSize(14);
  doc.text(title, 14, 15);
  doc.setFontSize(9);
  doc.setTextColor(120);
  doc.text(`Dibuat ${new Date().toLocaleString("en-GB", { timeZone: "Asia/Jakarta" })} WIB`, 14, 21);

  let startY = 28;
  if (summaryLines.length > 0) {
    doc.setFontSize(10);
    doc.setTextColor(30);
    summaryLines.forEach((line, i) => {
      doc.text(`${line.label}: ${cellText(line.value, "rupiah")}`, 14, startY + i * 6);
    });
    startY += summaryLines.length * 6 + 2;
  }

  const toRow = (row: Record<string, unknown>) => columns.map((c) => cellText(row[c.key], c.kind));
  const total = totalRow(columns, rows);
  const isNumeric = (c: ExportColumn) => c.kind !== undefined && c.kind !== "date";

  autoTable(doc, {
    startY,
    head: [
      columns.map((c) => ({
        content: c.header,
        styles: { halign: isNumeric(c) ? ("right" as const) : ("left" as const) },
      })),
    ],
    body: rows.map(toRow),
    foot: total ? [toRow(total)] : undefined,
    showFoot: "lastPage",
    styles: { fontSize: 8, cellPadding: 2 },
    headStyles: { fillColor: [21, 28, 39] }, // parang-text
    footStyles: { fillColor: [231, 238, 254], textColor: [21, 28, 39] },
    columnStyles: Object.fromEntries(
      columns.flatMap((c, i) => (isNumeric(c) ? [[i, { halign: "right" as const }]] : []))
    ),
    didParseCell: ({ section, column, cell }) => {
      if (section === "foot" && isNumeric(columns[column.index])) cell.styles.halign = "right";
    },
    margin: { left: 10, right: 10, bottom: 16 },
  });

  const pages = doc.getNumberOfPages();
  for (let page = 1; page <= pages; page++) {
    doc.setPage(page);
    doc.setFontSize(8);
    doc.setTextColor(120);
    const { width, height } = doc.internal.pageSize;
    doc.text(`Halaman ${page} dari ${pages}`, width - 10, height - 8, { align: "right" });
  }

  doc.save(`${baseFilename}-${todayStamp()}.pdf`);
}
