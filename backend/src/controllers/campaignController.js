const mongoose = require('mongoose');
const Campaign = require('../models/Campaign');
const CampaignAccount = require('../models/CampaignAccount');
const Company = require('../models/Company');
const User = require('../models/User');

const CAMPAIGN_TYPES = Campaign.schema.path('type').enumValues;
const CAMPAIGN_STATUSES = Campaign.schema.path('status').enumValues;
const SAFE_CAMPAIGN_FIELDS = 'name description type status startDate endDate createdBy createdAt updatedAt';
const CAMPAIGN_INPUT_FIELDS = new Set(['name', 'description', 'type', 'status', 'startDate', 'endDate']);

function toSafeCampaign(campaign) {
  return {
    id: campaign._id.toString(),
    name: campaign.name,
    description: campaign.description ?? null,
    type: campaign.type ?? null,
    status: campaign.status,
    startDate: campaign.startDate,
    endDate: campaign.endDate,
    createdBy: campaign.createdBy.toString(),
    createdAt: campaign.createdAt,
    updatedAt: campaign.updatedAt,
  };
}

function toSafeCompany(company) {
  return {
    id: company._id.toString(),
    name: company.name,
    industry: company.industry,
    status: company.status,
    location: company.location,
  };
}

function parseDate(value, field) {
  if (typeof value !== 'string' || value.trim().length === 0) {
    return { error: `${field} must be a valid date.` };
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return { error: `${field} must be a valid date.` };
  }
  return { date };
}

function validateCampaignBody(body, { existingCampaign } = {}) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { error: 'Campaign details are required.' };
  }
  if (Object.keys(body).some((field) => !CAMPAIGN_INPUT_FIELDS.has(field))) {
    return { error: 'One or more campaign fields are not supported.' };
  }
  if (Object.keys(body).length === 0) {
    return { error: 'At least one campaign field is required.' };
  }

  const values = {};
  for (const field of ['name']) {
    if (Object.hasOwn(body, field)) {
      if (typeof body[field] !== 'string' || body[field].trim().length === 0) {
        return { error: 'Campaign name must be a non-empty string.' };
      }
      values[field] = body[field].trim();
    } else if (!existingCampaign) {
      return { error: 'Campaign name is required.' };
    }
  }

  if (Object.hasOwn(body, 'description')) {
    if (body.description !== null && typeof body.description !== 'string') {
      return { error: 'Campaign description must be a string or null.' };
    }
    values.description = body.description === null ? null : body.description.trim();
  }

  if (Object.hasOwn(body, 'type')) {
    if (body.type !== null && (typeof body.type !== 'string' || !CAMPAIGN_TYPES.includes(body.type))) {
      return { error: 'Please provide a valid campaign type.' };
    }
    values.type = body.type;
  }

  if (Object.hasOwn(body, 'status')) {
    if (typeof body.status !== 'string' || !CAMPAIGN_STATUSES.includes(body.status)) {
      return { error: 'Please provide a valid campaign status.' };
    }
    values.status = body.status;
  }

  for (const field of ['startDate', 'endDate']) {
    if (Object.hasOwn(body, field)) {
      const parsed = parseDate(body[field], field);
      if (parsed.error) return parsed;
      values[field] = parsed.date;
    } else if (!existingCampaign) {
      return { error: `${field} is required.` };
    }
  }

  const startDate = values.startDate || existingCampaign?.startDate;
  const endDate = values.endDate || existingCampaign?.endDate;
  if (startDate && endDate && endDate < startDate) {
    return { error: 'End date must be on or after start date.' };
  }

  return { values };
}

async function findCampaignCompanies(campaignIds) {
  const assignments = await CampaignAccount.find({ campaignId: { $in: campaignIds } }).select('campaignId companyId');
  const companyIds = [...new Set(assignments.map((assignment) => assignment.companyId.toString()))];
  const companies = companyIds.length > 0
    ? await Company.find({ _id: { $in: companyIds } }).select('name industry status location')
    : [];
  const companiesById = new Map(companies.map((company) => [company._id.toString(), toSafeCompany(company)]));
  const companiesByCampaign = new Map(campaignIds.map((id) => [id.toString(), []]));

  for (const assignment of assignments) {
    const company = companiesById.get(assignment.companyId.toString());
    if (company) companiesByCampaign.get(assignment.campaignId.toString()).push(company);
  }

  return companiesByCampaign;
}

async function getCampaignWithCompanies(campaign) {
  const companiesByCampaign = await findCampaignCompanies([campaign._id]);
  return {
    ...toSafeCampaign(campaign),
    companies: companiesByCampaign.get(campaign._id.toString()) || [],
  };
}

async function getCampaigns(request, response) {
  try {
    const campaigns = await Campaign.find().sort({ createdAt: -1 }).select(SAFE_CAMPAIGN_FIELDS);
    const companiesByCampaign = await findCampaignCompanies(campaigns.map((campaign) => campaign._id));
    return response.status(200).json({
      campaigns: campaigns.map((campaign) => ({
        ...toSafeCampaign(campaign),
        companies: companiesByCampaign.get(campaign._id.toString()) || [],
      })),
    });
  } catch (error) {
    return response.status(500).json({ message: 'Unable to retrieve campaigns at this time.' });
  }
}

async function getCampaignById(request, response) {
  const { id } = request.params;
  if (!mongoose.isObjectIdOrHexString(id)) {
    return response.status(400).json({ message: 'A valid campaign ID is required.' });
  }

  try {
    const campaign = await Campaign.findById(id).select(SAFE_CAMPAIGN_FIELDS);
    if (!campaign) return response.status(404).json({ message: 'Campaign not found.' });
    return response.status(200).json({ campaign: await getCampaignWithCompanies(campaign) });
  } catch (error) {
    return response.status(500).json({ message: 'Unable to retrieve campaign at this time.' });
  }
}

async function createCampaign(request, response) {
  const validation = validateCampaignBody(request.body);
  if (validation.error) return response.status(400).json({ message: validation.error });
  if (!mongoose.isObjectIdOrHexString(request.user?.id)) {
    return response.status(401).json({ message: 'Authentication required.' });
  }

  try {
    const creator = await User.findById(request.user.id).select('_id isActive');
    if (!creator || !creator.isActive) return response.status(404).json({ message: 'Campaign creator not found.' });

    const campaign = await Campaign.create({ ...validation.values, createdBy: creator._id });
    return response.status(201).json({
      campaign: { ...toSafeCampaign(campaign), companies: [] },
    });
  } catch (error) {
    if (error.name === 'ValidationError' || error.name === 'CastError') {
      return response.status(400).json({ message: 'Campaign details are invalid.' });
    }
    return response.status(500).json({ message: 'Unable to create campaign at this time.' });
  }
}

async function updateCampaign(request, response) {
  const { id } = request.params;
  if (!mongoose.isObjectIdOrHexString(id)) {
    return response.status(400).json({ message: 'A valid campaign ID is required.' });
  }

  try {
    const existingCampaign = await Campaign.findById(id).select(SAFE_CAMPAIGN_FIELDS);
    if (!existingCampaign) return response.status(404).json({ message: 'Campaign not found.' });

    const validation = validateCampaignBody(request.body, { existingCampaign });
    if (validation.error) return response.status(400).json({ message: validation.error });

    const updatedCampaign = await Campaign.findByIdAndUpdate(
      id,
      { $set: validation.values },
      { returnDocument: 'after', runValidators: true },
    ).select(SAFE_CAMPAIGN_FIELDS);
    if (!updatedCampaign) return response.status(404).json({ message: 'Campaign not found.' });

    return response.status(200).json({ campaign: await getCampaignWithCompanies(updatedCampaign) });
  } catch (error) {
    if (error.name === 'ValidationError' || error.name === 'CastError') {
      return response.status(400).json({ message: 'Campaign details are invalid.' });
    }
    return response.status(500).json({ message: 'Unable to update campaign at this time.' });
  }
}

async function deleteCampaign(request, response) {
  const { id } = request.params;
  if (!mongoose.isObjectIdOrHexString(id)) {
    return response.status(400).json({ message: 'A valid campaign ID is required.' });
  }

  try {
    const campaign = await Campaign.findById(id).select('_id');
    if (!campaign) return response.status(404).json({ message: 'Campaign not found.' });

    await CampaignAccount.deleteMany({ campaignId: campaign._id });
    await Campaign.deleteOne({ _id: campaign._id });
    return response.status(200).json({ message: 'Campaign deleted successfully.' });
  } catch (error) {
    return response.status(500).json({ message: 'Unable to delete campaign at this time.' });
  }
}

async function assignCompanies(request, response) {
  const { id } = request.params;
  if (!mongoose.isObjectIdOrHexString(id)) {
    return response.status(400).json({ message: 'A valid campaign ID is required.' });
  }

  const body = request.body;
  if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).some((field) => field !== 'companyIds')) {
    return response.status(400).json({ message: 'Only the companyIds field is supported.' });
  }
  if (!Array.isArray(body.companyIds) || body.companyIds.length === 0) {
    return response.status(400).json({ message: 'At least one company ID is required.' });
  }
  if (body.companyIds.some((companyId) => typeof companyId !== 'string' || !mongoose.isObjectIdOrHexString(companyId))) {
    return response.status(400).json({ message: 'Each company ID must be a valid MongoDB ObjectId.' });
  }
  const uniqueCompanyIds = [...new Set(body.companyIds)];
  if (uniqueCompanyIds.length !== body.companyIds.length) {
    return response.status(400).json({ message: 'Duplicate company IDs are not allowed in one request.' });
  }

  try {
    const campaign = await Campaign.findById(id).select('_id');
    if (!campaign) return response.status(404).json({ message: 'Campaign not found.' });

    const companies = await Company.find({ _id: { $in: uniqueCompanyIds } }).select('_id');
    if (companies.length !== uniqueCompanyIds.length) {
      return response.status(404).json({ message: 'One or more companies were not found.' });
    }

    const existingAssignments = await CampaignAccount.find({
      campaignId: campaign._id,
      companyId: { $in: uniqueCompanyIds },
    }).select('companyId');
    if (existingAssignments.length > 0) {
      return response.status(409).json({ message: 'One or more companies are already assigned to this campaign.' });
    }

    await CampaignAccount.insertMany(uniqueCompanyIds.map((companyId) => ({
      campaignId: campaign._id,
      companyId,
    })));

    return response.status(200).json({ campaign: await getCampaignWithCompanies(await Campaign.findById(id).select(SAFE_CAMPAIGN_FIELDS)) });
  } catch (error) {
    if (error.code === 11000) {
      return response.status(409).json({ message: 'One or more companies are already assigned to this campaign.' });
    }
    if (error.name === 'ValidationError' || error.name === 'CastError') {
      return response.status(400).json({ message: 'Campaign company assignment is invalid.' });
    }
    return response.status(500).json({ message: 'Unable to assign companies to this campaign at this time.' });
  }
}

async function removeCompany(request, response) {
  const { id, companyId } = request.params;
  if (!mongoose.isObjectIdOrHexString(id)) {
    return response.status(400).json({ message: 'A valid campaign ID is required.' });
  }
  if (!mongoose.isObjectIdOrHexString(companyId)) {
    return response.status(400).json({ message: 'A valid company ID is required.' });
  }

  try {
    const campaign = await Campaign.findById(id).select('_id');
    if (!campaign) return response.status(404).json({ message: 'Campaign not found.' });
    const company = await Company.findById(companyId).select('_id');
    if (!company) return response.status(404).json({ message: 'Company not found.' });

    const assignment = await CampaignAccount.findOneAndDelete({ campaignId: campaign._id, companyId: company._id });
    if (!assignment) return response.status(404).json({ message: 'Company is not assigned to this campaign.' });
    return response.status(200).json({ message: 'Company removed from campaign successfully.' });
  } catch (error) {
    return response.status(500).json({ message: 'Unable to remove company from campaign at this time.' });
  }
}

module.exports = {
  getCampaigns,
  getCampaignById,
  createCampaign,
  updateCampaign,
  deleteCampaign,
  assignCompanies,
  removeCompany,
};
