const referralService = require('./referral.service');
const asyncHandler = require('../../utils/asyncHandler');

class ReferralController {
  /**
   * GET /api/v1/referrals/generate
   * Get or create the logged-in user's referral code and full link.
   */
  generateReferral = asyncHandler(async (req, res) => {
    const result = await referralService.getOrCreateReferralCode(req.user._id);

    res.status(200).json({
      success: true,
      data: {
        code: result.code,
        referralLink: result.referralLink
      }
    });
  });

  /**
   * GET /api/v1/referrals/r/:code
   * Public: handle a click on a short referral link.
   * Records the click and redirects to the frontend onboarding with ?ref=:code.
   */
  redirectReferral = asyncHandler(async (req, res) => {
    const { code } = req.params;

    const result = await referralService.handleReferralClick(code);

    // 302 redirect to frontend onboarding page with ref code
    return res.redirect(302, result.redirectUrl);
  });

  /**
   * GET /api/v1/referrals/validate/:code
   * Public: validate if a referral code exists before registration.
   */
  validateReferralCode = asyncHandler(async (req, res) => {
    const { code } = req.params;

    const result = await referralService.validateCode(code);

    res.status(200).json({
      success: true,
      data: result
    });
  });

  /**
   * GET /api/v1/referrals/me
   * Protected: get the current user's referral stats and people they invited.
   */
  getMyReferrals = asyncHandler(async (req, res) => {
    const { page = 1, limit = 20 } = req.query;

    const result = await referralService.getMyReferrals(
      req.user._id,
      parseInt(page),
      parseInt(limit)
    );

    res.status(200).json({
      success: true,
      data: result
    });
  });

  /**
   * GET /api/v1/admin/referrals
   * Protected + admin: get all referrals (admin view).
   */
  getAllReferralsAdmin = asyncHandler(async (req, res) => {
    const { page, limit, status, referrerId, refereeId } = req.query;

    const result = await referralService.getAllReferralsAdmin({
      page: page ? parseInt(page) : 1,
      limit: limit ? parseInt(limit) : 50,
      status,
      referrerId,
      refereeId
    });

    res.status(200).json({
      success: true,
      data: result
    });
  });

  /**
   * GET /api/v1/admin/referrals/:code
   * Protected + admin: get a single referral by code.
   */
  getReferralByCode = asyncHandler(async (req, res) => {
    const { code } = req.params;

    const referral = await referralService.getReferralByCode(code);

    res.status(200).json({
      success: true,
      data: referral
    });
  });
}

module.exports = new ReferralController();
