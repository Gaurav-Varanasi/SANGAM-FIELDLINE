import { ChangeEvent, DragEvent, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  FileSpreadsheet,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { Dealer, HQ, Route, UserProfile } from '../types';
import {
  BULK_DEALER_COLUMNS,
  BulkDealerParseSummary,
  BulkDealerPreparedPayload,
  downloadBulkDealerCsvTemplate,
  downloadBulkDealerErrorsCsv,
  downloadBulkDealerExcelTemplate,
  parseBulkDealerRows,
  readSpreadsheetFileToRows,
} from '../utils/bulkDealerUpload';

export interface BulkDealerImportResult {
  createdCount: number;
  filename: string;
}

interface BulkDealerUploadViewProps {
  adminUid: string;
  adminName: string;
  existingDealers: Dealer[];
  routes: Route[];
  hqs: HQ[];
  users: UserProfile[];
  onBulkCreateDealers: (params: {
    items: BulkDealerPreparedPayload[];
    filename: string;
    onProgress: (created: number, total: number) => void;
  }) => Promise<BulkDealerImportResult>;
  onNotify: (message: string) => void;
  onViewDealersInExplorer?: () => void;
}

type PreviewFilter = 'all' | 'ready' | 'warning' | 'error';

export function BulkDealerUploadView({
  adminUid,
  adminName,
  existingDealers,
  routes,
  hqs,
  users,
  onBulkCreateDealers,
  onNotify,
  onViewDealersInExplorer,
}: BulkDealerUploadViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [rawRows, setRawRows] = useState<Array<Record<string, unknown>> | null>(
    null
  );
  const [uploadedFileName, setUploadedFileName] = useState<string>('');
  const [parseError, setParseError] = useState<string | null>(null);
  const [readingFile, setReadingFile] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  const [defaultRouteId, setDefaultRouteId] = useState<string>('');
  const [defaultHqId, setDefaultHqId] = useState<string>('');
  const [skipDuplicates, setSkipDuplicates] = useState<boolean>(true);
  const [showColumnsGuide, setShowColumnsGuide] = useState<boolean>(false);

  const [excludedRowNumbers, setExcludedRowNumbers] = useState<Set<number>>(
    () => new Set()
  );
  const [previewFilter, setPreviewFilter] = useState<PreviewFilter>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');

  const [importing, setImporting] = useState(false);
  const [progress, setProgress] = useState<{ created: number; total: number }>({
    created: 0,
    total: 0,
  });
  const [lastImportResult, setLastImportResult] =
    useState<BulkDealerImportResult | null>(null);

  const usersById = useMemo(
    () => new Map(users.map((u) => [u.uid, u])),
    [users]
  );

  const summary: BulkDealerParseSummary | null = useMemo(() => {
    if (!rawRows) return null;
    return parseBulkDealerRows({
      rawRows,
      existingDealers,
      routes,
      hqs,
      users,
      adminUid,
      adminName,
      defaultRouteId,
      defaultHqId: defaultRouteId ? '' : defaultHqId,
    });
  }, [
    rawRows,
    existingDealers,
    routes,
    hqs,
    users,
    adminUid,
    adminName,
    defaultRouteId,
    defaultHqId,
  ]);

  const isRowSelectable = (row: {
    status: 'valid' | 'warning' | 'error';
    isDuplicate: boolean;
  }) => {
    if (row.status === 'error') return false;
    if (skipDuplicates && row.isDuplicate) return false;
    return true;
  };

  const selectedRows = useMemo(() => {
    if (!summary) return [];
    return summary.rows.filter(
      (row) => isRowSelectable(row) && !excludedRowNumbers.has(row.rowNumber)
    );
  }, [summary, skipDuplicates, excludedRowNumbers]);

  const filteredRows = useMemo(() => {
    if (!summary) return [];
    const q = searchQuery.trim().toLowerCase();
    return summary.rows.filter((row) => {
      if (previewFilter === 'ready') {
        if (!isRowSelectable(row)) return false;
      } else if (previewFilter === 'warning') {
        if (row.status !== 'warning') return false;
      } else if (previewFilter === 'error') {
        if (row.status !== 'error') return false;
      }
      if (!q) return true;
      return (
        row.payload.name.toLowerCase().includes(q) ||
        row.payload.contactName.toLowerCase().includes(q) ||
        row.payload.city.toLowerCase().includes(q) ||
        row.payload.code.toLowerCase().includes(q) ||
        row.payload.routeName.toLowerCase().includes(q) ||
        row.payload.hqName.toLowerCase().includes(q) ||
        row.payload.phone.toLowerCase().includes(q)
      );
    });
  }, [summary, previewFilter, searchQuery, skipDuplicates]);

  const handleDownloadExcelTemplate = () => {
    const file = downloadBulkDealerExcelTemplate({ routes, hqs, users });
    onNotify(`Downloaded Excel template (${file}) with live Routes & HQs reference.`);
  };

  const handleDownloadCsvTemplate = () => {
    const file = downloadBulkDealerCsvTemplate({ routes, hqs });
    onNotify(`Downloaded CSV template (${file}).`);
  };

  const processSelectedFile = async (file: File) => {
    setParseError(null);
    setLastImportResult(null);
    const ext = file.name.toLowerCase().split('.').pop() ?? '';
    if (!['xlsx', 'xls', 'csv'].includes(ext)) {
      setParseError(
        'Unsupported file type. Please upload an Excel (.xlsx, .xls) or CSV (.csv) file.'
      );
      return;
    }

    setReadingFile(true);
    try {
      const rows = await readSpreadsheetFileToRows(file);
      if (rows.length === 0) {
        setParseError(
          'No data rows were found in this file. Fill in the template and try again.'
        );
        setRawRows(null);
        setUploadedFileName('');
        return;
      }
      setRawRows(rows);
      setUploadedFileName(file.name);
      setExcludedRowNumbers(new Set());
      setPreviewFilter('all');
      setSearchQuery('');
    } catch (err) {
      setParseError(
        err instanceof Error
          ? `Could not read spreadsheet: ${err.message}`
          : 'Could not read the selected file. Please verify it is a valid .xlsx or .csv file.'
      );
      setRawRows(null);
      setUploadedFileName('');
    } finally {
      setReadingFile(false);
    }
  };

  const handleFileInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      void processSelectedFile(file);
    }
    e.target.value = '';
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void processSelectedFile(file);
    }
  };

  const handleToggleRow = (rowNumber: number) => {
    setExcludedRowNumbers((prev) => {
      const next = new Set(prev);
      if (next.has(rowNumber)) {
        next.delete(rowNumber);
      } else {
        next.add(rowNumber);
      }
      return next;
    });
  };

  const handleSelectAllReady = () => {
    setExcludedRowNumbers(new Set());
  };

  const handleDeselectAll = () => {
    if (!summary) return;
    setExcludedRowNumbers(new Set(summary.rows.map((r) => r.rowNumber)));
  };

  const handleClearFile = () => {
    setRawRows(null);
    setUploadedFileName('');
    setParseError(null);
    setExcludedRowNumbers(new Set());
    setPreviewFilter('all');
    setSearchQuery('');
    setLastImportResult(null);
  };

  const handleCommitImport = async () => {
    if (importing || selectedRows.length === 0) return;
    setImporting(true);
    setParseError(null);
    setProgress({ created: 0, total: selectedRows.length });
    try {
      const result = await onBulkCreateDealers({
        items: selectedRows.map((r) => r.payload),
        filename: uploadedFileName || 'bulk-dealers-upload',
        onProgress: (created, total) => setProgress({ created, total }),
      });
      setLastImportResult(result);
      setRawRows(null);
      setUploadedFileName('');
      setExcludedRowNumbers(new Set());
    } catch (err) {
      setParseError(
        err instanceof Error
          ? err.message
          : 'Failed to create dealers. Please check your connection and try again.'
      );
    } finally {
      setImporting(false);
    }
  };

  const selectedDefaultRoute = useMemo(
    () => routes.find((r) => r.id === defaultRouteId) ?? null,
    [routes, defaultRouteId]
  );

  return (
    <section
      aria-label="Bulk dealer creation"
      data-testid="admin-bulk-dealers-view"
      className="space-y-6"
    >
      {/* Completion banner */}
      {lastImportResult && (
        <div
          role="status"
          className="border border-emerald-200 bg-emerald-50/70 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        >
          <div className="flex items-start gap-3">
            <CheckCircle2
              className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <div>
              <h3 className="text-sm font-semibold text-emerald-950">
                Created {lastImportResult.createdCount} dealer
                {lastImportResult.createdCount === 1 ? '' : 's'} successfully
              </h3>
              <p className="text-xs text-emerald-800 mt-1">
                Imported from <span className="font-mono">{lastImportResult.filename}</span>{' '}
                and synced across assigned routes, HQs, and salesperson accounts.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {onViewDealersInExplorer && (
              <button
                type="button"
                onClick={onViewDealersInExplorer}
                className="px-3.5 py-2 text-xs font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 transition-colors whitespace-nowrap"
              >
                View Dealers
              </button>
            )}
            <button
              type="button"
              onClick={() => setLastImportResult(null)}
              className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:border-slate-400 transition-colors whitespace-nowrap"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Step 1: Template Download */}
      <div className="border border-slate-200 rounded-xl bg-white p-5 sm:p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-medium text-slate-500">Step 1 · Template</p>
            <h2 className="text-base font-semibold text-slate-900">
              Download Multiple Dealers Template
            </h2>
            <p className="text-sm text-slate-600 max-w-2xl">
              Fill in your dealer list offline using Excel or CSV. The Excel workbook
              includes a live <span className="font-medium text-slate-800">Routes &amp; HQs Reference</span>{' '}
              sheet with your organization&apos;s exact Route Codes ({routes.length}) and HQ Codes ({hqs.length}).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              data-testid="download-bulk-dealer-xlsx-btn"
              onClick={handleDownloadExcelTemplate}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              <FileSpreadsheet className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Download Excel Template (.xlsx)</span>
            </button>
            <button
              type="button"
              data-testid="download-bulk-dealer-csv-btn"
              onClick={handleDownloadCsvTemplate}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 hover:border-slate-400 transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>CSV Template</span>
            </button>
          </div>
        </div>

        <div className="pt-3 border-t border-slate-100">
          <button
            type="button"
            onClick={() => setShowColumnsGuide((v) => !v)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 transition-colors"
          >
            <span>
              {showColumnsGuide ? 'Hide' : 'View'} template columns ({BULK_DEALER_COLUMNS.length}{' '}
              fields · 3 required)
            </span>
            {showColumnsGuide ? (
              <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
            )}
          </button>

          {showColumnsGuide && (
            <div className="mt-3 overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
                    <th className="py-2.5 px-3 font-medium">Column Header</th>
                    <th className="py-2.5 px-3 font-medium">Rule</th>
                    <th className="py-2.5 px-3 font-medium">Example</th>
                    <th className="py-2.5 px-3 font-medium">Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {BULK_DEALER_COLUMNS.map((col) => (
                    <tr key={col.key} className="hover:bg-slate-50/60">
                      <td className="py-2 px-3 font-medium text-slate-900 whitespace-nowrap">
                        {col.header}
                      </td>
                      <td className="py-2 px-3 whitespace-nowrap">
                        <span
                          className={
                            col.required
                              ? 'font-medium text-slate-900'
                              : 'text-slate-500'
                          }
                        >
                          {col.required ? 'Required' : 'Optional'}
                        </span>
                      </td>
                      <td className="py-2 px-3 font-mono text-slate-600 whitespace-nowrap">
                        {col.example || 'Auto-generated'}
                      </td>
                      <td className="py-2 px-3 text-slate-600">{col.description}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Step 2: Upload & Default Assignment */}
      <div className="border border-slate-200 rounded-xl bg-white p-5 sm:p-6 space-y-5">
        <div className="space-y-1">
          <p className="text-xs font-medium text-slate-500">Step 2 · Upload &amp; Defaults</p>
          <h2 className="text-base font-semibold text-slate-900">
            Upload Filled Dealer Sheet
          </h2>
          <p className="text-sm text-slate-600">
            Upload your completed <span className="font-mono text-xs">.xlsx</span>,{' '}
            <span className="font-mono text-xs">.xls</span>, or{' '}
            <span className="font-mono text-xs">.csv</span> file to validate every row
            before creating dealers.
          </p>
        </div>

        {/* Optional Default Fallback Route & HQ */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label
              htmlFor="bulk-dealer-default-route"
              className="block text-xs font-medium text-slate-700 mb-1.5"
            >
              Default Route for rows left blank (optional)
            </label>
            <select
              id="bulk-dealer-default-route"
              value={defaultRouteId}
              onChange={(e) => {
                setDefaultRouteId(e.target.value);
                if (e.target.value) setDefaultHqId('');
              }}
              className="w-full px-3 py-2 text-xs text-slate-900 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
            >
              <option value="">None — use Route column from sheet only</option>
              {routes.map((r) => {
                const repName = r.assignedUserId
                  ? usersById.get(r.assignedUserId)?.displayName || r.assignedUserName
                  : '';
                return (
                  <option key={r.id} value={r.id}>
                    {r.code} — {r.name} ({r.hqName}
                    {repName ? ` · ${repName}` : ''})
                  </option>
                );
              })}
            </select>
            {selectedDefaultRoute && (
              <p className="text-[11px] text-slate-500 mt-1">
                Blank-route rows will inherit HQ{' '}
                <span className="font-medium text-slate-700">
                  {selectedDefaultRoute.hqName}
                </span>{' '}
                and route owner.
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="bulk-dealer-default-hq"
              className="block text-xs font-medium text-slate-700 mb-1.5"
            >
              Default HQ when no Route is assigned (optional)
            </label>
            <select
              id="bulk-dealer-default-hq"
              value={defaultHqId}
              disabled={Boolean(defaultRouteId)}
              onChange={(e) => setDefaultHqId(e.target.value)}
              className="w-full px-3 py-2 text-xs text-slate-900 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none disabled:bg-slate-50 disabled:text-slate-400"
            >
              <option value="">
                {defaultRouteId
                  ? 'Inherited automatically from Default Route'
                  : 'None — use HQ column from sheet only'}
              </option>
              {hqs.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.code} — {h.name} ({h.city})
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* File Dropzone */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          className={`border border-dashed rounded-xl p-6 sm:p-8 text-center transition-colors ${
            isDragging
              ? 'border-slate-900 bg-slate-50'
              : 'border-slate-300 bg-slate-50/40 hover:border-slate-400'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            data-testid="bulk-dealer-file-input"
            onChange={handleFileInputChange}
            className="hidden"
          />
          <Upload
            className="w-7 h-7 text-slate-400 mx-auto mb-2.5"
            aria-hidden="true"
          />
          {uploadedFileName ? (
            <div className="space-y-2">
              <p className="text-sm font-medium text-slate-900">
                Loaded file: <span className="font-mono text-xs">{uploadedFileName}</span>
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  disabled={importing || readingFile}
                  onClick={() => fileInputRef.current?.click()}
                  className="px-3.5 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-lg hover:border-slate-500 transition-colors"
                >
                  Choose Different File
                </button>
                <button
                  type="button"
                  disabled={importing}
                  onClick={handleClearFile}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-red-700 bg-white border border-red-200 rounded-lg hover:bg-red-50 transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Clear</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              <p className="text-sm font-medium text-slate-900">
                {readingFile
                  ? 'Reading spreadsheet...'
                  : 'Drag and drop your filled Excel or CSV file here'}
              </p>
              <p className="text-xs text-slate-500">
                Supports .xlsx, .xls, and .csv files · Reads the &ldquo;Dealers Template&rdquo; sheet automatically
              </p>
              <div className="pt-1">
                <button
                  type="button"
                  disabled={readingFile}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 transition-colors"
                >
                  <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Select File to Upload</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {parseError && (
          <div
            role="alert"
            className="flex items-start gap-2.5 p-3.5 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg"
          >
            <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{parseError}</span>
          </div>
        )}
      </div>

      {/* Step 3: Validation Preview & Commit */}
      {summary && (
        <div className="border border-slate-200 rounded-xl bg-white overflow-hidden">
          <div className="p-5 sm:p-6 border-b border-slate-200 space-y-5">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div>
                <p className="text-xs font-medium text-slate-500">
                  Step 3 · Review &amp; Create
                </p>
                <h2 className="text-base font-semibold text-slate-900 mt-0.5">
                  Validation Preview ({summary.totalRows} row
                  {summary.totalRows === 1 ? '' : 's'})
                </h2>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                {summary.errorCount > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      const file = downloadBulkDealerErrorsCsv(summary.rows);
                      onNotify(`Downloaded ${summary.errorCount} error rows to ${file}.`);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-red-700 bg-white border border-red-200 rounded-lg hover:bg-red-50 transition-colors whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Download Errors CSV ({summary.errorCount})</span>
                  </button>
                )}

                <button
                  type="button"
                  data-testid="commit-bulk-dealers-btn"
                  disabled={importing || selectedRows.length === 0}
                  onClick={() => void handleCommitImport()}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
                >
                  <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                  <span>
                    {importing
                      ? `Creating ${progress.created} / ${progress.total}...`
                      : `Create ${selectedRows.length} Dealer${selectedRows.length === 1 ? '' : 's'}`}
                  </span>
                </button>
              </div>
            </div>

            {/* 4-column Summary KPI Strip */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
              <div className="border border-slate-200 rounded-lg p-3.5">
                <p className="text-xs text-slate-500">Total Rows</p>
                <p className="text-xl font-semibold text-slate-900 font-mono tabular-nums mt-1">
                  {summary.totalRows}
                </p>
              </div>
              <div className="border border-slate-200 rounded-lg p-3.5">
                <p className="text-xs text-slate-500">Selected to Create</p>
                <p className="text-xl font-semibold text-emerald-700 font-mono tabular-nums mt-1">
                  {selectedRows.length}
                </p>
              </div>
              <div className="border border-slate-200 rounded-lg p-3.5">
                <p className="text-xs text-slate-500">Warnings / Duplicates</p>
                <p className="text-xl font-semibold text-amber-700 font-mono tabular-nums mt-1">
                  {summary.warningCount}
                </p>
              </div>
              <div className="border border-slate-200 rounded-lg p-3.5">
                <p className="text-xs text-slate-500">Rows with Errors</p>
                <p className="text-xl font-semibold text-red-700 font-mono tabular-nums mt-1">
                  {summary.errorCount}
                </p>
              </div>
            </div>

            {/* Progress bar while importing */}
            {importing && progress.total > 0 && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs text-slate-600">
                  <span>Saving dealers to Firestore...</span>
                  <span className="font-mono tabular-nums">
                    {progress.created} / {progress.total} (
                    {Math.round((progress.created / progress.total) * 100)}%)
                  </span>
                </div>
                <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-emerald-600 transition-all duration-200"
                    style={{
                      width: `${Math.min(
                        100,
                        Math.round((progress.created / progress.total) * 100)
                      )}%`,
                    }}
                  />
                </div>
              </div>
            )}

            {/* Filter Controls */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pt-1">
              <div className="flex flex-wrap items-center gap-3">
                <div className="inline-flex border border-slate-200 rounded-lg p-0.5 bg-slate-50">
                  {(
                    [
                      { id: 'all', label: `All (${summary.totalRows})` },
                      {
                        id: 'ready',
                        label: `Ready (${summary.rows.filter(isRowSelectable).length})`,
                      },
                      { id: 'warning', label: `Warnings (${summary.warningCount})` },
                      { id: 'error', label: `Errors (${summary.errorCount})` },
                    ] as Array<{ id: PreviewFilter; label: string }>
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setPreviewFilter(tab.id)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                        previewFilter === tab.id
                          ? 'bg-white text-slate-900 shadow-2xs'
                          : 'text-slate-500 hover:text-slate-900'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={skipDuplicates}
                    onChange={(e) => setSkipDuplicates(e.target.checked)}
                    className="rounded border-slate-300 text-slate-900 focus:ring-slate-500"
                  />
                  <span>Skip duplicate Name + City ({summary.duplicateCount})</span>
                </label>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative sm:w-56">
                  <Search
                    className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Filter preview rows..."
                    className="w-full pl-8 pr-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleSelectAllReady}
                  className="px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 transition-colors whitespace-nowrap"
                >
                  Select All Valid
                </button>
                <button
                  type="button"
                  onClick={handleDeselectAll}
                  className="px-2.5 py-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 transition-colors whitespace-nowrap"
                >
                  Deselect All
                </button>
              </div>
            </div>
          </div>

          {/* Preview Data Table */}
          <div className="overflow-x-auto">
            {filteredRows.length === 0 ? (
              <p className="py-10 text-center text-sm text-slate-500">
                No rows match the current filter.
              </p>
            ) : (
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                    <th className="py-2.5 pl-4 pr-2 w-10">
                      <span className="sr-only">Include</span>
                    </th>
                    <th className="py-2.5 px-2 font-medium w-14">Row</th>
                    <th className="py-2.5 px-3 font-medium">Code</th>
                    <th className="py-2.5 px-3 font-medium">Dealer &amp; Contact</th>
                    <th className="py-2.5 px-3 font-medium">City / Phone</th>
                    <th className="py-2.5 px-3 font-medium">Route · HQ · Owner</th>
                    <th className="py-2.5 px-3 font-medium">Terms</th>
                    <th className="py-2.5 pl-3 pr-4 font-medium">Validation</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {filteredRows.map((row) => {
                    const selectable = isRowSelectable(row);
                    const checked =
                      selectable && !excludedRowNumbers.has(row.rowNumber);
                    return (
                      <tr
                        key={row.rowNumber}
                        className={
                          row.status === 'error'
                            ? 'bg-red-50/40'
                            : row.status === 'warning'
                              ? 'bg-amber-50/30'
                              : 'hover:bg-slate-50/60'
                        }
                      >
                        <td className="py-2.5 pl-4 pr-2 align-top">
                          <input
                            type="checkbox"
                            disabled={!selectable || importing}
                            checked={checked}
                            onChange={() => handleToggleRow(row.rowNumber)}
                            aria-label={`Select row ${row.rowNumber}`}
                            className="mt-0.5 rounded border-slate-300 text-slate-900 focus:ring-slate-500 disabled:opacity-40"
                          />
                        </td>
                        <td className="py-2.5 px-2 align-top font-mono tabular-nums text-slate-500">
                          #{row.rowNumber}
                        </td>
                        <td className="py-2.5 px-3 align-top font-mono tabular-nums text-slate-700 whitespace-nowrap">
                          {row.payload.code || '—'}
                        </td>
                        <td className="py-2.5 px-3 align-top">
                          <div className="font-medium text-slate-900">
                            {row.payload.name || <span className="text-red-600">Missing name</span>}
                          </div>
                          <div className="text-slate-500 mt-0.5">
                            {row.payload.contactName || (
                              <span className="text-red-600">Missing contact</span>
                            )}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 align-top">
                          <div className="text-slate-900">
                            {row.payload.city || <span className="text-red-600">Missing city</span>}
                          </div>
                          {row.payload.phone && (
                            <div className="font-mono text-[11px] text-slate-500 mt-0.5">
                              {row.payload.phone}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 align-top">
                          <div className="text-slate-900">{row.payload.routeName}</div>
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            {row.payload.hqName} · {row.payload.ownerName}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 align-top whitespace-nowrap text-slate-600">
                          <div>
                            {row.payload.tier} · {row.payload.creditStatus}
                          </div>
                          <div className="font-mono tabular-nums text-[11px] text-slate-500 mt-0.5">
                            Every {row.payload.visitCadenceDays}d
                            {row.payload.latitude !== null &&
                            row.payload.longitude !== null
                              ? ' · GPS'
                              : ''}
                          </div>
                        </td>
                        <td className="py-2.5 pl-3 pr-4 align-top max-w-xs">
                          {row.status === 'valid' && (
                            <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                              <span>Ready</span>
                            </span>
                          )}
                          {row.status === 'warning' && (
                            <div className="space-y-1 text-amber-800">
                              <div className="inline-flex items-center gap-1 font-medium">
                                <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                <span>
                                  {skipDuplicates && row.isDuplicate
                                    ? 'Skipped (Duplicate)'
                                    : 'Warning'}
                                </span>
                              </div>
                              {row.warnings.map((w, idx) => (
                                <p key={idx} className="text-[11px] leading-snug">
                                  {w}
                                </p>
                              ))}
                            </div>
                          )}
                          {row.status === 'error' && (
                            <div className="space-y-1 text-red-700">
                              <div className="inline-flex items-center gap-1 font-medium">
                                <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                <span>Cannot Import</span>
                              </div>
                              {row.errors.map((e, idx) => (
                                <p key={idx} className="text-[11px] leading-snug">
                                  {e}
                                </p>
                              ))}
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
