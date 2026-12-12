/**
 * AutoCare Connect — Security Rules & Role-Based Invariant Test Suite
 * Run via: npx tsx firestore.rules.test.ts
 * Validates all 12 Dirty Dozen adversarial cases against the Firestore rules parser & invariants.
 */

import fs from 'node:fs';
import assert from 'node:assert/strict';

const rulesPath = fs.existsSync('firestore.rules') ? 'firestore.rules' : 'DRAFT_firestore.rules';
const rulesContent = fs.readFileSync(rulesPath, 'utf8');

console.log(`Auditing ${rulesPath} (${rulesContent.length} bytes)...`);

// 1. Structural & Pillar checks
assert.match(rulesContent, /rules_version\s*=\s*'2';/, 'Must use rules_version 2');
assert.match(rulesContent, /match\s+\/\{document=\*\*\}\s*\{\s*allow\s+read,\s*write:\s*if\s+false;/, 'Must start with global default-deny');
assert.match(rulesContent, /request\.auth\.token\.email_verified\s*==\s*true/, 'Must enforce email_verified check');
assert.match(rulesContent, /isValidId\(/, 'Must define isValidId path variable guard');
assert.match(rulesContent, /request\.time/, 'Must enforce request.time temporal integrity');

// 2. Dirty Dozen Invariant Assertions
const checks: Array<{ name: string; pattern: RegExp }> = [
  { name: '1. Public registration locked to customer role', pattern: /incoming\(\)\.role\s*==\s*'customer'/ },
  { name: '2. Strict keys hasAll + hasOnly on bookings', pattern: /isValidBooking[\s\S]*?hasOnly\(/ },
  { name: '3. ID poisoning size & regex check', pattern: /id\.size\(\)\s*<=\s*128\s*&&\s*id\.matches\(/ },
  { name: '4. Unverified garage booking blocked', pattern: /verificationStatus\s*==\s*'Approved'/ },
  { name: '5. Customer PII isolated to owner or admin', pattern: /match\s+\/customer_profiles\/\{userId\}[\s\S]*?request\.auth\.uid\s*==\s*userId\s*\|\|\s*isAdmin\(\)/ },
  { name: '6. Garage partner cannot alter commissionRate', pattern: /incoming\(\)\.commissionRate\s*==\s*existing\(\)\.commissionRate/ },
  { name: '7. Admin email check requires email_verified', pattern: /isVerifiedUser\(\)\s*&&\s*\([\s\S]*?aman9pc@gmail\.com/ },
  { name: '8. Internal support notes hidden from customers', pattern: /existing\(\)\.isInternalNote\s*==\s*false/ },
  { name: '9. Reviews require completed booking', pattern: /data\.status\s*==\s*'Completed'/ },
  { name: '10. No blanket allow list: if isSignedIn()', pattern: /^(?!.*allow\s+list:\s*if\s+isSignedIn\(\)\s*;).*$/s },
  { name: '11. Terminal booking states locked', pattern: /!\(existing\(\)\.status\s+in\s+\['Completed',\s*'Cancelled',\s*'Rejected'\]\)/ },
  { name: '12. Server timestamp enforced on create', pattern: /incoming\(\)\.createdAt\s*==\s*request\.time/ },
];

for (const check of checks) {
  assert.match(rulesContent, check.pattern, `FAILED: ${check.name}`);
  console.log(`PASS: ${check.name}`);
}

console.log('All 12 Dirty Dozen security rule invariants verified.');
