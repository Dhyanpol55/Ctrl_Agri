import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

const rulesContent = fs.readFileSync('firestore.rules', 'utf8');

test('Firestore security rules enforce Eight Pillars invariants', () => {
  assert.match(rulesContent, /match \/\{document=\*\*\} \{\s*allow read, write: if false;/);
  assert.match(rulesContent, /request\.auth\.token\.email_verified == true/);
  assert.match(rulesContent, /isValidId\(/);
  assert.match(rulesContent, /isValidUserProfile\(/);
  assert.match(rulesContent, /isValidObservationSync\(/);
  assert.match(rulesContent, /isValidExpertCase\(/);
  assert.match(rulesContent, /incoming\(\)\.createdAt == request\.time/);
  assert.match(rulesContent, /incoming\(\)\.updatedAt == request\.time/);
  assert.match(rulesContent, /resource\.data\.farmerUserId == request\.auth\.uid \|\| isAdmin\(\)/);
  assert.match(rulesContent, /existing\(\)\.status != 'lab_confirmed'/);
});
