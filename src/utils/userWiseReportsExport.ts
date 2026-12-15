import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { formatPdfCurrency } from './monthlySummary';
import {
  DailyUserWiseReport,
  MonthlyUserSubordinateReport,
  formatDailyUserWiseCsv,
  formatMonthlyUserSubordinateCsv,
} from './userWiseReports';

interface JsPdfWithAutoTable extends jsPDF {
  lastAutoTable?: { finalY: number };
}

function triggerCsvDownload(csv: string, filename: string): string {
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

export function downloadDailyUserWiseCsv(
  report: DailyUserWiseReport,
  companyName: string,
  companyAddress: string
): string {
  const csv = formatDailyUserWiseCsv(report, companyName, companyAddress);
  return triggerCsvDownload(csv, `sangam-daily-user-report-${report.date}.csv`);
}

export function downloadMonthlyUserSubordinateCsv(
  report: MonthlyUserSubordinateReport,
  companyName: string,
  companyAddress: string
): string {
  const csv = formatMonthlyUserSubordinateCsv(
    report,
    companyName,
    companyAddress
  );
  return triggerCsvDownload(
    csv,
    `sangam-monthly-user-summary-${report.monthKey}.csv`
  );
}

function renderPdfHeader(
  doc: JsPdfWithAutoTable,
  params: {
    companyName: string;
    companyAddress: string;
    title: string;
    subtitleRight: string;
    scopeLabel: string;
  }
): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  const marginX = 14;
  let y = 16;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13.5);
  doc.setTextColor(15, 23, 42);
  doc.text(params.companyName, marginX, y);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(100, 116, 139);
  doc.text(params.companyAddress, marginX, y + 5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text(params.title, pageWidth - marginX, y, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(100, 116, 139);
  doc.text(params.subtitleRight, pageWidth - marginX, y + 5, {
    align: 'right',
  });

  y += 9;
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.35);
  doc.line(marginX, y, pageWidth - marginX, y);

  y += 5;
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text(`Scope: ${params.scopeLabel}`, marginX, y);

  return y + 5;
}

function renderPdfKpis(
  doc: JsPdfWithAutoTable,
  startY: number,
  kpis: Array<{ label: string; value: string; sub: string }>
): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  const marginX = 14;
  const contentWidth = pageWidth - marginX * 2;
  const gap = 3;
  const width = (contentWidth - gap * (kpis.length - 1)) / kpis.length;
  const height = 19;

  kpis.forEach((kpi, idx) => {
    const x = marginX + idx * (width + gap);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(x, startY, width, height, 1.5, 1.5, 'FD');

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(100, 116, 139);
    doc.text(kpi.label, x + 3, startY + 5);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(15, 23, 42);
    doc.text(kpi.value, x + 3, startY + 11.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.6);
    doc.setTextColor(100, 116, 139);
    doc.text(kpi.sub, x + 3, startY + 16.5);
  });

  return startY + height + 7;
}

function renderPdfFooters(doc: JsPdfWithAutoTable, footerLeft: string) {
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 14;
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p += 1) {
    doc.setPage(p);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.25);
    doc.line(marginX, pageHeight - 12, pageWidth - marginX, pageHeight - 12);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(footerLeft, marginX, pageHeight - 7.5);
    doc.text(`Page ${p} of ${totalPages}`, pageWidth - marginX, pageHeight - 7.5, {
      align: 'right',
    });
  }
}

export function downloadDailyUserWisePdf(
  report: DailyUserWiseReport,
  companyName: string,
  companyAddress: string,
  generatedDateIso: string
): string {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  }) as JsPdfWithAutoTable;

  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 14;

  let cursorY = renderPdfHeader(doc, {
    companyName,
    companyAddress,
    title: `Daily Report (User Wise) — ${report.compactDateLabel}`,
    subtitleRight: `Date: ${report.date}  |  Generated: ${generatedDateIso}`,
    scopeLabel: report.scopeLabel,
  });

  cursorY = renderPdfKpis(doc, cursorY, [
    {
      label: 'Visits Completed',
      value: `${report.completedVisits} / ${report.totalVisits}`,
      sub: `${report.completionRatePct}% rate  |  ${report.activeUsersCount}/${report.totalUsersInScope} active`,
    },
    {
      label: 'Orders Booked',
      value: `${report.totalOrders} orders`,
      sub: `${report.uniqueDealersVisited} dealers visited`,
    },
    {
      label: 'Products Sold',
      value: `${report.totalUnits.toLocaleString('en-IN')} units`,
      sub: `${report.distinctProductsSold} SKUs${
        report.totalFreeUnits > 0 ? ` (${report.totalFreeUnits} free)` : ''
      }`,
    },
    {
      label: 'Total Order Value',
      value: formatPdfCurrency(report.completedRevenue),
      sub:
        report.pendingOrderValue > 0
          ? `+ ${formatPdfCurrency(report.pendingOrderValue)} open`
          : 'Completed orders',
    },
  ]);

  const addHeading = (text: string) => {
    if (cursorY + 22 > pageHeight - 18) {
      doc.addPage();
      cursorY = 16;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(15, 23, 42);
    doc.text(text, marginX, cursorY);
    cursorY += 3;
  };

  // User-Wise Summary Table
  if (report.userSections.length > 0) {
    addHeading('User-Wise Daily Summary');
    autoTable(doc, {
      startY: cursorY,
      margin: { left: marginX, right: marginX },
      head: [['User', 'Role', 'HQ', 'Visits', 'Orders', 'Units', 'Revenue']],
      body: report.userSections.map((u) => [
        u.isSelf ? `${u.displayName} (You)` : u.displayName,
        u.roleLabel,
        u.hqName,
        `${u.completedVisits}/${u.totalVisits}`,
        String(u.orderCount),
        u.totalUnits.toLocaleString('en-IN'),
        formatPdfCurrency(u.completedRevenue),
      ]),
      foot: [
        [
          `Total (${report.userSections.length} users)`,
          '',
          '',
          `${report.completedVisits}/${report.totalVisits}`,
          String(report.totalOrders),
          report.totalUnits.toLocaleString('en-IN'),
          formatPdfCurrency(report.completedRevenue),
        ],
      ],
      styles: {
        fontSize: 7.4,
        cellPadding: 2,
        textColor: [30, 41, 59],
        lineColor: [226, 232, 240],
        lineWidth: 0.2,
      },
      headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255] },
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
    cursorY = (doc.lastAutoTable?.finalY ?? cursorY) + 7;
  }

  // 1. Visit Detail
  addHeading('1. Visit Detail');
  if (report.allVisitDetails.length === 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text('No visits recorded for this date.', marginX, cursorY + 4);
    cursorY += 10;
  } else {
    autoTable(doc, {
      startY: cursorY,
      margin: { left: marginX, right: marginX },
      head: [['User', 'Dealer', 'Route', 'Purpose', 'Status', 'Order Value']],
      body: report.allVisitDetails.map((v) => [
        `${v.userName} (${v.userRole})`,
        `${v.dealerName}\n${v.dealerCode}`,
        v.routeName,
        v.purpose,
        v.status,
        v.orderValue > 0 ? formatPdfCurrency(v.orderValue) : '-',
      ]),
      styles: {
        fontSize: 7.2,
        cellPadding: 2,
        textColor: [30, 41, 59],
        lineColor: [226, 232, 240],
        lineWidth: 0.2,
      },
      headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255] },
      columnStyles: { 5: { halign: 'right' } },
    });
    cursorY = (doc.lastAutoTable?.finalY ?? cursorY) + 7;
  }

  // 2. Orders Detail
  addHeading('2. Orders Detail');
  if (report.allOrderDetails.length === 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text('No orders recorded for this date.', marginX, cursorY + 4);
    cursorY += 10;
  } else {
    autoTable(doc, {
      startY: cursorY,
      margin: { left: marginX, right: marginX },
      head: [['User', 'Dealer', 'Type', 'Qty', 'Items', 'Net Value']],
      body: report.allOrderDetails.map((o) => [
        `${o.userName} (${o.userRole})`,
        `${o.dealerName}\n${o.dealerCode}`,
        o.purpose,
        `${o.paidUnits}${o.freeUnits > 0 ? `+${o.freeUnits}F` : ''}`,
        o.itemsSummary,
        formatPdfCurrency(o.netOrderValue),
      ]),
      styles: {
        fontSize: 7.2,
        cellPadding: 2,
        textColor: [30, 41, 59],
        lineColor: [226, 232, 240],
        lineWidth: 0.2,
      },
      headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255] },
      columnStyles: {
        3: { halign: 'right' },
        5: { halign: 'right' },
      },
    });
    cursorY = (doc.lastAutoTable?.finalY ?? cursorY) + 7;
  }

  // 3. Product Sold
  addHeading('3. Product Sold');
  if (report.allProductsSold.length === 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text('No products sold on this date.', marginX, cursorY + 4);
  } else {
    const prodTotalVal = report.allProductsSold.reduce(
      (s, p) => s + p.totalValue,
      0
    );
    autoTable(doc, {
      startY: cursorY,
      margin: { left: marginX, right: marginX },
      head: [['Code', 'Product', 'Pack', 'Parties', 'Paid', 'Free', 'Value']],
      body: report.allProductsSold.map((p) => [
        p.productCode,
        p.productName,
        p.packSize || '-',
        String(p.partyCount),
        p.paidQuantity.toLocaleString('en-IN'),
        p.freeQuantity > 0 ? p.freeQuantity.toLocaleString('en-IN') : '-',
        formatPdfCurrency(p.totalValue),
      ]),
      foot: [
        [
          '',
          `Total (${report.allProductsSold.length} products)`,
          '',
          '',
          report.totalPaidUnits.toLocaleString('en-IN'),
          report.totalFreeUnits > 0
            ? report.totalFreeUnits.toLocaleString('en-IN')
            : '-',
          formatPdfCurrency(prodTotalVal),
        ],
      ],
      styles: {
        fontSize: 7.2,
        cellPadding: 2,
        textColor: [30, 41, 59],
        lineColor: [226, 232, 240],
        lineWidth: 0.2,
      },
      headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255] },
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
  }

  renderPdfFooters(
    doc,
    `${companyName}  |  Daily Report User Wise (${report.dateLabel})`
  );

  const filename = `sangam-daily-user-report-${report.date}.pdf`;
  doc.save(filename);
  return filename;
}

export function downloadMonthlyUserSubordinatePdf(
  report: MonthlyUserSubordinateReport,
  companyName: string,
  companyAddress: string,
  generatedDateIso: string
): string {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  }) as JsPdfWithAutoTable;

  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 14;
  const sum = report.combinedSummary;

  let cursorY = renderPdfHeader(doc, {
    companyName,
    companyAddress,
    title: `Monthly Summary — ${report.monthLabel}`,
    subtitleRight: `${report.dateRangeLabel}  |  Generated: ${generatedDateIso}`,
    scopeLabel: report.scopeLabel,
  });

  cursorY = renderPdfKpis(doc, cursorY, [
    {
      label: 'Visits Completed',
      value: `${sum.completedVisits} / ${sum.totalVisits}`,
      sub: `${sum.completionRatePct}% rate  |  ${sum.activeUserCount}/${sum.userCount} active`,
    },
    {
      label: 'Dealer Coverage',
      value: `${sum.uniqueDealersVisited} / ${sum.totalDealersInScope}`,
      sub: `${sum.dealerCoveragePct}% of mapped dealers`,
    },
    {
      label: 'Orders & Units',
      value: `${sum.orderCount} orders`,
      sub: `${sum.totalUnits.toLocaleString('en-IN')} units  |  Avg ${formatPdfCurrency(sum.avgOrderValue)}`,
    },
    {
      label: 'Completed Revenue',
      value: formatPdfCurrency(sum.completedRevenue),
      sub:
        sum.pendingOrderValue > 0
          ? `+ ${formatPdfCurrency(sum.pendingOrderValue)} open`
          : 'Completed orders',
    },
  ]);

  const addHeading = (text: string) => {
    if (cursorY + 22 > pageHeight - 18) {
      doc.addPage();
      cursorY = 16;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(15, 23, 42);
    doc.text(text, marginX, cursorY);
    cursorY += 3;
  };

  // Self vs Subordinates Split (when both exist)
  if (report.selfSummary && report.subordinatesSummary) {
    addHeading('Self vs Subordinates Summary');
    autoTable(doc, {
      startY: cursorY,
      margin: { left: marginX, right: marginX },
      head: [
        ['Segment', 'Users', 'Visits (Done)', 'Dealers', 'Orders', 'Units', 'Revenue'],
      ],
      body: [
        [
          'Self',
          String(report.selfSummary.userCount),
          `${report.selfSummary.completedVisits}/${report.selfSummary.totalVisits}`,
          String(report.selfSummary.uniqueDealersVisited),
          String(report.selfSummary.orderCount),
          report.selfSummary.totalUnits.toLocaleString('en-IN'),
          formatPdfCurrency(report.selfSummary.completedRevenue),
        ],
        [
          'Subordinates',
          String(report.subordinatesSummary.userCount),
          `${report.subordinatesSummary.completedVisits}/${report.subordinatesSummary.totalVisits}`,
          String(report.subordinatesSummary.uniqueDealersVisited),
          String(report.subordinatesSummary.orderCount),
          report.subordinatesSummary.totalUnits.toLocaleString('en-IN'),
          formatPdfCurrency(report.subordinatesSummary.completedRevenue),
        ],
      ],
      foot: [
        [
          'Combined Total',
          String(sum.userCount),
          `${sum.completedVisits}/${sum.totalVisits}`,
          String(sum.uniqueDealersVisited),
          String(sum.orderCount),
          sum.totalUnits.toLocaleString('en-IN'),
          formatPdfCurrency(sum.completedRevenue),
        ],
      ],
      styles: {
        fontSize: 7.4,
        cellPadding: 2,
        textColor: [30, 41, 59],
        lineColor: [226, 232, 240],
        lineWidth: 0.2,
      },
      headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255] },
      footStyles: {
        fillColor: [241, 245, 249],
        textColor: [15, 23, 42],
        fontStyle: 'bold',
      },
      columnStyles: {
        1: { halign: 'right' },
        2: { halign: 'right' },
        3: { halign: 'right' },
        4: { halign: 'right' },
        5: { halign: 'right' },
        6: { halign: 'right' },
      },
    });
    cursorY = (doc.lastAutoTable?.finalY ?? cursorY) + 7;
  }

  // User-Wise + Subordinates Table
  addHeading('User-Wise Monthly Breakdown');
  autoTable(doc, {
    startY: cursorY,
    margin: { left: marginX, right: marginX },
    head: [
      ['User', 'Role', 'HQ', 'Days', 'Visits', 'Dealers', 'Orders', 'Units', 'Revenue'],
    ],
    body: report.userRows.map((r) => [
      r.isSelf ? `${r.displayName} (You)` : r.displayName,
      r.roleLabel,
      r.hqName,
      String(r.activeDays),
      `${r.completedVisits}/${r.totalVisits}`,
      `${r.uniqueDealersVisited}/${r.mappedDealers}`,
      String(r.orderCount),
      r.totalUnits.toLocaleString('en-IN'),
      formatPdfCurrency(r.completedRevenue),
    ]),
    foot: [
      [
        `Total (${report.userRows.length} users)`,
        '',
        '',
        '',
        `${sum.completedVisits}/${sum.totalVisits}`,
        `${sum.uniqueDealersVisited}/${sum.totalDealersInScope}`,
        String(sum.orderCount),
        sum.totalUnits.toLocaleString('en-IN'),
        formatPdfCurrency(sum.completedRevenue),
      ],
    ],
    styles: {
      fontSize: 7.2,
      cellPadding: 2,
      textColor: [30, 41, 59],
      lineColor: [226, 232, 240],
      lineWidth: 0.2,
    },
    headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255] },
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
      7: { halign: 'right' },
      8: { halign: 'right' },
    },
  });
  cursorY = (doc.lastAutoTable?.finalY ?? cursorY) + 7;

  // Products Sold
  if (report.productRows.length > 0) {
    addHeading('Products Sold in Month');
    const prodTotal = report.productRows.reduce((s, p) => s + p.totalValue, 0);
    autoTable(doc, {
      startY: cursorY,
      margin: { left: marginX, right: marginX },
      head: [['Code', 'Product', 'Pack', 'Parties', 'Paid Qty', 'Free', 'Value']],
      body: report.productRows.map((p) => [
        p.productCode,
        p.productName,
        p.packSize || '-',
        String(p.partyCount),
        p.paidQuantity.toLocaleString('en-IN'),
        p.freeQuantity > 0 ? p.freeQuantity.toLocaleString('en-IN') : '-',
        formatPdfCurrency(p.totalValue),
      ]),
      foot: [
        [
          '',
          `Total (${report.productRows.length} products)`,
          '',
          '',
          sum.paidUnits.toLocaleString('en-IN'),
          sum.freeUnits > 0 ? sum.freeUnits.toLocaleString('en-IN') : '-',
          formatPdfCurrency(prodTotal),
        ],
      ],
      styles: {
        fontSize: 7.2,
        cellPadding: 2,
        textColor: [30, 41, 59],
        lineColor: [226, 232, 240],
        lineWidth: 0.2,
      },
      headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255] },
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
  }

  renderPdfFooters(
    doc,
    `${companyName}  |  Monthly Summary User Wise + Subordinates (${report.monthLabel})`
  );

  const filename = `sangam-monthly-user-summary-${report.monthKey}.pdf`;
  doc.save(filename);
  return filename;
}
