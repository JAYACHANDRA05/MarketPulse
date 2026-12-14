const mongoose = require('mongoose');
const Activity = require('../models/Activity');
const Company = require('../models/Company');
const calculateIntentScore = require('../services/intentScoringService');

const ACTIVITY_EVENT_TYPES = Activity.schema.path('eventType').enumValues;
const ACTIVITY_INPUT_FIELDS = new Set([
  'companyId',
  'visitorId',
  'eventType',
  'page',
  'sessionId',
  'metadata',
]);
const ACTIVITY_QUERY_FIELDS = new Set([
  'companyId',
  'visitorId',
  'eventType',
  'sessionId',
  'startDate',
  'endDate',
  'page',
  'limit',
]);
const SAFE_ACTIVITY_FIELDS = 'companyId visitorId eventType page timestamp sessionId metadata';
const DEFAULT_ACTIVITY_PAGE = 1;
const DEFAULT_ACTIVITY_LIMIT = 10;
const MAX_ACTIVITY_LIMIT = 100;

function toSafeActivity(activity) {
  return {
    id: activity._id.toString(),
    companyId: activity.companyId ? activity.companyId.toString() : null,
    visitorId: activity.visitorId ?? null,
    eventType: activity.eventType,
    page: activity.page,
    timestamp: activity.timestamp,
    sessionId: activity.sessionId,
    metadata: activity.metadata ?? null,
  };
}

async function createActivity(request, response) {
  const body = request.body;

  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return response.status(400).json({ message: 'Activity details are required.' });
  }
  if (Object.keys(body).some((field) => !ACTIVITY_INPUT_FIELDS.has(field))) {
    return response.status(400).json({ message: 'One or more activity fields are not supported.' });
  }

  const { companyId, visitorId, eventType, page, sessionId, metadata } = body;

  if (companyId !== undefined && companyId !== null) {
    if (typeof companyId !== 'string' || !mongoose.isObjectIdOrHexString(companyId)) {
      return response.status(400).json({ message: 'Company ID must be a valid MongoDB ObjectId.' });
    }
  }
  if (visitorId !== undefined && visitorId !== null) {
    if (typeof visitorId !== 'string' || visitorId.trim().length === 0) {
      return response.status(400).json({ message: 'Visitor ID must be a non-empty string.' });
    }
  }
  if (
    (companyId === undefined || companyId === null)
    && (visitorId === undefined || visitorId === null || visitorId.trim().length === 0)
  ) {
    return response.status(400).json({ message: 'Provide at least one of companyId or visitorId.' });
  }
  if (typeof eventType !== 'string' || !ACTIVITY_EVENT_TYPES.includes(eventType)) {
    return response.status(400).json({ message: 'Please provide a valid activity event type.' });
  }
  if (typeof page !== 'string' || page.trim().length === 0) {
    return response.status(400).json({ message: 'Page must be a non-empty string.' });
  }
  if (typeof sessionId !== 'string' || sessionId.trim().length === 0) {
    return response.status(400).json({ message: 'Session ID must be a non-empty string.' });
  }
  if (metadata !== undefined) {
    const isPlainObject = metadata !== null
      && typeof metadata === 'object'
      && !Array.isArray(metadata)
      && (Object.getPrototypeOf(metadata) === Object.prototype || Object.getPrototypeOf(metadata) === null);
    if (!isPlainObject) {
      return response.status(400).json({ message: 'Metadata must be a plain object.' });
    }
  }

  try {
    if (companyId !== undefined && companyId !== null) {
      const company = await Company.findById(companyId).select('_id');
      if (!company) {
        return response.status(404).json({ message: 'Company not found.' });
      }
    }

    const activity = await Activity.create({
      ...(companyId !== undefined && companyId !== null ? { companyId } : {}),
      ...(visitorId !== undefined && visitorId !== null ? { visitorId: visitorId.trim() } : {}),
      eventType,
      page: page.trim(),
      sessionId: sessionId.trim(),
      ...(metadata !== undefined ? { metadata } : {}),
    });

    let intentScoring;
    if (activity.companyId) {
      try {
        intentScoring = await calculateIntentScore(activity.companyId);
      } catch (error) {
        return response.status(500).json({
          message: 'Activity was recorded, but the company intent score could not be updated.',
          activity: toSafeActivity(activity),
          intentScoring: { status: 'failed' },
        });
      }
    }

    return response.status(201).json({
      message: 'Activity recorded successfully.',
      activity: toSafeActivity(activity),
      ...(intentScoring ? { intentScoring } : {}),
    });
  } catch (error) {
    if (error.name === 'ValidationError' || error.name === 'CastError') {
      return response.status(400).json({ message: 'Activity details are invalid.' });
    }
    return response.status(500).json({ message: 'Unable to record activity at this time.' });
  }
}

async function getActivities(request, response) {
  const query = request.query;
  if (Object.keys(query).some((field) => !ACTIVITY_QUERY_FIELDS.has(field))) {
    return response.status(400).json({ message: 'One or more activity filters are not supported.' });
  }

  const { companyId, visitorId, eventType, sessionId, startDate, endDate } = query;
  if (companyId !== undefined && (typeof companyId !== 'string' || !mongoose.isObjectIdOrHexString(companyId))) {
    return response.status(400).json({ message: 'Company ID must be a valid MongoDB ObjectId.' });
  }
  if (visitorId !== undefined && (typeof visitorId !== 'string' || visitorId.trim().length === 0)) {
    return response.status(400).json({ message: 'Visitor ID must be a non-empty string.' });
  }
  if (sessionId !== undefined && (typeof sessionId !== 'string' || sessionId.trim().length === 0)) {
    return response.status(400).json({ message: 'Session ID must be a non-empty string.' });
  }
  if (eventType !== undefined && (typeof eventType !== 'string' || !ACTIVITY_EVENT_TYPES.includes(eventType))) {
    return response.status(400).json({ message: 'Please provide a valid activity event type.' });
  }

  const parseDate = (value, fieldName) => {
    if (typeof value !== 'string' || value.trim().length === 0) {
      return { error: `${fieldName} must be a valid date.` };
    }
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) {
      return { error: `${fieldName} must be a valid date.` };
    }
    return { date };
  };
  let start;
  let end;
  if (startDate !== undefined) {
    const parsed = parseDate(startDate, 'startDate');
    if (parsed.error) {
      return response.status(400).json({ message: parsed.error });
    }
    start = parsed.date;
  }
  if (endDate !== undefined) {
    const parsed = parseDate(endDate, 'endDate');
    if (parsed.error) {
      return response.status(400).json({ message: parsed.error });
    }
    end = parsed.date;
  }
  if (start && end && start > end) {
    return response.status(400).json({ message: 'startDate must be earlier than or equal to endDate.' });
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
  const page = parsePositiveInteger(query.page, DEFAULT_ACTIVITY_PAGE);
  const limit = parsePositiveInteger(query.limit, DEFAULT_ACTIVITY_LIMIT);
  if (page === null) {
    return response.status(400).json({ message: 'Page must be a positive integer.' });
  }
  if (limit === null || limit > MAX_ACTIVITY_LIMIT) {
    return response.status(400).json({ message: 'Limit must be a positive integer no greater than 100.' });
  }

  const filter = {};
  if (companyId !== undefined) filter.companyId = companyId;
  if (visitorId !== undefined) filter.visitorId = visitorId.trim();
  if (eventType !== undefined) filter.eventType = eventType;
  if (sessionId !== undefined) filter.sessionId = sessionId.trim();
  if (start || end) {
    filter.timestamp = {};
    if (start) filter.timestamp.$gte = start;
    if (end) filter.timestamp.$lte = end;
  }

  try {
    if (companyId !== undefined) {
      const company = await Company.findById(companyId).select('_id');
      if (!company) {
        return response.status(404).json({ message: 'Company not found.' });
      }
    }

    const [activities, total] = await Promise.all([
      Activity.find(filter)
        .sort({ timestamp: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .select(SAFE_ACTIVITY_FIELDS),
      Activity.countDocuments(filter),
    ]);

    return response.status(200).json({
      activities: activities.map(toSafeActivity),
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    return response.status(500).json({ message: 'Unable to retrieve activities at this time.' });
  }
}

async function getActivityById(request, response) {
  const { id } = request.params;
  if (!mongoose.isObjectIdOrHexString(id)) {
    return response.status(400).json({ message: 'A valid activity ID is required.' });
  }

  try {
    const activity = await Activity.findById(id).select(SAFE_ACTIVITY_FIELDS);
    if (!activity) {
      return response.status(404).json({ message: 'Activity not found.' });
    }
    return response.status(200).json({ activity: toSafeActivity(activity) });
  } catch (error) {
    return response.status(500).json({ message: 'Unable to retrieve activity at this time.' });
  }
}

module.exports = { createActivity, getActivities, getActivityById };
