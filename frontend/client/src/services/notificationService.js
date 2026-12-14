const NOTIFICATION_PAGE_SIZE = 20;

export function mergeIncomingNotification(current, notification) {
  if (!notification || typeof notification.id !== 'string') return current;
  if (current.some((item) => item.id === notification.id)) return current;
  return [notification, ...current].slice(0, NOTIFICATION_PAGE_SIZE);
}

export async function fetchNotifications(authenticatedRequest) {
  const response = await authenticatedRequest(`/api/notifications?page=1&limit=${NOTIFICATION_PAGE_SIZE}`);
  if (!Array.isArray(response?.notifications)) throw new Error('The notifications response was incomplete.');
  return response.notifications;
}

export async function fetchUnreadNotificationCount(authenticatedRequest) {
  const response = await authenticatedRequest('/api/notifications/unread-count');
  if (!Number.isSafeInteger(response?.unreadCount) || response.unreadCount < 0) throw new Error('The unread notification count was incomplete.');
  return response.unreadCount;
}

export async function markNotificationRead(authenticatedRequest, notificationId) {
  if (typeof notificationId !== 'string' || !notificationId.trim()) throw new Error('A notification ID is required.');
  const response = await authenticatedRequest(`/api/notifications/${encodeURIComponent(notificationId)}/read`, { method: 'PATCH' });
  if (!response?.notification) throw new Error('The updated notification response was incomplete.');
  return response.notification;
}

export async function markAllNotificationsRead(authenticatedRequest) {
  const response = await authenticatedRequest('/api/notifications/read-all', { method: 'PATCH' });
  if (!response || typeof response.message !== 'string') throw new Error('The read-all response was incomplete.');
  return response;
}
