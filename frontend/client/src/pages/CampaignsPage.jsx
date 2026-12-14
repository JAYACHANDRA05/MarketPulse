import { useEffect, useState } from 'react';
import { useAuth } from '../auth/authContext.js';
import CrmLayout from '../components/CrmLayout.jsx';
import {
  assignCampaignCompanies,
  canManageCampaigns,
  CAMPAIGN_STATUSES,
  CAMPAIGN_TYPES,
  createCampaign,
  deleteCampaign,
  fetchCampaign,
  fetchCampaignCompanies,
  fetchCampaigns,
  removeCampaignCompany,
  updateCampaign,
  validateCampaignInput,
} from '../services/campaignService.js';

function dateValue(value) {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toISOString().slice(0, 10);
}

function displayDate(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeZone: 'UTC' }).format(date);
}

function CampaignForm({ campaign, onCancel, onSave }) {
  const [values, setValues] = useState(() => ({
    name: campaign?.name || '',
    description: campaign?.description || '',
    type: campaign?.type || '',
    status: campaign?.status || 'Draft',
    startDate: dateValue(campaign?.startDate),
    endDate: dateValue(campaign?.endDate),
  }));
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  function change(event) {
    setValues((current) => ({ ...current, [event.target.name]: event.target.value }));
    setError('');
  }

  async function submit(event) {
    event.preventDefault();
    const validation = validateCampaignInput(values);
    if (validation) { setError(validation); return; }
    setSaving(true);
    try { await onSave(values); }
    catch (saveError) { setError(saveError.message || 'Unable to save this campaign.'); }
    finally { setSaving(false); }
  }

  return (
    <section className="campaign-form-panel" aria-labelledby="campaign-form-heading">
      <div className="campaign-form-heading">
        <div><p className="eyebrow">Campaign details</p><h2 id="campaign-form-heading">{campaign ? 'Edit campaign' : 'Create campaign'}</h2></div>
        <button className="secondary-button" type="button" onClick={onCancel}>Cancel</button>
      </div>
      <form className="campaign-form" onSubmit={submit} noValidate>
        <label>Campaign name <span>*</span><input name="name" value={values.name} onChange={change} required maxLength="160" /></label>
        <label>Type<select name="type" value={values.type} onChange={change}><option value="">Select type</option>{CAMPAIGN_TYPES.map((type) => <option key={type}>{type}</option>)}</select></label>
        <label>Status<select name="status" value={values.status} onChange={change}>{CAMPAIGN_STATUSES.map((status) => <option key={status}>{status}</option>)}</select></label>
        <label>Start date <span>*</span><input type="date" name="startDate" value={values.startDate} onChange={change} required /></label>
        <label>End date <span>*</span><input type="date" name="endDate" value={values.endDate} onChange={change} required /></label>
        <label className="campaign-description-field">Description<textarea name="description" rows="3" value={values.description} onChange={change} /></label>
        {error && <p className="campaign-form-error" role="alert">{error}</p>}
        <div className="campaign-form-actions"><button className="primary-button" disabled={saving}>{saving ? 'Saving…' : campaign ? 'Save changes' : 'Create campaign'}</button><span>* Required fields</span></div>
      </form>
    </section>
  );
}

function CampaignDetails({ campaign, companies, canManage, loading, error, onRetry, onRemove, onAssign, assigning }) {
  const assignedIds = new Set((campaign?.companies || []).map((company) => company.id));
  const availableCompanies = companies.filter((company) => !assignedIds.has(company.id));
  const [selection, setSelection] = useState({ campaignId: campaign?.id, ids: [] });
  const selectedIds = selection.campaignId === campaign?.id ? selection.ids : [];

  if (loading) return <section className="campaign-detail-panel" role="status"><span className="loading-indicator" aria-hidden="true" /><p>Loading campaign details…</p></section>;
  if (error) return <section className="companies-state campaign-state error-state" role="alert"><h3>Campaign details unavailable</h3><p>{error}</p><button className="secondary-button" type="button" onClick={onRetry}>Try again</button></section>;
  if (!campaign) return null;

  function submitAssignment(event) {
    event.preventDefault();
    if (selectedIds.length) onAssign(selectedIds);
  }

  return (
    <section className="campaign-detail-panel" aria-labelledby="campaign-detail-heading">
      <div className="campaign-detail-heading"><div><p className="eyebrow">Campaign overview</p><h2 id="campaign-detail-heading">{campaign.name}</h2></div><span className={`campaign-status-badge campaign-status-${campaign.status.toLowerCase()}`}>{campaign.status}</span></div>
      {campaign.description && <p className="campaign-description">{campaign.description}</p>}
      <dl className="campaign-facts"><div><dt>Type</dt><dd>{campaign.type || '—'}</dd></div><div><dt>Start date</dt><dd>{displayDate(campaign.startDate)}</dd></div><div><dt>End date</dt><dd>{displayDate(campaign.endDate)}</dd></div><div><dt>Created by</dt><dd>{campaign.createdBy || '—'}</dd></div></dl>
      <div className="campaign-company-section">
        <div className="campaign-company-heading"><div><h3>Associated companies</h3><p>{(campaign.companies || []).length} assigned</p></div></div>
        {!campaign.companies?.length ? <p className="campaign-empty-companies">No companies are assigned to this campaign.</p> : (
          <ul className="campaign-company-list">{campaign.companies.map((company) => <li key={company.id}><span><strong>{company.name}</strong><small>{[company.industry, company.location?.city, company.location?.country].filter(Boolean).join(' · ') || 'Company'}</small></span>{canManage && <button className="campaign-action-button campaign-remove-button" type="button" onClick={() => onRemove(company)}>Remove</button>}</li>)}</ul>
        )}
        {canManage && <form className="campaign-assignment-form" onSubmit={submitAssignment}>
          <label htmlFor="campaign-company-select">Assign companies</label>
          <select id="campaign-company-select" multiple value={selectedIds} onChange={(event) => setSelection({ campaignId: campaign.id, ids: Array.from(event.target.selectedOptions, (option) => option.value) })} disabled={availableCompanies.length === 0}>
            {availableCompanies.map((company) => <option key={company.id} value={company.id}>{company.name}</option>)}
          </select>
          {availableCompanies.length === 0 && <small>All available companies are assigned.</small>}
          <button className="secondary-button" type="submit" disabled={assigning || selectedIds.length === 0}>{assigning ? 'Assigning…' : 'Assign selected'}</button>
        </form>}
      </div>
    </section>
  );
}

export default function CampaignsPage({ navigate }) {
  const { user, authenticatedRequest } = useAuth();
  const canManage = canManageCampaigns(user?.role);
  const [campaigns, setCampaigns] = useState([]);
  const [companies, setCompanies] = useState([]);
  const [selectedId, setSelectedId] = useState('');
  const [selectedCampaign, setSelectedCampaign] = useState(null);
  const [detailCampaignId, setDetailCampaignId] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [detailError, setDetailError] = useState('');
  const [companiesError, setCompaniesError] = useState('');
  const [retryCount, setRetryCount] = useState(0);
  const [editing, setEditing] = useState(null);
  const [creating, setCreating] = useState(false);
  const [mutationError, setMutationError] = useState('');
  const [notice, setNotice] = useState('');
  const [assigning, setAssigning] = useState(false);

  useEffect(() => {
    let active = true;
    fetchCampaigns(authenticatedRequest).then((items) => {
      if (active) { setCampaigns(items); setError(''); }
    }).catch((requestError) => { if (active) setError(requestError.message || 'Unable to load campaigns.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [authenticatedRequest, retryCount]);

  useEffect(() => {
    let active = true;
    fetchCampaignCompanies(authenticatedRequest).then((items) => { if (active) { setCompanies(items); setCompaniesError(''); } })
      .catch((requestError) => { if (active) setCompaniesError(requestError.message || 'Company choices could not be loaded.'); });
    return () => { active = false; };
  }, [authenticatedRequest, retryCount]);

  useEffect(() => {
    if (!selectedId) return undefined;
    let active = true;
    fetchCampaign(authenticatedRequest, selectedId).then((campaign) => {
      if (active) { setSelectedCampaign(campaign); setDetailCampaignId(selectedId); setDetailError(''); }
    }).catch((requestError) => { if (active) setDetailError(requestError.message || 'Unable to load campaign details.'); });
    return () => { active = false; };
  }, [authenticatedRequest, selectedId, retryCount]);

  function reload() { setLoading(true); setRetryCount((count) => count + 1); }

  function showCampaign(campaignId) {
    setDetailError('');
    setSelectedId(campaignId);
  }

  async function save(values) {
    const result = editing
      ? await updateCampaign(authenticatedRequest, editing.id, values)
      : await createCampaign(authenticatedRequest, values);
    setSelectedId(result.id);
    setSelectedCampaign(result);
    setDetailCampaignId(result.id);
    setNotice(editing ? 'Campaign updated successfully.' : 'Campaign created successfully.');
    setMutationError(''); setEditing(null); setCreating(false); reload();
  }

  async function remove(campaign) {
    if (!window.confirm(`Delete “${campaign.name}”? Its company assignments will also be removed.`)) return;
    try {
      await deleteCampaign(authenticatedRequest, campaign.id);
      setSelectedId(''); setSelectedCampaign(null); setDetailCampaignId(''); setNotice('Campaign deleted successfully.'); setMutationError(''); reload();
    } catch (requestError) { setMutationError(requestError.message || 'Unable to delete campaign.'); }
  }

  async function assign(companyIds) {
    if (!selectedId) return;
    setAssigning(true); setMutationError('');
    try {
      const updated = await assignCampaignCompanies(authenticatedRequest, selectedId, companyIds);
      setSelectedCampaign(updated); setDetailCampaignId(updated.id); setNotice('Companies assigned successfully.'); reload();
    } catch (requestError) { setMutationError(requestError.message || 'Unable to assign companies.'); }
    finally { setAssigning(false); }
  }

  async function unassign(company) {
    if (!window.confirm(`Remove ${company.name} from this campaign?`)) return;
    try {
      await removeCampaignCompany(authenticatedRequest, selectedId, company.id);
      setNotice('Company removed from campaign.'); setMutationError(''); reload();
    } catch (requestError) { setMutationError(requestError.message || 'Unable to remove company assignment.'); }
  }

  function startEdit(campaign) {
    setEditing(campaign); setCreating(false); setNotice(''); setMutationError('');
  }

  return (
    <CrmLayout activePath="/campaigns" navigate={navigate} title="Campaigns">
      <section className="campaigns-content" aria-labelledby="campaigns-heading">
        <div className="campaigns-heading-row"><div><h2 id="campaigns-heading">Campaign management</h2><p>Review campaign schedules and company assignments.</p></div><div className="campaigns-heading-actions">{!loading && !error && <span className="company-count">{campaigns.length} {campaigns.length === 1 ? 'campaign' : 'campaigns'}</span>}{canManage && !creating && !editing && <button className="primary-button" type="button" onClick={() => { setCreating(true); setNotice(''); setMutationError(''); }}>Add campaign</button>}</div></div>
        {notice && <p className="campaign-notice" role="status">{notice}</p>}
        {mutationError && <div className="companies-state campaign-state error-state" role="alert"><h3>Campaign action failed</h3><p>{mutationError}</p></div>}
        {companiesError && <div className="campaign-warning" role="status"><span>{companiesError}</span><button className="secondary-button" type="button" onClick={reload}>Retry company list</button></div>}
        {(creating || editing) && canManage && <CampaignForm key={editing?.id || 'new-campaign'} campaign={editing} onCancel={() => { setCreating(false); setEditing(null); }} onSave={save} />}
        {loading && <div className="companies-state campaign-state" role="status"><span className="loading-indicator" aria-hidden="true" /><p>Loading campaigns…</p></div>}
        {!loading && error && <div className="companies-state campaign-state error-state" role="alert"><h3>Campaigns could not be loaded</h3><p>{error}</p><button className="primary-button" type="button" onClick={reload}>Try again</button></div>}
        {!loading && !error && campaigns.length === 0 && <div className="companies-state campaign-state empty-state"><h3>No campaigns yet</h3><p>Campaigns will appear here when they are created.</p>{canManage && <button className="primary-button" type="button" onClick={() => setCreating(true)}>Create campaign</button>}</div>}
        {!loading && !error && campaigns.length > 0 && <div className="companies-table-wrap campaign-table-wrap" role="region" aria-label="Campaigns table" tabIndex="0"><table className="companies-table campaigns-table"><thead><tr><th>Campaign</th><th>Type</th><th>Status</th><th>Schedule</th><th>Companies</th><th>Actions</th></tr></thead><tbody>{campaigns.map((campaign) => <tr key={campaign.id}>
          <td><button type="button" className="campaign-name-button" onClick={() => showCampaign(campaign.id)}>{campaign.name}</button>{campaign.description && <small className="campaign-row-description">{campaign.description}</small>}</td>
          <td>{campaign.type || '—'}</td><td><span className={`campaign-status-badge campaign-status-${campaign.status.toLowerCase()}`}>{campaign.status}</span></td>
          <td>{displayDate(campaign.startDate)} – {displayDate(campaign.endDate)}</td><td>{campaign.companies?.length ?? 0}</td>
          <td className="campaign-row-actions"><button className="campaign-action-button" type="button" onClick={() => showCampaign(campaign.id)}>View</button>{canManage && <><button className="campaign-action-button" type="button" onClick={() => startEdit(campaign)}>Edit</button><button className="campaign-action-button campaign-remove-button" type="button" onClick={() => remove(campaign)}>Delete</button></>}</td>
        </tr>)}</tbody></table></div>}
        {selectedId && <CampaignDetails campaign={detailCampaignId === selectedId ? selectedCampaign : null} companies={companies} canManage={canManage} loading={detailCampaignId !== selectedId && !detailError} error={detailError} onRetry={() => { setDetailError(''); setDetailCampaignId(''); setRetryCount((count) => count + 1); }} onAssign={assign} assigning={assigning} onRemove={unassign} />}
        {companies.length === 0 && !companiesError && canManage && !loading && campaigns.length > 0 && <p className="campaign-empty-companies">Create a company before assigning campaign accounts.</p>}
      </section>
    </CrmLayout>
  );
}
