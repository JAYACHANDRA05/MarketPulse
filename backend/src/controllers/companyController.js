const mongoose = require('mongoose');
const Company = require('../models/Company');
const User = require('../models/User');

const COMPANY_SIZES = Company.schema.path('companySize').enumValues;
const COMPANY_STATUSES = Company.schema.path('status').enumValues;
const SAFE_COMPANY_FIELDS = 'name website industry location employeeCount annualRevenue companySize status intentScore assignedTo createdAt updatedAt';
const COMPANY_UPDATE_FIELDS = new Set([
  'name',
  'website',
  'industry',
  'location',
  'employeeCount',
  'annualRevenue',
  'companySize',
  'status',
  'assignedTo',
]);

function toSafeCompany(company) {
  return {
    id: company._id.toString(),
    name: company.name,
    website: company.website,
    industry: company.industry,
    location: {
      city: company.location.city,
      country: company.location.country,
    },
    employeeCount: company.employeeCount,
    annualRevenue: company.annualRevenue,
    companySize: company.companySize,
    status: company.status,
    intentScore: company.intentScore,
    assignedTo: company.assignedTo ? company.assignedTo.toString() : null,
    createdAt: company.createdAt,
    updatedAt: company.updatedAt,
  };
}

function isOptionalNonNegativeNumber(value) {
  return value === undefined || value === null || (
    typeof value === 'number' && Number.isFinite(value) && value >= 0
  );
}

async function createCompany(request, response) {
  const {
    name,
    website,
    industry,
    location,
    employeeCount,
    annualRevenue,
    companySize,
    status,
    assignedTo,
  } = request.body || {};

  if (
    typeof name !== 'string'
    || name.trim().length === 0
    || typeof industry !== 'string'
    || industry.trim().length === 0
    || !location
    || typeof location !== 'object'
    || Array.isArray(location)
    || typeof location.city !== 'string'
    || location.city.trim().length === 0
    || typeof location.country !== 'string'
    || location.country.trim().length === 0
    || typeof companySize !== 'string'
    || typeof status !== 'string'
  ) {
    return response.status(400).json({ message: 'Name, industry, location city and country, company size, and status are required.' });
  }

  if (website !== undefined && website !== null && typeof website !== 'string') {
    return response.status(400).json({ message: 'Website must be a string.' });
  }

  if (!COMPANY_SIZES.includes(companySize)) {
    return response.status(400).json({ message: 'Please provide a valid company size.' });
  }

  if (!COMPANY_STATUSES.includes(status)) {
    return response.status(400).json({ message: 'Please provide a valid company status.' });
  }

  if (!isOptionalNonNegativeNumber(employeeCount)) {
    return response.status(400).json({ message: 'Employee count must be a non-negative number.' });
  }

  if (!isOptionalNonNegativeNumber(annualRevenue)) {
    return response.status(400).json({ message: 'Annual revenue must be a non-negative number.' });
  }

  if (
    assignedTo !== undefined
    && assignedTo !== null
    && !mongoose.isObjectIdOrHexString(assignedTo)
  ) {
    return response.status(400).json({ message: 'Assigned user ID must be a valid MongoDB ObjectId.' });
  }

  try {
    if (assignedTo !== undefined && assignedTo !== null) {
      const assignedUser = await User.findById(assignedTo).select('_id isActive');

      if (!assignedUser) {
        return response.status(404).json({ message: 'Assigned user not found.' });
      }

      if (!assignedUser.isActive) {
        return response.status(400).json({ message: 'Assigned user must be active.' });
      }
    }

    const company = await Company.create({
      name: name.trim(),
      ...(website !== undefined && website !== null ? { website: website.trim() } : {}),
      industry: industry.trim(),
      location: {
        city: location.city.trim(),
        country: location.country.trim(),
      },
      ...(employeeCount !== undefined && employeeCount !== null ? { employeeCount } : {}),
      ...(annualRevenue !== undefined && annualRevenue !== null ? { annualRevenue } : {}),
      companySize,
      status,
      intentScore: 0,
      ...(assignedTo !== undefined && assignedTo !== null ? { assignedTo } : {}),
    });

    return response.status(201).json({ company: toSafeCompany(company) });
  } catch (error) {
    if (error.name === 'ValidationError' || error.name === 'CastError') {
      return response.status(400).json({ message: 'Company details are invalid.' });
    }

    return response.status(500).json({ message: 'Unable to create company at this time.' });
  }
}

async function getCompanies(request, response) {
  try {
    const companies = await Company.find().select(SAFE_COMPANY_FIELDS);
    return response.status(200).json({ companies: companies.map(toSafeCompany) });
  } catch (error) {
    return response.status(500).json({ message: 'Unable to retrieve companies at this time.' });
  }
}

async function getCompanyById(request, response) {
  const { id } = request.params;

  if (!mongoose.isObjectIdOrHexString(id)) {
    return response.status(400).json({ message: 'A valid company ID is required.' });
  }

  try {
    const company = await Company.findById(id).select(SAFE_COMPANY_FIELDS);

    if (!company) {
      return response.status(404).json({ message: 'Company not found.' });
    }

    return response.status(200).json({ company: toSafeCompany(company) });
  } catch (error) {
    return response.status(500).json({ message: 'Unable to retrieve company at this time.' });
  }
}

async function updateCompany(request, response) {
  const { id } = request.params;

  if (!mongoose.isObjectIdOrHexString(id)) {
    return response.status(400).json({ message: 'A valid company ID is required.' });
  }

  try {
    const existingCompany = await Company.findById(id).select(SAFE_COMPANY_FIELDS);

    if (!existingCompany) {
      return response.status(404).json({ message: 'Company not found.' });
    }

    const body = request.body;
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return response.status(400).json({ message: 'Company update fields are required.' });
    }

    const unsupportedFields = Object.keys(body)
      .filter((field) => !COMPANY_UPDATE_FIELDS.has(field) && field !== 'intentScore');

    if (unsupportedFields.length > 0) {
      return response.status(400).json({ message: 'One or more company update fields are not supported.' });
    }

    const updateFields = {};
    const hasField = (field) => Object.hasOwn(body, field);

    if (Object.keys(body).every((field) => field === 'intentScore')) {
      return response.status(400).json({ message: 'At least one supported company field is required.' });
    }

    for (const field of ['name', 'industry']) {
      if (hasField(field)) {
        if (typeof body[field] !== 'string' || body[field].trim().length === 0) {
          return response.status(400).json({ message: `${field} must be a non-empty string.` });
        }
        updateFields[field] = body[field].trim();
      }
    }

    if (hasField('website')) {
      if (body.website !== null && typeof body.website !== 'string') {
        return response.status(400).json({ message: 'Website must be a string or null.' });
      }
      updateFields.website = body.website === null ? null : body.website.trim();
    }

    if (hasField('location')) {
      const location = body.location;
      if (!location || typeof location !== 'object' || Array.isArray(location)) {
        return response.status(400).json({ message: 'Location must be an object.' });
      }

      const locationFields = Object.keys(location);
      if (locationFields.length === 0 || locationFields.some((field) => !['city', 'country'].includes(field))) {
        return response.status(400).json({ message: 'Location may contain only city and country.' });
      }

      const mergedLocation = {
        city: existingCompany.location.city,
        country: existingCompany.location.country,
      };

      for (const field of ['city', 'country']) {
        if (Object.hasOwn(location, field)) {
          if (typeof location[field] !== 'string' || location[field].trim().length === 0) {
            return response.status(400).json({ message: `Location ${field} must be a non-empty string.` });
          }
          mergedLocation[field] = location[field].trim();
        }
      }

      updateFields.location = mergedLocation;
    }

    if (hasField('companySize')) {
      if (!COMPANY_SIZES.includes(body.companySize)) {
        return response.status(400).json({ message: 'Please provide a valid company size.' });
      }
      updateFields.companySize = body.companySize;
    }

    if (hasField('status')) {
      if (!COMPANY_STATUSES.includes(body.status)) {
        return response.status(400).json({ message: 'Please provide a valid company status.' });
      }
      updateFields.status = body.status;
    }

    for (const field of ['employeeCount', 'annualRevenue']) {
      if (hasField(field)) {
        if (!isOptionalNonNegativeNumber(body[field])) {
          const fieldName = field === 'employeeCount' ? 'Employee count' : 'Annual revenue';
          return response.status(400).json({ message: `${fieldName} must be a non-negative number or null.` });
        }
        updateFields[field] = body[field];
      }
    }

    if (hasField('assignedTo')) {
      if (body.assignedTo === null) {
        updateFields.assignedTo = null;
      } else {
        if (!mongoose.isObjectIdOrHexString(body.assignedTo)) {
          return response.status(400).json({ message: 'Assigned user ID must be a valid MongoDB ObjectId or null.' });
        }

        const assignedUser = await User.findById(body.assignedTo).select('_id isActive');
        if (!assignedUser) {
          return response.status(404).json({ message: 'Assigned user not found.' });
        }
        if (!assignedUser.isActive) {
          return response.status(400).json({ message: 'Assigned user must be active.' });
        }

        updateFields.assignedTo = body.assignedTo;
      }
    }

    const updatedCompany = await Company.findByIdAndUpdate(
      id,
      { $set: updateFields },
      { returnDocument: 'after', runValidators: true },
    ).select(SAFE_COMPANY_FIELDS);

    if (!updatedCompany) {
      return response.status(404).json({ message: 'Company not found.' });
    }

    return response.status(200).json({ company: toSafeCompany(updatedCompany) });
  } catch (error) {
    if (error.name === 'ValidationError' || error.name === 'CastError') {
      return response.status(400).json({ message: 'Company details are invalid.' });
    }

    return response.status(500).json({ message: 'Unable to update company at this time.' });
  }
}

module.exports = { createCompany, getCompanies, getCompanyById, updateCompany };
