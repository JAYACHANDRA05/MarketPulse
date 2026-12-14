const mongoose = require('mongoose');

const CAMPAIGN_TYPES = ['Email', 'Event', 'Advertisement', 'Social Media', 'Other'];
const CAMPAIGN_STATUSES = ['Draft', 'Active', 'Paused', 'Completed'];

const campaignSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },
    description: {
      type: String,
      trim: true,
    },
    type: {
      type: String,
      enum: CAMPAIGN_TYPES,
    },
    status: {
      type: String,
      enum: CAMPAIGN_STATUSES,
      default: 'Draft',
      required: true,
    },
    startDate: {
      type: Date,
      required: true,
    },
    endDate: {
      type: Date,
      required: true,
      validate: {
        validator(endDate) {
          return !this.startDate || !endDate || endDate >= this.startDate;
        },
        message: 'End date must be on or after start date.',
      },
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
  },
  { timestamps: true },
);

campaignSchema.index({ name: 1 });
campaignSchema.index({ status: 1 });
campaignSchema.index({ startDate: 1, endDate: 1 });

module.exports = mongoose.model('Campaign', campaignSchema);
