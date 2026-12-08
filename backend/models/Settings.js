/**
 * ============================================================================
 * MONGOOSE MODEL: SYSTEM SETTINGS (Settings.js)
 * ============================================================================
 * Mongoose Schema defining dynamic system & admin configuration in MongoDB.
 */

import mongoose from 'mongoose';

const settingsSchema = new mongoose.Schema({
  adminPhone: { type: String, required: true, default: '9670912923' },
  adminEmail: { type: String, default: 'info@codegurru.in' },
  siteTitle: { type: String, default: 'CodeGurru Student Placement & Learning Platform' },
  whatsappNotificationEnabled: { type: Boolean, default: true },
  autoWhatsappRedirect: { type: Boolean, default: true },
  showMyBatchNav: { type: Boolean, default: true },

  // Extra charge added to an installment once it has been overdue past graceDays
  lateFee: {
    enabled: { type: Boolean, default: false },
    graceDays: { type: Number, default: 3, min: 0, max: 90 },
    mode: { type: String, enum: ['flat', 'percent'], default: 'flat' },
    amount: { type: Number, default: 0, min: 0 }, // flat: rupees per overdue installment; percent: % of that installment
    maxPerInstallment: { type: Number, default: 0, min: 0 } // percent mode cap, rupees (0 = no cap)
  },

  // Top bar shown on every public page (empty text = hidden)
  announcement: {
    enabled: { type: Boolean, default: false },
    text: { type: String, default: '', maxlength: 200 },
    link: { type: String, default: '', maxlength: 300 }
  },

  // Site-wide SEO. Empty values fall back to the defaults in the website's root layout;
  // course and city pages keep their own metadata.
  seo: {
    title: { type: String, default: '', maxlength: 90 },
    description: { type: String, default: '', maxlength: 300 },
    keywords: { type: String, default: '', maxlength: 1500 },
    canonicalUrl: { type: String, default: '', maxlength: 300 },
    ogTitle: { type: String, default: '', maxlength: 120 },
    ogDescription: { type: String, default: '', maxlength: 300 },
    ogImage: { type: String, default: '', maxlength: 500 },
    twitterCard: { type: String, enum: ['summary_large_image', 'summary'], default: 'summary_large_image' },
    googleSiteVerification: { type: String, default: '', maxlength: 120 },
    googleAnalyticsId: { type: String, default: '', maxlength: 30 },
    robotsIndex: { type: Boolean, default: true },
    robotsFollow: { type: Boolean, default: true }
  }
}, {
  timestamps: true
});

export const Settings = mongoose.models.Settings || mongoose.model('Settings', settingsSchema);
