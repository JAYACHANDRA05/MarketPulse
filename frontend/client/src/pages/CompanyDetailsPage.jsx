import { useEffect, useState } from 'react';
import { useAuth } from '../auth/authContext.js';
import { fetchCompany } from '../services/companyService.js';
import { fetchCompanyActivities, getActivityLabel } from '../services/activityService.js';
import CrmLayout from '../components/CrmLayout.jsx';

function formatNumber(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return '—';
  }
  return new Intl.NumberFormat().format(value);
}

function formatTimestamp(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return 'Unknown time';
  }
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
}

function CompanyInformation({ company }) {
  return (
    <section className="company-detail-card" aria-labelledby="company-details-heading">
      <div className="company-detail-title-row">
        <div>
          <p className="eyebrow">Company profile</p>
          <h2 id="company-details-heading">{company.name}</h2>
          {company.website && <p className="company-detail-website">{company.website}</p>}
        </div>
        <div className="company-intent-summary" aria-label={`Intent score ${company.intentScore}, ${company.intentLevel} intent`}>
          <div className="company-intent-score-copy">
            <span className="company-intent-label">Intent score</span>
            <span className="intent-score-number">{company.intentScore}</span>
          </div>
          <span className={`intent-badge intent-${company.intentLevel.toLowerCase()}`}>
            {company.intentLevel}
          </span>
        </div>
      </div>

      <div className="company-detail-groups">
        <section className="company-detail-group" aria-labelledby="company-business-heading">
          <h3 id="company-business-heading">Business details</h3>
          <dl className="company-detail-grid">
            <div><dt>Industry</dt><dd>{company.industry || '—'}</dd></div>
            <div><dt>Location</dt><dd>{[company.location?.city, company.location?.country].filter(Boolean).join(', ') || '—'}</dd></div>
            <div><dt>Company size</dt><dd>{company.companySize || '—'}</dd></div>
            <div><dt>Status</dt><dd><span className={`status-pill status-${String(company.status).toLowerCase()}`}>{company.status || '—'}</span></dd></div>
            <div><dt>Employees</dt><dd>{formatNumber(company.employeeCount)}</dd></div>
            <div><dt>Annual revenue</dt><dd>{formatNumber(company.annualRevenue)}</dd></div>
          </dl>
        </section>
        <section className="company-detail-group record-details-group" aria-labelledby="company-record-heading">
          <h3 id="company-record-heading">Record details</h3>
          <dl className="company-detail-grid">
            <div><dt>Assigned user</dt><dd className="reference-value">{company.assignedTo || 'Unassigned'}</dd></div>
            <div><dt>Created</dt><dd>{company.createdAt ? formatTimestamp(company.createdAt) : '—'}</dd></div>
            <div><dt>Last updated</dt><dd>{company.updatedAt ? formatTimestamp(company.updatedAt) : '—'}</dd></div>
          </dl>
        </section>
      </div>
    </section>
  );
}

function ActivityMetadata({ metadata }) {
  if (!metadata || typeof metadata !== 'object' || Object.keys(metadata).length === 0) {
    return null;
  }

  return (
    <details className="activity-metadata">
      <summary>Event details</summary>
      <pre>{JSON.stringify(metadata, null, 2)}</pre>
    </details>
  );
}

function ActivityTimelineItem({ activity }) {
  return (
    <li className="timeline-item">
      <span className={`timeline-marker event-${activity.eventType.toLowerCase()}`} aria-hidden="true" />
      <div className="timeline-entry">
        <div className="timeline-event-header">
          <h3>{getActivityLabel(activity.eventType)}</h3>
          <time dateTime={activity.timestamp}>{formatTimestamp(activity.timestamp)}</time>
        </div>
        <p className="timeline-page">Page <code>{activity.page}</code></p>
        <ActivityMetadata metadata={activity.metadata} />
      </div>
    </li>
  );
}

export default function CompanyDetailsPage({ companyId, navigate }) {
  const { authenticatedRequest } = useAuth();
  const [company, setCompany] = useState(null);
  const [isCompanyLoading, setIsCompanyLoading] = useState(true);
  const [companyError, setCompanyError] = useState(null);
  const [companyRetry, setCompanyRetry] = useState(0);
  const [activityResponse, setActivityResponse] = useState(null);
  const [isActivitiesLoading, setIsActivitiesLoading] = useState(true);
  const [activityError, setActivityError] = useState(null);
  const [activityPage, setActivityPage] = useState(1);
  const [activityRetry, setActivityRetry] = useState(0);

  useEffect(() => {
    let active = true;
    async function loadCompany() {
      try {
        const record = await fetchCompany(authenticatedRequest, companyId);
        if (active) {
          setCompany(record);
          setCompanyError(null);
        }
      } catch (error) {
        if (active) setCompanyError(error);
      } finally {
        if (active) setIsCompanyLoading(false);
      }
    }

    void loadCompany();
    return () => {
      active = false;
    };
  }, [authenticatedRequest, companyId, companyRetry]);

  useEffect(() => {
    if (!company) return undefined;

    let active = true;
    async function loadActivities() {
      try {
        const response = await fetchCompanyActivities(
          authenticatedRequest,
          companyId,
          activityPage,
        );
        if (active) {
          setActivityResponse(response);
          setActivityError(null);
        }
      } catch (error) {
        if (active) setActivityError(error);
      } finally {
        if (active) setIsActivitiesLoading(false);
      }
    }

    void loadActivities();
    return () => {
      active = false;
    };
  }, [authenticatedRequest, company, companyId, activityPage, activityRetry]);

  function retryCompany() {
    setIsCompanyLoading(true);
    setCompanyError(null);
    setCompanyRetry((attempt) => attempt + 1);
  }

  function retryActivities() {
    setIsActivitiesLoading(true);
    setActivityError(null);
    setActivityRetry((attempt) => attempt + 1);
  }

  function changeActivityPage(nextPage) {
    setIsActivitiesLoading(true);
    setActivityError(null);
    setActivityPage(nextPage);
  }

  const companyNotFound = companyError?.status === 404;

  return (
    <CrmLayout activePath="/companies" navigate={navigate} title={company?.name || 'Company details'}>
      <div className="company-details-content">
        <button className="back-link" type="button" onClick={() => navigate('/companies')}>
          <span aria-hidden="true">←</span> Back to Companies
        </button>

        {isCompanyLoading && !company && (
          <div className="companies-state company-detail-state" role="status">
            <span className="loading-indicator" aria-hidden="true" />
            <p>Loading company…</p>
          </div>
        )}

        {!isCompanyLoading && companyError && !company && (
          <div className="companies-state company-detail-state error-state" role={companyNotFound ? 'status' : 'alert'}>
            <h3>{companyNotFound ? 'Company not found' : 'Company could not be loaded'}</h3>
            <p>{companyNotFound ? 'This company may have been removed or the link may be incorrect.' : (companyError.message || 'Please try again.')}</p>
            {!companyNotFound && (
              <button className="primary-button" type="button" onClick={retryCompany}>Try again</button>
            )}
          </div>
        )}

        {company && <CompanyInformation company={company} />}

        {company && (
          <section className="activity-timeline-section" aria-labelledby="activity-timeline-heading">
            <div className="timeline-heading-row">
              <div>
                <p className="eyebrow">Website engagement</p>
                <h2 id="activity-timeline-heading">Activity timeline</h2>
              </div>
              {activityResponse?.pagination && (
                <span className="company-count">{activityResponse.pagination.total} {activityResponse.pagination.total === 1 ? 'event' : 'events'}</span>
              )}
            </div>

            {isActivitiesLoading && (
              <div className="companies-state company-detail-state timeline-state" role="status">
                <span className="loading-indicator" aria-hidden="true" />
                <p>Loading activity…</p>
              </div>
            )}

            {!isActivitiesLoading && activityError && (
              <div className="companies-state company-detail-state error-state timeline-state" role="alert">
                <h3>Activity could not be loaded</h3>
                <p>{activityError.message || 'Please try again.'}</p>
                <button className="primary-button" type="button" onClick={retryActivities}>Try again</button>
              </div>
            )}

            {!isActivitiesLoading && !activityError && activityResponse?.activities.length === 0 && (
              <div className="companies-state company-detail-state empty-state timeline-state">
                <h3>No activity yet</h3>
                <p>Company-associated website events will appear here.</p>
              </div>
            )}

            {!isActivitiesLoading && !activityError && activityResponse?.activities.length > 0 && (
              <>
                <ol className="activity-timeline">
                  {activityResponse.activities.map((activity) => (
                    <ActivityTimelineItem key={activity.id} activity={activity} />
                  ))}
                </ol>
                {activityResponse.pagination.totalPages > 1 && (
                  <div className="timeline-pagination">
                    <button
                      className="secondary-button"
                      type="button"
                      aria-label="Show newer activity"
                      disabled={activityResponse.pagination.page <= 1}
                      onClick={() => changeActivityPage(activityPage - 1)}
                    >
                      Newer
                    </button>
                    <span className="timeline-page-indicator" aria-live="polite">Page {activityResponse.pagination.page} of {activityResponse.pagination.totalPages}</span>
                    <button
                      className="secondary-button"
                      type="button"
                      aria-label="Show older activity"
                      disabled={activityResponse.pagination.page >= activityResponse.pagination.totalPages}
                      onClick={() => changeActivityPage(activityPage + 1)}
                    >
                      Older
                    </button>
                  </div>
                )}
              </>
            )}
          </section>
        )}
      </div>
    </CrmLayout>
  );
}
