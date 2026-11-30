const mongoose = require('mongoose');
require('dotenv').config();
const User = require('./src/modules/user/user.model');
const Referral = require('./src/modules/referral/referral.model');
const referralService = require('./src/modules/referral/referral.service');

const MONGO_URI = process.env.MONGO_URI || process.env.MONGODB_URI;

async function run() {
  await mongoose.connect(MONGO_URI);
  console.log('Connected to DB');

  // Find all users without a referral code
  const usersWithoutCode = await User.find({
    $or: [{ referralCode: { $exists: false } }, { referralCode: null }, { referralCode: '' }]
  });

  console.log(`Found ${usersWithoutCode.length} users without referral code`);

  let success = 0;
  let failed = 0;

  for (const user of usersWithoutCode) {
    try {
      // Build base code from firstname + lastname
      let referralCode = `${user.firstName || ''}${user.lastName || ''}`
        .toLowerCase()
        .replace(/[^a-z0-9]/g, '')
        .substring(0, 20);

      if (referralCode.length < 3) {
        referralCode = referralService.generateCode(6);
      }

      // Ensure uniqueness
      let code = referralCode;
      let suffix = 0;
      while (await User.findOne({ referralCode: code, _id: { $ne: user._id } })) {
        suffix++;
        const suffixStr = suffix.toString();
        const trimmedBase = referralCode.substring(0, Math.max(0, 20 - suffixStr.length));
        code = trimmedBase + suffixStr;
        if (code.length < 3) {
          code = referralService.generateCode(6);
          break;
        }
      }

      user.referralCode = code;
      await user.save({ validateBeforeSave: false });

      await Referral.create({
        code,
        referrer: user._id,
        status: 'pending'
      });

      success++;
      console.log(`[${success}] ${user.email} -> code: ${code}`);
    } catch (err) {
      failed++;
      console.error(`Failed for ${user.email}:`, err.message);
    }
  }

  console.log(`\nDone. Success: ${success}, Failed: ${failed}`);
  await mongoose.disconnect();
}

run().catch(err => {
  console.error(err);
  process.exit(1);
});
