import type { Borders, Cell, Fill, Font, Worksheet } from "exceljs";
import { cellText, isNumberCell, OwnerReport, ReportCell, ReportTable, Tone } from "./report";

// Colours match the app's theme (tailwind.config.js), as ARGB.
const FONT = "Calibri";
const TEXT = "FF151C27";
const SUBTLE = "FF6B7280";
const HEADER_FILL = fill("FF151C27");
const STRIPE_FILL = fill("FFF5F7FB");
const TOTAL_FILL = fill("FFE7EEFE");
const TONES: Record<Tone, { font: string; fill: Fill }> = {
  success: { font: "FF15803D", fill: fill("FFDCFCE7") },
  warning: { font: "FF92400E", fill: fill("FFFEF3C7") },
  danger: { font: "FFB91C1C", fill: fill("FFFEE2E2") },
};
const LINE = { style: "thin", color: { argb: "FFC5C6CC" } } as const;
const GRID: Partial<Borders> = { top: LINE, left: LINE, bottom: LINE, right: LINE };

// Characters.
const MIN_WIDTH = 12;
const MAX_WIDTH = 60;
const CELL_PADDING = 4;
/** Points per line of text in a table row. */
const LINE_HEIGHT = 15;
const ROW_PADDING = 5;

function fill(argb: string): Fill {
  return { type: "pattern", pattern: "solid", fgColor: { argb } };
}

function font(style: Partial<Font> = {}): Partial<Font> {
  return { name: FONT, size: 11, color: { argb: TEXT }, ...style };
}

function numberFormat({ value, kind }: Extract<ReportCell, { value: number }>) {
  if (kind === "rupiah") return '"Rp" #,##0;-"Rp" #,##0';
  if (kind === "percent") return "0.0%";
  // "#,##0.###" alone would show a whole number as "5,".
  return Number.isInteger(value) ? "#,##0" : "#,##0.###";
}

/** One sheet per section, with real numbers that can be added up. */
export async function downloadExcel(report: OwnerReport) {
  // Large, so it is loaded only when it is needed.
  const { default: ExcelJS } = await import("exceljs");
  const workbook = new ExcelJS.Workbook();

  for (const { name, tables } of report.sheets) {
    const sheet = workbook.addWorksheet(name, {
      views: [{ showGridLines: false }],
      pageSetup: {
        paperSize: 9, // A4
        orientation: "landscape",
        fitToPage: true,
        fitToWidth: 1,
        fitToHeight: 0,
        margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.6, header: 0.3, footer: 0.3 },
      },
      headerFooter: { oddFooter: `&L${name}, ${report.period}&RHalaman &P dari &N` },
    });
    const widths = columnWidths(tables);
    widths.forEach((width, i) => (sheet.getColumn(i + 1).width = width));

    writeLine(sheet, report.title, font({ size: 16, bold: true }), 24);
    writeLine(sheet, `Periode: ${report.period}`, font({ bold: true }));
    writeLine(sheet, `Data dibaca: ${report.readAt}`, font({ size: 10, color: { argb: SUBTLE } }));
    for (const table of tables) {
      sheet.addRow([]);
      const headerRow = writeTable(sheet, table, widths);
      // With a single list, its header stays in view and can filter it.
      if (headerRow && tables.length === 1) {
        sheet.views = [{ showGridLines: false, state: "frozen", ySplit: headerRow }];
        sheet.pageSetup.printTitlesRow = `${headerRow}:${headerRow}`;
        const lastRow = headerRow + table.rows.length - (table.boldRows?.length ?? 0);
        sheet.autoFilter = {
          from: { row: headerRow, column: 1 },
          to: { row: lastRow, column: table.head.length },
        };
      }
    }
  }

  const buffer = await workbook.xlsx.writeBuffer();
  const url = URL.createObjectURL(
    new Blob([buffer], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    })
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = `${report.filename}.xlsx`;
  link.click();
  // Right away would cancel the download in some browsers.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** Words wrap whole, so each full line loses some room at its end. */
function lineCount(text: string, width: number) {
  return text.length <= width ? 1 : Math.ceil((text.length * 1.1) / width);
}

/** Titles and notes may run over the next columns, so only cells count. */
function columnWidths(tables: ReportTable[]) {
  const widths: number[] = [];
  for (const { head, rows } of tables) {
    if (rows.length === 0) continue;
    head.forEach((title, i) => {
      // The extra room in a header is for its filter button.
      const longest = Math.max(title.length + 4, ...rows.map((row) => cellText(row[i]).length));
      widths[i] = Math.min(Math.max(widths[i] ?? MIN_WIDTH, longest + CELL_PADDING), MAX_WIDTH);
    });
  }
  return widths;
}

function writeLine(sheet: Worksheet, text: string, style: Partial<Font>, height?: number) {
  const row = sheet.addRow([text]);
  row.getCell(1).font = style;
  row.getCell(1).alignment = { vertical: "middle" };
  if (height) row.height = height;
}

/** Returns the header's row number, or null when there is no table. */
function writeTable(sheet: Worksheet, table: ReportTable, widths: number[]) {
  writeLine(sheet, table.title, font({ size: 13, bold: true }), 20);
  for (const note of table.notes) {
    writeLine(sheet, note, font({ size: 10, italic: true, color: { argb: SUBTLE } }));
  }
  if (table.rows.length === 0) {
    writeLine(sheet, table.emptyText ?? "", font({ color: { argb: SUBTLE } }));
    return null;
  }

  const numeric = table.head.map((_, i) => table.rows.some((row) => isNumberCell(row[i])));
  const align = (cell: Cell, column: number) => {
    cell.border = GRID;
    cell.alignment = {
      vertical: "middle",
      horizontal: numeric[column] ? "right" : "left",
      indent: 1,
      wrapText: true,
    };
  };

  const header = sheet.addRow(table.head);
  header.height = 22;
  table.head.forEach((_, i) => {
    const cell = header.getCell(i + 1);
    // Centred, so a filter button doesn't cover the text.
    cell.alignment = { vertical: "middle", horizontal: "center" };
    cell.border = GRID;
    cell.font = font({ bold: true, color: { argb: "FFFFFFFF" } });
    cell.fill = HEADER_FILL;
  });

  table.rows.forEach((values, rowIndex) => {
    const bold = table.boldRows?.includes(rowIndex) ?? false;
    const row = sheet.addRow(
      values.map((value) => (isNumberCell(value) ? value.value : cellText(value)))
    );
    // Excel doesn't grow a row for wrapped text in a generated file.
    const lines = Math.max(
      ...values.map((value, i) => lineCount(cellText(value), widths[i] - CELL_PADDING))
    );
    row.height = lines * LINE_HEIGHT + ROW_PADDING;

    values.forEach((value, i) => {
      const cell = row.getCell(i + 1);
      align(cell, i);
      cell.font = font({ bold });
      if (bold) cell.fill = TOTAL_FILL;
      else if (rowIndex % 2 === 1) cell.fill = STRIPE_FILL;

      if (isNumberCell(value)) {
        cell.numFmt = numberFormat(value);
      } else if (typeof value !== "string") {
        cell.font = font({ bold: true, color: { argb: TONES[value.tone].font } });
        cell.fill = TONES[value.tone].fill;
      }
    });
  });
  return header.number;
}
