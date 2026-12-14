import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  CategoryWisePriceListReport,
  formatPriceListCsv,
} from './priceList';

function formatPdfMoney(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return '-';
  return `Rs. ${value.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function triggerCsvDownload(csvContent: string, filename: string): void {
  const blob = new Blob([`\uFEFF${csvContent}`], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function downloadPriceListCsv(
  report: CategoryWisePriceListReport,
  companyName: string,
  companyAddress: string,
  todayIso: string
): string {
  const csv = formatPriceListCsv(report, companyName, companyAddress, todayIso);
  const filename = `sangam-product-price-list-${todayIso}.csv`;
  triggerCsvDownload(csv, filename);
  return filename;
}

export function downloadPriceListPdf(
  report: CategoryWisePriceListReport,
  companyName: string,
  companyAddress: string,
  todayIso: string,
  filterSummary: string
): string {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const marginX = 12;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(15, 23, 42);
  doc.text(companyName.toUpperCase(), marginX, 14);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  doc.text(companyAddress, marginX, 19);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(15, 23, 42);
  doc.text('Product Price List (Category-Wise)', pageWidth - marginX, 14, {
    align: 'right',
  });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(100, 116, 139);
  doc.text(
    `${filterSummary}  |  Generated: ${todayIso}`,
    pageWidth - marginX,
    19,
    { align: 'right' }
  );

  doc.setDrawColor(226, 232, 240);
  doc.line(marginX, 22, pageWidth - marginX, 22);

  // Summary strip
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(51, 65, 85);
  doc.text(
    `Total Products: ${report.filteredCount} (${report.activeCount} Active, ${report.discontinuedCount} Discontinued)   |   Categories: ${report.populatedCategoryCount}`,
    marginX,
    27.5
  );

  let cursorY = 32;

  if (report.groups.length === 0) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(10);
    doc.setTextColor(100, 116, 139);
    doc.text('No products available for the selected filter.', marginX, cursorY + 6);
  } else {
    for (const group of report.groups) {
      // Ensure category header stays attached to its table
      const pageHeight = doc.internal.pageSize.getHeight();
      if (cursorY > pageHeight - 36) {
        doc.addPage();
        cursorY = 16;
      }

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.setTextColor(15, 23, 42);
      doc.text(
        `${group.category}  (${group.totalCount} ${group.totalCount === 1 ? 'product' : 'products'})`,
        marginX,
        cursorY
      );
      cursorY += 2.5;

      autoTable(doc, {
        startY: cursorY,
        margin: { left: marginX, right: marginX },
        theme: 'grid',
        headStyles: {
          fillColor: [15, 23, 42],
          textColor: [255, 255, 255],
          fontStyle: 'bold',
          fontSize: 8,
          cellPadding: 2.2,
        },
        bodyStyles: {
          fontSize: 8,
          textColor: [30, 41, 59],
          cellPadding: 2,
          valign: 'middle',
        },
        alternateRowStyles: {
          fillColor: [248, 250, 252],
        },
        columnStyles: {
          0: { cellWidth: 24 },
          1: { cellWidth: 52 },
          2: { cellWidth: 24 },
          3: { cellWidth: 24, halign: 'right' },
          4: { cellWidth: 26, halign: 'right' },
          5: { cellWidth: 16, halign: 'right' },
          6: { cellWidth: 30, halign: 'right', fontStyle: 'bold' },
          7: { cellWidth: 22 },
          8: { cellWidth: 'auto' },
        },
        head: [
          [
            'Code',
            'Product Name',
            'Pack Size',
            'MRP',
            'Trade Price',
            'GST %',
            'Trade w/ Tax',
            'Status',
            'Details / Notes',
          ],
        ],
        body: group.rows.map((row) => [
          row.code,
          row.name,
          row.packSize,
          formatPdfMoney(row.mrp),
          formatPdfMoney(row.tradePrice),
          row.tradePrice > 0 || row.gstPercent > 0 ? `${row.gstPercent}%` : '-',
          formatPdfMoney(row.tradePriceWithTax),
          row.status,
          row.notes || '-',
        ]),
      });

      const finalY =
        (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable
          ?.finalY ?? cursorY + 12;
      cursorY = finalY + 7;
    }
  }

  // Page footer with page numbers
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i += 1) {
    doc.setPage(i);
    const pageHeight = doc.internal.pageSize.getHeight();
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(148, 163, 184);
    doc.text(
      `${companyName} — Official View-Only Product Price List`,
      marginX,
      pageHeight - 6
    );
    doc.text(
      `Page ${i} of ${totalPages}`,
      pageWidth - marginX,
      pageHeight - 6,
      { align: 'right' }
    );
  }

  const filename = `sangam-product-price-list-${todayIso}.pdf`;
  doc.save(filename);
  return filename;
}
