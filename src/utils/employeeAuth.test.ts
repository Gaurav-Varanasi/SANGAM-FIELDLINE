import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_ACTIVATION_PASSWORD,
  EMPLOYEE_AUTH_DOMAIN,
  authEmailToEmployeeId,
  buildBulkCredentialsSummaryText,
  buildCredentialsWhatsAppHref,
  buildCredentialsWhatsAppMessage,
  detectAdminPortalFromLocation,
  employeeIdToAuthEmail,
  formatUserIdentifier,
  generateNextEmployeeId,
  generateTemporaryPassword,
  getDisplayContactEmail,
  getDisplayEmployeeId,
  isEmailLikeInput,
  isEmployeeAuthEmail,
  isLegacyGoogleUser,
  isValidEmployeeId,
  isWorkspaceOwnerAdminEmail,
  mapEmployeeAuthError,
  normalizeContactEmail,
  normalizeEmployeeId,
  parseAuthEmailRevision,
  planMissingEmployeeIdBackfill,
  resolveRemappedUid,
  validateContactEmail,
  validateCreateUserInput,
  validateEmployeeLoginInput,
  validateMobileNumber,
} from './employeeAuth';

test('Employee ID normalization, validation, and strict email rejection', () => {
  assert.equal(normalizeEmployeeId('  emp001  '), 'EMP001');
  assert.equal(normalizeEmployeeId('sf - 012'), 'SF-012');

  assert.equal(isEmailLikeInput('gaurav@gmail.com'), true);
  assert.equal(isEmailLikeInput('emp001@emp.sangamfieldline.app'), true);
  assert.equal(isEmailLikeInput('EMP001'), false);

  assert.equal(isValidEmployeeId('EMP001'), true);
  assert.equal(isValidEmployeeId('SF_MR-12'), true);
  assert.equal(isValidEmployeeId('gaurav@gmail.com'), false);
  assert.equal(isValidEmployeeId('AB'), false);

  const authEmail = employeeIdToAuthEmail('emp007');
  assert.equal(authEmail, `emp007@${EMPLOYEE_AUTH_DOMAIN}`);
  assert.equal(isEmployeeAuthEmail(authEmail), true);
  assert.equal(isEmployeeAuthEmail('user@gmail.com'), false);
  assert.equal(authEmailToEmployeeId(authEmail), 'EMP007');
  assert.equal(authEmailToEmployeeId('user@gmail.com'), '');
});

test('generateNextEmployeeId increments sequentially without collisions', () => {
  assert.equal(generateNextEmployeeId([]), 'EMP001');
  assert.equal(
    generateNextEmployeeId([
      { employeeId: 'EMP001', email: 'emp001@emp.sangamfieldline.app' },
      { employeeId: 'EMP004', email: 'emp004@emp.sangamfieldline.app' },
      { email: 'emp002@emp.sangamfieldline.app' },
    ]),
    'EMP005'
  );
  assert.equal(generateNextEmployeeId([], 'ADMIN'), 'ADMIN001');
});

test('generateTemporaryPassword produces strong passwords meeting policy', () => {
  const pw = generateTemporaryPassword(10);
  assert.equal(pw.length, 10);
  assert.match(pw, /[A-Z]/);
  assert.match(pw, /[a-z]/);
  assert.match(pw, /[0-9]/);
});

test('validateEmployeeLoginInput blocks email login and enforces credentials', () => {
  const emailAttempt = validateEmployeeLoginInput({
    employeeId: 'sales@gmail.com',
    password: 'Secret123',
  });
  assert.match(emailAttempt.employeeId, /Email login is not allowed/i);

  const shortPass = validateEmployeeLoginInput({
    employeeId: 'EMP001',
    password: '123',
  });
  assert.ok(shortPass.password);

  const valid = validateEmployeeLoginInput({
    employeeId: 'emp001',
    password: 'Password@123',
  });
  assert.deepEqual(valid, {});
});

test('validateCreateUserInput validates mobile, uniqueness, password, and blocks adding new Admins', () => {
  const adminRoleAttempt = validateCreateUserInput(
    {
      employeeId: 'EMP010',
      displayName: 'Rogue Admin',
      mobile: '9876543210',
      password: 'User@123',
      role: 'ADMIN',
      hqId: 'hq_1',
    },
    []
  );
  assert.match(adminRoleAttempt.role, /New Admins cannot be added/i);

  const legacyManagerAttempt = validateCreateUserInput(
    {
      employeeId: 'EMP011',
      displayName: 'Legacy Manager',
      mobile: '9876543210',
      password: 'User@123',
      role: 'manager',
      hqId: 'hq_1',
    },
    []
  );
  assert.match(legacyManagerAttempt.role, /New Admins cannot be added/i);

  const validMr = validateCreateUserInput(
    {
      employeeId: 'EMP012',
      displayName: 'Rahul Tiwari',
      mobile: '9876543210',
      password: 'User@123',
      role: 'MR',
      hqId: 'hq_1',
    },
    []
  );
  assert.deepEqual(validMr, {});

  const dupErrors = validateCreateUserInput(
    {
      employeeId: 'emp001',
      displayName: 'Rahul Tiwari',
      mobile: '9876543210',
      password: 'User@123',
      role: 'MR',
      hqId: 'hq_1',
    },
    [{ employeeId: 'EMP001', email: 'emp001@emp.sangamfieldline.app' }]
  );
  assert.match(dupErrors.employeeId, /already assigned/i);

  assert.equal(validateMobileNumber('9876543210', true), null);
  assert.equal(validateMobileNumber('+91 98765 43210', true), null);
  assert.ok(validateMobileNumber('', true));
  assert.equal(validateMobileNumber('', false), null);
});

test('detectAdminPortalFromLocation and workspace owner email detection work on localhost and GitHub Pages', () => {
  assert.equal(detectAdminPortalFromLocation({ hash: '#/admin-login', pathname: '/', search: '' }), true);
  assert.equal(detectAdminPortalFromLocation({ hash: '#/admin-login/', pathname: '/SANGAM-FIELDLINE/', search: '' }), true);
  assert.equal(detectAdminPortalFromLocation({ hash: '', pathname: '/admin-login', search: '' }), true);
  assert.equal(detectAdminPortalFromLocation({ hash: '', pathname: '/SANGAM-FIELDLINE/', search: '?portal=admin' }), true);
  assert.equal(detectAdminPortalFromLocation({ hash: '#/', pathname: '/', search: '' }), false);
  assert.equal(detectAdminPortalFromLocation({ hash: '', pathname: '/SANGAM-FIELDLINE/', search: '' }), false);

  assert.equal(isWorkspaceOwnerAdminEmail('Gaurav.vns90@gmail.com'), true);
  assert.equal(isWorkspaceOwnerAdminEmail('other@gmail.com'), false);
  assert.match(
    mapEmployeeAuthError({ code: 'auth/popup-closed-by-user' }),
    /popup was closed/i
  );
});

test('WhatsApp credentials builder formats Indian mobile link and message safely', () => {
  const msg = buildCredentialsWhatsAppMessage({
    displayName: 'Amit Verma',
    employeeId: 'emp012',
    password: 'Temp@456',
    role: 'ASM',
    appUrl: 'https://gaurav-varanasi.github.io/SANGAM-FIELDLINE/',
  });
  assert.match(msg, /Employee ID: EMP012/);
  assert.match(msg, /Password: Temp@456/);
  assert.match(msg, /Role: ASM/);
  assert.match(msg, /https:\/\/gaurav-varanasi\.github\.io\/SANGAM-FIELDLINE\//);

  const href = buildCredentialsWhatsAppHref({
    mobile: '9876543210',
    displayName: 'Amit Verma',
    employeeId: 'emp012',
    password: 'Temp@456',
    role: 'ASM',
  });
  assert.ok(href?.startsWith('https://wa.me/919876543210?text='));
  assert.ok(decodeURIComponent(href!).includes('Employee ID: EMP012'));
  assert.ok(decodeURIComponent(href!).includes('Password: Temp@456'));

  assert.equal(
    formatUserIdentifier({
      uid: 'u1',
      employeeId: 'EMP012',
      mobile: '9876543210',
      email: 'emp012@emp.sangamfieldline.app',
    }),
    'EMP012 · 9876543210'
  );
  assert.equal(
    getDisplayEmployeeId({
      uid: 'u1',
      email: 'emp012@emp.sangamfieldline.app',
    }),
    'EMP012'
  );
  assert.match(
    mapEmployeeAuthError({ code: 'auth/operation-not-allowed' }),
    /Email\/Password sign-in provider/i
  );
});

test('contactEmail normalization, validation, and auto Employee ID backfill for existing users', () => {
  assert.equal(normalizeContactEmail('  Gaurav.VNS90@gmail.com '), 'gaurav.vns90@gmail.com');
  assert.equal(normalizeContactEmail('emp001@emp.sangamfieldline.app'), '');
  assert.equal(validateContactEmail('', false), null);
  assert.equal(validateContactEmail('gaurav.vns90@gmail.com', false), null);
  assert.ok(validateContactEmail('not-an-email', false));
  assert.ok(validateContactEmail('emp001@emp.sangamfieldline.app', false));

  assert.equal(
    getDisplayContactEmail({
      email: 'sales.sangampharmaceuticals@gmail.com',
      contactEmail: '',
    }),
    'sales.sangampharmaceuticals@gmail.com'
  );
  assert.equal(
    getDisplayContactEmail({
      email: 'emp001@emp.sangamfieldline.app',
      contactEmail: 'admin@sangam.in',
    }),
    'admin@sangam.in'
  );
  assert.equal(
    getDisplayContactEmail({
      email: 'emp002@emp.sangamfieldline.app',
    }),
    ''
  );

  assert.equal(isLegacyGoogleUser({ email: 'sales@gmail.com' }), true);
  assert.equal(isLegacyGoogleUser({ email: 'emp002@emp.sangamfieldline.app' }), false);

  const plan = planMissingEmployeeIdBackfill([
    {
      uid: 'u_admin',
      employeeId: 'EMP001',
      email: 'emp001@emp.sangamfieldline.app',
      contactEmail: 'gaurav.vns90@gmail.com',
      displayName: 'Gaurav',
      role: 'ADMIN',
    },
    {
      uid: 'u_legacy_mr',
      employeeId: '',
      email: 'sales.sangampharmaceuticals@gmail.com',
      contactEmail: '',
      displayName: 'Amit MR',
      role: 'MR',
    },
    {
      uid: 'u_legacy_zsm',
      employeeId: '',
      email: 'zsm@sangam.in',
      contactEmail: '',
      displayName: 'Rajesh ZSM',
      role: 'ZSM',
    },
  ]);

  assert.equal(plan.length, 2);
  assert.equal(plan[0].uid, 'u_legacy_mr');
  assert.equal(plan[0].employeeId, 'EMP002');
  assert.equal(plan[0].contactEmail, 'sales.sangampharmaceuticals@gmail.com');
  assert.equal(plan[0].needsEmployeeId, true);
  assert.equal(plan[0].needsContactEmail, true);

  assert.equal(plan[1].uid, 'u_legacy_zsm');
  assert.equal(plan[1].employeeId, 'EMP003');
  assert.equal(plan[1].contactEmail, 'zsm@sangam.in');
});

test('Auth email revisions, UID remap chain, default activation password, and bulk credentials summary', () => {
  assert.ok(DEFAULT_ACTIVATION_PASSWORD.length >= 8);
  assert.equal(employeeIdToAuthEmail('EMP001', 0), `emp001@${EMPLOYEE_AUTH_DOMAIN}`);
  assert.equal(employeeIdToAuthEmail('EMP001', 2), `emp001.r2@${EMPLOYEE_AUTH_DOMAIN}`);
  assert.equal(isEmployeeAuthEmail(`emp001.r2@${EMPLOYEE_AUTH_DOMAIN}`), true);
  assert.equal(isEmployeeAuthEmail(`emp001.r99999@${EMPLOYEE_AUTH_DOMAIN}`), false);
  assert.equal(authEmailToEmployeeId(`emp001.r2@${EMPLOYEE_AUTH_DOMAIN}`), 'EMP001');
  assert.equal(parseAuthEmailRevision(`emp001@${EMPLOYEE_AUTH_DOMAIN}`), 0);
  assert.equal(parseAuthEmailRevision(`emp001.r3@${EMPLOYEE_AUTH_DOMAIN}`), 3);

  const remap = new Map<string, string>([
    ['old_1', 'mid_1'],
    ['mid_1', 'new_1'],
  ]);
  assert.equal(resolveRemappedUid('old_1', remap), 'new_1');
  assert.equal(resolveRemappedUid('unchanged', remap), 'unchanged');

  const summary = buildBulkCredentialsSummaryText(
    [
      {
        uid: 'u1',
        employeeId: 'EMP002',
        password: DEFAULT_ACTIVATION_PASSWORD,
        displayName: 'Amit MR',
        mobile: '9876543210',
        role: 'MR',
        hqName: '',
      },
    ],
    'https://gaurav-varanasi.github.io/SANGAM-FIELDLINE/'
  );
  assert.match(summary, /EMP002/);
  assert.match(summary, new RegExp(DEFAULT_ACTIVATION_PASSWORD.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  assert.match(summary, /https:\/\/gaurav-varanasi\.github\.io\/SANGAM-FIELDLINE\//);
});

