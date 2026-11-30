const Referral = require('./referral.model');
const User = require('../user/user.model');
const ApiError = require('../../utils/apiError');
const config = require('../../config/env');
const crypto = require('crypto');

class ReferralService {
  /**
   * Generate a random short alphanumeric referral code
   */
  generateCode(length = 6) {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    let code = '';
    for (let i = 0; i < length; i++) {
      code += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return code.toLowerCase();
  }

  /**
   * Create a referral record for a user with a given code
   */
  async createReferralRecord(userId, code) {
    return await Referral.create({
      code,
      referrer: userId,
      status: 'pending'
    });
  }

  /**
   * Get or create a referral code for a user and return the full referral link.
   * Code is derived from firstname + lastname (alphanumeric, lowercase).
   * If the name-based code is taken, a numeric suffix is appended (e.g. johnsmith1).
   */
  async getOrCreateReferralCode(userId) {
    const user = await User.findById(userId);
    if (!user) {
      throw new ApiError(404, 'User not found');
    }

    // If user already has a referral code, return it
    if (user.referralCode) {
      const referralLink = this.buildReferralLink(user.referralCode);
      return {
        code: user.referralCode,
        referralLink,
        referrer: user
      };
    }

    // Build base code from firstname + lastname
    const baseCode = `${user.firstName || ''}${user.lastName || ''}`
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '')
      .substring(0, 20);

    let code = baseCode.length >= 3 ? baseCode : this.generateCode(6);

    // Ensure uniqueness by appending a numeric suffix if needed
    let attempts = 0;
    const maxAttempts = 10;
    let suffix = 0;

    while (attempts < maxAttempts) {
      const existing = await User.findOne({
        referralCode: code,
        _id: { $ne: userId }
      });
      if (!existing) break;

      suffix++;
      const suffixStr = suffix.toString();
      const trimmedBase = baseCode.substring(0, Math.max(0, 20 - suffixStr.length));
      code = trimmedBase + suffixStr;

      if (code.length < 3) {
        code = this.generateCode(6);
        break;
      }

      attempts++;
    }

    if (attempts >= maxAttempts) {
      code = this.generateCode(6);
    }

    // Create the referral record
    await Referral.create({
      code,
      referrer: userId,
      status: 'pending'
    });

    // Save the code on the user
    user.referralCode = code;
    await user.save({ validateBeforeSave: false });

    const referralLink = this.buildReferralLink(code);

    return {
      code,
      referralLink,
      referrer: user
    };
  }

  /**
   * Build the full referral link using the referral domain
   */
  buildReferralLink(code) {
    const domain = config.REFERRAL_DOMAIN || '';
    if (!domain) {
      throw new ApiError(500, 'Referral domain not configured');
    }
    return `${domain.replace(/\/$/, '')}/${code}`;
  }

  /**
   * Handle a click on a short referral link.
   * Records the click and returns the redirect URL with the ref code.
   */
  async handleReferralClick(code) {
    const referral = await Referral.findOne({ code }).populate('referrer', 'name email avatar username');
    if (!referral) {
      throw new ApiError(404, 'Invalid or expired referral link');
    }

    // Record the click
    referral.clickedAt = new Date();
    await referral.save({ validateBeforeSave: false });

    const redirectUrl = config.REFERRAL_REDIRECT_URL || '';
    if (!redirectUrl) {
      throw new ApiError(500, 'Referral redirect URL not configured');
    }

    const redirectWithRef = `${redirectUrl.replace(/\/$/, '')}?ref=${encodeURIComponent(code)}`;

    return {
      redirectUrl: redirectWithRef,
      code,
      referrer: referral.referrer
    };
  }

  /**
   * Validate a referral code (public check before registration)
   */
  async validateCode(code) {
    const referral = await Referral.findOne({ code })
      .populate('referrer', 'name email avatar username');
    if (!referral) {
      throw new ApiError(404, 'Invalid referral code');
    }

    return {
      valid: true,
      code,
      referrer: {
        _id: referral.referrer._id,
        name: referral.referrer.name,
        email: referral.referrer.email,
        avatar: referral.referrer.avatar,
        username: referral.referrer.username
      }
    };
  }

  /**
   * Complete a referral when a new user signs up with a ref code.
   * Called from auth registration.
   */
  async completeReferral(code, refereeUserId) {
    const referral = await Referral.findOne({ code });
    if (!referral) {
      throw new ApiError(404, 'Invalid referral code');
    }

    if (referral.status === 'completed') {
      // Already completed - don't duplicate
      return referral;
    }

    const referee = await User.findById(refereeUserId);
    if (!referee) {
      throw new ApiError(404, 'User not found');
    }

    // Prevent self-referral
    if (referral.referrer.toString() === refereeUserId.toString()) {
      throw new ApiError(400, 'You cannot refer yourself');
    }

    // Check if user was already referred by someone else
    if (referee.referredBy) {
      throw new ApiError(400, 'You have already been referred by another user');
    }

    // Update referral record
    referral.referee = refereeUserId;
    referral.status = 'completed';
    referral.signedUpAt = new Date();
    await referral.save();

    // Set referredBy on the new user
    referee.referredBy = referral.referrer;
    await referee.save({ validateBeforeSave: false });

    return referral;
  }

  /**
   * Get the current user's referrals (people they invited)
   */
  async getMyReferrals(userId, page = 1, limit = 20) {
    const skip = (page - 1) * limit;

    const [referrals, total] = await Promise.all([
      Referral.find({ referrer: userId })
        .populate('referee', 'name email avatar username createdAt')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      Referral.countDocuments({ referrer: userId })
    ]);

    return {
      referrals,
      pagination: { page, limit, total, pages: Math.ceil(total / limit) },
      stats: {
        totalInvited: total,
        totalCompleted: referrals.filter(r => r.status === 'completed').length,
        totalPending: referrals.filter(r => r.status === 'pending').length
      }
    };
  }

  /**
   * Admin: get all referrals with pagination and filtering
   */
  async getAllReferralsAdmin({ page = 1, limit = 50, status, referrerId, refereeId } = {}) {
    const skip = (page - 1) * limit;

    const filter = {};
    if (status) filter.status = status;
    if (referrerId) filter.referrer = referrerId;
    if (refereeId) filter.referee = refereeId;

    const [referrals, total] = await Promise.all([
      Referral.find(filter)
        .populate('referrer', 'name email avatar username role createdAt')
        .populate('referee', 'name email avatar username role createdAt')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      Referral.countDocuments(filter)
    ]);

    // Aggregated stats
    const [totalPending, totalCompleted, totalExpired] = await Promise.all([
      Referral.countDocuments({ status: 'pending' }),
      Referral.countDocuments({ status: 'completed' }),
      Referral.countDocuments({ status: 'expired' })
    ]);

    return {
      referrals,
      pagination: { page, limit, total, pages: Math.ceil(total / limit) },
      stats: {
        total,
        totalPending,
        totalCompleted,
        totalExpired
      }
    };
  }

  /**
   * Get referral details by code (for admin or referrer lookup)
   */
  async getReferralByCode(code) {
    const referral = await Referral.findOne({ code })
      .populate('referrer', 'name email avatar username role createdAt')
      .populate('referee', 'name email avatar username role createdAt');
    if (!referral) {
      throw new ApiError(404, 'Referral not found');
    }
    return referral;
  }
}

module.exports = new ReferralService();
