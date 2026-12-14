const { Server } = require('socket.io');
const socketAuthMiddleware = require('../middleware/socketAuthMiddleware');
const { getSocketCorsOptions } = require('../middleware/corsConfiguration');

let io;

function joinAuthenticatedUserRoom(socket) {
  socket.join(`user:${socket.data.userId}`);
}

function emitNotificationTo(socketServer, notification) {
  socketServer.to(`user:${notification.recipient.toString()}`).emit('notification:new', {
    id: notification._id.toString(),
    type: notification.type,
    title: notification.title,
    message: notification.message,
    relatedLead: notification.relatedLead ? notification.relatedLead.toString() : null,
    isRead: notification.isRead,
    createdAt: notification.createdAt,
  });
}

function attachNotificationSocket(httpServer) {
  io = new Server(httpServer, { cors: getSocketCorsOptions() });
  io.use(socketAuthMiddleware);
  io.on('connection', (socket) => {
    joinAuthenticatedUserRoom(socket);
    const remaining = socket.data.authExpiresAt ? socket.data.authExpiresAt - Date.now() : 0;
    if (remaining > 0) {
      const expirationTimer = setTimeout(() => socket.disconnect(true), remaining);
      expirationTimer.unref?.();
      socket.once('disconnect', () => clearTimeout(expirationTimer));
    }
  });
  return io;
}

function emitNotification(notification) {
  if (!io) return;
  emitNotificationTo(io, notification);
}

function closeNotificationSocket() {
  if (io) io.close();
  io = undefined;
}

module.exports = { attachNotificationSocket, emitNotification, emitNotificationTo, closeNotificationSocket, joinAuthenticatedUserRoom };
