const mongoose = require('mongoose');
const Contact = require('../models/Contact');
const Company = require('../models/Company');

const SAFE_CONTACT_FIELDS = 'firstName lastName email phone designation companyId createdAt updatedAt';
const CONTACT_INPUT_FIELDS = new Set([
  'firstName',
  'lastName',
  'email',
  'phone',
  'designation',
  'companyId',
]);
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function toSafeContact(contact) {
  return {
    id: contact._id.toString(),
    firstName: contact.firstName,
    lastName: contact.lastName,
    email: contact.email,
    phone: contact.phone,
    designation: contact.designation,
    companyId: contact.companyId.toString(),
    createdAt: contact.createdAt,
    updatedAt: contact.updatedAt,
  };
}

async function createContact(request, response) {
  const body = request.body;

  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return response.status(400).json({ message: 'Contact details are required.' });
  }

  if (Object.keys(body).some((field) => !CONTACT_INPUT_FIELDS.has(field))) {
    return response.status(400).json({ message: 'One or more contact fields are not supported.' });
  }

  const { firstName, lastName, email, phone, designation, companyId } = body;

  if (
    typeof firstName !== 'string'
    || firstName.trim().length === 0
    || typeof lastName !== 'string'
    || lastName.trim().length === 0
    || typeof companyId !== 'string'
  ) {
    return response.status(400).json({ message: 'First name, last name, and company ID are required.' });
  }

  if (!mongoose.isObjectIdOrHexString(companyId)) {
    return response.status(400).json({ message: 'Company ID must be a valid MongoDB ObjectId.' });
  }

  const optionalFields = { email, phone, designation };
  for (const [field, value] of Object.entries(optionalFields)) {
    if (value !== undefined && value !== null && typeof value !== 'string') {
      return response.status(400).json({ message: `${field} must be a string or null.` });
    }
  }

  const normalizedEmail = typeof email === 'string' ? email.trim().toLowerCase() : email;
  if (normalizedEmail && !EMAIL_PATTERN.test(normalizedEmail)) {
    return response.status(400).json({ message: 'Please provide a valid email address.' });
  }

  try {
    const company = await Company.findById(companyId).select('_id');

    if (!company) {
      return response.status(404).json({ message: 'Company not found.' });
    }

    const contact = await Contact.create({
      firstName: firstName.trim(),
      lastName: lastName.trim(),
      ...(normalizedEmail !== undefined ? { email: normalizedEmail } : {}),
      ...(phone !== undefined ? { phone: phone === null ? null : phone.trim() } : {}),
      ...(designation !== undefined
        ? { designation: designation === null ? null : designation.trim() }
        : {}),
      companyId,
    });

    return response.status(201).json({ contact: toSafeContact(contact) });
  } catch (error) {
    if (error.name === 'ValidationError' || error.name === 'CastError') {
      return response.status(400).json({ message: 'Contact details are invalid.' });
    }

    return response.status(500).json({ message: 'Unable to create contact at this time.' });
  }
}

async function getContacts(request, response) {
  try {
    const contacts = await Contact.find().select(SAFE_CONTACT_FIELDS);
    return response.status(200).json({ contacts: contacts.map(toSafeContact) });
  } catch (error) {
    return response.status(500).json({ message: 'Unable to retrieve contacts at this time.' });
  }
}

async function getContactById(request, response) {
  const { id } = request.params;

  if (!mongoose.isObjectIdOrHexString(id)) {
    return response.status(400).json({ message: 'A valid contact ID is required.' });
  }

  try {
    const contact = await Contact.findById(id).select(SAFE_CONTACT_FIELDS);

    if (!contact) {
      return response.status(404).json({ message: 'Contact not found.' });
    }

    return response.status(200).json({ contact: toSafeContact(contact) });
  } catch (error) {
    return response.status(500).json({ message: 'Unable to retrieve contact at this time.' });
  }
}

async function updateContact(request, response) {
  const { id } = request.params;

  if (!mongoose.isObjectIdOrHexString(id)) {
    return response.status(400).json({ message: 'A valid contact ID is required.' });
  }

  try {
    const existingContact = await Contact.findById(id).select(SAFE_CONTACT_FIELDS);

    if (!existingContact) {
      return response.status(404).json({ message: 'Contact not found.' });
    }

    const body = request.body;
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return response.status(400).json({ message: 'Contact update fields are required.' });
    }

    if (Object.keys(body).length === 0) {
      return response.status(400).json({ message: 'At least one contact field is required.' });
    }

    if (Object.keys(body).some((field) => !CONTACT_INPUT_FIELDS.has(field))) {
      return response.status(400).json({ message: 'One or more contact fields are not supported.' });
    }

    const updateFields = {};
    const hasField = (field) => Object.hasOwn(body, field);

    for (const field of ['firstName', 'lastName']) {
      if (hasField(field)) {
        if (typeof body[field] !== 'string' || body[field].trim().length === 0) {
          return response.status(400).json({ message: `${field} must be a non-empty string.` });
        }
        updateFields[field] = body[field].trim();
      }
    }

    if (hasField('email')) {
      if (body.email !== null && typeof body.email !== 'string') {
        return response.status(400).json({ message: 'Email must be a string or null.' });
      }

      const normalizedEmail = typeof body.email === 'string'
        ? body.email.trim().toLowerCase()
        : body.email;

      if (normalizedEmail && !EMAIL_PATTERN.test(normalizedEmail)) {
        return response.status(400).json({ message: 'Please provide a valid email address.' });
      }

      updateFields.email = normalizedEmail;
    }

    for (const field of ['phone', 'designation']) {
      if (hasField(field)) {
        if (body[field] !== null && typeof body[field] !== 'string') {
          return response.status(400).json({ message: `${field} must be a string or null.` });
        }
        updateFields[field] = body[field] === null ? null : body[field].trim();
      }
    }

    if (hasField('companyId')) {
      if (typeof body.companyId !== 'string' || !mongoose.isObjectIdOrHexString(body.companyId)) {
        return response.status(400).json({ message: 'Company ID must be a valid MongoDB ObjectId.' });
      }

      const company = await Company.findById(body.companyId).select('_id');
      if (!company) {
        return response.status(404).json({ message: 'Company not found.' });
      }

      updateFields.companyId = body.companyId;
    }

    const updatedContact = await Contact.findByIdAndUpdate(
      id,
      { $set: updateFields },
      { returnDocument: 'after', runValidators: true },
    ).select(SAFE_CONTACT_FIELDS);

    if (!updatedContact) {
      return response.status(404).json({ message: 'Contact not found.' });
    }

    return response.status(200).json({ contact: toSafeContact(updatedContact) });
  } catch (error) {
    if (error.name === 'ValidationError' || error.name === 'CastError') {
      return response.status(400).json({ message: 'Contact details are invalid.' });
    }

    return response.status(500).json({ message: 'Unable to update contact at this time.' });
  }
}

async function deleteContact(request, response) {
  const { id } = request.params;

  if (!mongoose.isObjectIdOrHexString(id)) {
    return response.status(400).json({ message: 'A valid contact ID is required.' });
  }

  try {
    const deletedContact = await Contact.findByIdAndDelete(id).select('_id');

    if (!deletedContact) {
      return response.status(404).json({ message: 'Contact not found.' });
    }

    return response.status(200).json({ message: 'Contact deleted successfully.' });
  } catch (error) {
    return response.status(500).json({ message: 'Unable to delete contact at this time.' });
  }
}

module.exports = { createContact, getContacts, getContactById, updateContact, deleteContact };
