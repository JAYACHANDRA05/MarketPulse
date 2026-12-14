import { useEffect, useState } from 'react';
import { useAuth } from '../auth/authContext.js';
import { fetchCompanies, getCompanyDetailsPath } from '../services/companyService.js';
import CrmLayout from '../components/CrmLayout.jsx';

function displayNumber(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return '—';
  }
  return new Intl.NumberFormat().format(value);
}

function CompanyRows({ companies, navigate }) {
  return companies.map((company) => (
    <tr key={company.id}>
      <td>
        <a
          className="company-name company-name-link"
          href={getCompanyDetailsPath(company.id)}
          onClick={(event) => {
            event.preventDefault();
            navigate(getCompanyDetailsPath(company.id));
          }}
        >
          {company.name}
        </a>
        {company.website && <div className="company-website">{company.website}</div>}
      </td>
      <td>{company.industry}</td>
      <td>{[company.location?.city, company.location?.country].filter(Boolean).join(', ') || '—'}</td>
      <td>{company.companySize}</td>
      <td>
        <span className={`status-pill status-${String(company.status).toLowerCase()}`}>
          {company.status}
        </span>
      </td>
      <td className="numeric-cell">{displayNumber(company.employeeCount)}</td>
      <td className="numeric-cell">{displayNumber(company.annualRevenue)}</td>
      <td>
        <div className="intent-cell">
          <strong>{company.intentScore}</strong>
          <span className={`intent-badge intent-${company.intentLevel.toLowerCase()}`}>
            {company.intentLevel}
          </span>
        </div>
      </td>
    </tr>
  ));
}

export default function CompaniesPage({ navigate }) {
  const { authenticatedRequest } = useAuth();
  const [companies, setCompanies] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    let active = true;
    async function loadCompanies() {
      try {
        const records = await fetchCompanies(authenticatedRequest);
        if (active) setCompanies(records);
      } catch (requestError) {
        if (active) {
          setError(requestError.message || 'Unable to load companies. Please try again.');
        }
      } finally {
        if (active) setIsLoading(false);
      }
    }

    void loadCompanies();
    return () => {
      active = false;
    };
  }, [authenticatedRequest, retryCount]);

  return (
    <CrmLayout activePath="/companies" navigate={navigate} title="Companies">
      <section className="companies-content" aria-labelledby="companies-heading">
        <div className="companies-heading-row">
          <div>
            <h2 id="companies-heading">Company portfolio</h2>
            <p>Review company details and backend-calculated intent scores.</p>
          </div>
          {!isLoading && !error && companies.length > 0 && (
            <span className="company-count">{companies.length} {companies.length === 1 ? 'company' : 'companies'}</span>
          )}
        </div>

        {isLoading && (
          <div className="companies-state companies-list-state" role="status">
            <span className="loading-indicator" aria-hidden="true" />
            <p>Loading companies…</p>
          </div>
        )}

        {!isLoading && error && (
          <div className="companies-state companies-list-state error-state" role="alert">
            <h3>Companies could not be loaded</h3>
            <p>{error}</p>
            <button className="primary-button" type="button" onClick={() => {
              setIsLoading(true);
              setError('');
              setRetryCount((count) => count + 1);
            }}>
              Try again
            </button>
          </div>
        )}

        {!isLoading && !error && companies.length === 0 && (
          <div className="companies-state companies-list-state empty-state">
            <div className="placeholder-icon" aria-hidden="true">▤</div>
            <h3>No companies yet</h3>
            <p>Companies will appear here when they are added to MarketPulse.</p>
          </div>
        )}

        {!isLoading && !error && companies.length > 0 && (
          <div className="companies-table-wrap" role="region" aria-label="Companies table" tabIndex="0">
            <table className="companies-table">
              <thead>
                <tr>
                  <th scope="col">Company</th>
                  <th scope="col">Industry</th>
                  <th scope="col">Location</th>
                  <th scope="col">Size</th>
                  <th scope="col">Status</th>
                  <th scope="col" className="numeric-cell">Employees</th>
                  <th scope="col" className="numeric-cell">Annual revenue</th>
                  <th scope="col">Intent score</th>
                </tr>
              </thead>
              <tbody><CompanyRows companies={companies} navigate={navigate} /></tbody>
            </table>
          </div>
        )}
      </section>
    </CrmLayout>
  );
}
