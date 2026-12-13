const mongoose = require('mongoose');

const companyLocationSchema = new mongoose.Schema(
  {
    city: {
      type: String,
      required: true,
      trim: true,
    },
    country: {
      type: String,
      required: true,
      trim: true,
    },
  },
  { _id: false },
);

const companySchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },
    website: {
      type: String,
      trim: true,
    },
    industry: {
      type: String,
      required: true,
      trim: true,
    },
    location: {
      type: companyLocationSchema,
      required: true,
    },
    employeeCount: {
      type: Number,
      min: 0,
    },
    annualRevenue: {
      type: Number,
      min: 0,
    },
    companySize: {
      type: String,
      required: true,
      enum: ['Small', 'Medium', 'Large'],
    },
    status: {
      type: String,
      required: true,
      enum: ['Prospect', 'Customer', 'Inactive'],
    },
    intentScore: {
      type: Number,
      default: 0,
      min: 0,
      max: 100,
    },
    assignedTo: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
    },
  },
  { timestamps: true },
);

companySchema.index({ name: 1 });
companySchema.index({ industry: 1 });
companySchema.index({ 'location.city': 1 });
companySchema.index({ 'location.country': 1 });
companySchema.index({ companySize: 1 });
companySchema.index({ status: 1 });
companySchema.index({ intentScore: 1 });
companySchema.index({ annualRevenue: 1 });
companySchema.index({ assignedTo: 1 });

module.exports = mongoose.model('Company', companySchema);
