const Notification = require('../models/Notification');
const { emitNotification } = require('../realtime/notificationSocket');

async function createLeadAssignedNotification({ recipientId, lead }) {
  const notification = await Notification.create({
    recipient: recipientId,
    type: 'LEAD_ASSIGNED',
    title: 'New lead assigned',
    message: `Lead “${lead.title}” has been assigned to you.`,
    relatedLead: lead._id,
  });
  emitNotification(notification);
  return notification;
}

module.exports = { createLeadAssignedNotification };
