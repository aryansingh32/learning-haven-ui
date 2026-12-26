import { describe, expect, it } from 'vitest';
import { CampusApiError, type MyAssignment } from '@/services/campus.service';
import {
  computeCollegeStats,
  formatReceiptSummary,
  getCompletedResults,
  groupAssignments,
  isModuleDisabledError,
  pickInkForHex,
  shouldShowPlacementsTab,
} from './campusHelpers';
import { CLEAR_RESPONSE_PAYLOAD } from '@/pages/testseries/CBTTestPage';

const baseAssignment: MyAssignment = {
  id: 'a1',
  title: 'Week 1 DSA',
  instructions: null,
  college: 'Forge Engineering College',
  batch: 'CSE 2026',
  opensAt: '2026-10-01T09:00:00Z',
  closesAt: '2026-10-20T09:00:00Z',
  durationMinutes: 45,
  state: 'open',
  maxAttempts: 1,
  attemptsUsed: 0,
  latestAttemptId: null,
  latestStatus: null,
  resultsReleased: false,
  bestScore: null,
  totalMarks: null,
  proctoring: {
    enabled: true,
    requireFullscreen: true,
    blockClipboard: true,
    warnFirst: true,
    maxViolations: 3,
    webcamSnapshots: false,
  },
};

const make = (overrides: Partial<MyAssignment>): MyAssignment => ({
  ...baseAssignment,
  ...overrides,
});

describe('campusHelpers', () => {
  it('groups and sorts todo, upcoming, and past assignments correctly', () => {
    const inProgress = make({
      id: 'in-prog',
      closesAt: '2026-10-25T09:00:00Z',
      attemptsUsed: 1,
      latestAttemptId: 'att-0',
      latestStatus: 'in_progress',
    });
    const freshSooner = make({ id: 'fresh', closesAt: '2026-10-12T09:00:00Z' });
    const upLate = make({ id: 'up-late', state: 'upcoming', opensAt: '2026-11-10T09:00:00Z' });
    const upSoon = make({ id: 'up-soon', state: 'upcoming', opensAt: '2026-11-01T09:00:00Z' });
    const doneOld = make({
      id: 'done-old',
      state: 'closed',
      closesAt: '2026-09-01T09:00:00Z',
      attemptsUsed: 1,
      latestAttemptId: 'att-1',
      latestStatus: 'completed',
      resultsReleased: true,
      bestScore: 8,
      totalMarks: 10,
    });
    const doneNew = make({
      id: 'done-new',
      state: 'closed',
      closesAt: '2026-09-15T09:00:00Z',
      attemptsUsed: 1,
      latestAttemptId: 'att-2',
      latestStatus: 'completed',
      resultsReleased: false,
    });
    const missed = make({ id: 'missed', state: 'closed', closesAt: '2026-09-20T09:00:00Z' });

    const grouped = groupAssignments([freshSooner, upLate, doneOld, missed, inProgress, upSoon, doneNew]);
    expect(grouped.todo.map((x) => x.id)).toEqual(['in-prog', 'fresh']);
    expect(grouped.upcoming.map((x) => x.id)).toEqual(['up-soon', 'up-late']);
    expect(grouped.past.map((x) => x.id)).toEqual(['missed', 'done-new', 'done-old']);

    const results = getCompletedResults([freshSooner, doneOld, missed, doneNew, inProgress]);
    expect(results.map((x) => x.id)).toEqual(['done-new', 'done-old']);
  });

  it('computes honest summary stats without fabricating average scores', () => {
    const statsNoGrades = computeCollegeStats([baseAssignment]);
    expect(statsNoGrades).toEqual({
      todoCount: 1,
      upcomingCount: 0,
      completedCount: 0,
      averageScoreLabel: '—',
    });

    const statsWithGrades = computeCollegeStats([
      make({
        id: 'r1',
        state: 'closed',
        attemptsUsed: 1,
        latestAttemptId: 'at1',
        latestStatus: 'completed',
        resultsReleased: true,
        bestScore: 7,
        totalMarks: 10,
      }),
      make({
        id: 'r2',
        state: 'closed',
        attemptsUsed: 1,
        latestAttemptId: 'at2',
        latestStatus: 'completed',
        resultsReleased: true,
        bestScore: 9,
        totalMarks: 10,
      }),
      make({
        id: 'r3',
        state: 'closed',
        attemptsUsed: 1,
        latestAttemptId: 'at3',
        latestStatus: 'completed',
        resultsReleased: false,
        bestScore: 10,
        totalMarks: 10,
      }),
    ]);
    expect(statsWithGrades).toEqual({
      todoCount: 0,
      upcomingCount: 0,
      completedCount: 3,
      averageScoreLabel: '80%',
    });
  });

  it('gates Placements tab visibility on successful access (hides on 503/error/loading)', () => {
    expect(shouldShowPlacementsTab({ isSuccess: true, isError: false, data: [] })).toBe(true);
    expect(shouldShowPlacementsTab({ isSuccess: true, isError: false, data: [{ id: 'd1' }] })).toBe(true);
    expect(shouldShowPlacementsTab({ isSuccess: false, isError: true, data: undefined })).toBe(false);
    expect(shouldShowPlacementsTab({ isSuccess: false, isError: false, data: undefined })).toBe(false);
    expect(shouldShowPlacementsTab({ isSuccess: true, isError: false, data: null })).toBe(false);
    expect(isModuleDisabledError(new CampusApiError('Disabled', 503))).toBe(true);
    expect(isModuleDisabledError(new CampusApiError('Unavailable', 500))).toBe(false);
  });

  it('formats submission receipt details safely', () => {
    expect(formatReceiptSummary(null)).toBeNull();
    expect(formatReceiptSummary(undefined)).toBeNull();
    const formatted = formatReceiptSummary({
      code: 'FC-12345ABCDE',
      submittedAt: '2026-10-15T10:30:00Z',
      answeredCount: 18,
      totalQuestions: 20,
      sha256: 'abcdef1234567890abcdef1234567890abcdef1234567890abcdef1234567890',
    });
    expect(formatted?.code).toBe('FC-12345ABCDE');
    expect(formatted?.answeredSummary).toBe('18 of 20 answered');
    expect(formatted?.submittedAtLabel).toBeTruthy();
    expect(formatted?.hashPreview).toBe('abcdef123456…567890');
  });

  it('picks readable foreground ink for custom college colors', () => {
    expect(pickInkForHex('#F2C14E')).toBe('#171A35');
    expect(pickInkForHex('#E8954A')).toBe('#171A35');
    expect(pickInkForHex('#FFFFFF')).toBe('#171A35');
    expect(pickInkForHex('#171A35')).toBe('#FFFFFF');
    expect(pickInkForHex('#2A63BC')).toBe('#FFFFFF');
    expect(pickInkForHex(null)).toBe('#FFFFFF');
  });
});

describe('CBTTestPage CLEAR_RESPONSE_PAYLOAD', () => {
  it('explicitly clears selectedOptions, natValue, and markedForReview instead of sending {}', () => {
    expect(CLEAR_RESPONSE_PAYLOAD).toEqual({
      selectedOptions: null,
      natValue: null,
      markedForReview: false,
    });
  });
});
