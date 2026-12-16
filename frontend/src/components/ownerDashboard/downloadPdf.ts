import { cellText, isNumberCell, OwnerReport, Tone } from "./report";

/** jsPDF's built-in fonts only know Latin-1; the rest prints as garbage. */
function pdfText(text: string) {
  return text
    .replace(/[‐-―−]/g, "-")
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[  ]/g, " ")
    .replace(/[^\n\x20-\x7e¡-ÿ]/g, "");
}

// Millimetres.
const MARGIN = 14;
const PAGE_TOP = 18;
/** A section without room for its title and a few rows starts a new page. */
const MIN_SECTION_HEIGHT = 45;
const SUMMARY_TABLE_WIDTH = 130;

const TEXT_COLOR = 30;
const NOTE_COLOR = 110;
const TONE_COLORS: Record<Tone, [number, number, number]> = {
  success: [21, 128, 61],
  warning: [146, 64, 14],
  danger: [185, 28, 28],
};

/** The same sections one after another, for printing or sending. */
export async function downloadPdf(report: OwnerReport) {
  // Large, so both are loaded only when they are needed.
  const [{ default: jsPDF }, { default: autoTable }] = await Promise.all([
    import("jspdf"),
    import("jspdf-autotable"),
  ]);
  const doc = new jsPDF({ orientation: "landscape" });
  const width = doc.internal.pageSize.getWidth();
  const height = doc.internal.pageSize.getHeight();
  let y = PAGE_TOP;

  function write(text: string, size: number, color: number, bold = false) {
    doc.setFont("helvetica", bold ? "bold" : "normal");
    doc.setFontSize(size);
    doc.setTextColor(color);
    const lines: string[] = doc.splitTextToSize(pdfText(text), width - MARGIN * 2);
    doc.text(lines, MARGIN, y);
    y += lines.length * size * 0.45;
  }

  write(report.title, 16, TEXT_COLOR, true);
  write(`Periode: ${report.period}`, 11, TEXT_COLOR);
  write(`Data dibaca: ${report.readAt}`, 9, NOTE_COLOR);

  for (const table of report.sheets.flatMap((sheet) => sheet.tables)) {
    y += 7;
    if (y > height - MIN_SECTION_HEIGHT) {
      doc.addPage();
      y = PAGE_TOP;
    }
    write(table.title, 12, TEXT_COLOR, true);
    for (const note of table.notes) write(note, 9, NOTE_COLOR);
    if (table.rows.length === 0) {
      write(table.emptyText ?? "", 10, TEXT_COLOR);
      continue;
    }

    const numericColumns = table.head.map((_, i) =>
      table.rows.some((row) => isNumberCell(row[i]))
    );
    autoTable(doc, {
      startY: y - 1,
      head: [table.head],
      body: table.rows.map((row) => row.map((cell) => pdfText(cellText(cell)))),
      styles: { fontSize: 8, cellPadding: 1.8, textColor: TEXT_COLOR },
      headStyles: { fillColor: [21, 28, 39], textColor: 255 }, // parang-text
      margin: { left: MARGIN, right: MARGIN, top: MARGIN, bottom: 16 },
      // Two columns stretched over the whole page are hard to read across.
      tableWidth: table.head.length === 2 ? SUMMARY_TABLE_WIDTH : "auto",
      rowPageBreak: "avoid",
      didParseCell: ({ cell, column, row, section }) => {
        if (numericColumns[column.index]) cell.styles.halign = "right";
        if (section !== "body") return;
        if (table.boldRows?.includes(row.index)) cell.styles.fontStyle = "bold";
        const value = table.rows[row.index][column.index];
        if (typeof value !== "string" && !isNumberCell(value)) {
          cell.styles.fontStyle = "bold";
          cell.styles.textColor = TONE_COLORS[value.tone];
        }
      },
    });
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 3;
  }

  const pageCount = doc.getNumberOfPages();
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(NOTE_COLOR);
  for (let page = 1; page <= pageCount; page++) {
    doc.setPage(page);
    doc.text(`Dashboard Owner, ${report.period}`, MARGIN, height - 8);
    doc.text(`Halaman ${page} dari ${pageCount}`, width - MARGIN, height - 8, { align: "right" });
  }

  doc.save(`${report.filename}.pdf`);
}
