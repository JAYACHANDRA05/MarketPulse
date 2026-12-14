const mongoose = require('mongoose');

const ACTIVITY_EVENT_TYPES = [
  'HOMEPAGE_VISIT',
  'PRODUCT_PAGE_VISIT',
  'PRICING_PAGE_VISIT',
  'BROCHURE_DOWNLOAD',
  'CONTACT_FORM_SUBMISSION',
  'REPEATED_VISIT',
];

const activitySchema = new mongoose.Schema(
  {
    companyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
    },
    visitorId: {
      type: String,
      trim: true,
    },
    eventType: {
      type: String,
      required: [true, 'Event type is required.'],
      enum: {
        values: ACTIVITY_EVENT_TYPES,
        message: 'Event type must be a supported activity event.',
      },
    },
    page: {
      type: String,
      required: [true, 'Page is required.'],
      trim: true,
    },
    timestamp: {
      type: Date,
      required: [true, 'Activity timestamp is required.'],
      default: Date.now,
    },
    sessionId: {
      type: String,
      required: [true, 'Session ID is required.'],
      trim: true,
    },
    metadata: mongoose.Schema.Types.Mixed,
    campaignId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Campaign',
    },
  },
  { timestamps: false },
);

activitySchema.pre('validate', function requireCompanyOrVisitor() {
  if (!this.companyId && !this.visitorId) {
    this.invalidate('visitorId', 'At least one of companyId or visitorId must be provided.');
  }
});

activitySchema.index({ companyId: 1 });
activitySchema.index({ visitorId: 1 });
activitySchema.index({ eventType: 1 });
activitySchema.index({ timestamp: 1 });
activitySchema.index({ sessionId: 1 });

module.exports = mongoose.model('Activity', activitySchema);
