import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ROOT_BACK_EXIT_WINDOW_MS,
  createPageHistoryState,
  createRootGuardState,
  isSameHistoryEntry,
  isSangamHistoryState,
  resolvePopStateAction,
} from './mobileBackHistory.ts';

test('isSameHistoryEntry compares sections and report sub-tabs cleanly', () => {
  assert.equal(
    isSameHistoryEntry(
      { section: 'overview', reportTab: 'daily' },
      { section: 'overview', reportTab: 'monthly' }
    ),
    true
  );
  assert.equal(
    isSameHistoryEntry(
      { section: 'visits', reportTab: 'daily' },
      { section: 'dealers', reportTab: 'daily' }
    ),
    false
  );
  assert.equal(
    isSameHistoryEntry(
      { section: 'reports', reportTab: 'daily' },
      { section: 'reports', reportTab: 'monthly' }
    ),
    false
  );
  assert.equal(
    isSameHistoryEntry(
      { section: 'reports', reportTab: 'monthly' },
      { section: 'reports', reportTab: 'monthly' }
    ),
    true
  );
});

test('isSangamHistoryState validates structure and rejects invalid payloads', () => {
  assert.equal(isSangamHistoryState(createRootGuardState()), true);
  assert.equal(
    isSangamHistoryState(
      createPageHistoryState({ section: 'reports', reportTab: 'party' }, 3)
    ),
    true
  );
  assert.equal(isSangamHistoryState(null), false);
  assert.equal(isSangamHistoryState({ __sangamNav: true, kind: 'page', section: 'bad', reportTab: 'daily', seq: 1 }), false);
  assert.equal(isSangamHistoryState({ __sangamNav: true, kind: 'page', section: 'reports', reportTab: 'bad', seq: 1 }), false);
});

test('resolvePopStateAction closes open overlays before navigating away', () => {
  const action = resolvePopStateAction({
    rawState: createPageHistoryState({ section: 'overview', reportTab: 'daily' }, 1),
    currentEntry: { section: 'dealers', reportTab: 'daily' },
    hasOpenOverlay: true,
    isAdmin: false,
    lastRootBackPressAt: null,
    now: 10_000,
  });

  assert.deepEqual(action, { type: 'close-overlay-and-stay' });
});

test('resolvePopStateAction navigates back to previous page, report sub-tab, and admin tab', () => {
  const prev = createPageHistoryState({ section: 'reports', reportTab: 'daily' }, 2);
  const action = resolvePopStateAction({
    rawState: prev,
    currentEntry: { section: 'reports', reportTab: 'monthly' },
    hasOpenOverlay: false,
    isAdmin: false,
    lastRootBackPressAt: null,
    now: 10_000,
  });

  assert.deepEqual(action, {
    type: 'navigate',
    entry: { section: 'reports', reportTab: 'daily', adminTab: 'home' },
    seq: 2,
  });

  const adminBack = resolvePopStateAction({
    rawState: createPageHistoryState(
      { section: 'admin', reportTab: 'daily', adminTab: 'home' },
      3
    ),
    currentEntry: { section: 'admin', reportTab: 'daily', adminTab: 'bulk-dealers' },
    hasOpenOverlay: false,
    isAdmin: true,
    lastRootBackPressAt: null,
    now: 10_000,
  });

  assert.deepEqual(adminBack, {
    type: 'navigate',
    entry: { section: 'admin', reportTab: 'daily', adminTab: 'home' },
    seq: 3,
  });
});

test('resolvePopStateAction prevents non-admin from restoring admin section', () => {
  const action = resolvePopStateAction({
    rawState: createPageHistoryState({ section: 'admin', reportTab: 'daily', adminTab: 'users' }, 2),
    currentEntry: { section: 'visits', reportTab: 'daily' },
    hasOpenOverlay: false,
    isAdmin: false,
    lastRootBackPressAt: null,
    now: 10_000,
  });

  assert.deepEqual(action, {
    type: 'navigate',
    entry: { section: 'overview', reportTab: 'daily', adminTab: 'home' },
    seq: 2,
  });
});

test('resolvePopStateAction returns to overview on root-guard when on another page', () => {
  const action = resolvePopStateAction({
    rawState: createRootGuardState(),
    currentEntry: { section: 'visits', reportTab: 'daily' },
    hasOpenOverlay: false,
    isAdmin: false,
    lastRootBackPressAt: null,
    now: 10_000,
  });

  assert.deepEqual(action, { type: 'return-to-overview' });
});

test('resolvePopStateAction requires double-back at overview to exit app', () => {
  const firstPress = resolvePopStateAction({
    rawState: createRootGuardState(),
    currentEntry: { section: 'overview', reportTab: 'daily' },
    hasOpenOverlay: false,
    isAdmin: false,
    lastRootBackPressAt: null,
    now: 10_000,
  });
  assert.deepEqual(firstPress, { type: 'warn-root-exit', timestamp: 10_000 });

  const quickSecondPress = resolvePopStateAction({
    rawState: createRootGuardState(),
    currentEntry: { section: 'overview', reportTab: 'daily' },
    hasOpenOverlay: false,
    isAdmin: false,
    lastRootBackPressAt: 10_000,
    now: 10_000 + ROOT_BACK_EXIT_WINDOW_MS - 500,
  });
  assert.deepEqual(quickSecondPress, { type: 'allow-exit' });

  const lateSecondPress = resolvePopStateAction({
    rawState: createRootGuardState(),
    currentEntry: { section: 'overview', reportTab: 'daily' },
    hasOpenOverlay: false,
    isAdmin: false,
    lastRootBackPressAt: 10_000,
    now: 10_000 + ROOT_BACK_EXIT_WINDOW_MS + 500,
  });
  assert.deepEqual(lateSecondPress, {
    type: 'warn-root-exit',
    timestamp: 10_000 + ROOT_BACK_EXIT_WINDOW_MS + 500,
  });
});
