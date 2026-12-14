import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  fetchNotifications,
  fetchUnreadNotificationCount,
  markAllNotificationsRead,
  markNotificationRead,
  mergeIncomingNotification,
} from '../src/services/notificationService.js';

test('notification reads use current-user API endpoints and validate response shapes', async () => {
  const paths = [];
  const notifications = [{ id: 'n1', isRead: false }];
  assert.deepEqual(await fetchNotifications(async (path) => { paths.push(path); return { notifications }; }), notifications);
  assert.equal(await fetchUnreadNotificationCount(async (path) => { paths.push(path); return { unreadCount: 2 }; }), 2);
  assert.deepEqual(paths, ['/api/notifications?page=1&limit=20', '/api/notifications/unread-count']);
  await assert.rejects(fetchNotifications(async () => ({})), /response was incomplete/);
  await assert.rejects(fetchUnreadNotificationCount(async () => ({ unreadCount: -1 })), /count was incomplete/);
});

test('read mutations use PATCH and preserve backend errors', async () => {
  const requests = [];
  const request = async (...args) => { requests.push(args); return args[0].endsWith('/read-all') ? { message: 'All notifications marked as read.', modifiedCount: 2 } : { notification: { id: 'n/1', isRead: true } }; };
  assert.equal((await markNotificationRead(request, 'n/1')).isRead, true);
  assert.equal((await markAllNotificationsRead(request)).modifiedCount, 2);
  assert.deepEqual(requests.map(([path, options]) => [path, options.method]), [
    ['/api/notifications/n%2F1/read', 'PATCH'],
    ['/api/notifications/read-all', 'PATCH'],
  ]);
  await assert.rejects(markNotificationRead(request, ''), /notification ID is required/);
  await assert.rejects(markAllNotificationsRead(async () => { throw Object.assign(new Error('Unauthorized.'), { status: 401 }); }), (error) => error.status === 401);
});

test('incoming socket notifications are prepended once and limited to recent history', () => {
  const original = [{ id: 'n1' }];
  assert.deepEqual(mergeIncomingNotification(original, { id: 'n2' }), [{ id: 'n2' }, { id: 'n1' }]);
  assert.equal(mergeIncomingNotification(original, { id: 'n1' }), original);
  assert.equal(mergeIncomingNotification(original, null), original);
});
