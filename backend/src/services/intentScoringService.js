const mongoose = require('mongoose');
const Activity = require('../models/Activity');
const Company = require('../models/Company');

const EVENT_WEIGHTS = Object.freeze({
  HOMEPAGE_VISIT: 5,
  PRODUCT_PAGE_VISIT: 10,
  PRICING_PAGE_VISIT: 20,
  BROCHURE_DOWNLOAD: 15,
  CONTACT_FORM_SUBMISSION: 30,
  REPEATED_VISIT: 10,
});
const MAX_INTENT_SCORE = 100;

function createServiceError(message, statusCode) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

function getIntentLevel(intentScore) {
  if (intentScore < 40) {
    return 'Low';
  }
  if (intentScore < 70) {
    return 'Medium';
  }
  return 'High';
}

async function calculateIntentScore(companyId) {
  if (!mongoose.isObjectIdOrHexString(companyId)) {
    throw createServiceError('A valid company ID is required.', 400);
  }

  const company = await Company.findById(companyId);
  if (!company) {
    throw createServiceError('Company not found.', 404);
  }

  const activityBreakdown = Object.fromEntries(
    Object.entries(EVENT_WEIGHTS).map(([eventType, weight]) => [eventType, { count: 0, points: 0, weight }]),
  );
  const activities = await Activity.find({ companyId: company._id }).select('eventType');

  for (const activity of activities) {
    const breakdownEntry = activityBreakdown[activity.eventType];
    if (breakdownEntry) {
      breakdownEntry.count += 1;
      breakdownEntry.points += breakdownEntry.weight;
    }
  }

  const totalPoints = Object.values(activityBreakdown)
    .reduce((sum, event) => sum + event.points, 0);
  const intentScore = Math.min(totalPoints, MAX_INTENT_SCORE);
  company.intentScore = intentScore;
  await company.save();

  const pointsByEventType = Object.fromEntries(
    Object.entries(activityBreakdown).map(([eventType, { count, points }]) => [eventType, { count, points }]),
  );

  return {
    companyId: company._id.toString(),
    intentScore,
    intentLevel: getIntentLevel(intentScore),
    activityBreakdown: pointsByEventType,
  };
}

module.exports = calculateIntentScore;
module.exports.getIntentLevel = getIntentLevel;
