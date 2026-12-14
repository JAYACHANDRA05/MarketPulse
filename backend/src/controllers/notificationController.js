const mongoose = require('mongoose');
const Notification = require('../models/Notification');

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;
const SAFE_FIELDS = 'type title message relatedLead isRead createdAt updatedAt';

function safeNotification(notification) {
  return {
    id: notification._id.toString(),
    type: notification.type,
    title: notification.title,
    message: notification.message,
    relatedLead: notification.relatedLead ? notification.relatedLead.toString() : null,
    isRead: notification.isRead,
    createdAt: notification.createdAt,
    updatedAt: notification.updatedAt,
  };
}

async function getNotifications(request, response) {
  const parsePositive = (value, fallback) => {
    if (value === undefined) return fallback;
    if (typeof value !== 'string' || !/^\d+$/.test(value)) return null;
    const parsed = Number(value);
    return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
  };
  const page = parsePositive(request.query.page, 1);
  const limit = parsePositive(request.query.limit, DEFAULT_LIMIT);
  if (page === null) return response.status(400).json({ message: 'Page must be a positive integer.' });
  if (limit === null || limit > MAX_LIMIT) return response.status(400).json({ message: 'Limit must be a positive integer no greater than 100.' });
  try {
    const filter = { recipient: request.user.id };
    const [notifications, total] = await Promise.all([
      Notification.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).select(SAFE_FIELDS),
      Notification.countDocuments(filter),
    ]);
    return response.status(200).json({
      notifications: notifications.map(safeNotification),
      pagination: { total, page, limit, totalPages: Math.ceil(total / limit) },
    });
  } catch {
    return response.status(500).json({ message: 'Unable to retrieve notifications at this time.' });
  }
}

async function getUnreadCount(request, response) {
  try {
    const unreadCount = await Notification.countDocuments({ recipient: request.user.id, isRead: false });
    return response.status(200).json({ unreadCount });
  } catch {
    return response.status(500).json({ message: 'Unable to retrieve unread notification count.' });
  }
}

async function markNotificationRead(request, response) {
  const { id } = request.params;
  if (!mongoose.isObjectIdOrHexString(id)) return response.status(400).json({ message: 'A valid notification ID is required.' });
  try {
    const notification = await Notification.findOneAndUpdate(
      { _id: id, recipient: request.user.id },
      { $set: { isRead: true } },
      { returnDocument: 'after', runValidators: true },
    ).select(SAFE_FIELDS);
    if (!notification) return response.status(404).json({ message: 'Notification not found.' });
    return response.status(200).json({ notification: safeNotification(notification) });
  } catch {
    return response.status(500).json({ message: 'Unable to update notification at this time.' });
  }
}

async function markAllNotificationsRead(request, response) {
  try {
    const result = await Notification.updateMany({ recipient: request.user.id, isRead: false }, { $set: { isRead: true } });
    return response.status(200).json({ message: 'All notifications marked as read.', modifiedCount: result.modifiedCount });
  } catch {
    return response.status(500).json({ message: 'Unable to update notifications at this time.' });
  }
}

module.exports = { getNotifications, getUnreadCount, markNotificationRead, markAllNotificationsRead };
