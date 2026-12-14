export type Column<T> = { header: string; value: (row: T) => string | number | null | undefined };

export async function exportToExcel<T>(fileName: string, columns: Column<T>[], rows: T[]) {
  const XLSX = await import("xlsx");
  const data = rows.map((r) => Object.fromEntries(columns.map((c) => [c.header, c.value(r) ?? ""])));
  const ws = XLSX.utils.json_to_sheet(data, { header: columns.map((c) => c.header) });
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Sheet1");
  XLSX.writeFile(wb, fileName.endsWith(".xlsx") ? fileName : `${fileName}.xlsx`);
}
