const mongoose = require('mongoose');
const Company = require('../models/Company');
const User = require('../models/User');

const COMPANY_SIZES = Company.schema.path('companySize').enumValues;
const COMPANY_STATUSES = Company.schema.path('status').enumValues;
const SAFE_COMPANY_FIELDS = 'name website industry location employeeCount annualRevenue companySize status intentScore assignedTo createdAt updatedAt';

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

module.exports = { createCompany, getCompanies };
