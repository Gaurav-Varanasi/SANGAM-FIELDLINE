import { SheetTabName, SheetTabPayload } from '../utils/sheetsSync';
import {
  ArchiveSheetTabPayload,
  mergeArchiveSheetRows,
} from '../utils/monthlyArchive';

const SHEETS_API_BASE = 'https://sheets.googleapis.com/v4/spreadsheets';

export interface SpreadsheetInfo {
  spreadsheetId: string;
  title: string;
  spreadsheetUrl: string;
  sheetTitles: string[];
}

interface SheetsApiErrorBody {
  error?: {
    code?: number;
    message?: string;
    status?: string;
  };
}

async function sheetsFetch<T>(
  url: string,
  accessToken: string,
  init?: RequestInit
): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });

  if (!response.ok) {
    let message = `Google Sheets request failed (${response.status}).`;
    try {
      const body = (await response.json()) as SheetsApiErrorBody;
      if (body.error?.message) {
        message = body.error.message;
      }
    } catch {
      // Fallback to status text
    }
    const err = new Error(message) as Error & { status?: number };
    err.status = response.status;
    throw err;
  }

  return (await response.json()) as T;
}

export async function getSpreadsheetMetadata(
  spreadsheetId: string,
  accessToken: string
): Promise<SpreadsheetInfo> {
  const data = await sheetsFetch<{
    spreadsheetId: string;
    spreadsheetUrl?: string;
    properties?: { title?: string };
    sheets?: Array<{ properties?: { title?: string } }>;
  }>(
    `${SHEETS_API_BASE}/${encodeURIComponent(
      spreadsheetId
    )}?fields=spreadsheetId,spreadsheetUrl,properties.title,sheets.properties.title`,
    accessToken
  );

  return {
    spreadsheetId: data.spreadsheetId,
    title: data.properties?.title || 'Untitled Spreadsheet',
    spreadsheetUrl:
      data.spreadsheetUrl ||
      `https://docs.google.com/spreadsheets/d/${data.spreadsheetId}/edit`,
    sheetTitles: (data.sheets ?? [])
      .map((s) => s.properties?.title)
      .filter((t): t is string => Boolean(t)),
  };
}

export async function createFieldlineSpreadsheet(
  title: string,
  tabNames: SheetTabName[],
  accessToken: string
): Promise<SpreadsheetInfo> {
  const data = await sheetsFetch<{
    spreadsheetId: string;
    spreadsheetUrl?: string;
    properties?: { title?: string };
    sheets?: Array<{ properties?: { title?: string } }>;
  }>(SHEETS_API_BASE, accessToken, {
    method: 'POST',
    body: JSON.stringify({
      properties: { title },
      sheets: tabNames.map((name) => ({
        properties: { title: name },
      })),
    }),
  });

  return {
    spreadsheetId: data.spreadsheetId,
    title: data.properties?.title || title,
    spreadsheetUrl:
      data.spreadsheetUrl ||
      `https://docs.google.com/spreadsheets/d/${data.spreadsheetId}/edit`,
    sheetTitles: (data.sheets ?? [])
      .map((s) => s.properties?.title)
      .filter((t): t is string => Boolean(t)),
  };
}

async function ensureTabsExist(
  spreadsheetId: string,
  existingTitles: string[],
  requiredTabs: string[],
  accessToken: string
): Promise<void> {
  const missing = requiredTabs.filter((t) => !existingTitles.includes(t));
  if (missing.length === 0) return;

  await sheetsFetch(
    `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}:batchUpdate`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        requests: missing.map((title) => ({
          addSheet: {
            properties: { title },
          },
        })),
      }),
    }
  );
}

export async function pushTabsToSpreadsheet(
  spreadsheetId: string,
  tabs: SheetTabPayload[],
  accessToken: string
): Promise<SpreadsheetInfo> {
  // Always inspect actual sheet metadata first instead of assuming tab names
  const meta = await getSpreadsheetMetadata(spreadsheetId, accessToken);
  await ensureTabsExist(
    spreadsheetId,
    meta.sheetTitles,
    tabs.map((t) => t.tabName),
    accessToken
  );

  // Clear existing ranges before writing fresh rows so stale trailing rows never remain
  await sheetsFetch(
    `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}/values:batchClear`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        ranges: tabs.map((t) => `'${t.tabName}'!A1:Z10000`),
      }),
    }
  );

  await sheetsFetch(
    `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}/values:batchUpdate`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        valueInputOption: 'USER_ENTERED',
        data: tabs.map((t) => ({
          range: `'${t.tabName}'!A1`,
          majorDimension: 'ROWS',
          values: t.rows,
        })),
      }),
    }
  );

  return getSpreadsheetMetadata(spreadsheetId, accessToken);
}

export async function pullTabsFromSpreadsheet(
  spreadsheetId: string,
  requestedTabs: SheetTabName[],
  accessToken: string
): Promise<{
  meta: SpreadsheetInfo;
  tabData: Partial<Record<SheetTabName, string[][]>>;
}> {
  // Always inspect spreadsheet metadata first to determine which tabs actually exist
  const meta = await getSpreadsheetMetadata(spreadsheetId, accessToken);
  const availableTabs = requestedTabs.filter((tab) =>
    meta.sheetTitles.includes(tab)
  );

  if (availableTabs.length === 0) {
    return { meta, tabData: {} };
  }

  const queryParams = availableTabs
    .map((tab) => `ranges=${encodeURIComponent(`'${tab}'!A1:Z10000`)}`)
    .join('&');

  const response = await sheetsFetch<{
    valueRanges?: Array<{
      range?: string;
      values?: string[][];
    }>;
  }>(
    `${SHEETS_API_BASE}/${encodeURIComponent(
      spreadsheetId
    )}/values:batchGet?${queryParams}`,
    accessToken
  );

  const tabData: Partial<Record<SheetTabName, string[][]>> = {};
  (response.valueRanges ?? []).forEach((vr, idx) => {
    const tabName = availableTabs[idx];
    if (tabName && Array.isArray(vr.values)) {
      tabData[tabName] = vr.values;
    }
  });

  return { meta, tabData };
}

export interface AppendArchiveResult {
  meta: SpreadsheetInfo;
  appendedRows: number;
  updatedRows: number;
  totalArchivedRows: number;
  tabsUpdated: string[];
}

/**
 * Safely appends prior-month visits, order items, and completed follow-ups into
 * dedicated long-term archive tabs (Archive_Visits, Archive_OrderItems, Archive_FollowUps)
 * without overwriting or losing any previously archived months.
 */
export async function appendArchiveTabsToSpreadsheet(
  spreadsheetId: string,
  archiveTabs: ArchiveSheetTabPayload[],
  accessToken: string
): Promise<AppendArchiveResult> {
  const nonEmptyTabs = archiveTabs.filter((t) => t.dataRows.length > 0);
  const initialMeta = await getSpreadsheetMetadata(spreadsheetId, accessToken);

  if (nonEmptyTabs.length === 0) {
    return {
      meta: initialMeta,
      appendedRows: 0,
      updatedRows: 0,
      totalArchivedRows: 0,
      tabsUpdated: [],
    };
  }

  // 1. Ensure archive tabs exist in the connected spreadsheet
  const preExistingTabs = nonEmptyTabs.filter((t) =>
    initialMeta.sheetTitles.includes(t.tabName)
  );
  await ensureTabsExist(
    spreadsheetId,
    initialMeta.sheetTitles,
    nonEmptyTabs.map((t) => t.tabName),
    accessToken
  );

  // 2. Read existing rows from any archive tab that already exists so previous months are preserved
  const existingValuesByTab = new Map<string, string[][]>();
  if (preExistingTabs.length > 0) {
    const queryParams = preExistingTabs
      .map((t) => `ranges=${encodeURIComponent(`'${t.tabName}'!A1:Z50000`)}`)
      .join('&');
    const existingRes = await sheetsFetch<{
      valueRanges?: Array<{ values?: string[][] }>;
    }>(
      `${SHEETS_API_BASE}/${encodeURIComponent(
        spreadsheetId
      )}/values:batchGet?${queryParams}`,
      accessToken
    );
    (existingRes.valueRanges ?? []).forEach((vr, idx) => {
      const tab = preExistingTabs[idx];
      if (tab && Array.isArray(vr.values)) {
        existingValuesByTab.set(tab.tabName, vr.values);
      }
    });
  }

  // 3. Merge existing archived rows with incoming prior-month rows (deduplicated by ID)
  let appendedRows = 0;
  let updatedRows = 0;
  let totalArchivedRows = 0;
  const updateData: Array<{
    range: string;
    majorDimension: 'ROWS';
    values: string[][];
  }> = [];

  for (const tab of nonEmptyTabs) {
    const merged = mergeArchiveSheetRows({
      existingSheetValues: existingValuesByTab.get(tab.tabName),
      headers: tab.headers,
      incomingRows: tab.dataRows,
      keyColumns: tab.keyColumns,
    });
    appendedRows += merged.appendedCount;
    updatedRows += merged.updatedCount;
    totalArchivedRows += Math.max(0, merged.mergedMatrix.length - 1);
    updateData.push({
      range: `'${tab.tabName}'!A1`,
      majorDimension: 'ROWS',
      values: merged.mergedMatrix,
    });
  }

  // 4. Write merged archive matrices back and verify Google Sheets accepted all rows
  const writeRes = await sheetsFetch<{
    totalUpdatedRows?: number;
  }>(
    `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}/values:batchUpdate`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        valueInputOption: 'USER_ENTERED',
        data: updateData,
      }),
    }
  );

  if (
    typeof writeRes.totalUpdatedRows === 'number' &&
    writeRes.totalUpdatedRows < nonEmptyTabs.length
  ) {
    throw new Error(
      'Google Sheets did not confirm archive row writes. Firestore records were kept untouched.'
    );
  }

  const finalMeta = await getSpreadsheetMetadata(spreadsheetId, accessToken);
  return {
    meta: finalMeta,
    appendedRows,
    updatedRows,
    totalArchivedRows,
    tabsUpdated: nonEmptyTabs.map((t) => t.tabName),
  };
}

