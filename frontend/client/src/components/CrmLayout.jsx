import { useState } from 'react';
import { useAuth } from '../auth/authContext.js';
import { useNotifications } from '../notifications/NotificationContext.js';
import { canViewCampaigns } from '../services/campaignService.js';

const LEAD_ROLES = ['Admin', 'Sales Manager', 'Sales Representative'];

function notificationDate(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}

function NotificationBell() {
  const { notifications, unreadCount, socketStatus, loadError, refresh, markRead, markAllRead } = useNotifications();
  const [open, setOpen] = useState(false);
  const [actionError, setActionError] = useState('');
  const [busyId, setBusyId] = useState('');

  async function readOne(id) {
    setBusyId(id); setActionError('');
    try { await markRead(id); }
    catch (error) { setActionError(error.message || 'Unable to update notification.'); }
    finally { setBusyId(''); }
  }

  async function readAll() {
    setBusyId('all'); setActionError('');
    try { await markAllRead(); }
    catch (error) { setActionError(error.message || 'Unable to update notifications.'); }
    finally { setBusyId(''); }
  }

  return (
    <div className="notification-menu">
      <button className="notification-bell" type="button" aria-label={`Notifications, ${unreadCount} unread`} aria-expanded={open} onClick={() => setOpen((value) => !value)}>
        <span aria-hidden="true">♢</span><span>Notifications</span>{unreadCount > 0 && <span className="notification-count">{unreadCount > 99 ? '99+' : unreadCount}</span>}
      </button>
      {open && <section className="notification-popover" aria-label="Notifications">
        <div className="notification-popover-heading"><div><h2>Notifications</h2><small>{unreadCount} unread</small></div><div className="notification-popover-actions"><button type="button" className="notification-text-button" onClick={refresh}>Refresh</button>{unreadCount > 0 && <button type="button" className="notification-text-button" disabled={busyId === 'all'} onClick={readAll}>Mark all read</button>}</div></div>
        {socketStatus === 'unavailable' && <p className="notification-connect-note" role="status">Live updates are unavailable. You can still refresh notifications.</p>}
        {(loadError || actionError) && <div className="notification-error" role="alert"><span>{actionError || loadError}</span><button type="button" className="notification-text-button" onClick={refresh}>Try again</button></div>}
        {notifications.length === 0 && !loadError ? <p className="notification-empty">You’re all caught up.</p> : <ul className="notification-list">{notifications.map((notification) => <li className={notification.isRead ? 'is-read' : 'is-unread'} key={notification.id}>
          <div><strong>{notification.title}</strong><p>{notification.message}</p><time dateTime={notification.createdAt}>{notificationDate(notification.createdAt)}</time></div>
          {!notification.isRead && <button className="notification-text-button" type="button" disabled={busyId === notification.id} onClick={() => readOne(notification.id)}>Mark read</button>}
        </li>)}</ul>}
      </section>}
    </div>
  );
}

export default function CrmLayout({ activePath, children, navigate, title }) {
  const { user, signOut, storageWarning } = useAuth();

  function handleNavigation(event, path) {
    event.preventDefault();
    navigate(path);
  }

  return (
    <div className="crm-shell">
      <aside className="sidebar" aria-label="CRM sidebar">
        <a className="brand-lockup sidebar-brand" href="/dashboard" onClick={(event) => handleNavigation(event, '/dashboard')}>
          <span className="brand-mark" aria-hidden="true">M</span>
          <span>MarketPulse</span>
        </a>
        <div className="sidebar-label">Workspace</div>
        <nav aria-label="Main navigation">
          <a
            className={`nav-link${activePath === '/dashboard' ? ' active' : ''}`}
            href="/dashboard"
            aria-current={activePath === '/dashboard' ? 'page' : undefined}
            onClick={(event) => handleNavigation(event, '/dashboard')}
          >
            <span className="nav-icon" aria-hidden="true">▦</span>
            Dashboard
          </a>
          <a
            className={`nav-link${activePath === '/companies' ? ' active' : ''}`}
            href="/companies"
            aria-current={activePath === '/companies' ? 'page' : undefined}
            onClick={(event) => handleNavigation(event, '/companies')}
          >
            <span className="nav-icon" aria-hidden="true">▤</span>
            Companies
          </a>
          <a
            className={`nav-link${activePath === '/contacts' ? ' active' : ''}`}
            href="/contacts"
            aria-current={activePath === '/contacts' ? 'page' : undefined}
            onClick={(event) => handleNavigation(event, '/contacts')}
          >
            <span className="nav-icon" aria-hidden="true">▧</span>
            Contacts
          </a>
          {LEAD_ROLES.includes(user?.role) && (
            <a
              className={`nav-link${activePath === '/leads' ? ' active' : ''}`}
              href="/leads"
              aria-current={activePath === '/leads' ? 'page' : undefined}
              onClick={(event) => handleNavigation(event, '/leads')}
            >
              <span className="nav-icon" aria-hidden="true">▣</span>
              Leads
            </a>
          )}
          {canViewCampaigns(user?.role) && (
            <a
              className={`nav-link${activePath === '/campaigns' ? ' active' : ''}`}
              href="/campaigns"
              aria-current={activePath === '/campaigns' ? 'page' : undefined}
              onClick={(event) => handleNavigation(event, '/campaigns')}
            >
              <span className="nav-icon" aria-hidden="true">▧</span>
              Campaigns
            </a>
          )}
        </nav>
        <footer className="sidebar-bottom">
          <div className="user-summary">
            <span className="user-avatar" aria-hidden="true">{user?.name?.charAt(0)?.toUpperCase() || 'U'}</span>
            <span className="user-copy">
              <strong>{user?.name || 'MarketPulse user'}</strong>
              <small>{user?.role || ''}</small>
            </span>
          </div>
          <button className="logout-button" type="button" onClick={signOut}>
            <span aria-hidden="true">↪</span>
            Log out
          </button>
        </footer>
      </aside>

      <main className="workspace-main">
        <header className="workspace-header">
          <div>
            <p className="eyebrow">Workspace</p>
            <h1>{title}</h1>
          </div>
          <div className="workspace-header-actions"><NotificationBell /><span className="role-pill">{user?.role}</span></div>
        </header>
        {storageWarning && (
          <div className="notice" role="status">
            This browser could not save your session. You may need to sign in again after refreshing.
          </div>
        )}
        {children}
      </main>
    </div>
  );
}
