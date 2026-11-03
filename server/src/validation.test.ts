import test from 'node:test';
import assert from 'node:assert/strict';
import { validDifficulty, validExternalUrl, validInviteCode, validMeetingUrl, validUuid } from './validation.js';

test('external problems accept HTTPS URLs on supported platform hosts only', () => {
  assert.equal(validExternalUrl('https://leetcode.com/problems/two-sum/')?.hostname, 'leetcode.com');
  assert.equal(validExternalUrl('http://leetcode.com/problems/two-sum/'), null);
  assert.equal(validExternalUrl('https://leetcode.com.evil.test/problems/'), null);
  assert.equal(validExternalUrl('https://user@leetcode.com/problems/'), null);
});

test('meeting links require a Google Meet meeting code', () => {
  assert.equal(validMeetingUrl('https://meet.google.com/abc-defg-hij')?.hostname, 'meet.google.com');
  assert.equal(validMeetingUrl('https://meet.google.com/abc-defg-hij/')?.hostname, 'meet.google.com');
  assert.equal(validMeetingUrl('https://meet.google.com/'), null);
  assert.equal(validMeetingUrl('https://meet.google.com.evil.test/abc-defg-hij'), null);
});

test('difficulty and invite code inputs accept only supported values', () => {
  assert.equal(validDifficulty('Medium'), true);
  assert.equal(validDifficulty('Impossible'), false);
  assert.equal(validDifficulty({}), false);
  assert.equal(validInviteCode('A1B2C3D4E5'), true);
  assert.equal(validInviteCode('A1B2-3D4E5'), false);
  assert.equal(validInviteCode(''), false);
});

test('route identifiers must be UUIDs before reaching PostgreSQL', () => {
  assert.equal(validUuid('b56b56bb-e8f6-4f5a-9c08-8032e7d2f851'), true);
  assert.equal(validUuid('not-a-uuid'), false);
});
