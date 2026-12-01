const mongoose = require('mongoose');
require('dotenv').config();
const User = require('../modules/user/user.model');
const Referral = require('../modules/referral/referral.model');

const MONGO_URI = process.env.MONGO_URI || process.env.MONGODB_URI;

async function run() {
  await mongoose.connect(MONGO_URI);
  console.log('Connected to DB');

  // Find all admin and superadmin users
  const adminUsers = await User.find({
    role: { $in: ['admin', 'superadmin'] }
  });

  console.log(`Found ${adminUsers.length} admin/superadmin users\n`);

  let removedCodes = 0;
  let removedReferrals = 0;
  let failed = 0;

  for (const user of adminUsers) {
    try {
      // Remove referral code from the user
      if (user.referralCode) {
        user.referralCode = undefined;
        await user.save({ validateBeforeSave: false });
        removedCodes++;
        console.log(`[${removedCodes}] Removed referral code from ${user.email} (${user.role})`);
      }

      // Delete all referral records where this admin was the referrer
      const result = await Referral.deleteMany({ referrer: user._id });
      removedReferrals += result.deletedCount;

      if (result.deletedCount > 0) {
        console.log(`   Deleted ${result.deletedCount} referral record(s) for ${user.email}`);
      }
    } catch (err) {
      failed++;
      console.error(`Failed for ${user.email}:`, err.message);
    }
  }

  console.log(`\nDone.`);
  console.log(`Referral codes removed: ${removedCodes}`);
  console.log(`Referral records deleted: ${removedReferrals}`);
  console.log(`Failed: ${failed}`);

  await mongoose.disconnect();
}

run().catch(err => {
  console.error(err);
  process.exit(1);
});
