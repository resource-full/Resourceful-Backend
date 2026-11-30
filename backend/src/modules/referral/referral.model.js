const mongoose = require('mongoose');
const moment = require('moment-timezone');

const referralSchema = new mongoose.Schema({
  code: {
    type: String,
    required: true,
    unique: true,
    trim: true,
    lowercase: true,
    minlength: [3, 'Referral code must be at least 3 characters'],
    maxlength: [20, 'Referral code cannot be more than 20 characters'],
    match: [/^[a-zA-Z0-9]+$/, 'Referral code can only contain letters and numbers']
  },
  referrer: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true
  },
  referee: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null,
    index: true
  },
  status: {
    type: String,
    enum: ['pending', 'completed', 'expired'],
    default: 'pending',
    index: true
  },
  clickedAt: {
    type: Date,
    default: null
  },
  signedUpAt: {
    type: Date,
    default: null
  }
}, {
  timestamps: {
    currentTime: () => moment().tz('Africa/Lagos').toDate()
  },
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
});

// Index for common admin queries
referralSchema.index({ referrer: 1, status: 1, createdAt: -1 });
referralSchema.index({ status: 1, createdAt: -1 });

module.exports = mongoose.model('Referral', referralSchema);
