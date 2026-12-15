import * as XLSX from 'xlsx';
import { Dealer, DealerTier, HQ, Route, UserProfile } from '../types';
import {
  FIELD_LIMITS,
  generateNextDealerCode,
  parseGpsCoordinatePair,
  sanitizeText,
} from './visitLogic';

export interface BulkDealerTemplateColumn {
  key: string;
  header: string;
  required: boolean;
  example: string;
  description: string;
}

export const BULK_DEALER_COLUMNS: readonly BulkDealerTemplateColumn[] = [
  {
    key: 'name',
    header: 'Dealer Name *',
    required: true,
    example: 'Shree Dhanvantari Medicals',
    description: 'Pharmacy, stockist, or distributor name (1–120 chars).',
  },
  {
    key: 'contactName',
    header: 'Contact Person *',
    required: true,
    example: 'Ramesh Agarwal',
    description: 'Primary owner or buyer contact name (1–100 chars).',
  },
  {
    key: 'city',
    header: 'City *',
    required: true,
    example: 'Varanasi',
    description: 'City or town name (1–80 chars).',
  },
  {
    key: 'phone',
    header: 'Phone',
    required: false,
    example: '9839012345',
    description: '10-digit mobile or landline number (max 40 chars).',
  },
  {
    key: 'email',
    header: 'Email',
    required: false,
    example: 'dhanvantari.med@example.com',
    description: 'Optional dealer email address (max 160 chars).',
  },
  {
    key: 'address',
    header: 'Address',
    required: false,
    example: 'Shop 12, Godowlia Main Road',
    description: 'Full shop/clinic street address (max 200 chars).',
  },
  {
    key: 'route',
    header: 'Route Code or Name',
    required: false,
    example: 'RT-101',
    description:
      'Existing Route Code or Name (see Routes & HQs Reference sheet). Auto-fills HQ and salesperson owner.',
  },
  {
    key: 'hq',
    header: 'HQ Code or Name',
    required: false,
    example: 'HQ-01',
    description:
      'Optional HQ Code or Name if no Route is given. Ignored when Route is matched (uses Route HQ).',
  },
  {
    key: 'tier',
    header: 'Tier',
    required: false,
    example: 'Gold',
    description: 'Allowed values: Platinum, Gold, Standard (defaults to Standard).',
  },
  {
    key: 'creditStatus',
    header: 'Credit Status',
    required: false,
    example: 'Good',
    description: 'Allowed values: Good, Review (defaults to Good).',
  },
  {
    key: 'visitCadenceDays',
    header: 'Visit Cadence (Days)',
    required: false,
    example: '14',
    description: 'Whole number between 1 and 180 (defaults to 14).',
  },
  {
    key: 'latitude',
    header: 'Latitude',
    required: false,
    example: '25.3176',
    description: 'Optional GPS latitude (-90 to 90). Must be paired with Longitude.',
  },
  {
    key: 'longitude',
    header: 'Longitude',
    required: false,
    example: '82.9739',
    description: 'Optional GPS longitude (-180 to 180). Must be paired with Latitude.',
  },
  {
    key: 'code',
    header: 'Dealer Code',
    required: false,
    example: '',
    description: 'Optional unique code (2–32 chars). Leave blank to auto-generate DLR-XXXX.',
  },
  {
    key: 'notes',
    header: 'Notes',
    required: false,
    example: 'Prefers morning visits before 11 AM',
    description: 'Optional internal notes (max 1000 chars).',
  },
] as const;

export interface BulkDealerPreparedPayload {
  code: string;
  name: string;
  contactName: string;
  phone: string;
  email: string;
  city: string;
  address: string;
  latitude: number | null;
  longitude: number | null;
  routeId: string;
  routeName: string;
  hqId: string;
  hqName: string;
  tier: DealerTier;
  creditStatus: 'Good' | 'Review';
  visitCadenceDays: number;
  productIds: string[];
  notes: string;
  ownerId: string;
  ownerName: string;
}

export type BulkDealerRowStatus = 'valid' | 'warning' | 'error';

export interface BulkDealerParsedRow {
  rowNumber: number;
  status: BulkDealerRowStatus;
  errors: string[];
  warnings: string[];
  isDuplicate: boolean;
  payload: BulkDealerPreparedPayload;
  rawRouteInput: string;
  rawHqInput: string;
}

export interface BulkDealerParseSummary {
  rows: BulkDealerParsedRow[];
  totalRows: number;
  validCount: number;
  warningCount: number;
  errorCount: number;
  duplicateCount: number;
}

const VALID_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;

function normalizeHeaderKey(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[*()[\]]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

const HEADER_ALIASES: Record<string, string[]> = {
  name: [
    'dealer_name',
    'dealer',
    'party_name',
    'party',
    'shop_name',
    'pharmacy_name',
    'chemist_name',
    'account_name',
    'name',
  ],
  contactName: [
    'contact_person',
    'contact_name',
    'contact',
    'owner_name',
    'proprietor',
    'person',
  ],
  city: ['city', 'town', 'location', 'district'],
  phone: ['phone', 'mobile', 'phone_number', 'mobile_number', 'contact_no', 'tel'],
  email: ['email', 'email_id', 'email_address', 'mail'],
  address: ['address', 'street_address', 'full_address', 'shop_address'],
  route: [
    'route_code_or_name',
    'route_code',
    'route_name',
    'route',
    'beat',
    'beat_code',
    'beat_name',
    'route_id',
  ],
  hq: ['hq_code_or_name', 'hq_code', 'hq_name', 'hq', 'headquarters', 'hq_id'],
  tier: ['tier', 'dealer_tier', 'category', 'grade'],
  creditStatus: ['credit_status', 'credit', 'payment_status'],
  visitCadenceDays: [
    'visit_cadence_days',
    'visit_cadence',
    'cadence_days',
    'cadence',
    'visit_frequency',
    'frequency_days',
  ],
  latitude: ['latitude', 'lat', 'gps_lat'],
  longitude: ['longitude', 'lng', 'lon', 'long', 'gps_lng'],
  code: ['dealer_code', 'party_code', 'code'],
  notes: ['notes', 'remarks', 'comment', 'comments'],
};

function resolveCanonicalField(header: string): string | null {
  const normalized = normalizeHeaderKey(header);
  if (!normalized) return null;
  for (const [canonical, aliases] of Object.entries(HEADER_ALIASES)) {
    if (aliases.includes(normalized)) {
      return canonical;
    }
  }
  return null;
}

function cellToString(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : '';
  }
  return String(value).trim();
}

function normalizeLookup(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ');
}

function normalizeDuplicateKey(name: string, city: string): string {
  return `${normalizeLookup(name)}||${normalizeLookup(city)}`;
}

function parseTier(raw: string): { value: DealerTier; warning?: string } {
  const cleaned = raw.trim().toLowerCase();
  if (!cleaned) return { value: 'Standard' };
  if (cleaned === 'platinum' || cleaned === 'plat' || cleaned === 'a') {
    return { value: 'Platinum' };
  }
  if (cleaned === 'gold' || cleaned === 'b') {
    return { value: 'Gold' };
  }
  if (cleaned === 'standard' || cleaned === 'std' || cleaned === 'silver' || cleaned === 'c') {
    return { value: 'Standard' };
  }
  return {
    value: 'Standard',
    warning: `Unrecognized Tier "${raw.trim()}" — defaulted to Standard.`,
  };
}

function parseCreditStatus(raw: string): {
  value: 'Good' | 'Review';
  warning?: string;
} {
  const cleaned = raw.trim().toLowerCase();
  if (!cleaned) return { value: 'Good' };
  if (cleaned === 'good' || cleaned === 'ok' || cleaned === 'active') {
    return { value: 'Good' };
  }
  if (cleaned === 'review' || cleaned === 'hold' || cleaned === 'watch') {
    return { value: 'Review' };
  }
  return {
    value: 'Good',
    warning: `Unrecognized Credit Status "${raw.trim()}" — defaulted to Good.`,
  };
}

function parseNextDealerCodeNumber(dealers: Dealer[]): number {
  const next = generateNextDealerCode(dealers);
  const m = next.match(/DLR-(\d+)/);
  return m ? Number(m[1]) : 1235;
}

export function parseBulkDealerRows(params: {
  rawRows: Array<Record<string, unknown>>;
  existingDealers: Dealer[];
  routes: Route[];
  hqs: HQ[];
  users: UserProfile[];
  adminUid: string;
  adminName: string;
  defaultRouteId?: string;
  defaultHqId?: string;
}): BulkDealerParseSummary {
  const {
    rawRows,
    existingDealers,
    routes,
    hqs,
    users,
    adminUid,
    adminName,
    defaultRouteId = '',
    defaultHqId = '',
  } = params;

  const usersById = new Map(users.map((u) => [u.uid, u]));
  const routesById = new Map(routes.map((r) => [r.id, r]));
  const routesByCode = new Map(
    routes
      .filter((r) => r.code.trim())
      .map((r) => [normalizeLookup(r.code), r])
  );
  const routesByName = new Map(
    routes
      .filter((r) => r.name.trim())
      .map((r) => [normalizeLookup(r.name), r])
  );

  const hqsById = new Map(hqs.map((h) => [h.id, h]));
  const hqsByCode = new Map(
    hqs.filter((h) => h.code.trim()).map((h) => [normalizeLookup(h.code), h])
  );
  const hqsByName = new Map(
    hqs.filter((h) => h.name.trim()).map((h) => [normalizeLookup(h.name), h])
  );

  const defaultRoute = defaultRouteId ? routesById.get(defaultRouteId) : undefined;
  const defaultHq = defaultHqId ? hqsById.get(defaultHqId) : undefined;

  const existingCodes = new Set(
    existingDealers.map((d) => normalizeLookup(d.code)).filter(Boolean)
  );
  const existingNameCityKeys = new Set(
    existingDealers.map((d) => normalizeDuplicateKey(d.name, d.city))
  );

  const batchCodes = new Set<string>();
  const batchNameCityKeys = new Set<string>();
  let nextAutoCodeNum = parseNextDealerCodeNumber(existingDealers);

  const allocateAutoCode = (): string => {
    while (true) {
      const candidate = `DLR-${nextAutoCodeNum}`;
      nextAutoCodeNum += 1;
      const norm = normalizeLookup(candidate);
      if (!existingCodes.has(norm) && !batchCodes.has(norm)) {
        batchCodes.add(norm);
        return candidate;
      }
    }
  };

  const parsedRows: BulkDealerParsedRow[] = [];

  for (let i = 0; i < rawRows.length; i++) {
    const rawObj = rawRows[i];
    const mapped: Record<string, string> = {};
    let hasAnyValue = false;

    for (const [colKey, colVal] of Object.entries(rawObj)) {
      const text = cellToString(colVal);
      if (text) hasAnyValue = true;
      const canonical = resolveCanonicalField(colKey);
      if (canonical && !(canonical in mapped && mapped[canonical])) {
        mapped[canonical] = text;
      }
    }

    if (!hasAnyValue) {
      continue;
    }

    // Excel row number (header is row 1, data starts at row 2)
    const rowNumber = i + 2;
    const errors: string[] = [];
    const warnings: string[] = [];
    let isDuplicate = false;

    const name = sanitizeText(mapped.name ?? '', FIELD_LIMITS.dealerName);
    const contactName = sanitizeText(
      mapped.contactName ?? '',
      FIELD_LIMITS.contactName
    );
    const city = sanitizeText(mapped.city ?? '', FIELD_LIMITS.city);
    const phone = sanitizeText(mapped.phone ?? '', FIELD_LIMITS.phone);
    const email = sanitizeText(mapped.email ?? '', FIELD_LIMITS.email);
    const address = sanitizeText(mapped.address ?? '', FIELD_LIMITS.address);
    const notes = sanitizeText(mapped.notes ?? '', FIELD_LIMITS.notes);
    const rawRouteInput = (mapped.route ?? '').trim();
    const rawHqInput = (mapped.hq ?? '').trim();
    const rawCodeInput = (mapped.code ?? '').trim();

    if (!name) {
      errors.push('Dealer Name is required.');
    }
    if (!contactName) {
      errors.push('Contact Person is required.');
    }
    if (!city) {
      errors.push('City is required.');
    }

    // Code handling
    let code = '';
    if (rawCodeInput) {
      const sanitizedCode = sanitizeText(rawCodeInput, FIELD_LIMITS.code);
      if (sanitizedCode.length < 2) {
        errors.push('Dealer Code must be at least 2 characters (or leave blank to auto-generate).');
        code = sanitizedCode;
      } else {
        const normCode = normalizeLookup(sanitizedCode);
        if (existingCodes.has(normCode)) {
          errors.push(`Dealer Code "${sanitizedCode}" already exists in the system.`);
          isDuplicate = true;
        } else if (batchCodes.has(normCode)) {
          errors.push(`Duplicate Dealer Code "${sanitizedCode}" inside this upload file.`);
          isDuplicate = true;
        } else {
          batchCodes.add(normCode);
        }
        code = sanitizedCode;
      }
    } else {
      code = allocateAutoCode();
    }

    // Duplicate Name + City detection
    if (name && city) {
      const dupKey = normalizeDuplicateKey(name, city);
      if (existingNameCityKeys.has(dupKey)) {
        isDuplicate = true;
        warnings.push(`A dealer named "${name}" in ${city} already exists.`);
      } else if (batchNameCityKeys.has(dupKey)) {
        isDuplicate = true;
        warnings.push(`Duplicate row for "${name}" in ${city} within this file.`);
      } else {
        batchNameCityKeys.add(dupKey);
      }
    }

    // Route resolution
    let matchedRoute: Route | undefined;
    if (rawRouteInput) {
      const normRoute = normalizeLookup(rawRouteInput);
      matchedRoute =
        routesById.get(rawRouteInput) ??
        routesByCode.get(normRoute) ??
        routesByName.get(normRoute);
      if (!matchedRoute) {
        errors.push(
          `Route "${rawRouteInput}" not found. Use an exact Route Code or Name from the Routes & HQs Reference sheet.`
        );
      }
    } else if (defaultRoute) {
      matchedRoute = defaultRoute;
    }

    // HQ resolution (Route's HQ takes precedence to satisfy Firestore rules)
    let matchedHq: HQ | undefined;
    let resolvedHqId = '';
    let resolvedHqName = 'Unassigned HQ';

    if (matchedRoute) {
      if (matchedRoute.hqId && VALID_ID_RE.test(matchedRoute.hqId.trim())) {
        resolvedHqId = matchedRoute.hqId.trim();
        resolvedHqName = sanitizeText(
          matchedRoute.hqName || hqsById.get(resolvedHqId)?.name || 'Unassigned HQ',
          FIELD_LIMITS.name
        );
      }
    } else if (rawHqInput) {
      const normHq = normalizeLookup(rawHqInput);
      matchedHq =
        hqsById.get(rawHqInput) ??
        hqsByCode.get(normHq) ??
        hqsByName.get(normHq);
      if (!matchedHq) {
        errors.push(
          `HQ "${rawHqInput}" not found. Use an exact HQ Code or Name from the Routes & HQs Reference sheet.`
        );
      } else if (VALID_ID_RE.test(matchedHq.id.trim())) {
        resolvedHqId = matchedHq.id.trim();
        resolvedHqName = sanitizeText(matchedHq.name, FIELD_LIMITS.name);
      }
    } else if (defaultHq && VALID_ID_RE.test(defaultHq.id.trim())) {
      resolvedHqId = defaultHq.id.trim();
      resolvedHqName = sanitizeText(defaultHq.name, FIELD_LIMITS.name);
    }

    // Owner resolution (Route's assigned user -> route owner -> admin)
    let resolvedOwnerId = adminUid;
    if (matchedRoute) {
      const assignedUid = matchedRoute.assignedUserId?.trim() ?? '';
      const routeOwnerUid = matchedRoute.ownerId?.trim() ?? '';
      if (assignedUid && VALID_ID_RE.test(assignedUid)) {
        resolvedOwnerId = assignedUid;
      } else if (routeOwnerUid && VALID_ID_RE.test(routeOwnerUid)) {
        resolvedOwnerId = routeOwnerUid;
      }
    }
    const ownerProfile = usersById.get(resolvedOwnerId);
    const ownerName = ownerProfile?.displayName || (resolvedOwnerId === adminUid ? adminName : 'Assigned Rep');

    // Tier, Credit Status, Cadence
    const tierRes = parseTier(mapped.tier ?? '');
    if (tierRes.warning) warnings.push(tierRes.warning);

    const creditRes = parseCreditStatus(mapped.creditStatus ?? '');
    if (creditRes.warning) warnings.push(creditRes.warning);

    let visitCadenceDays = 14;
    const rawCadence = (mapped.visitCadenceDays ?? '').trim();
    if (rawCadence) {
      const num = Number(rawCadence);
      if (!Number.isFinite(num) || num < 1 || num > 180) {
        errors.push('Visit Cadence (Days) must be a number between 1 and 180.');
      } else {
        visitCadenceDays = Math.round(num);
      }
    }

    // GPS Coordinates
    const rawLat = (mapped.latitude ?? '').trim();
    const rawLng = (mapped.longitude ?? '').trim();
    const gps = parseGpsCoordinatePair(rawLat, rawLng);
    for (const gpsErr of Object.values(gps.errors)) {
      if (gpsErr) errors.push(gpsErr);
    }

    const safeRouteId =
      matchedRoute && VALID_ID_RE.test(matchedRoute.id.trim())
        ? matchedRoute.id.trim()
        : '';
    const safeRouteName = sanitizeText(
      matchedRoute?.name ?? 'Unassigned Route',
      FIELD_LIMITS.name
    );

    const status: BulkDealerRowStatus =
      errors.length > 0 ? 'error' : warnings.length > 0 ? 'warning' : 'valid';

    parsedRows.push({
      rowNumber,
      status,
      errors,
      warnings,
      isDuplicate,
      rawRouteInput,
      rawHqInput,
      payload: {
        code,
        name,
        contactName,
        phone,
        email,
        city,
        address,
        latitude: gps.latitude,
        longitude: gps.longitude,
        routeId: safeRouteId,
        routeName: safeRouteName,
        hqId: resolvedHqId,
        hqName: resolvedHqName,
        tier: tierRes.value,
        creditStatus: creditRes.value,
        visitCadenceDays,
        productIds: [],
        notes,
        ownerId: resolvedOwnerId,
        ownerName,
      },
    });
  }

  const validCount = parsedRows.filter((r) => r.status === 'valid').length;
  const warningCount = parsedRows.filter((r) => r.status === 'warning').length;
  const errorCount = parsedRows.filter((r) => r.status === 'error').length;
  const duplicateCount = parsedRows.filter((r) => r.isDuplicate).length;

  return {
    rows: parsedRows,
    totalRows: parsedRows.length,
    validCount,
    warningCount,
    errorCount,
    duplicateCount,
  };
}

export async function readSpreadsheetFileToRows(
  file: File
): Promise<Array<Record<string, unknown>>> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  if (!workbook.SheetNames.length) {
    return [];
  }
  // Prefer the "Dealers Template" sheet if present, else the first sheet
  const preferredSheetName =
    workbook.SheetNames.find(
      (s) => s.trim().toLowerCase() === 'dealers template'
    ) ?? workbook.SheetNames[0];
  const sheet = workbook.Sheets[preferredSheetName];
  if (!sheet) return [];
  return XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
    defval: '',
    raw: false,
  });
}

function buildTemplateSampleRows(
  routes: Route[],
  hqs: HQ[]
): Array<Record<string, string>> {
  const firstRoute = routes[0];
  const secondRoute = routes[1] ?? routes[0];
  const firstHq = hqs[0];

  return [
    {
      'Dealer Name *': 'Shree Dhanvantari Medicals',
      'Contact Person *': 'Ramesh Agarwal',
      'City *': firstHq?.city || 'Varanasi',
      Phone: '9839012345',
      Email: 'dhanvantari.med@example.com',
      Address: 'Shop 12, Main Market Road',
      'Route Code or Name': firstRoute ? firstRoute.code : '',
      'HQ Code or Name': !firstRoute && firstHq ? firstHq.code : '',
      Tier: 'Gold',
      'Credit Status': 'Good',
      'Visit Cadence (Days)': '14',
      Latitude: '',
      Longitude: '',
      'Dealer Code': '',
      Notes: 'Replace or delete these sample rows before uploading',
    },
    {
      'Dealer Name *': 'Arogya Ayurvedic Agency',
      'Contact Person *': 'Sunita Verma',
      'City *': firstHq?.city || 'Varanasi',
      Phone: '9415098765',
      Email: 'arogya.agency@example.com',
      Address: 'Plot 45, Station Road',
      'Route Code or Name': secondRoute ? secondRoute.code : '',
      'HQ Code or Name': !secondRoute && firstHq ? firstHq.code : '',
      Tier: 'Platinum',
      'Credit Status': 'Good',
      'Visit Cadence (Days)': '7',
      Latitude: '',
      Longitude: '',
      'Dealer Code': '',
      Notes: 'Wholesale Ayurvedic stockist',
    },
  ];
}

export function buildBulkDealerTemplateWorkbook(params: {
  routes: Route[];
  hqs: HQ[];
  users: UserProfile[];
}): XLSX.WorkBook {
  const { routes, hqs, users } = params;
  const usersById = new Map(users.map((u) => [u.uid, u]));
  const workbook = XLSX.utils.book_new();

  // Sheet 1: Dealers Template
  const headers = BULK_DEALER_COLUMNS.map((c) => c.header);
  const sampleRows = buildTemplateSampleRows(routes, hqs);
  const templateSheet = XLSX.utils.json_to_sheet(sampleRows, { header: headers });
  templateSheet['!cols'] = [
    { wch: 28 }, // Dealer Name
    { wch: 22 }, // Contact Person
    { wch: 16 }, // City
    { wch: 15 }, // Phone
    { wch: 26 }, // Email
    { wch: 30 }, // Address
    { wch: 20 }, // Route Code or Name
    { wch: 18 }, // HQ Code or Name
    { wch: 12 }, // Tier
    { wch: 14 }, // Credit Status
    { wch: 20 }, // Visit Cadence
    { wch: 13 }, // Latitude
    { wch: 13 }, // Longitude
    { wch: 15 }, // Dealer Code
    { wch: 36 }, // Notes
  ];
  XLSX.utils.book_append_sheet(workbook, templateSheet, 'Dealers Template');

  // Sheet 2: Live Routes & HQs Reference
  const routeRefRows =
    routes.length > 0
      ? routes.map((r) => {
          const rep = r.assignedUserId
            ? usersById.get(r.assignedUserId)?.displayName ||
              r.assignedUserName ||
              ''
            : '';
          return {
            'Route Code': r.code,
            'Route Name': r.name,
            'HQ Name': r.hqName,
            'Assigned Salesperson': rep || 'Unassigned',
            Status: r.status,
          };
        })
      : [
          {
            'Route Code': '(No routes created yet)',
            'Route Name': 'Create routes in Admin Console -> HQs & Routes',
            'HQ Name': '',
            'Assigned Salesperson': '',
            Status: '',
          },
        ];

  const refSheet = XLSX.utils.json_to_sheet(routeRefRows);
  if (hqs.length > 0) {
    const startRow = routeRefRows.length + 3;
    XLSX.utils.sheet_add_aoa(
      refSheet,
      [
        ['HEADQUARTERS (HQs) REFERENCE'],
        ['HQ Code', 'HQ Name', 'City', 'State'],
        ...hqs.map((h) => [h.code, h.name, h.city, h.state]),
      ],
      { origin: `A${startRow}` }
    );
  }
  refSheet['!cols'] = [
    { wch: 16 },
    { wch: 28 },
    { wch: 22 },
    { wch: 24 },
    { wch: 14 },
  ];
  XLSX.utils.book_append_sheet(workbook, refSheet, 'Routes & HQs Reference');

  // Sheet 3: Instructions
  const instructionRows = BULK_DEALER_COLUMNS.map((c) => ({
    Column: c.header,
    Required: c.required ? 'Yes' : 'Optional',
    Example: c.example || '(Auto-generated)',
    Description: c.description,
  }));
  const instructionsSheet = XLSX.utils.json_to_sheet(instructionRows);
  instructionsSheet['!cols'] = [
    { wch: 24 },
    { wch: 12 },
    { wch: 28 },
    { wch: 64 },
  ];
  XLSX.utils.book_append_sheet(workbook, instructionsSheet, 'Instructions');

  return workbook;
}

export function downloadBulkDealerExcelTemplate(params: {
  routes: Route[];
  hqs: HQ[];
  users: UserProfile[];
}): string {
  const wb = buildBulkDealerTemplateWorkbook(params);
  const filename = 'sangam-dealers-upload-template.xlsx';
  XLSX.writeFile(wb, filename);
  return filename;
}

function escapeCsv(val: string): string {
  if (/[",\n\r]/.test(val)) {
    return `"${val.replace(/"/g, '""')}"`;
  }
  return val;
}

export function formatBulkDealerCsvTemplate(params: {
  routes: Route[];
  hqs: HQ[];
}): string {
  const headers = BULK_DEALER_COLUMNS.map((c) => c.header);
  const sampleRows = buildTemplateSampleRows(params.routes, params.hqs);
  const lines = [
    headers.map(escapeCsv).join(','),
    ...sampleRows.map((row) =>
      headers.map((h) => escapeCsv(row[h] ?? '')).join(',')
    ),
  ];
  return `\uFEFF${lines.join('\r\n')}`;
}

export function downloadBulkDealerCsvTemplate(params: {
  routes: Route[];
  hqs: HQ[];
}): string {
  const csv = formatBulkDealerCsvTemplate(params);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const filename = 'sangam-dealers-upload-template.csv';
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
  return filename;
}

export function downloadBulkDealerErrorsCsv(rows: BulkDealerParsedRow[]): string {
  const errorRows = rows.filter((r) => r.status === 'error');
  const headers = [
    'Row #',
    'Error Details',
    'Dealer Name *',
    'Contact Person *',
    'City *',
    'Phone',
    'Email',
    'Address',
    'Route Code or Name',
    'HQ Code or Name',
    'Tier',
    'Credit Status',
    'Visit Cadence (Days)',
    'Latitude',
    'Longitude',
    'Dealer Code',
    'Notes',
  ];
  const lines = [
    headers.map(escapeCsv).join(','),
    ...errorRows.map((r) =>
      [
        String(r.rowNumber),
        r.errors.join(' | '),
        r.payload.name,
        r.payload.contactName,
        r.payload.city,
        r.payload.phone,
        r.payload.email,
        r.payload.address,
        r.rawRouteInput || r.payload.routeName,
        r.rawHqInput || r.payload.hqName,
        r.payload.tier,
        r.payload.creditStatus,
        String(r.payload.visitCadenceDays),
        r.payload.latitude === null ? '' : String(r.payload.latitude),
        r.payload.longitude === null ? '' : String(r.payload.longitude),
        r.payload.code,
        r.payload.notes,
      ]
        .map(escapeCsv)
        .join(',')
    ),
  ];
  const csv = `\uFEFF${lines.join('\r\n')}`;
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const filename = 'sangam-dealers-upload-errors.csv';
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
  return filename;
}
