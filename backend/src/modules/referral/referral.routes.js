const express = require('express');
const referralController = require('./referral.controller');
const { protect, authorize } = require('../../middleware/auth.middleware');

const router = express.Router();

// Public: redirect handler for short referral links (e.g. https://rfull.co/ade)
router.get('/r/:code', referralController.redirectReferral);

// Public: validate a referral code before registration
router.get('/validate/:code', referralController.validateReferralCode);

// Protected routes
router.use(protect);

// Get or create the current user's referral code + link
router.get('/generate', referralController.generateReferral);

// Get the current user's referrals (people they invited)
router.get('/me', referralController.getMyReferrals);

// Admin routes - all referrals
router.get('/admin', authorize('admin', 'superadmin'), referralController.getAllReferralsAdmin);
router.get('/admin/:code', authorize('admin', 'superadmin'), referralController.getReferralByCode);

module.exports = router;
