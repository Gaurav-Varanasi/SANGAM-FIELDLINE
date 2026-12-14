import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  PartyWiseReport,
  ProductWiseReport,
  RouteWiseReport,
  formatPartyWiseCsv,
  formatProductWiseCsv,
  formatRouteWiseCsv,
} from './reportsEngine';
import { formatPdfCurrency } from './monthlySummary';

function triggerBlobDownload(content: string, filename: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function downloadPartyWiseCsv(
  report: PartyWiseReport,
  companyName: string,
  companyAddress: string,
  todayIso: string
): string {
  const filename = `sangam-party-wise-report-${todayIso}.csv`;
  const csv = formatPartyWiseCsv(report, companyName, companyAddress);
  triggerBlobDownload(csv, filename, 'text/csv;charset=utf-8;');
  return filename;
}

export function downloadRouteWiseCsv(
  report: RouteWiseReport,
  companyName: string,
  companyAddress: string,
  todayIso: string
): string {
  const filename = `sangam-route-wise-report-${todayIso}.csv`;
  const csv = formatRouteWiseCsv(report, companyName, companyAddress);
  triggerBlobDownload(csv, filename, 'text/csv;charset=utf-8;');
  return filename;
}

export function downloadProductWiseCsv(
  report: ProductWiseReport,
  companyName: string,
  companyAddress: string,
  todayIso: string
): string {
  const filename = `sangam-product-wise-report-${todayIso}.csv`;
  const csv = formatProductWiseCsv(report, companyName, companyAddress);
  triggerBlobDownload(csv, filename, 'text/csv;charset=utf-8;');
  return filename;
}

function createReportPdfBase(params: {
  title: string;
  periodLabel: string;
  scopeLabel: string;
  companyName: string;
  companyAddress: string;
  generatedDateIso: string;
  kpis: Array<{ label: string; value: string; sub: string }>;
}): { doc: jsPDF; cursorY: number; marginX: number } {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });
  const pageWidth = doc.internal.pageSize.getWidth();
  const marginX = 14;
  const contentWidth = pageWidth - marginX * 2;
  let cursorY = 16;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(15, 23, 42);
  doc.text(params.companyName, marginX, cursorY);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(100, 116, 139);
  doc.text(params.companyAddress, marginX, cursorY + 5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text(params.title, pageWidth - marginX, cursorY, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(100, 116, 139);
  doc.text(
    `${params.periodLabel}  |  Generated: ${params.generatedDateIso}`,
    pageWidth - marginX,
    cursorY + 5,
    { align: 'right' }
  );

  cursorY += 9;
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.35);
  doc.line(marginX, cursorY, pageWidth - marginX, cursorY);

  cursorY += 5;
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text(`Scope: ${params.scopeLabel}`, marginX, cursorY);

  cursorY += 5;
  const kpiGap = 3;
  const kpiWidth = (contentWidth - kpiGap * 3) / 4;
  const kpiHeight = 20;

  params.kpis.forEach((kpi, idx) => {
    const x = marginX + idx * (kpiWidth + kpiGap);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(x, cursorY, kpiWidth, kpiHeight, 1.5, 1.5, 'FD');

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(kpi.label, x + 3, cursorY + 5.5);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.2);
    doc.setTextColor(15, 23, 42);
    doc.text(kpi.value, x + 3, cursorY + 12);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.8);
    doc.setTextColor(100, 116, 139);
    doc.text(kpi.sub, x + 3, cursorY + 17);
  });

  return { doc, cursorY: cursorY + kpiHeight + 8, marginX };
}

function addPdfPageFooters(doc: jsPDF, footerLeft: string, marginX: number) {
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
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

export function downloadPartyWisePdf(
  report: PartyWiseReport,
  companyName: string,
  companyAddress: string,
  todayIso: string
): string {
  const { doc, cursorY, marginX } = createReportPdfBase({
    title: 'Party (Dealer)-Wise Report',
    periodLabel: report.dateRangeLabel,
    scopeLabel: report.scopeLabel,
    companyName,
    companyAddress,
    generatedDateIso: todayIso,
    kpis: [
      {
        label: 'Parties Covered',
        value: `${report.activeParties} / ${report.totalPartiesInScope}`,
        sub: 'Active parties in period',
      },
      {
        label: 'Completed Visits',
        value: `${report.completedVisits} / ${report.totalVisits}`,
        sub: 'Excl. cancelled',
      },
      {
        label: 'Orders & Units',
        value: `${report.totalOrders} orders`,
        sub: `${report.totalUnits.toLocaleString('en-IN')} units ordered`,
      },
      {
        label: 'Completed Revenue',
        value: formatPdfCurrency(report.completedRevenue),
        sub:
          report.pendingOrderValue > 0
            ? `+ ${formatPdfCurrency(report.pendingOrderValue)} open`
            : 'Completed orders',
      },
    ],
  });

  const head = report.isPersonalScope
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

  const body = report.rows.map((r) =>
    report.isPersonalScope
      ? [
          `${r.dealerName} (${r.dealerCode})`,
          `${r.routeName} / ${r.hqName}`,
          `${r.completedVisits}/${r.totalVisits}`,
          String(r.orderCount),
          r.totalUnits.toLocaleString('en-IN'),
          formatPdfCurrency(r.completedRevenue),
        ]
      : [
          `${r.dealerName} (${r.dealerCode})`,
          `${r.routeName} / ${r.hqName}`,
          r.salespersonName,
          `${r.completedVisits}/${r.totalVisits}`,
          String(r.orderCount),
          r.totalUnits.toLocaleString('en-IN'),
          formatPdfCurrency(r.completedRevenue),
        ]
  );

  const foot = report.isPersonalScope
    ? [
        [
          `Total (${report.rows.length} parties)`,
          '',
          `${report.completedVisits}/${report.totalVisits}`,
          String(report.totalOrders),
          report.totalUnits.toLocaleString('en-IN'),
          formatPdfCurrency(report.completedRevenue),
        ],
      ]
    : [
        [
          `Total (${report.rows.length} parties)`,
          '',
          '',
          `${report.completedVisits}/${report.totalVisits}`,
          String(report.totalOrders),
          report.totalUnits.toLocaleString('en-IN'),
          formatPdfCurrency(report.completedRevenue),
        ],
      ];

  autoTable(doc, {
    startY: cursorY,
    margin: { left: marginX, right: marginX },
    head,
    body: body.length > 0 ? body : [['No party activity recorded for this filter.', '', '', '', '', '']],
    foot: body.length > 0 ? foot : undefined,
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
    columnStyles: report.isPersonalScope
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

  addPdfPageFooters(
    doc,
    `${companyName}  |  Party-Wise Report (${report.dateRangeLabel})`,
    marginX
  );
  const filename = `sangam-party-wise-report-${todayIso}.pdf`;
  doc.save(filename);
  return filename;
}

export function downloadRouteWisePdf(
  report: RouteWiseReport,
  companyName: string,
  companyAddress: string,
  todayIso: string
): string {
  const { doc, cursorY, marginX } = createReportPdfBase({
    title: 'Route (Beat)-Wise Report',
    periodLabel: report.dateRangeLabel,
    scopeLabel: report.scopeLabel,
    companyName,
    companyAddress,
    generatedDateIso: todayIso,
    kpis: [
      {
        label: 'Routes Worked',
        value: `${report.visitedRoutesCount} / ${report.totalRoutesInScope}`,
        sub: 'Routes with visits',
      },
      {
        label: 'Dealer Coverage',
        value: `${report.uniqueDealersVisited} / ${report.totalMappedDealers}`,
        sub: `${report.dealerCoveragePct}% of mapped dealers`,
      },
      {
        label: 'Completed Visits',
        value: `${report.completedVisits} / ${report.totalVisits}`,
        sub: `${report.totalOrders} orders · ${report.totalUnits.toLocaleString('en-IN')} units`,
      },
      {
        label: 'Completed Revenue',
        value: formatPdfCurrency(report.completedRevenue),
        sub:
          report.pendingOrderValue > 0
            ? `+ ${formatPdfCurrency(report.pendingOrderValue)} open`
            : 'Completed orders',
      },
    ],
  });

  const head = report.isPersonalScope
    ? [['Route (Beat)', 'HQ', 'Coverage', 'Visits', 'Orders', 'Units', 'Revenue']]
    : [
        [
          'Route (Beat)',
          'HQ',
          'Assigned Rep',
          'Coverage',
          'Visits',
          'Orders',
          'Revenue',
        ],
      ];

  const body = report.rows.map((r) =>
    report.isPersonalScope
      ? [
          `${r.routeName} (${r.routeCode})`,
          r.hqName,
          `${r.uniqueDealersVisited}/${r.mappedDealerCount} (${r.dealerCoveragePct}%)`,
          `${r.completedVisits}/${r.totalVisits}`,
          String(r.orderCount),
          r.totalUnits.toLocaleString('en-IN'),
          formatPdfCurrency(r.completedRevenue),
        ]
      : [
          `${r.routeName} (${r.routeCode})`,
          r.hqName,
          r.assignedUserName,
          `${r.uniqueDealersVisited}/${r.mappedDealerCount} (${r.dealerCoveragePct}%)`,
          `${r.completedVisits}/${r.totalVisits}`,
          String(r.orderCount),
          formatPdfCurrency(r.completedRevenue),
        ]
  );

  const foot = report.isPersonalScope
    ? [
        [
          `Total (${report.rows.length} routes)`,
          '',
          `${report.uniqueDealersVisited}/${report.totalMappedDealers}`,
          `${report.completedVisits}/${report.totalVisits}`,
          String(report.totalOrders),
          report.totalUnits.toLocaleString('en-IN'),
          formatPdfCurrency(report.completedRevenue),
        ],
      ]
    : [
        [
          `Total (${report.rows.length} routes)`,
          '',
          '',
          `${report.uniqueDealersVisited}/${report.totalMappedDealers}`,
          `${report.completedVisits}/${report.totalVisits}`,
          String(report.totalOrders),
          formatPdfCurrency(report.completedRevenue),
        ],
      ];

  autoTable(doc, {
    startY: cursorY,
    margin: { left: marginX, right: marginX },
    head,
    body: body.length > 0 ? body : [['No routes found for this filter.', '', '', '', '', '', '']],
    foot: body.length > 0 ? foot : undefined,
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
    columnStyles: report.isPersonalScope
      ? {
          2: { halign: 'right' },
          3: { halign: 'right' },
          4: { halign: 'right' },
          5: { halign: 'right' },
          6: { halign: 'right' },
        }
      : {
          3: { halign: 'right' },
          4: { halign: 'right' },
          5: { halign: 'right' },
          6: { halign: 'right' },
        },
  });

  addPdfPageFooters(
    doc,
    `${companyName}  |  Route-Wise Report (${report.dateRangeLabel})`,
    marginX
  );
  const filename = `sangam-route-wise-report-${todayIso}.pdf`;
  doc.save(filename);
  return filename;
}

export function downloadProductWisePdf(
  report: ProductWiseReport,
  companyName: string,
  companyAddress: string,
  todayIso: string
): string {
  const { doc, cursorY, marginX } = createReportPdfBase({
    title: 'Product (Item)-Wise Report',
    periodLabel: report.dateRangeLabel,
    scopeLabel: report.scopeLabel,
    companyName,
    companyAddress,
    generatedDateIso: todayIso,
    kpis: [
      {
        label: 'Products Ordered',
        value: String(report.distinctProducts),
        sub: `${report.totalOrders} itemized orders`,
      },
      {
        label: 'Total Units Sold',
        value: report.totalQuantity.toLocaleString('en-IN'),
        sub: 'Across all SKUs',
      },
      {
        label: 'Parties & Routes',
        value: `${report.uniquePartiesCount} parties`,
        sub: `${report.uniqueRoutesCount} routes covered`,
      },
      {
        label: 'Product Revenue',
        value: formatPdfCurrency(report.totalAmount),
        sub: 'Itemized order total',
      },
    ],
  });

  autoTable(doc, {
    startY: cursorY,
    margin: { left: marginX, right: marginX },
    head: [
      [
        'Code',
        'Product',
        'Category',
        'Parties',
        'Orders',
        'Total Qty',
        'Avg Rate',
        'Value',
      ],
    ],
    body:
      report.rows.length > 0
        ? report.rows.map((r) => [
            r.productCode,
            r.packSize ? `${r.productName} (${r.packSize})` : r.productName,
            r.category,
            String(r.partyCount),
            String(r.orderCount),
            r.totalQuantity.toLocaleString('en-IN'),
            formatPdfCurrency(r.avgUnitPrice),
            formatPdfCurrency(r.totalAmount),
          ])
        : [['No itemized product orders recorded for this filter.', '', '', '', '', '', '', '']],
    foot:
      report.rows.length > 0
        ? [
            [
              '',
              `Total (${report.rows.length} products)`,
              '',
              String(report.uniquePartiesCount),
              String(report.totalOrders),
              report.totalQuantity.toLocaleString('en-IN'),
              '',
              formatPdfCurrency(report.totalAmount),
            ],
          ]
        : undefined,
    styles: {
      fontSize: 7.4,
      cellPadding: 2.1,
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
      7: { halign: 'right' },
    },
  });

  addPdfPageFooters(
    doc,
    `${companyName}  |  Product-Wise Report (${report.dateRangeLabel})`,
    marginX
  );
  const filename = `sangam-product-wise-report-${todayIso}.pdf`;
  doc.save(filename);
  return filename;
}
