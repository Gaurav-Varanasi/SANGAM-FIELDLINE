import * as XLSX from 'xlsx';
import { EodAutoSyncConfig, EodSyncTarget } from '../types';
import {
  SheetTabPayload,
  WorkspaceSnapshot,
  serializeWorkspaceToSheetTabs,
} from './sheetsSync';
import { formatTime12h } from './visitLogic';

export const DEFAULT_EOD_AUTO_SYNC_CONFIG: EodAutoSyncConfig = {
  enabled: false,
  time: '20:00',
  target: 'both',
  lastSyncedDate: '',
  lastSyncedAt: '',
  lastSyncSummary: '',
};

const TIME_HHMM_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;
const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const VALID_TARGETS: EodSyncTarget[] = ['excel', 'sheets', 'both'];

export function sanitizeEodAutoSyncConfig(
  raw?: Partial<EodAutoSyncConfig> | Record<string, unknown> | null
): EodAutoSyncConfig {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_EOD_AUTO_SYNC_CONFIG };
  }
  const obj = raw as Record<string, unknown>;
  const enabled =
    typeof obj.enabled === 'boolean'
      ? obj.enabled
      : typeof obj.eodAutoSyncEnabled === 'boolean'
        ? obj.eodAutoSyncEnabled
        : DEFAULT_EOD_AUTO_SYNC_CONFIG.enabled;

  const rawTime = String(obj.time ?? obj.eodAutoSyncTime ?? '').trim();
  const time = TIME_HHMM_REGEX.test(rawTime)
    ? rawTime
    : DEFAULT_EOD_AUTO_SYNC_CONFIG.time;

  const rawTarget = String(obj.target ?? obj.eodAutoSyncTarget ?? '').trim();
  const target: EodSyncTarget = VALID_TARGETS.includes(rawTarget as EodSyncTarget)
    ? (rawTarget as EodSyncTarget)
    : DEFAULT_EOD_AUTO_SYNC_CONFIG.target;

  const rawLastDate = String(
    obj.lastSyncedDate ?? obj.eodLastSyncedDate ?? ''
  ).trim();
  const lastSyncedDate = ISO_DATE_REGEX.test(rawLastDate) ? rawLastDate : '';

  const lastSyncedAt = String(
    obj.lastSyncedAt ?? obj.eodLastSyncedAt ?? ''
  )
    .trim()
    .slice(0, 60);

  const lastSyncSummary = String(
    obj.lastSyncSummary ?? obj.eodLastSyncSummary ?? ''
  )
    .trim()
    .slice(0, 200);

  return {
    enabled,
    time,
    target,
    lastSyncedDate,
    lastSyncedAt,
    lastSyncSummary,
  };
}

export function formatLocalIsoDateFromDate(now: Date): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function formatLocalHHMMFromDate(now: Date): string {
  const hours = String(now.getHours()).padStart(2, '0');
  const minutes = String(now.getMinutes()).padStart(2, '0');
  return `${hours}:${minutes}`;
}

export function formatEodTimestamp(now: Date): string {
  const datePart = formatLocalIsoDateFromDate(now);
  const timePart = formatTime12h(formatLocalHHMMFromDate(now));
  return `${datePart} · ${timePart}`.slice(0, 60);
}

export interface EodSyncEvaluation {
  todayIso: string;
  currentHHMM: string;
  isDueNow: boolean;
  alreadySyncedToday: boolean;
  includesExcel: boolean;
  includesSheets: boolean;
  canRunSheetsNow: boolean;
  needsSheetsAuthForToday: boolean;
  needsLinkedSheet: boolean;
  nextRunLabel: string;
}

export function evaluateEodSyncState(
  config: EodAutoSyncConfig,
  now: Date,
  hasLinkedSheet: boolean,
  hasSheetsToken: boolean
): EodSyncEvaluation {
  const todayIso = formatLocalIsoDateFromDate(now);
  const currentHHMM = formatLocalHHMMFromDate(now);
  const scheduledTime = TIME_HHMM_REGEX.test(config.time)
    ? config.time
    : DEFAULT_EOD_AUTO_SYNC_CONFIG.time;

  const alreadySyncedToday = config.lastSyncedDate === todayIso;
  const reachedTime = currentHHMM >= scheduledTime;
  const isDueNow = config.enabled && reachedTime && !alreadySyncedToday;

  const includesExcel = config.target === 'excel' || config.target === 'both';
  const includesSheets = config.target === 'sheets' || config.target === 'both';
  const canRunSheetsNow = includesSheets && hasLinkedSheet && hasSheetsToken;
  const needsLinkedSheet = includesSheets && !hasLinkedSheet;
  const needsSheetsAuthForToday =
    isDueNow && includesSheets && hasLinkedSheet && !hasSheetsToken;

  const friendlyTime = formatTime12h(scheduledTime);
  let nextRunLabel = 'Paused';
  if (config.enabled) {
    if (alreadySyncedToday) {
      nextRunLabel = `Tomorrow at ${friendlyTime}`;
    } else if (isDueNow) {
      nextRunLabel = needsSheetsAuthForToday
        ? `Due now (${friendlyTime}) · Reconnect Sheets`
        : `Running EOD sync (${friendlyTime})`;
    } else {
      nextRunLabel = `Today at ${friendlyTime}`;
    }
  }

  return {
    todayIso,
    currentHHMM,
    isDueNow,
    alreadySyncedToday,
    includesExcel,
    includesSheets,
    canRunSheetsNow,
    needsSheetsAuthForToday,
    needsLinkedSheet,
    nextRunLabel,
  };
}

export function formatEodTargetLabel(target: EodSyncTarget): string {
  if (target === 'excel') return 'Excel Workbook (.xlsx)';
  if (target === 'sheets') return 'Connected Google Sheet';
  return 'Excel (.xlsx) & Google Sheets';
}

// Columns that should be preserved strictly as text in Excel (never auto-cast to scientific notation or lose leading zeros)
const NUMERIC_COLUMN_HEADER_REGEX =
  /^(MRP|Trade Price|Trade Value|GST \(%\)|GST %|GST Amount|Order Value|Gross Order Value|Discount \(%\)|Discount Amount|Quantity|Free Qty|Unit Rate|Unit Price|Line Total|Visit Cadence Days|Cadence \(Days\)|Item Lines|Total Units|Latitude|Longitude|Row Count)/i;

function convertRowForExcel(
  headers: string[],
  row: string[]
): Array<string | number> {
  return row.map((cell, idx) => {
    const header = headers[idx] ?? '';
    const trimmed = String(cell ?? '').trim();
    if (!trimmed) return '';
    if (NUMERIC_COLUMN_HEADER_REGEX.test(header)) {
      const parsed = Number(trimmed);
      if (Number.isFinite(parsed)) {
        return parsed;
      }
    }
    return cell;
  });
}

function computeAutoColumnWidths(
  rows: Array<Array<string | number>>
): Array<{ wch: number }> {
  const maxLengths: number[] = [];
  for (const row of rows) {
    row.forEach((cell, idx) => {
      const len = String(cell ?? '').length;
      if ((maxLengths[idx] ?? 0) < len) {
        maxLengths[idx] = len;
      }
    });
  }
  return maxLengths.map((len) => ({
    wch: Math.min(44, Math.max(10, len + 3)),
  }));
}

export interface BuiltWorkspaceExcel {
  workbook: XLSX.WorkBook;
  tabs: SheetTabPayload[];
  totalRows: number;
  filename: string;
}

export function buildWorkspaceExcelWorkbook(params: {
  snapshot: WorkspaceSnapshot;
  companyName: string;
  companyAddress: string;
  generatedDateIso: string;
  generatedTimestamp: string;
  mode: 'manual' | 'eod';
}): BuiltWorkspaceExcel {
  const tabs = serializeWorkspaceToSheetTabs(params.snapshot);
  const totalRows = tabs.reduce(
    (sum, tab) => sum + Math.max(0, tab.rows.length - 1),
    0
  );

  const workbook = XLSX.utils.book_new();

  // 1. Summary cover sheet
  const summaryRows: Array<Array<string | number>> = [
    ['Company', params.companyName],
    ['Address', params.companyAddress],
    [
      'Export Type',
      params.mode === 'eod'
        ? 'End-of-Day Auto-Sync Backup'
        : 'Manual Full Workspace Export',
    ],
    ['Generated On', params.generatedTimestamp],
    ['Total Records', totalRows],
    [],
    ['Worksheet Tab', 'Row Count', 'Columns Included'],
    ...tabs.map((tab) => [
      tab.tabName,
      Math.max(0, tab.rows.length - 1),
      (tab.rows[0] ?? []).join(', '),
    ]),
  ];

  const summarySheet = XLSX.utils.aoa_to_sheet(summaryRows);
  summarySheet['!cols'] = computeAutoColumnWidths(summaryRows);
  XLSX.utils.book_append_sheet(workbook, summarySheet, 'Summary');

  // 2. All data tabs
  for (const tab of tabs) {
    const headerRow = tab.rows[0] ?? [];
    const dataRows = tab.rows.slice(1).map((r) => convertRowForExcel(headerRow, r));
    const sheetMatrix: Array<Array<string | number>> = [headerRow, ...dataRows];
    const ws = XLSX.utils.aoa_to_sheet(sheetMatrix);
    ws['!cols'] = computeAutoColumnWidths(sheetMatrix);
    // Excel sheet names max 31 chars
    const safeName = tab.tabName.slice(0, 31);
    XLSX.utils.book_append_sheet(workbook, ws, safeName);
  }

  const filename =
    params.mode === 'eod'
      ? `sangam-fieldline-eod-${params.generatedDateIso}.xlsx`
      : `sangam-fieldline-data-${params.generatedDateIso}.xlsx`;

  return {
    workbook,
    tabs,
    totalRows,
    filename,
  };
}

export function downloadWorkspaceExcelWorkbook(params: {
  snapshot: WorkspaceSnapshot;
  companyName: string;
  companyAddress: string;
  generatedDateIso: string;
  generatedTimestamp: string;
  mode: 'manual' | 'eod';
}): { filename: string; totalRows: number; tabCount: number } {
  const built = buildWorkspaceExcelWorkbook(params);
  XLSX.writeFile(built.workbook, built.filename, { compression: true });
  return {
    filename: built.filename,
    totalRows: built.totalRows,
    tabCount: built.tabs.length,
  };
}
