// xlsx, jspdf and jspdf-autotable are ~1 MB together and only needed
// once someone clicks Export, so each function imports its own on
// demand instead of every page shipping them up front.

export interface ExportColumn {
  header: string;
  key: string;
}

function todayStamp() {
  return new Date().toISOString().slice(0, 10); // YYYY-MM-DD
}

/**
 * Builds a one-sheet .xlsx workbook from column definitions + row
 * objects and triggers a browser download. Column order in the file
 * always matches `columns`, regardless of what other keys a row
 * object happens to carry (extra keys are simply ignored).
 *
 * `summaryLines`, when given, is prepended above the table as plain
 * label/value rows (e.g. "Net Income: Rp X") with a blank separator
 * row before the real header — optional and backward-compatible, so
 * every existing caller that doesn't pass it is unaffected.
 */
export async function exportToExcel(
  baseFilename: string,
  sheetName: string,
  columns: ExportColumn[],
  rows: Record<string, unknown>[],
  summaryLines?: { label: string; value: string }[]
) {
  const XLSX = await import("xlsx");
  const headerRow = columns.map((c) => c.header);
  const dataRows = rows.map((row) => columns.map((c) => row[c.key] ?? ""));

  const aoa: unknown[][] = [];
  if (summaryLines && summaryLines.length > 0) {
    for (const line of summaryLines) aoa.push([line.label, line.value]);
    aoa.push([]);
  }
  aoa.push(headerRow, ...dataRows);

  const worksheet = XLSX.utils.aoa_to_sheet(aoa);
  // Rough auto-width so columns aren't all default-width — based on
  // the longest value (or header) in each column, capped so a single
  // long note doesn't blow out the whole sheet.
  worksheet["!cols"] = columns.map((col) => {
    const longest = Math.max(
      col.header.length,
      ...rows.map((r) => String(r[col.key] ?? "").length)
    );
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
 * title and the table (e.g. "Net Income: Rp X") — optional and
 * backward-compatible.
 */
export async function exportToPdf(
  baseFilename: string,
  title: string,
  columns: ExportColumn[],
  rows: Record<string, unknown>[],
  summaryLines?: { label: string; value: string }[]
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
  doc.text(`Generated ${new Date().toLocaleString("en-GB")}`, 14, 21);

  let startY = 26;
  if (summaryLines && summaryLines.length > 0) {
    doc.setFontSize(10);
    doc.setTextColor(30);
    summaryLines.forEach((line, i) => {
      doc.text(`${line.label}: ${line.value}`, 14, startY + i * 6);
    });
    startY += summaryLines.length * 6 + 6;
  }

  autoTable(doc, {
    startY,
    head: [columns.map((c) => c.header)],
    body: rows.map((row) => columns.map((c) => String(row[c.key] ?? ""))),
    styles: { fontSize: 8, cellPadding: 2 },
    headStyles: { fillColor: [21, 28, 39] }, // parang-text
    margin: { left: 10, right: 10 },
  });

  doc.save(`${baseFilename}-${todayStamp()}.pdf`);
}
