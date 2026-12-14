import { useEffect, useState } from 'react';
import { useAuth } from '../auth/authContext.js';
import CrmLayout from '../components/CrmLayout.jsx';
import { getActivityCompanyName, fetchDashboardData } from '../services/dashboardService.js';
import { getActivityLabel } from '../services/activityService.js';

const INTENT_LEVELS = ['Low', 'Medium', 'High'];

function formatTimestamp(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Unknown time';
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}

function DashboardState({ children, error, retry }) {
  if (error) {
    return (
      <div className="dashboard-message error-state" role="alert">
        <p>{error.message || 'This information could not be loaded.'}</p>
        <button className="secondary-button" type="button" onClick={retry}>Try again</button>
      </div>
    );
  }
  return children;
}

export default function DashboardPage({ navigate }) {
  const { user, authenticatedRequest } = useAuth();
  const [data, setData] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    let active = true;
    fetchDashboardData(authenticatedRequest)
      .then((result) => { if (active) setData(result); })
      .finally(() => { if (active) setIsLoading(false); });
    return () => { active = false; };
  }, [authenticatedRequest, retryCount]);

  function retry() {
    setIsLoading(true);
    setRetryCount((count) => count + 1);
  }

  const companyResult = data?.companies;
  const summary = companyResult?.value?.summary;
  const metricCards = [
    { label: 'Total companies', value: summary?.total, error: companyResult?.error },
    { label: 'Total contacts', value: data?.contacts?.value, error: data?.contacts?.error },
    { label: 'Total leads', value: data?.leads?.value, error: data?.leads?.error },
    { label: 'High-intent companies', value: summary?.highIntent, error: companyResult?.error },
  ];
  const companies = companyResult?.value?.records || [];
  const activities = data?.activities?.value || [];

  return (
    <CrmLayout activePath="/dashboard" navigate={navigate} title="Dashboard">
      <section className="dashboard-content" aria-label="Dashboard overview">
        <div className="dashboard-welcome">
          <div>
            <p className="eyebrow">Workspace overview</p>
            <h2>Welcome, {user?.name?.split(' ')[0] || 'there'}</h2>
            <p>Here’s a snapshot of your MarketPulse data.</p>
          </div>
          <button className="secondary-button dashboard-retry" type="button" onClick={retry} disabled={isLoading}>
            {isLoading && data ? 'Refreshing…' : 'Refresh data'}
          </button>
        </div>

        {isLoading && !data ? (
          <div className="dashboard-loading" role="status"><span className="loading-indicator" aria-hidden="true" />Loading dashboard data…</div>
        ) : (
          <>
            <div className="dashboard-metrics">
              {metricCards.map((metric) => (
                <article className="dashboard-metric-card" key={metric.label}>
                  <span>{metric.label}</span>
                  {metric.error ? <strong className="metric-unavailable">Unavailable</strong> : <strong>{metric.value ?? '—'}</strong>}
                </article>
              ))}
            </div>

            <div className="dashboard-grid">
              <section className="dashboard-panel" aria-labelledby="intent-distribution-title">
                <div className="dashboard-panel-heading">
                  <div><p className="eyebrow">Company signals</p><h2 id="intent-distribution-title">Intent distribution</h2></div>
                </div>
                <DashboardState error={companyResult?.error} retry={retry}>
                  {companyResult?.value && summary.total === 0 ? (
                    <p className="dashboard-empty">No companies to summarize yet.</p>
                  ) : (
                    <div className="intent-distribution">
                      {INTENT_LEVELS.map((level) => {
                        const count = summary?.distribution[level] ?? 0;
                        const percentage = summary?.total ? (count / summary.total) * 100 : 0;
                        const range = level === 'Low' ? '0–39' : level === 'Medium' ? '40–69' : '70–100';
                        return (
                          <div className="intent-distribution-row" key={level}>
                            <div className="intent-distribution-label">
                              <div className="intent-level-copy">
                                <span className={`intent-badge intent-${level.toLowerCase()}`}>{level}</span>
                                <span className="intent-score-range">Score {range}</span>
                              </div>
                              <strong>{count} <span>{count === 1 ? 'company' : 'companies'}</span></strong>
                            </div>
                            <div className="intent-track" aria-label={`${level}: ${count} companies`}><span className={`intent-fill intent-fill-${level.toLowerCase()}`} style={{ width: `${percentage}%` }} /></div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </DashboardState>
                <p className="dashboard-footnote">Based on backend intent scores across all listed companies.</p>
              </section>

              <section className="dashboard-panel recent-activities-panel" aria-labelledby="recent-activities-title">
                <div className="dashboard-panel-heading">
                  <div><p className="eyebrow">Latest events</p><h2 id="recent-activities-title">Recent activities</h2></div>
                </div>
                <DashboardState error={data?.activities?.error} retry={retry}>
                  {activities.length === 0 ? (
                    <p className="dashboard-empty">No recent activities found.</p>
                  ) : (
                    <ul className="recent-activity-list">
                      {activities.map((activity) => (
                        <li className="recent-activity-item" key={activity.id}>
                          <span className="recent-activity-dot" aria-hidden="true" />
                          <div className="recent-activity-copy">
                            <strong>{getActivityLabel(activity.eventType)}</strong>
                            <span className={activity.companyId ? 'activity-company' : 'activity-visitor'}>
                              {getActivityCompanyName(activity, companies)}
                            </span>
                            <small><span>Page</span> <code>{activity.page || '—'}</code></small>
                          </div>
                          <time dateTime={activity.timestamp}>{formatTimestamp(activity.timestamp)}</time>
                        </li>
                      ))}
                    </ul>
                  )}
                </DashboardState>
              </section>
            </div>
          </>
        )}
      </section>
    </CrmLayout>
  );
}
