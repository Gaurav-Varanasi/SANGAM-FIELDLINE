import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ADMIN_NOTIFICATION_RECIPIENT,
  buildOrderNotificationId,
  countUnreadNotifications,
  formatNotificationRelativeTime,
  planOrderNotifications,
  sortNotificationsNewestFirst,
} from './orderNotifications';
import { OrderNotification } from '../types';

test('planOrderNotifications notifies direct manager, ancestor supervisors, and admins when an MR books an order', () => {
  const notifications = planOrderNotifications({
    actor: {
      uid: 'mr_1',
      displayName: 'Rahul Sharma',
      role: 'MR',
      managerId: 'asm_1',
      supervisorIds: ['asm_1', 'zsm_1'],
    },
    owner: {
      uid: 'mr_1',
      displayName: 'Rahul Sharma',
      managerId: 'asm_1',
      supervisorIds: ['asm_1', 'zsm_1'],
    },
    actorIsAdmin: false,
    visitId: 'vis_100',
    dealerId: 'dlr_1',
    dealerName: 'Shree Pharma',
    dealerCode: 'D-01',
    routeName: 'Varanasi East',
    orderDate: '2026-12-25',
    dispatchDate: '2026-12-26',
    orderValue: 12500.5,
    itemCount: 3,
    purpose: 'Order Collection',
    source: 'field',
    nowIso: '2026-12-25T10:00:00.000Z',
  });

  const recipients = notifications.map((n) => n.recipientUid);
  assert.deepEqual(recipients, ['asm_1', 'zsm_1', ADMIN_NOTIFICATION_RECIPIENT]);
  assert.ok(notifications.every((n) => n.eventType === 'order_booked'));
  assert.ok(notifications.every((n) => n.read === false && n.readAtIso === ''));
  assert.ok(notifications.every((n) => n.id === buildOrderNotificationId('vis_100', n.recipientUid)));
  assert.match(notifications[0].message, /Rahul Sharma/);
  assert.match(notifications[0].message, /Shree Pharma/);
  assert.match(notifications[0].message, /3 items/);
});

test('planOrderNotifications notifies assigned subordinate when Admin books a telephonic order on their behalf', () => {
  const notifications = planOrderNotifications({
    actor: {
      uid: 'admin_1',
      displayName: 'Admin User',
      role: 'ADMIN',
      managerId: '',
      supervisorIds: [],
    },
    owner: {
      uid: 'mr_2',
      displayName: 'Amit Verma',
      managerId: 'asm_1',
      supervisorIds: ['asm_1', 'zsm_1'],
    },
    actorIsAdmin: true,
    visitId: 'vis_200',
    dealerId: 'dlr_2',
    dealerName: 'Bharat Medical',
    orderDate: '2026-12-25',
    orderValue: 8400,
    itemCount: 2,
    purpose: 'Telephonic Order',
    source: 'field',
  });

  assert.deepEqual(
    notifications.map((n) => [n.recipientUid, n.eventType, n.orderSource]),
    [
      ['mr_2', 'order_assigned', 'telephonic'],
      ['asm_1', 'order_booked', 'telephonic'],
      ['zsm_1', 'order_booked', 'telephonic'],
    ]
  );
  assert.match(notifications[0].title, /Telephonic order booked for your dealer/);
  assert.equal(
    notifications.some((n) => n.recipientUid === ADMIN_NOTIFICATION_RECIPIENT),
    false
  );
});

test('planOrderNotifications skips zero-value/empty orders and deduplicates overlapping supervisors', () => {
  assert.equal(
    planOrderNotifications({
      actor: { uid: 'mr_1', displayName: 'Rahul', role: 'MR', managerId: 'asm_1' },
      owner: { uid: 'mr_1', displayName: 'Rahul', managerId: 'asm_1' },
      actorIsAdmin: false,
      visitId: 'vis_0',
      dealerId: 'dlr_1',
      dealerName: 'Test Dealer',
      orderDate: '2026-12-25',
      orderValue: 0,
      itemCount: 0,
      purpose: 'Stock Audit',
      source: 'completed',
    }).length,
    0
  );

  const deduped = planOrderNotifications({
    actor: {
      uid: 'asm_1',
      displayName: 'Area Lead',
      role: 'ASM',
      managerId: 'zsm_1',
      supervisorIds: ['zsm_1', 'zsm_1'],
    },
    owner: {
      uid: 'mr_1',
      displayName: 'Rahul',
      managerId: 'asm_1',
      supervisorIds: ['asm_1', 'zsm_1'],
    },
    actorIsAdmin: false,
    visitId: 'vis_300',
    dealerId: 'dlr_3',
    dealerName: 'Kashi Medicos',
    orderDate: '2026-12-25',
    orderValue: 5000,
    itemCount: 1,
    purpose: 'Order Collection',
    source: 'completed',
  });

  assert.deepEqual(
    deduped.map((n) => n.recipientUid),
    ['mr_1', 'zsm_1', ADMIN_NOTIFICATION_RECIPIENT]
  );
});

test('sortNotificationsNewestFirst, countUnreadNotifications, and formatNotificationRelativeTime work accurately', () => {
  const base: Omit<OrderNotification, 'id' | 'read' | 'createdAtMs' | 'createdAtIso'> = {
    recipientUid: 'asm_1',
    eventType: 'order_booked',
    orderSource: 'field',
    visitId: 'vis_1',
    dealerId: 'dlr_1',
    dealerName: 'Dealer',
    dealerCode: '',
    routeName: '',
    orderDate: '2026-12-25',
    dispatchDate: '',
    orderValue: 1000,
    itemCount: 1,
    ownerUid: 'mr_1',
    ownerName: 'Rahul',
    actorUid: 'mr_1',
    actorName: 'Rahul',
    title: 'Order booked',
    message: 'Test',
    readAtIso: '',
  };

  const list: OrderNotification[] = [
    { ...base, id: 'n1', read: true, createdAtMs: 1000, createdAtIso: '2026-12-25T09:00:00Z' },
    { ...base, id: 'n2', read: false, createdAtMs: 3000, createdAtIso: '2026-12-25T09:02:00Z' },
    { ...base, id: 'n3', read: false, createdAtMs: 2000, createdAtIso: '2026-12-25T09:01:00Z' },
  ];

  assert.deepEqual(
    sortNotificationsNewestFirst(list).map((n) => n.id),
    ['n2', 'n3', 'n1']
  );
  assert.equal(countUnreadNotifications(list), 2);
  const now = Date.parse('2026-12-25T10:00:00Z');
  assert.equal(formatNotificationRelativeTime('', now - 10_000, now), 'Just now');
  assert.equal(formatNotificationRelativeTime('', now - 5 * 60_000, now), '5m ago');
  assert.equal(formatNotificationRelativeTime('', now - 2 * 3600_000, now), '2h ago');
  assert.equal(formatNotificationRelativeTime('', now - 30 * 3600_000, now), 'Yesterday');
});
