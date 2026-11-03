import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateStats } from './stats.js';

test('completion stats count an active day once and calculate streaks in UTC', () => {
  const stats = calculateStats([
    { completed_at: '2026-11-01T09:00:00.000Z' },
    { completed_at: '2026-11-01T18:00:00.000Z' },
    { completed_at: '2026-11-02T12:00:00.000Z' },
    { completed_at: '2026-11-03T08:00:00.000Z' },
  ], new Date('2026-11-03T12:00:00.000Z'));
  assert.deepEqual(stats, { total: 4, activeDays: 3, currentStreak: 3, longestStreak: 3, weekly: 4 });
});

test('a missed day ends the current streak while preserving the longest streak', () => {
  const stats = calculateStats([
    { completed_at: '2026-10-28T10:00:00.000Z' },
    { completed_at: '2026-10-29T10:00:00.000Z' },
    { completed_at: '2026-10-30T10:00:00.000Z' },
    { completed_at: '2026-11-02T10:00:00.000Z' },
  ], new Date('2026-11-03T12:00:00.000Z'));
  assert.equal(stats.currentStreak, 1);
  assert.equal(stats.longestStreak, 3);
});
