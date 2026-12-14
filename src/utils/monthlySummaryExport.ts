import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  MonthlySummaryReport,
  buildReportFilename,
  formatMonthlySummaryCsv,
  formatPdfCurrency,
} from './monthlySummary';
import { formatTime12h } from './visitLogic';

export function downloadMonthlySummaryCsv(
  report: MonthlySummaryReport,
  companyName: string,
  companyAddress: string
): string {
  const csv = formatMonthlySummaryCsv(report, companyName, companyAddress);
  const filename = buildReportFilename(report, 'csv');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
  return filename;
}

export const downloadReportCsv = downloadMonthlySummaryCsv;

interface JsPdfWithAutoTable extends jsPDF {
  lastAutoTable?: { finalY: number };
}

export function downloadMonthlySummaryPdf(
  report: MonthlySummaryReport,
  companyName: string,
  companyAddress: string,
  generatedDateIso: string
): string {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  }) as JsPdfWithAutoTable;

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 14;
  const contentWidth = pageWidth - marginX * 2;
  let cursorY = 16;

  // Brand Header
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(15, 23, 42); // slate-900
  doc.text(companyName, marginX, cursorY);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(100, 116, 139); // slate-500
  doc.text(companyAddress, marginX, cursorY + 5);

  // Right-aligned Report Title
  const isDaily = report.periodType === 'daily';
  const reportTitle = isDaily
    ? `Daily Report — ${report.periodLabel}`
    : `Monthly Summary — ${report.monthLabel}`;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text(reportTitle, pageWidth - marginX, cursorY, {
    align: 'right',
  });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(100, 116, 139);
  doc.text(
    isDaily
      ? `Date: ${report.periodKey}  |  Generated: ${generatedDateIso}`
      : `${report.dateRangeLabel}  |  Generated: ${generatedDateIso}`,
    pageWidth - marginX,
    cursorY + 5,
    { align: 'right' }
  );

  cursorY += 9;
  doc.setDrawColor(226, 232, 240); // slate-200
  doc.setLineWidth(0.35);
  doc.line(marginX, cursorY, pageWidth - marginX, cursorY);

  cursorY += 5;
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text(`Scope: ${report.scopeLabel}`, marginX, cursorY);

  // Executive KPI Strip (4 boxes)
  cursorY += 5;
  const kpiGap = 3;
  const kpiWidth = (contentWidth - kpiGap * 3) / 4;
  const kpiHeight = 20;

  const kpis = [
    {
      label: 'Active Visits',
      value: `${report.completedVisits} / ${report.totalVisits}`,
      sub: `${report.completionRatePct}% completed${
        report.cancelledVisits > 0 ? ` (${report.cancelledVisits} canc.)` : ''
      }`,
    },
    {
      label: 'Dealer Coverage',
      value: `${report.uniqueDealersVisited} / ${report.totalDealersInScope}`,
      sub: `${report.dealerCoveragePct}% of scoped dealers`,
    },
    {
      label: 'Orders & Units',
      value: `${report.orderGeneratingVisits} orders`,
      sub: `${report.totalItemUnits.toLocaleString('en-IN')} units  |  Avg ${formatPdfCurrency(
        report.avgOrderValue
      )}`,
    },
    {
      label: 'Completed Revenue',
      value: formatPdfCurrency(report.completedRevenue),
      sub:
        report.pendingOrderValue > 0
          ? `+ ${formatPdfCurrency(report.pendingOrderValue)} in progress`
          : 'Completed dealer orders',
    },
  ];

  kpis.forEach((kpi, index) => {
    const x = marginX + index * (kpiWidth + kpiGap);
    doc.setFillColor(248, 250, 252); // slate-50
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(x, cursorY, kpiWidth, kpiHeight, 1.5, 1.5, 'FD');

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(kpi.label, x + 3, cursorY + 5.5);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(15, 23, 42);
    doc.text(kpi.value, x + 3, cursorY + 12);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.8);
    doc.setTextColor(100, 116, 139);
    doc.text(kpi.sub, x + 3, cursorY + 17);
  });

  cursorY += kpiHeight + 8;

  const ensureSectionSpace = (minHeight: number) => {
    if (cursorY + minHeight > pageHeight - 18) {
      doc.addPage();
      cursorY = 16;
    }
  };

  const addSectionHeading = (title: string) => {
    ensureSectionSpace(24);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(15, 23, 42);
    doc.text(title, marginX, cursorY);
    cursorY += 3;
  };

  let sectionNumber = 1;

  // Section: Salesperson Performance (Admin team summary only)
  if (!report.isPersonalSummary && report.salespersonRows.length > 0) {
    addSectionHeading(`${sectionNumber++}. Salesperson Performance`);
    autoTable(doc, {
      startY: cursorY,
      margin: { left: marginX, right: marginX },
      head: [
        [
          'Salesperson',
          'HQ',
          'Visits',
          'Done',
          'Rate',
          'Dealers',
          'Orders',
          'Units',
          'Revenue',
        ],
      ],
      body: report.salespersonRows.map((r) => [
        r.salespersonName,
        r.hqName,
        String(r.totalVisits),
        String(r.completedVisits),
        `${r.completionRatePct}%`,
        String(r.uniqueDealersVisited),
        String(r.orderCount),
        r.totalUnits.toLocaleString('en-IN'),
        formatPdfCurrency(r.completedRevenue),
      ]),
      foot: [
        [
          'Total',
          '',
          String(report.totalVisits),
          String(report.completedVisits),
          `${report.completionRatePct}%`,
          String(report.uniqueDealersVisited),
          String(report.orderGeneratingVisits),
          report.totalItemUnits.toLocaleString('en-IN'),
          formatPdfCurrency(report.completedRevenue),
        ],
      ],
      styles: {
        fontSize: 7.5,
        cellPadding: 2.2,
        textColor: [30, 41, 59],
        lineColor: [226, 232, 240],
        lineWidth: 0.2,
      },
      headStyles: {
        fillColor: [15, 23, 42],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
      },
      footStyles: {
        fillColor: [241, 245, 249],
        textColor: [15, 23, 42],
        fontStyle: 'bold',
      },
      columnStyles: {
        2: { halign: 'right' },
        3: { halign: 'right' },
        4: { halign: 'right' },
        5: { halign: 'right' },
        6: { halign: 'right' },
        7: { halign: 'right' },
        8: { halign: 'right' },
      },
    });
    cursorY = (doc.lastAutoTable?.finalY ?? cursorY) + 8;
  }

  // Section: Dealer (Party)-Wise Summary
  if (report.dealerRows.length > 0) {
    addSectionHeading(`${sectionNumber++}. Dealer (Party)-Wise Visits & Revenue`);
    const dealerHead = report.isPersonalSummary
      ? [['Party (Dealer)', 'Route / HQ', 'Visits', 'Orders', 'Units', 'Revenue']]
      : [
          [
            'Party (Dealer)',
            'Route / HQ',
            'Salesperson',
            'Visits',
            'Orders',
            'Units',
            'Revenue',
          ],
        ];
    const dealerBody = report.dealerRows.map((d) =>
      report.isPersonalSummary
        ? [
            `${d.dealerName} (${d.dealerCode})`,
            `${d.routeName} / ${d.hqName}`,
            `${d.completedVisits}/${d.totalVisits}`,
            String(d.orderCount),
            d.totalUnits.toLocaleString('en-IN'),
            formatPdfCurrency(d.completedRevenue),
          ]
        : [
            `${d.dealerName} (${d.dealerCode})`,
            `${d.routeName} / ${d.hqName}`,
            d.salespersonName,
            `${d.completedVisits}/${d.totalVisits}`,
            String(d.orderCount),
            d.totalUnits.toLocaleString('en-IN'),
            formatPdfCurrency(d.completedRevenue),
          ]
    );
    const dealerFoot = report.isPersonalSummary
      ? [
          [
            `Total (${report.dealerRows.length} parties)`,
            '',
            `${report.completedVisits}/${report.totalVisits}`,
            String(report.orderGeneratingVisits),
            report.totalItemUnits.toLocaleString('en-IN'),
            formatPdfCurrency(report.completedRevenue),
          ],
        ]
      : [
          [
            `Total (${report.dealerRows.length} parties)`,
            '',
            '',
            `${report.completedVisits}/${report.totalVisits}`,
            String(report.orderGeneratingVisits),
            report.totalItemUnits.toLocaleString('en-IN'),
            formatPdfCurrency(report.completedRevenue),
          ],
        ];

    autoTable(doc, {
      startY: cursorY,
      margin: { left: marginX, right: marginX },
      head: dealerHead,
      body: dealerBody,
      foot: dealerFoot,
      styles: {
        fontSize: 7.5,
        cellPadding: 2.2,
        textColor: [30, 41, 59],
        lineColor: [226, 232, 240],
        lineWidth: 0.2,
      },
      headStyles: {
        fillColor: [15, 23, 42],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
      },
      footStyles: {
        fillColor: [241, 245, 249],
        textColor: [15, 23, 42],
        fontStyle: 'bold',
      },
      columnStyles: report.isPersonalSummary
        ? {
            2: { halign: 'right' },
            3: { halign: 'right' },
            4: { halign: 'right' },
            5: { halign: 'right' },
          }
        : {
            3: { halign: 'right' },
            4: { halign: 'right' },
            5: { halign: 'right' },
            6: { halign: 'right' },
          },
    });
    cursorY = (doc.lastAutoTable?.finalY ?? cursorY) + 8;
  }

  // Section: Product (Item)-Wise Summary
  if (report.itemRows.length > 0) {
    const itemTotalValue = report.itemRows.reduce((s, i) => s + i.totalAmount, 0);
    addSectionHeading(`${sectionNumber++}. Product (Item)-Wise Orders`);
    autoTable(doc, {
      startY: cursorY,
      margin: { left: marginX, right: marginX },
      head: [
        ['Code', 'Product Name', 'Pack', 'Parties', 'Orders', 'Total Qty', 'Value'],
      ],
      body: report.itemRows.map((item) => [
        item.productCode,
        item.productName,
        item.packSize || '-',
        String(item.partyCount),
        String(item.orderCount),
        item.totalQuantity.toLocaleString('en-IN'),
        formatPdfCurrency(item.totalAmount),
      ]),
      foot: [
        [
          '',
          `Total (${report.itemRows.length} products)`,
          '',
          '',
          '',
          report.totalItemUnits.toLocaleString('en-IN'),
          formatPdfCurrency(itemTotalValue),
        ],
      ],
      styles: {
        fontSize: 7.5,
        cellPadding: 2.2,
        textColor: [30, 41, 59],
        lineColor: [226, 232, 240],
        lineWidth: 0.2,
      },
      headStyles: {
        fillColor: [15, 23, 42],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
      },
      footStyles: {
        fillColor: [241, 245, 249],
        textColor: [15, 23, 42],
        fontStyle: 'bold',
      },
      columnStyles: {
        3: { halign: 'right' },
        4: { halign: 'right' },
        5: { halign: 'right' },
        6: { halign: 'right' },
      },
    });
    cursorY = (doc.lastAutoTable?.finalY ?? cursorY) + 8;
  }

  // Section: Detailed Visit & Order Log
  addSectionHeading(`${sectionNumber++}. Detailed Visit & Order Log`);
  if (report.visitRows.length === 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `No dealer visits were recorded for ${report.periodLabel} under this filter.`,
      marginX,
      cursorY + 5
    );
  } else {
    const visitHead = report.isPersonalSummary
      ? [['Date', 'Party (Dealer)', 'Route', 'Status', 'Order Value']]
      : [['Date', 'Party (Dealer)', 'Route', 'Salesperson', 'Status', 'Order Value']];
    const visitBody = report.visitRows.map((v) =>
      report.isPersonalSummary
        ? [
            `${v.date}\n${formatTime12h(v.scheduledTime)}`,
            `${v.dealerName}\n${v.dealerCode}`,
            v.routeName,
            v.status,
            v.orderValue > 0 ? formatPdfCurrency(v.orderValue) : '-',
          ]
        : [
            `${v.date}\n${formatTime12h(v.scheduledTime)}`,
            `${v.dealerName}\n${v.dealerCode}`,
            v.routeName,
            v.salespersonName,
            v.status,
            v.orderValue > 0 ? formatPdfCurrency(v.orderValue) : '-',
          ]
    );
    autoTable(doc, {
      startY: cursorY,
      margin: { left: marginX, right: marginX },
      head: visitHead,
      body: visitBody,
      styles: {
        fontSize: 7.2,
        cellPadding: 2,
        textColor: [30, 41, 59],
        lineColor: [226, 232, 240],
        lineWidth: 0.2,
      },
      headStyles: {
        fillColor: [15, 23, 42],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
      },
      columnStyles: report.isPersonalSummary
        ? { 4: { halign: 'right' } }
        : { 5: { halign: 'right' } },
    });
  }

  // Page Footer with Page Numbers
  const totalPages = doc.getNumberOfPages();
  for (let pageNum = 1; pageNum <= totalPages; pageNum += 1) {
    doc.setPage(pageNum);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.25);
    doc.line(marginX, pageHeight - 12, pageWidth - marginX, pageHeight - 12);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      isDaily
        ? `${companyName}  |  Daily Visits & Orders Report (${report.periodLabel})`
        : `${companyName}  |  Monthly Summary (${report.monthLabel})`,
      marginX,
      pageHeight - 7.5
    );
    doc.text(`Page ${pageNum} of ${totalPages}`, pageWidth - marginX, pageHeight - 7.5, {
      align: 'right',
    });
  }

  const filename = buildReportFilename(report, 'pdf');
  doc.save(filename);
  return filename;
}

export const downloadReportPdf = downloadMonthlySummaryPdf;
