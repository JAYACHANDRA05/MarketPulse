const mongoose = require('mongoose');
const Company = require('../models/Company');
const Contact = require('../models/Contact');
const Lead = require('../models/Lead');
const User = require('../models/User');
const { createLeadAssignedNotification } = require('../services/notificationService');

const LEAD_STATUSES = Lead.schema.path('status').enumValues;
const SAFE_LEAD_FIELDS = 'title companyId contactId assignedTo status estimatedValue notes convertedAt campaignId createdAt updatedAt';
const LEAD_INPUT_FIELDS = new Set([
  'title',
  'companyId',
  'contactId',
  'assignedTo',
  'status',
  'estimatedValue',
  'notes',
]);
const LEAD_UPDATE_FIELDS = new Set([
  'title',
  'companyId',
  'contactId',
  'assignedTo',
  'status',
  'estimatedValue',
]);
const LEAD_SORT_FIELDS = new Set(['createdAt', 'updatedAt', 'title', 'status', 'estimatedValue']);
const DEFAULT_LEAD_PAGE = 1;
const DEFAULT_LEAD_LIMIT = 10;
const MAX_LEAD_LIMIT = 100;

async function notifyNewLeadAssignee(lead, recipientId, assigningUserId, previousAssigneeId = null) {
  if (recipientId === assigningUserId || recipientId === previousAssigneeId) return;
  try {
    await createLeadAssignedNotification({ recipientId, lead });
  } catch {
    console.error('Unable to create lead assignment notification.');
  }
}

function toSafeLead(lead) {
  return {
    id: lead._id.toString(),
    title: lead.title,
    companyId: lead.companyId.toString(),
    contactId: lead.contactId ? lead.contactId.toString() : null,
    assignedTo: lead.assignedTo.toString(),
    status: lead.status,
    estimatedValue: lead.estimatedValue ?? null,
    notes: lead.notes.map((note) => ({
      text: note.text,
      addedBy: note.addedBy.toString(),
      createdAt: note.createdAt,
    })),
    convertedAt: lead.convertedAt ?? null,
    campaignId: lead.campaignId ? lead.campaignId.toString() : null,
    createdAt: lead.createdAt,
    updatedAt: lead.updatedAt,
  };
}

async function findActiveUser(userId) {
  const user = await User.findById(userId).select('_id isActive');
  if (!user) {
    return { error: 'missing' };
  }
  if (!user.isActive) {
    return { error: 'inactive' };
  }
  return { user };
}

async function createLead(request, response) {
  const body = request.body;

  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return response.status(400).json({ message: 'Lead details are required.' });
  }

  if (Object.keys(body).some((field) => !LEAD_INPUT_FIELDS.has(field))) {
    return response.status(400).json({ message: 'One or more lead fields are not supported.' });
  }

  const { title, companyId, contactId, assignedTo, status, estimatedValue, notes } = body;
  if (
    typeof title !== 'string'
    || title.trim().length === 0
    || typeof companyId !== 'string'
    || typeof assignedTo !== 'string'
  ) {
    return response.status(400).json({ message: 'Title, company ID, and assigned user ID are required.' });
  }

  for (const [field, value] of Object.entries({ companyId, assignedTo })) {
    if (!mongoose.isObjectIdOrHexString(value)) {
      return response.status(400).json({ message: `${field} must be a valid MongoDB ObjectId.` });
    }
  }

  if (contactId !== undefined && (typeof contactId !== 'string' || !mongoose.isObjectIdOrHexString(contactId))) {
    return response.status(400).json({ message: 'contactId must be a valid MongoDB ObjectId.' });
  }

  if (status !== undefined && (typeof status !== 'string' || !LEAD_STATUSES.includes(status))) {
    return response.status(400).json({ message: 'Please provide a valid lead status.' });
  }

  if (
    estimatedValue !== undefined
    && (typeof estimatedValue !== 'number' || !Number.isFinite(estimatedValue) || estimatedValue < 0)
  ) {
    return response.status(400).json({ message: 'Estimated value must be a non-negative number.' });
  }

  let normalizedNotes;
  if (notes !== undefined) {
    if (!Array.isArray(notes)) {
      return response.status(400).json({ message: 'Notes must be an array.' });
    }
    normalizedNotes = [];
    for (const note of notes) {
      if (!note || typeof note !== 'object' || Array.isArray(note)) {
        return response.status(400).json({ message: 'Each note must include text and addedBy.' });
      }
      if (Object.keys(note).some((field) => !['text', 'addedBy'].includes(field))) {
        return response.status(400).json({ message: 'One or more note fields are not supported.' });
      }
      if (
        typeof note.text !== 'string'
        || note.text.trim().length === 0
        || typeof note.addedBy !== 'string'
      ) {
        return response.status(400).json({ message: 'Each note must include non-empty text and an addedBy user ID.' });
      }
      if (!mongoose.isObjectIdOrHexString(note.addedBy)) {
        return response.status(400).json({ message: 'Note addedBy must be a valid MongoDB ObjectId.' });
      }
      normalizedNotes.push({ text: note.text.trim(), addedBy: note.addedBy });
    }
  }

  try {
    const company = await Company.findById(companyId).select('_id');
    if (!company) {
      return response.status(404).json({ message: 'Company not found.' });
    }

    if (contactId !== undefined) {
      const contact = await Contact.findById(contactId).select('_id companyId');
      if (!contact) {
        return response.status(404).json({ message: 'Contact not found.' });
      }
      if (contact.companyId.toString() !== new mongoose.Types.ObjectId(companyId).toString()) {
        return response.status(400).json({ message: 'Contact must belong to the specified company.' });
      }
    }

    const assignedUser = await findActiveUser(assignedTo);
    if (assignedUser.error === 'missing') {
      return response.status(404).json({ message: 'Assigned user not found.' });
    }
    if (assignedUser.error === 'inactive') {
      return response.status(400).json({ message: 'Assigned user must be active.' });
    }

    for (const note of normalizedNotes || []) {
      const noteUser = await findActiveUser(note.addedBy);
      if (noteUser.error === 'missing') {
        return response.status(404).json({ message: 'Note user not found.' });
      }
      if (noteUser.error === 'inactive') {
        return response.status(400).json({ message: 'Note user must be active.' });
      }
    }

    const lead = await Lead.create({
      title: title.trim(),
      companyId,
      ...(contactId !== undefined ? { contactId } : {}),
      assignedTo,
      ...(status !== undefined ? { status } : {}),
      ...(estimatedValue !== undefined ? { estimatedValue } : {}),
      ...(normalizedNotes !== undefined ? { notes: normalizedNotes } : {}),
    });

    await notifyNewLeadAssignee(lead, lead.assignedTo.toString(), request.user.id);

    return response.status(201).json({ lead: toSafeLead(lead) });
  } catch (error) {
    if (error.name === 'ValidationError' || error.name === 'CastError') {
      return response.status(400).json({ message: 'Lead details are invalid.' });
    }
    return response.status(500).json({ message: 'Unable to create lead at this time.' });
  }
}

async function getLeads(request, response) {
  const { search, status, sortBy, order, page: pageValue, limit: limitValue } = request.query;

  if (search !== undefined && typeof search !== 'string') {
    return response.status(400).json({ message: 'Search must be a string.' });
  }
  if (status !== undefined && (typeof status !== 'string' || !LEAD_STATUSES.includes(status))) {
    return response.status(400).json({ message: 'Please provide a valid lead status.' });
  }

  const selectedSortField = sortBy === undefined ? 'createdAt' : sortBy;
  if (typeof selectedSortField !== 'string' || !LEAD_SORT_FIELDS.has(selectedSortField)) {
    return response.status(400).json({ message: 'Please provide a supported sort field.' });
  }
  const selectedOrder = order === undefined ? 'desc' : order;
  if (selectedOrder !== 'asc' && selectedOrder !== 'desc') {
    return response.status(400).json({ message: 'Order must be either asc or desc.' });
  }

  const parsePositiveInteger = (value, fallback) => {
    if (value === undefined) {
      return fallback;
    }
    if (typeof value !== 'string' || !/^\d+$/.test(value)) {
      return null;
    }
    const parsed = Number(value);
    return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
  };
  const page = parsePositiveInteger(pageValue, DEFAULT_LEAD_PAGE);
  const limit = parsePositiveInteger(limitValue, DEFAULT_LEAD_LIMIT);
  if (page === null) {
    return response.status(400).json({ message: 'Page must be a positive integer.' });
  }
  if (limit === null || limit > MAX_LEAD_LIMIT) {
    return response.status(400).json({ message: 'Limit must be a positive integer no greater than 100.' });
  }

  const filter = {};
  if (status !== undefined) {
    filter.status = status;
  }
  const normalizedSearch = typeof search === 'string' ? search.trim() : '';
  if (normalizedSearch) {
    const escapedSearch = normalizedSearch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    filter.title = { $regex: escapedSearch, $options: 'i' };
  }

  try {
    const [leads, total] = await Promise.all([
      Lead.find(filter)
        .sort({ [selectedSortField]: selectedOrder === 'asc' ? 1 : -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .select(SAFE_LEAD_FIELDS),
      Lead.countDocuments(filter),
    ]);
    return response.status(200).json({
      leads: leads.map(toSafeLead),
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    return response.status(500).json({ message: 'Unable to retrieve leads at this time.' });
  }
}

async function getLeadById(request, response) {
  const { id } = request.params;

  if (!mongoose.isObjectIdOrHexString(id)) {
    return response.status(400).json({ message: 'A valid lead ID is required.' });
  }

  try {
    const lead = await Lead.findById(id).select(SAFE_LEAD_FIELDS);
    if (!lead) {
      return response.status(404).json({ message: 'Lead not found.' });
    }
    return response.status(200).json({ lead: toSafeLead(lead) });
  } catch (error) {
    return response.status(500).json({ message: 'Unable to retrieve lead at this time.' });
  }
}

async function updateLead(request, response) {
  const { id } = request.params;

  if (!mongoose.isObjectIdOrHexString(id)) {
    return response.status(400).json({ message: 'A valid lead ID is required.' });
  }

  try {
    const existingLead = await Lead.findById(id).select(SAFE_LEAD_FIELDS);
    if (!existingLead) {
      return response.status(404).json({ message: 'Lead not found.' });
    }

    const body = request.body;
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return response.status(400).json({ message: 'Lead update fields are required.' });
    }
    if (Object.keys(body).length === 0) {
      return response.status(400).json({ message: 'At least one lead field is required.' });
    }
    if (Object.keys(body).some((field) => !LEAD_UPDATE_FIELDS.has(field))) {
      return response.status(400).json({ message: 'One or more lead fields are not supported.' });
    }

    const hasField = (field) => Object.hasOwn(body, field);
    const updateFields = {};

    if (hasField('title')) {
      if (typeof body.title !== 'string' || body.title.trim().length === 0) {
        return response.status(400).json({ message: 'Title must be a non-empty string.' });
      }
      updateFields.title = body.title.trim();
    }

    if (hasField('companyId')) {
      if (typeof body.companyId !== 'string' || !mongoose.isObjectIdOrHexString(body.companyId)) {
        return response.status(400).json({ message: 'companyId must be a valid MongoDB ObjectId.' });
      }
      const company = await Company.findById(body.companyId).select('_id');
      if (!company) {
        return response.status(404).json({ message: 'Company not found.' });
      }
      updateFields.companyId = body.companyId;
    }

    const effectiveCompanyId = updateFields.companyId || existingLead.companyId.toString();
    if (hasField('contactId')) {
      if (body.contactId === null) {
        updateFields.contactId = null;
      } else {
        if (typeof body.contactId !== 'string' || !mongoose.isObjectIdOrHexString(body.contactId)) {
          return response.status(400).json({ message: 'contactId must be a valid MongoDB ObjectId or null.' });
        }
        const contact = await Contact.findById(body.contactId).select('_id companyId');
        if (!contact) {
          return response.status(404).json({ message: 'Contact not found.' });
        }
        if (contact.companyId.toString() !== new mongoose.Types.ObjectId(effectiveCompanyId).toString()) {
          return response.status(400).json({ message: 'Contact must belong to the specified company.' });
        }
        updateFields.contactId = body.contactId;
      }
    } else if (hasField('companyId') && existingLead.contactId) {
      const currentContact = await Contact.findById(existingLead.contactId).select('_id companyId');
      if (!currentContact) {
        return response.status(404).json({ message: 'Contact not found.' });
      }
      if (currentContact.companyId.toString() !== new mongoose.Types.ObjectId(effectiveCompanyId).toString()) {
        return response.status(400).json({ message: 'The existing contact must belong to the specified company.' });
      }
    }

    if (hasField('assignedTo')) {
      if (typeof body.assignedTo !== 'string' || !mongoose.isObjectIdOrHexString(body.assignedTo)) {
        return response.status(400).json({ message: 'assignedTo must be a valid MongoDB ObjectId.' });
      }
      const assignedUser = await findActiveUser(body.assignedTo);
      if (assignedUser.error === 'missing') {
        return response.status(404).json({ message: 'Assigned user not found.' });
      }
      if (assignedUser.error === 'inactive') {
        return response.status(400).json({ message: 'Assigned user must be active.' });
      }
      updateFields.assignedTo = body.assignedTo;
    }

    if (hasField('status')) {
      if (typeof body.status !== 'string' || !LEAD_STATUSES.includes(body.status)) {
        return response.status(400).json({ message: 'Please provide a valid lead status.' });
      }
      if (body.status === 'Converted') {
        return response.status(400).json({ message: 'Use the lead conversion endpoint to set Converted status.' });
      }
      updateFields.status = body.status;
    }

    if (hasField('estimatedValue')) {
      if (
        body.estimatedValue !== null
        && (typeof body.estimatedValue !== 'number'
          || !Number.isFinite(body.estimatedValue)
          || body.estimatedValue < 0)
      ) {
        return response.status(400).json({ message: 'Estimated value must be a non-negative number or null.' });
      }
      updateFields.estimatedValue = body.estimatedValue;
    }

    const updatedLead = await Lead.findByIdAndUpdate(
      id,
      { $set: updateFields },
      { returnDocument: 'after', runValidators: true },
    ).select(SAFE_LEAD_FIELDS);

    if (!updatedLead) {
      return response.status(404).json({ message: 'Lead not found.' });
    }
    if (hasField('assignedTo')) {
      await notifyNewLeadAssignee(
        updatedLead,
        updatedLead.assignedTo.toString(),
        request.user.id,
        existingLead.assignedTo.toString(),
      );
    }
    return response.status(200).json({ lead: toSafeLead(updatedLead) });
  } catch (error) {
    if (error.name === 'ValidationError' || error.name === 'CastError') {
      return response.status(400).json({ message: 'Lead details are invalid.' });
    }
    return response.status(500).json({ message: 'Unable to update lead at this time.' });
  }
}

function toSafeNote(note) {
  return {
    text: note.text,
    addedBy: note.addedBy.toString(),
    createdAt: note.createdAt,
  };
}

async function addLeadNote(request, response) {
  const { id } = request.params;

  if (!mongoose.isObjectIdOrHexString(id)) {
    return response.status(400).json({ message: 'A valid lead ID is required.' });
  }

  const body = request.body;
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return response.status(400).json({ message: 'Note details are required.' });
  }
  if (Object.keys(body).some((field) => field !== 'text')) {
    return response.status(400).json({ message: 'Only the note text field is supported.' });
  }
  if (typeof body.text !== 'string' || body.text.trim().length === 0) {
    return response.status(400).json({ message: 'Note text must be a non-empty string.' });
  }

  try {
    const note = {
      text: body.text.trim(),
      addedBy: request.user.id,
      createdAt: new Date(),
    };
    const updatedLead = await Lead.findByIdAndUpdate(
      id,
      { $push: { notes: note } },
      { returnDocument: 'after', runValidators: true },
    ).select('notes');

    if (!updatedLead) {
      return response.status(404).json({ message: 'Lead not found.' });
    }

    return response.status(201).json({ note: toSafeNote(updatedLead.notes.at(-1)) });
  } catch (error) {
    if (error.name === 'ValidationError' || error.name === 'CastError') {
      return response.status(400).json({ message: 'Note details are invalid.' });
    }
    return response.status(500).json({ message: 'Unable to add note at this time.' });
  }
}

async function getLeadNotes(request, response) {
  const { id } = request.params;

  if (!mongoose.isObjectIdOrHexString(id)) {
    return response.status(400).json({ message: 'A valid lead ID is required.' });
  }

  try {
    const lead = await Lead.findById(id).select('notes');
    if (!lead) {
      return response.status(404).json({ message: 'Lead not found.' });
    }
    return response.status(200).json({ notes: lead.notes.map(toSafeNote) });
  } catch (error) {
    return response.status(500).json({ message: 'Unable to retrieve lead notes at this time.' });
  }
}

async function deleteLead(request, response) {
  const { id } = request.params;

  if (!mongoose.isObjectIdOrHexString(id)) {
    return response.status(400).json({ message: 'A valid lead ID is required.' });
  }

  try {
    const deletedLead = await Lead.findByIdAndDelete(id).select('_id');
    if (!deletedLead) {
      return response.status(404).json({ message: 'Lead not found.' });
    }
    return response.status(200).json({ message: 'Lead deleted successfully.' });
  } catch (error) {
    return response.status(500).json({ message: 'Unable to delete lead at this time.' });
  }
}

async function convertLead(request, response) {
  const { id } = request.params;

  if (!mongoose.isObjectIdOrHexString(id)) {
    return response.status(400).json({ message: 'A valid lead ID is required.' });
  }

  if (request.body !== undefined && Object.keys(request.body).length > 0) {
    return response.status(400).json({ message: 'Lead conversion does not accept client-supplied fields.' });
  }

  try {
    const convertedLead = await Lead.findOneAndUpdate(
      { _id: id, status: { $nin: ['Converted', 'Lost'] } },
      { $set: { status: 'Converted', convertedAt: new Date() } },
      { returnDocument: 'after', runValidators: true },
    ).select(SAFE_LEAD_FIELDS);

    if (convertedLead) {
      return response.status(200).json({ lead: toSafeLead(convertedLead) });
    }

    const currentLead = await Lead.findById(id).select('status');
    if (!currentLead) {
      return response.status(404).json({ message: 'Lead not found.' });
    }
    return response.status(409).json({ message: `A lead with status ${currentLead.status} cannot be converted.` });
  } catch (error) {
    if (error.name === 'ValidationError' || error.name === 'CastError') {
      return response.status(400).json({ message: 'Lead details are invalid.' });
    }
    return response.status(500).json({ message: 'Unable to convert lead at this time.' });
  }
}

module.exports = {
  createLead,
  getLeads,
  getLeadById,
  updateLead,
  addLeadNote,
  getLeadNotes,
  deleteLead,
  convertLead,
};
