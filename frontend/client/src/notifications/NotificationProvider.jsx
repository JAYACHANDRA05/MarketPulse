import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { useAuth } from '../auth/authContext.js';
import {
  fetchNotifications,
  fetchUnreadNotificationCount,
  markAllNotificationsRead,
  markNotificationRead,
  mergeIncomingNotification,
} from '../services/notificationService.js';
import { NotificationContext } from './NotificationContext.js';

const SOCKET_URL = import.meta.env?.VITE_API_BASE_URL?.trim() || undefined;

export function NotificationProvider({ children }) {
  const { status, token, authenticatedRequest } = useAuth();
  const [notificationData, setNotificationData] = useState({ token: null, notifications: [], unreadCount: 0, loadError: '' });
  const [socketStatus, setSocketStatus] = useState('disconnected');
  const receivedSocketIds = useRef(new Set());
  const currentData = notificationData.token === token ? notificationData : { notifications: [], unreadCount: 0, loadError: '' };
  const { notifications, unreadCount, loadError } = currentData;

  const refresh = useCallback(async () => {
    const results = await Promise.allSettled([
      fetchNotifications(authenticatedRequest),
      fetchUnreadNotificationCount(authenticatedRequest),
    ]);
    const failure = results.find((result) => result.status === 'rejected');
    setNotificationData((current) => ({
      token,
      notifications: results[0].status === 'fulfilled' ? results[0].value : (current.token === token ? current.notifications : []),
      unreadCount: results[1].status === 'fulfilled' ? results[1].value : (current.token === token ? current.unreadCount : 0),
      loadError: failure?.reason?.message || '',
    }));
  }, [authenticatedRequest, token]);

  useEffect(() => {
    if (status !== 'authenticated' || !token) {
      return undefined;
    }

    let active = true;
    Promise.allSettled([
      fetchNotifications(authenticatedRequest),
      fetchUnreadNotificationCount(authenticatedRequest),
    ]).then((results) => {
      if (!active) return;
      const failure = results.find((result) => result.status === 'rejected');
      setNotificationData({
        token,
        notifications: results[0].status === 'fulfilled' ? results[0].value : [],
        unreadCount: results[1].status === 'fulfilled' ? results[1].value : 0,
        loadError: failure?.reason?.message || '',
      });
    });

    const socket = io(SOCKET_URL, { auth: { token } });
    socket.on('connect', () => { if (active) setSocketStatus('connected'); });
    socket.on('disconnect', () => { if (active) setSocketStatus('disconnected'); });
    socket.on('connect_error', () => { if (active) setSocketStatus('unavailable'); });
    socket.on('notification:new', (notification) => {
      if (!active || !notification?.id || receivedSocketIds.current.has(notification.id)) return;
      receivedSocketIds.current.add(notification.id);
      if (receivedSocketIds.current.size > 300) {
        receivedSocketIds.current.delete(receivedSocketIds.current.values().next().value);
      }
      setNotificationData((current) => {
        const base = current.token === token ? current : { token, notifications: [], unreadCount: 0, loadError: '' };
        return {
          ...base,
          notifications: mergeIncomingNotification(base.notifications, notification),
          unreadCount: base.unreadCount + (notification.isRead ? 0 : 1),
        };
      });
    });

    return () => {
      active = false;
      socket.disconnect();
    };
  }, [status, token, authenticatedRequest]);

  const markRead = useCallback(async (notificationId) => {
    const wasUnread = notifications.some((item) => item.id === notificationId && !item.isRead);
    const updated = await markNotificationRead(authenticatedRequest, notificationId);
    setNotificationData((current) => current.token !== token ? current : ({
      ...current,
      notifications: current.notifications.map((item) => item.id === updated.id ? updated : item),
      unreadCount: wasUnread && updated.isRead ? Math.max(0, current.unreadCount - 1) : current.unreadCount,
    }));
    return updated;
  }, [authenticatedRequest, notifications, token]);

  const markAllRead = useCallback(async () => {
    await markAllNotificationsRead(authenticatedRequest);
    setNotificationData((current) => current.token !== token ? current : ({
      ...current,
      notifications: current.notifications.map((item) => ({ ...item, isRead: true })),
      unreadCount: 0,
    }));
  }, [authenticatedRequest, token]);

  const value = useMemo(() => ({ notifications, unreadCount, socketStatus, loadError, refresh, markRead, markAllRead }), [
    notifications, unreadCount, socketStatus, loadError, refresh, markRead, markAllRead,
  ]);
  return <NotificationContext.Provider value={value}>{children}</NotificationContext.Provider>;
}
