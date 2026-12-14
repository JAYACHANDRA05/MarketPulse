import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../auth/authContext.js';
import CrmLayout from '../components/CrmLayout.jsx';
import { fetchCompanies } from '../services/companyService.js';
import {
  createContact,
  canManageContacts,
  deleteContact,
  fetchContacts,
  toContactPayload,
  updateContact,
  validateContactInput,
} from '../services/contactService.js';

function ContactForm({ contact, companies, onCancel, onSave }) {
  const [values, setValues] = useState(() => contact
    ? toContactPayload(contact)
    : { firstName: '', lastName: '', email: '', phone: '', designation: '', companyId: '' });
  const [error, setError] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  function changeField(event) {
    setValues((current) => ({ ...current, [event.target.name]: event.target.value }));
    setError('');
  }

  async function submit(event) {
    event.preventDefault();
    const validationMessage = validateContactInput(values);
    if (validationMessage) {
      setError(validationMessage);
      return;
    }

    setIsSaving(true);
    try {
      await onSave(values);
    } catch (saveError) {
      setError(saveError.message || 'Unable to save this contact. Please try again.');
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <section className="contact-form-panel" aria-labelledby="contact-form-heading">
      <div className="contact-form-heading">
        <div>
          <p className="eyebrow">Contact details</p>
          <h2 id="contact-form-heading">{contact ? 'Edit contact' : 'Create contact'}</h2>
        </div>
        <button className="secondary-button" type="button" onClick={onCancel}>Cancel</button>
      </div>

      <form className="contact-form" onSubmit={submit} noValidate>
        <label>First name <span aria-hidden="true">*</span><input name="firstName" value={values.firstName} onChange={changeField} autoComplete="given-name" required /></label>
        <label>Last name <span aria-hidden="true">*</span><input name="lastName" value={values.lastName} onChange={changeField} autoComplete="family-name" required /></label>
        <label>Email<input name="email" type="email" value={values.email || ''} onChange={changeField} autoComplete="email" /></label>
        <label>Phone<input name="phone" type="tel" value={values.phone || ''} onChange={changeField} autoComplete="tel" /></label>
        <label>Job title<input name="designation" value={values.designation || ''} onChange={changeField} autoComplete="organization-title" /></label>
        <label>Company <span aria-hidden="true">*</span>
          <select name="companyId" value={values.companyId} onChange={changeField} required>
            <option value="">Select a company</option>
            {contact && !companies.some((company) => company.id === contact.companyId) && (
              <option value={contact.companyId}>Current company ({contact.companyId})</option>
            )}
            {companies.map((company) => <option key={company.id} value={company.id}>{company.name}</option>)}
          </select>
        </label>
        {error && <p className="contact-form-error" role="alert">{error}</p>}
        <div className="contact-form-actions">
          <button className="primary-button" type="submit" disabled={isSaving}>
            {isSaving ? 'Saving…' : contact ? 'Save changes' : 'Create contact'}
          </button>
          <span className="contact-required-note">* Required fields</span>
        </div>
      </form>
    </section>
  );
}

function ContactRow({ contact, companyName, canManage, onEdit, onDelete, deleting }) {
  return (
    <tr>
      <td><strong className="contact-person-name">{contact.firstName} {contact.lastName}</strong></td>
      <td>{companyName}</td>
      <td>{contact.designation || '—'}</td>
      <td>{contact.email || '—'}</td>
      <td>{contact.phone || '—'}</td>
      {canManage && (
        <td className="contact-row-actions">
          <button className="contact-action-button" type="button" onClick={() => onEdit(contact)}>Edit</button>
          <button className="contact-action-button contact-delete-button" type="button" disabled={deleting} onClick={() => onDelete(contact)}>
            {deleting ? 'Deleting…' : 'Delete'}
          </button>
        </td>
      )}
    </tr>
  );
}

export default function ContactsPage({ navigate }) {
  const { user, authenticatedRequest } = useAuth();
  const [contacts, setContacts] = useState([]);
  const [companies, setCompanies] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [contactsError, setContactsError] = useState('');
  const [companiesError, setCompaniesError] = useState('');
  const [reloadCount, setReloadCount] = useState(0);
  const [editingContact, setEditingContact] = useState(null);
  const [isCreating, setIsCreating] = useState(false);
  const [deletingContactId, setDeletingContactId] = useState('');
  const [pageError, setPageError] = useState('');
  const [notice, setNotice] = useState('');
  const canManage = canManageContacts(user?.role);

  useEffect(() => {
    let active = true;
    Promise.allSettled([
      fetchContacts(authenticatedRequest),
      fetchCompanies(authenticatedRequest),
    ]).then(([contactResult, companyResult]) => {
      if (!active) return;
      if (contactResult.status === 'fulfilled') {
        setContacts(contactResult.value);
        setContactsError('');
      } else {
        setContactsError(contactResult.reason.message || 'Unable to load contacts. Please try again.');
      }
      if (companyResult.status === 'fulfilled') {
        setCompanies(companyResult.value);
        setCompaniesError('');
      } else {
        setCompaniesError(companyResult.reason.message || 'Company names could not be loaded.');
      }
    }).finally(() => {
      if (active) setIsLoading(false);
    });
    return () => { active = false; };
  }, [authenticatedRequest, reloadCount]);

  const companyNames = useMemo(
    () => new Map(companies.map((company) => [company.id, company.name])),
    [companies],
  );

  async function saveContact(values) {
    if (editingContact) {
      await updateContact(authenticatedRequest, editingContact.id, values);
      setNotice('Contact updated successfully.');
    } else {
      await createContact(authenticatedRequest, values);
      setNotice('Contact created successfully.');
    }
    setEditingContact(null);
    setIsCreating(false);
    setPageError('');
    setIsLoading(true);
    setReloadCount((count) => count + 1);
  }

  async function removeContact(contact) {
    const displayName = `${contact.firstName} ${contact.lastName}`.trim();
    if (!window.confirm(`Delete ${displayName}? This action cannot be undone.`)) return;

    setDeletingContactId(contact.id);
    setPageError('');
    setNotice('');
    try {
      await deleteContact(authenticatedRequest, contact.id);
      setNotice('Contact deleted successfully.');
      setIsLoading(true);
      setReloadCount((count) => count + 1);
    } catch (error) {
      setPageError(error.message || 'Unable to delete this contact. Please try again.');
    } finally {
      setDeletingContactId('');
    }
  }

  function retry() {
    setContactsError('');
    setCompaniesError('');
    setPageError('');
    setIsLoading(true);
    setReloadCount((count) => count + 1);
  }

  return (
    <CrmLayout activePath="/contacts" navigate={navigate} title="Contacts">
      <section className="contacts-content" aria-labelledby="contacts-heading">
        <div className="contacts-heading-row">
          <div>
            <h2 id="contacts-heading">Contact directory</h2>
            <p>Manage the people connected to your company relationships.</p>
          </div>
          <div className="contacts-heading-actions">
            {!isLoading && !contactsError && <span className="company-count">{contacts.length} {contacts.length === 1 ? 'contact' : 'contacts'}</span>}
            {canManage && !isCreating && !editingContact && (
              <button className="primary-button" type="button" onClick={() => { setNotice(''); setIsCreating(true); }}>
                Add contact
              </button>
            )}
          </div>
        </div>

        {notice && <p className="contacts-notice" role="status">{notice}</p>}
        {pageError && <div className="companies-state contacts-page-state error-state" role="alert"><h3>Contact action failed</h3><p>{pageError}</p></div>}

        {(isCreating || editingContact) && canManage && (
          <ContactForm
            key={editingContact?.id || 'new-contact'}
            contact={editingContact}
            companies={companies}
            onCancel={() => { setIsCreating(false); setEditingContact(null); }}
            onSave={saveContact}
          />
        )}

        {!isLoading && companiesError && (
          <div className="contacts-company-warning" role="status">
            <span>{companiesError} Company names and company selection are unavailable until this request succeeds.</span>
            <button className="secondary-button" type="button" onClick={retry}>Retry</button>
          </div>
        )}

        {isLoading && (
          <div className="companies-state contacts-page-state" role="status"><span className="loading-indicator" aria-hidden="true" /><p>Loading contacts…</p></div>
        )}

        {!isLoading && contactsError && (
          <div className="companies-state contacts-page-state error-state" role="alert">
            <h3>Contacts could not be loaded</h3><p>{contactsError}</p>
            <button className="primary-button" type="button" onClick={retry}>Try again</button>
          </div>
        )}

        {!isLoading && !contactsError && contacts.length === 0 && (
          <div className="companies-state contacts-page-state empty-state">
            <h3>No contacts yet</h3>
            <p>Contacts will appear here when they are added to MarketPulse.</p>
            {canManage && companies.length > 0 && <button className="primary-button" type="button" onClick={() => setIsCreating(true)}>Add contact</button>}
            {canManage && companies.length === 0 && !companiesError && <p className="contacts-no-companies">Add a company before creating contacts.</p>}
          </div>
        )}

        {!isLoading && !contactsError && contacts.length > 0 && (
          <div className="companies-table-wrap contacts-table-wrap" role="region" aria-label="Contacts table" tabIndex="0">
            <table className="companies-table contacts-table">
              <thead><tr>
                <th scope="col">Contact</th><th scope="col">Company</th><th scope="col">Job title</th>
                <th scope="col">Email</th><th scope="col">Phone</th>{canManage && <th scope="col">Actions</th>}
              </tr></thead>
              <tbody>
                {contacts.map((contact) => (
                  <ContactRow
                    key={contact.id}
                    contact={contact}
                    companyName={companyNames.get(contact.companyId) || `Company (${contact.companyId.slice(-6)})`}
                    canManage={canManage}
                    deleting={deletingContactId === contact.id}
                    onEdit={(record) => { setNotice(''); setEditingContact(record); setIsCreating(false); }}
                    onDelete={removeContact}
                  />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </CrmLayout>
  );
}
