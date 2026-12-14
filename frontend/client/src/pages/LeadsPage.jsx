import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../auth/authContext.js';
import CrmLayout from '../components/CrmLayout.jsx';
import {
  addLeadNote,
  canManageLeads,
  convertLead,
  createLead,
  deleteLead,
  fetchLeadNotes,
  fetchLeadReferences,
  fetchLeads,
  LEAD_SORT_FIELDS,
  LEAD_STATUSES,
  updateLead,
} from '../services/leadService.js';

const PAGE_SIZE = 10;

function formatMoney(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '—';
  return new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 }).format(value);
}

function formatDate(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(date);
}

function referenceLabel(map, id, type) {
  if (!id) return '—';
  return map.get(id) || `${type} (${id.slice(-6)})`;
}

function LeadForm({ lead, companies, contacts, users, user, userMap, onCancel, onSave }) {
  const [values, setValues] = useState(() => ({
    title: lead?.title || '',
    companyId: lead?.companyId || '',
    contactId: lead?.contactId || '',
    assignedTo: lead?.assignedTo || user.id,
    status: lead?.status || 'New',
    estimatedValue: lead?.estimatedValue ?? '',
  }));
  const [error, setError] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const companyContacts = contacts.filter((contact) => contact.companyId === values.companyId);
  const isAdmin = user.role === 'Admin';

  function changeField(event) {
    const { name, value } = event.target;
    setValues((current) => ({
      ...current,
      [name]: value,
      ...(name === 'companyId' ? { contactId: '' } : {}),
    }));
    setError('');
  }

  async function submit(event) {
    event.preventDefault();
    setIsSaving(true);
    setError('');
    try {
      await onSave(values);
    } catch (saveError) {
      setError(saveError.message || 'Unable to save this lead. Please try again.');
    } finally {
      setIsSaving(false);
    }
  }

  const statusOptions = LEAD_STATUSES.filter((status) => status !== 'Converted' || lead?.status === 'Converted');

  return (
    <section className="lead-form-panel" aria-labelledby="lead-form-heading">
      <div className="lead-form-heading">
        <div><p className="eyebrow">Lead record</p><h2 id="lead-form-heading">{lead ? 'Edit lead' : 'Create lead'}</h2></div>
        <button className="secondary-button" type="button" onClick={onCancel}>Cancel</button>
      </div>
      <form className="lead-form" onSubmit={submit} noValidate>
        <label>Lead name <span>*</span><input name="title" value={values.title} onChange={changeField} required /></label>
        <label>Company <span>*</span>
          <select name="companyId" value={values.companyId} onChange={changeField} required>
            <option value="">Select a company</option>
            {lead && !companies.some((company) => company.id === lead.companyId) && <option value={lead.companyId}>Current company ({lead.companyId.slice(-6)})</option>}
            {companies.map((company) => <option key={company.id} value={company.id}>{company.name}</option>)}
          </select>
        </label>
        <label>Contact
          <select name="contactId" value={values.contactId} onChange={changeField}>
            <option value="">No contact selected</option>
            {lead?.contactId && !companyContacts.some((contact) => contact.id === lead.contactId) && values.companyId === lead.companyId && <option value={lead.contactId}>Current contact ({lead.contactId.slice(-6)})</option>}
            {companyContacts.map((contact) => <option key={contact.id} value={contact.id}>{contact.firstName} {contact.lastName}</option>)}
          </select>
        </label>
        {isAdmin ? (
          <label>Assigned user <span>*</span>
            <select name="assignedTo" value={values.assignedTo} onChange={changeField} required>
              <option value="">Select a user</option>
              {lead && !users.some((record) => record.id === lead.assignedTo) && <option value={lead.assignedTo}>Current assignee ({lead.assignedTo.slice(-6)})</option>}
              {!lead && user.id && !users.some((record) => record.id === user.id) && <option value={user.id}>{user.name || 'Current user'} (you)</option>}
              {users.map((record) => <option key={record.id} value={record.id}>{record.name} · {record.role}</option>)}
            </select>
          </label>
        ) : (
          <label>Assigned user
            <input value={lead ? referenceLabel(userMap, values.assignedTo, 'User') : `${user.name || 'Current user'} (you)`} readOnly />
          </label>
        )}
        <label>Status
          <select name="status" value={values.status} onChange={changeField}>
            {statusOptions.map((status) => <option key={status} value={status}>{status}</option>)}
          </select>
        </label>
        <label>Estimated value
          <input name="estimatedValue" type="number" min="0" step="0.01" value={values.estimatedValue} onChange={changeField} placeholder="Optional" />
        </label>
        {error && <p className="lead-form-error" role="alert">{error}</p>}
        <div className="lead-form-actions">
          <button className="primary-button" type="submit" disabled={isSaving}>{isSaving ? 'Saving…' : lead ? 'Save changes' : 'Create lead'}</button>
          <span>* Required fields</span>
        </div>
      </form>
    </section>
  );
}

function LeadNotes({ lead, notes, loading, error, noteText, setNoteText, onSubmit, onRetry, canManage, isAddingNote, userMap }) {
  return (
    <section className="lead-notes-panel" aria-labelledby="lead-notes-heading">
      <div className="lead-form-heading">
        <div><p className="eyebrow">Lead activity</p><h2 id="lead-notes-heading">Notes · {lead.title}</h2></div>
      </div>
      {loading ? <p className="lead-notes-state" role="status">Loading notes…</p> : error ? (
        <div className="lead-notes-error" role="alert"><p>{error}</p><button className="secondary-button" type="button" onClick={onRetry}>Try again</button></div>
      ) : notes.length === 0 ? <p className="lead-notes-state">No notes yet.</p> : (
        <ol className="lead-note-list">
          {notes.map((note, index) => (
            <li key={`${note.createdAt}-${index}`}>
              <p>{note.text}</p>
              <small>{referenceLabel(userMap, note.addedBy, 'User')} · {formatDate(note.createdAt)}</small>
            </li>
          ))}
        </ol>
      )}
      {canManage && !loading && (
        <form className="lead-note-form" onSubmit={onSubmit}>
          <label htmlFor="lead-note-text">Add a note</label>
          <textarea id="lead-note-text" value={noteText} onChange={(event) => setNoteText(event.target.value)} rows="3" maxLength="2000" />
          <button className="primary-button" type="submit" disabled={!noteText.trim() || isAddingNote}>
            {isAddingNote ? 'Adding…' : 'Add note'}
          </button>
        </form>
      )}
    </section>
  );
}

export default function LeadsPage({ navigate }) {
  const { user, authenticatedRequest } = useAuth();
  const canManage = canManageLeads(user?.role);
  const [leads, setLeads] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [companies, setCompanies] = useState([]);
  const [contacts, setContacts] = useState([]);
  const [users, setUsers] = useState([]);
  const [referenceErrors, setReferenceErrors] = useState({});
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [retryCount, setRetryCount] = useState(0);
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState('');
  const [filters, setFilters] = useState({ search: '', status: '', sortBy: 'createdAt', order: 'desc' });
  const [editingLead, setEditingLead] = useState(null);
  const [isCreating, setIsCreating] = useState(false);
  const [actionError, setActionError] = useState('');
  const [notice, setNotice] = useState('');
  const [notesLead, setNotesLead] = useState(null);
  const [notes, setNotes] = useState([]);
  const [notesLoading, setNotesLoading] = useState(false);
  const [notesError, setNotesError] = useState('');
  const [noteText, setNoteText] = useState('');
  const [isAddingNote, setIsAddingNote] = useState(false);

  useEffect(() => {
    if (!canManage) return undefined;
    let active = true;
    fetchLeads(authenticatedRequest, { ...filters, page, limit: PAGE_SIZE })
      .then((response) => {
        if (active) {
          setLeads(response.leads);
          setPagination(response.pagination);
          setError('');
        }
      })
      .catch((requestError) => { if (active) setError(requestError.message || 'Unable to load leads.'); })
      .finally(() => { if (active) setIsLoading(false); });
    return () => { active = false; };
  }, [authenticatedRequest, canManage, filters, page, retryCount]);

  useEffect(() => {
    if (!canManage) return undefined;
    let active = true;
    fetchLeadReferences(authenticatedRequest, { includeUsers: user?.role === 'Admin' }).then((references) => {
      if (!active) return;
      setCompanies(references.companies);
      setContacts(references.contacts);
      setUsers(references.users);
      setReferenceErrors(references.errors);
    });
    return () => { active = false; };
  }, [authenticatedRequest, canManage, retryCount, user?.role]);

  const companyMap = useMemo(() => new Map(companies.map((company) => [company.id, company.name])), [companies]);
  const contactMap = useMemo(() => new Map(contacts.map((contact) => [contact.id, `${contact.firstName} ${contact.lastName}`])), [contacts]);
  const userEntries = users.map((record) => [record.id, record.name]);
  if (user?.id) userEntries.push([user.id, `${user.name} (you)`]);
  const userMap = new Map(userEntries);

  function reloadList() {
    setIsLoading(true);
    setRetryCount((count) => count + 1);
  }

  async function saveLead(values) {
    if (editingLead) await updateLead(authenticatedRequest, editingLead.id, values);
    else await createLead(authenticatedRequest, values);
    setNotice(editingLead ? 'Lead updated successfully.' : 'Lead created successfully.');
    setActionError('');
    setEditingLead(null);
    setIsCreating(false);
    reloadList();
  }

  function applySearch(event) {
    event.preventDefault();
    setIsLoading(true);
    setPage(1);
    setFilters((current) => ({ ...current, search: searchInput.trim() }));
  }

  function setFilter(field, value) {
    setIsLoading(true);
    setPage(1);
    setFilters((current) => ({ ...current, [field]: value }));
  }

  async function removeLead(lead) {
    if (!window.confirm(`Delete lead “${lead.title}”? This action cannot be undone.`)) return;
    setActionError('');
    try {
      await deleteLead(authenticatedRequest, lead.id);
      setNotice('Lead deleted successfully.');
      setIsLoading(true);
      if (leads.length === 1 && page > 1) setPage((current) => current - 1);
      else setRetryCount((count) => count + 1);
    } catch (deleteError) {
      setActionError(deleteError.message || 'Unable to delete this lead.');
    }
  }

  async function convert(lead) {
    if (!window.confirm(`Convert “${lead.title}” and record its conversion time?`)) return;
    setActionError('');
    try {
      await convertLead(authenticatedRequest, lead.id);
      setNotice('Lead converted successfully.');
      reloadList();
    } catch (conversionError) {
      setActionError(conversionError.message || 'Unable to convert this lead.');
    }
  }

  async function showNotes(lead) {
    if (notesLead?.id === lead.id) {
      setNotesLead(null);
      return;
    }
    setNotesLead(lead);
    setNotes([]);
    setNotesLoading(true);
    setNotesError('');
    try {
      setNotes(await fetchLeadNotes(authenticatedRequest, lead.id));
    } catch (requestError) {
      setNotesError(requestError.message || 'Unable to load notes.');
    } finally {
      setNotesLoading(false);
    }
  }

  async function retryNotes() {
    if (!notesLead) return;
    setNotesLoading(true);
    setNotesError('');
    try {
      setNotes(await fetchLeadNotes(authenticatedRequest, notesLead.id));
    } catch (requestError) {
      setNotesError(requestError.message || 'Unable to load notes.');
    } finally {
      setNotesLoading(false);
    }
  }

  async function submitNote(event) {
    event.preventDefault();
    if (!notesLead) return;
    setIsAddingNote(true);
    setNotesError('');
    try {
      const note = await addLeadNote(authenticatedRequest, notesLead.id, noteText);
      setNotes((current) => [...current, note]);
      setNoteText('');
    } catch (requestError) {
      setNotesError(requestError.message || 'Unable to add note.');
    } finally {
      setIsAddingNote(false);
    }
  }

  if (!canManage) {
    return (
      <CrmLayout activePath="/leads" navigate={navigate} title="Leads">
        <section className="companies-state leads-page-state" role="status">
          <h2>Leads are not available for this role</h2>
          <p>Lead management is available to Admin and sales roles.</p>
        </section>
      </CrmLayout>
    );
  }

  return (
    <CrmLayout activePath="/leads" navigate={navigate} title="Leads">
      <section className="leads-content" aria-labelledby="leads-heading">
        <div className="leads-heading-row">
          <div><h2 id="leads-heading">Sales pipeline</h2><p>Track opportunities and their progress.</p></div>
          <div className="leads-heading-actions">
            {pagination && <span className="company-count">{pagination.total} {pagination.total === 1 ? 'lead' : 'leads'}</span>}
            {!isCreating && !editingLead && <button className="primary-button" type="button" onClick={() => { setNotice(''); setIsCreating(true); }}>Add lead</button>}
          </div>
        </div>

        {notice && <p className="leads-notice" role="status">{notice}</p>}
        {actionError && <div className="companies-state leads-page-state error-state" role="alert"><h3>Lead action failed</h3><p>{actionError}</p></div>}

        {(isCreating || editingLead) && (
          <LeadForm
            key={editingLead?.id || 'new-lead'} lead={editingLead}
            companies={companies} contacts={contacts} users={users} user={user} userMap={userMap}
            onCancel={() => { setIsCreating(false); setEditingLead(null); }} onSave={saveLead}
          />
        )}

        {(referenceErrors.companies || referenceErrors.contacts || referenceErrors.users) && (
          <div className="lead-reference-warning" role="status">
            Some reference lists could not be loaded. {referenceErrors.companies && 'Company options are unavailable. '}{referenceErrors.contacts && 'Contact names may show as IDs. '}{referenceErrors.users && 'Admin assignee options are unavailable. '}
            <button className="secondary-button" type="button" onClick={reloadList}>Retry</button>
          </div>
        )}

        <div className="lead-filter-panel">
          <form className="lead-search-form" onSubmit={applySearch}>
            <label htmlFor="lead-search">Search lead names</label>
            <input id="lead-search" value={searchInput} onChange={(event) => setSearchInput(event.target.value)} placeholder="Search titles" />
            <button className="secondary-button" type="submit">Search</button>
          </form>
          <label>Status
            <select value={filters.status} onChange={(event) => setFilter('status', event.target.value)}>
              <option value="">All statuses</option>{LEAD_STATUSES.map((status) => <option key={status} value={status}>{status}</option>)}
            </select>
          </label>
          <label>Sort by
            <select value={filters.sortBy} onChange={(event) => setFilter('sortBy', event.target.value)}>
              {LEAD_SORT_FIELDS.map((field) => <option key={field} value={field}>{field === 'estimatedValue' ? 'Estimated value' : field === 'createdAt' ? 'Created date' : field === 'updatedAt' ? 'Updated date' : field}</option>)}
            </select>
          </label>
          <label>Order
            <select value={filters.order} onChange={(event) => setFilter('order', event.target.value)}>
              <option value="desc">Descending</option><option value="asc">Ascending</option>
            </select>
          </label>
        </div>

        {isLoading && <div className="companies-state leads-page-state" role="status"><span className="loading-indicator" aria-hidden="true" /><p>Loading leads…</p></div>}
        {!isLoading && error && <div className="companies-state leads-page-state error-state" role="alert"><h3>Leads could not be loaded</h3><p>{error}</p><button className="primary-button" type="button" onClick={reloadList}>Try again</button></div>}
        {!isLoading && !error && leads.length === 0 && <div className="companies-state leads-page-state empty-state"><h3>No leads found</h3><p>{filters.search || filters.status ? 'Try adjusting your search or filters.' : 'Leads will appear here when they are added to MarketPulse.'}</p></div>}

        {!isLoading && !error && leads.length > 0 && (
          <div className="companies-table-wrap leads-table-wrap" role="region" aria-label="Leads table" tabIndex="0">
            <table className="companies-table leads-table">
              <thead><tr><th scope="col">Lead</th><th scope="col">Company</th><th scope="col">Contact</th><th scope="col">Assigned to</th><th scope="col">Status</th><th scope="col" className="numeric-cell">Est. value</th><th scope="col">Updated</th><th scope="col">Actions</th></tr></thead>
              <tbody>{leads.map((lead) => (
                <tr key={lead.id}>
                  <td><strong className="lead-title-cell">{lead.title}</strong><button className="lead-notes-link" type="button" onClick={() => showNotes(lead)}>{notesLead?.id === lead.id ? 'Hide notes' : `Notes (${lead.notes?.length || 0})`}</button></td>
                  <td>{referenceLabel(companyMap, lead.companyId, 'Company')}</td>
                  <td>{referenceLabel(contactMap, lead.contactId, 'Contact')}</td>
                  <td>{referenceLabel(userMap, lead.assignedTo, 'User')}</td>
                  <td><span className={`lead-status-badge lead-status-${lead.status.toLowerCase()}`}>{lead.status}</span></td>
                  <td className="numeric-cell">{formatMoney(lead.estimatedValue)}</td>
                  <td>{formatDate(lead.updatedAt)}</td>
                  <td className="lead-row-actions">
                    <button className="lead-action-button" type="button" onClick={() => { setNotice(''); setEditingLead(lead); setIsCreating(false); }}>Edit</button>
                    {lead.status !== 'Converted' && lead.status !== 'Lost' && <button className="lead-action-button" type="button" onClick={() => convert(lead)}>Convert</button>}
                    <button className="lead-action-button lead-delete-button" type="button" onClick={() => removeLead(lead)}>Delete</button>
                  </td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}

        {notesLead && (
          <LeadNotes
            lead={notesLead} notes={notes} loading={notesLoading} error={notesError}
            noteText={noteText} setNoteText={setNoteText} onSubmit={submitNote} onRetry={retryNotes}
            canManage={canManage} isAddingNote={isAddingNote} userMap={userMap}
          />
        )}

        {!isLoading && !error && pagination?.totalPages > 1 && (
          <div className="lead-pagination">
            <button className="secondary-button" type="button" disabled={pagination.page <= 1} onClick={() => { setIsLoading(true); setPage((current) => current - 1); }}>Previous</button>
            <span aria-live="polite">Page {pagination.page} of {pagination.totalPages}</span>
            <button className="secondary-button" type="button" disabled={pagination.page >= pagination.totalPages} onClick={() => { setIsLoading(true); setPage((current) => current + 1); }}>Next</button>
          </div>
        )}
      </section>
    </CrmLayout>
  );
}
