import { pool } from '../../../config/database';

const mockClient = {
  query: jest.fn(),
  release: jest.fn(),
};

jest.mock('../../../config/database', () => ({
  pool: {
    query: jest.fn(),
    connect: jest.fn(),
  },
}));

import { TestSeriesService } from '../services/testseries.service';

const mockQuery = pool.query as jest.Mock;
const mockConnect = pool.connect as jest.Mock;

const QUESTION_ROW = {
  id: 'q1',
  question_group_id: null,
  question_type: 'mcq',
  body: 'What is 2+2?',
  options: [{ id: 'a', text: '3' }, { id: 'b', text: '4' }],
  correct_options: ['b'],
  nat_answer: null,
  nat_tolerance: '0',
  marks: '2',
  negative_marks: '0.67',
  topic: 'arithmetic',
  difficulty: 'easy',
  section_id: null,
  sort_order: 0,
};

beforeEach(() => {
  jest.clearAllMocks();
  mockConnect.mockResolvedValue(mockClient);
});

describe('TestSeriesService — server-authoritative expiry', () => {
  it('rejects an autosave once the attempt has expired, locking FOR UPDATE and committing finalization', async () => {
    const pastAttempt = {
      id: 'attempt-1',
      user_id: 'user-1',
      test_id: 'test-1',
      status: 'in_progress',
      expires_at: new Date(Date.now() - 60_000).toISOString(), // expired a minute ago
      answers: [{ question_id: 'q1', status: 'not_visited', selected_options: null, nat_value: null }],
    };

    mockClient.query
      .mockResolvedValueOnce({ rows: [] }) // BEGIN
      .mockResolvedValueOnce({ rows: [pastAttempt] }) // SELECT ... FOR UPDATE
      .mockResolvedValueOnce({ rows: [QUESTION_ROW] }) // snapshot lookup (inside finalize)
      .mockResolvedValueOnce({ rows: [{ ...pastAttempt, status: 'completed', score: '0', correct_count: 0, total_marks: '2' }] }) // UPDATE -> completed
      .mockResolvedValueOnce({ rows: [] }); // COMMIT

    await expect(
      TestSeriesService.autosaveAnswer('user-1', 'attempt-1', 'q1', { selectedOptions: ['b'] })
    ).rejects.toThrow('Attempt already finalized');

    expect(mockClient.query.mock.calls[0][0]).toBe('BEGIN');
    expect(mockClient.query.mock.calls[1][0]).toMatch(/FOR UPDATE/);
    expect(mockClient.query.mock.calls[4][0]).toBe('COMMIT');
    expect(mockClient.release).toHaveBeenCalledTimes(1);
  });

  it('scores a manual submit using only the server-persisted answers', async () => {
    const inProgressAttempt = {
      id: 'attempt-2',
      user_id: 'user-1',
      test_id: 'test-1',
      status: 'in_progress',
      expires_at: new Date(Date.now() + 60_000).toISOString(),
      answers: [{ question_id: 'q1', status: 'answered', selected_options: ['b'], nat_value: null }], // correct
    };

    mockQuery
      .mockResolvedValueOnce({ rows: [inProgressAttempt] }) // SELECT attempt
      .mockResolvedValueOnce({ rows: [QUESTION_ROW] }) // snapshot lookup
      .mockResolvedValueOnce({
        rows: [{ ...inProgressAttempt, status: 'completed', score: '2', correct_count: 1, total_marks: '2' }],
      }); // UPDATE

    const result = await TestSeriesService.submitAttempt('user-1', 'attempt-2');

    expect(result.status).toBe('completed');
    expect(result.score).toBe(2);
    expect(result.correctCount).toBe(1);

    // Confirm the UPDATE was called with the score computed server-side (2),
    // not anything a client could have supplied -- submitAttempt takes no
    // answer payload at all.
    const updateCall = mockQuery.mock.calls[2];
    expect(updateCall[0]).toMatch(/UPDATE public\.test_attempts/);
    expect(updateCall[1]).toEqual(['attempt-2', 2, 1, 2]);
  });

  it('is idempotent: submitting an already-completed attempt just returns it', async () => {
    const completedAttempt = {
      id: 'attempt-3',
      user_id: 'user-1',
      test_id: 'test-1',
      status: 'completed',
      expires_at: new Date(Date.now() - 60_000).toISOString(),
      submitted_at: new Date().toISOString(),
      answers: [],
      score: '2',
      correct_count: 1,
      total_questions: 1,
      total_marks: '2',
    };

    mockQuery.mockResolvedValueOnce({ rows: [completedAttempt] }); // SELECT attempt only

    const result = await TestSeriesService.submitAttempt('user-1', 'attempt-3');

    expect(result.status).toBe('completed');
    expect(result.score).toBe(2);
    expect(mockQuery).toHaveBeenCalledTimes(1); // no re-scoring, no UPDATE
  });
});

describe('TestSeriesService — attempt resume', () => {
  it('resumes an existing in-progress attempt instead of creating a duplicate', async () => {
    const test = {
      id: 'test-1',
      title: 'Sample Test',
      instructions: 'Answer all questions.',
      duration_seconds: 1800,
      is_sectional: false,
      section_time_locked: false,
      is_published: true,
      release_at: null,
      test_is_free: true,
      series_is_free: true,
    };
    const existingAttempt = {
      id: 'attempt-4',
      user_id: 'user-1',
      test_id: 'test-1',
      status: 'in_progress',
      expires_at: new Date(Date.now() + 60_000).toISOString(),
      answers: [{ question_id: 'q1', status: 'not_visited', selected_options: null, nat_value: null }],
    };

    mockQuery
      .mockResolvedValueOnce({ rows: [{ owner_org_id: '00000000-0000-0000-0000-00000000f0f0', visibility: 'public', test_series_id: null, is_exam: false }] }) // access check (Forge public test)
      .mockResolvedValueOnce({ rows: [test] }) // SELECT test
      .mockResolvedValueOnce({ rows: [existingAttempt] }) // SELECT existing in-progress attempt
      .mockResolvedValueOnce({ rows: [QUESTION_ROW] }); // snapshot lookup

    const result = await TestSeriesService.startAttempt('user-1', 'test-1');

    expect(result.attemptId).toBe('attempt-4');
    expect(result.status).toBe('in_progress');
    expect(mockQuery).toHaveBeenCalledTimes(4);
    expect(mockConnect).not.toHaveBeenCalled();
  });
});

describe('TestSeriesService — paywall guard (no purchase/entitlement layer exists yet)', () => {
  it('refuses to start a test that is not free and whose series is not free either', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ owner_org_id: '00000000-0000-0000-0000-00000000f0f0', visibility: 'public', test_series_id: null, is_exam: false }] }); // access check (Forge public test)
    mockQuery.mockResolvedValueOnce({
      rows: [
        {
          id: 'test-paid',
          title: 'Paid Test',
          instructions: null,
          duration_seconds: 1800,
          is_sectional: false,
          section_time_locked: false,
          is_published: true,
          release_at: null,
          test_is_free: false,
          series_is_free: false,
        },
      ],
    });

    await expect(TestSeriesService.startAttempt('user-1', 'test-paid')).rejects.toThrow(
      'This test requires purchase, which is not available yet'
    );
    expect(mockQuery).toHaveBeenCalledTimes(2);
  });

  it('inserts attempt and snapshots atomically inside a single transaction', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ owner_org_id: '00000000-0000-0000-0000-00000000f0f0', visibility: 'public', test_series_id: null, is_exam: false }] }) // access check
      .mockResolvedValueOnce({
        rows: [
          {
            id: 'test-free-sample',
            title: 'Free Sample',
            instructions: null,
            duration_seconds: 1800,
            is_sectional: false,
            section_time_locked: false,
            is_published: true,
            release_at: null,
            test_is_free: true,
            series_is_free: false,
          },
        ],
      })
      .mockResolvedValueOnce({ rows: [] }) // no existing in-progress attempt
      .mockResolvedValueOnce({ rows: [QUESTION_ROW] }); // getTestQuestions

    mockClient.query
      .mockResolvedValueOnce({ rows: [] }) // BEGIN
      .mockResolvedValueOnce({
        rows: [
          {
            id: 'attempt-new',
            user_id: 'user-1',
            test_id: 'test-free-sample',
            status: 'in_progress',
            started_at: new Date().toISOString(),
            expires_at: new Date(Date.now() + 1800_000).toISOString(),
            answers: [],
          },
        ],
      }) // INSERT new attempt
      .mockResolvedValueOnce({ rows: [] }) // INSERT snapshot
      .mockResolvedValueOnce({ rows: [] }); // COMMIT

    const result = await TestSeriesService.startAttempt('user-1', 'test-free-sample');
    expect(result.status).toBe('in_progress');
    expect(mockClient.query.mock.calls[0][0]).toBe('BEGIN');
    expect(mockClient.query.mock.calls[1][0]).toMatch(/INSERT INTO public\.test_attempts/);
    expect(mockClient.query.mock.calls[2][0]).toMatch(/INSERT INTO public\.test_attempt_questions/);
    expect(mockClient.query.mock.calls[3][0]).toBe('COMMIT');
    expect(mockClient.release).toHaveBeenCalledTimes(1);
  });

  it('rolls back attempt creation if snapshot insert fails', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ owner_org_id: '00000000-0000-0000-0000-00000000f0f0', visibility: 'public', test_series_id: null, is_exam: false }] })
      .mockResolvedValueOnce({
        rows: [
          {
            id: 'test-free-sample',
            title: 'Free Sample',
            instructions: null,
            duration_seconds: 1800,
            is_sectional: false,
            section_time_locked: false,
            is_published: true,
            release_at: null,
            test_is_free: true,
            series_is_free: false,
          },
        ],
      })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [QUESTION_ROW] });

    mockClient.query
      .mockResolvedValueOnce({ rows: [] }) // BEGIN
      .mockResolvedValueOnce({
        rows: [{ id: 'attempt-rollback', status: 'in_progress', answers: [] }],
      }) // INSERT attempt
      .mockRejectedValueOnce(new Error('snapshot write failed')) // INSERT snapshot fails
      .mockResolvedValueOnce({ rows: [] }); // ROLLBACK

    await expect(TestSeriesService.startAttempt('user-1', 'test-free-sample')).rejects.toThrow('snapshot write failed');
    expect(mockClient.query.mock.calls[3][0]).toBe('ROLLBACK');
    expect(mockClient.release).toHaveBeenCalledTimes(1);
  });
});

describe('TestSeriesService — who may take a test here', () => {
  const COLLEGE = 'c0000000-0000-0000-0000-00000000000c';
  it('never starts a college exam through the self-paced test series', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ owner_org_id: COLLEGE, visibility: 'org', test_series_id: 's1', series_published: true, series_owner: COLLEGE, is_exam: true }] });
    await expect(TestSeriesService.startAttempt('student-1', 'exam-1')).rejects.toThrow('Test not found');
    expect(mockQuery).toHaveBeenCalledTimes(1);
  });

  it('starts a college practice test only for that college\'s members', async () => {
    const practice = { owner_org_id: COLLEGE, visibility: 'org', test_series_id: 's1', series_published: true, series_owner: COLLEGE, is_exam: false };
    mockQuery.mockResolvedValueOnce({ rows: [practice] }).mockResolvedValueOnce({ rows: [{ ok: false }] });
    await expect(TestSeriesService.getTestMeta('practice-1', 'outsider')).rejects.toThrow('Test not found');
    mockQuery.mockResolvedValueOnce({ rows: [{ ...practice, test_series_id: null }] });
    await expect(TestSeriesService.getTestMeta('practice-1', 'member')).rejects.toThrow('Test not found'); // not in a series
  });

  it('never reads, modifies, or submits Campus assignment attempts (filters assignment_id IS NULL)', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] });
    await expect(TestSeriesService.getAttempt('student-1', 'campus-attempt-1')).rejects.toThrow('Attempt not found');
    expect(mockQuery.mock.calls[0][0]).toMatch(/assignment_id IS NULL/i);

    mockClient.query
      .mockResolvedValueOnce({ rows: [] }) // BEGIN
      .mockResolvedValueOnce({ rows: [] }) // SELECT ... FOR UPDATE -> empty
      .mockResolvedValueOnce({ rows: [] }); // ROLLBACK
    await expect(
      TestSeriesService.autosaveAnswer('student-1', 'campus-attempt-1', 'q1', { selectedOptions: ['a'] })
    ).rejects.toThrow('Attempt not found');
    expect(mockClient.query.mock.calls[1][0]).toMatch(/assignment_id IS NULL/i);
    expect(mockClient.query.mock.calls[1][0]).toMatch(/FOR UPDATE/i);
    expect(mockClient.query.mock.calls[2][0]).toBe('ROLLBACK');

    mockQuery.mockResolvedValueOnce({ rows: [] });
    await expect(TestSeriesService.submitAttempt('student-1', 'campus-attempt-1')).rejects.toThrow('Attempt not found');
    expect(mockQuery.mock.calls[1][0]).toMatch(/assignment_id IS NULL/i);
  });

  it('rejects autosave for a questionId not belonging to the attempt', async () => {
    const inProgress = {
      id: 'attempt-5',
      user_id: 'user-1',
      test_id: 'test-1',
      status: 'in_progress',
      expires_at: new Date(Date.now() + 60_000).toISOString(),
      answers: [{ question_id: 'q1', status: 'not_visited', selected_options: null, nat_value: null }],
    };
    mockClient.query
      .mockResolvedValueOnce({ rows: [] }) // BEGIN
      .mockResolvedValueOnce({ rows: [inProgress] }) // SELECT ... FOR UPDATE
      .mockResolvedValueOnce({ rows: [] }); // ROLLBACK
    await expect(
      TestSeriesService.autosaveAnswer('user-1', 'attempt-5', 'injected-q', { selectedOptions: ['a'] })
    ).rejects.toThrow('Question not found in attempt');
    expect(mockClient.query.mock.calls[2][0]).toBe('ROLLBACK');
    expect(mockClient.release).toHaveBeenCalledTimes(1);
  });

  it('rejects invalid option ids and multiple selections for MCQ against snapshotted options', async () => {
    const inProgress = {
      id: 'attempt-6',
      user_id: 'user-1',
      test_id: 'test-1',
      status: 'in_progress',
      expires_at: new Date(Date.now() + 60_000).toISOString(),
      answers: [{ question_id: 'q1', status: 'not_visited', selected_options: null, nat_value: null }],
    };

    mockClient.query
      .mockResolvedValueOnce({ rows: [] }) // BEGIN
      .mockResolvedValueOnce({ rows: [inProgress] }) // SELECT ... FOR UPDATE
      .mockResolvedValueOnce({ rows: [{ question_type: 'mcq', options: [{ id: 'a', text: '3' }, { id: 'b', text: '4' }] }] })
      .mockResolvedValueOnce({ rows: [] }); // ROLLBACK

    await expect(
      TestSeriesService.autosaveAnswer('user-1', 'attempt-6', 'q1', { selectedOptions: ['injected-opt'] })
    ).rejects.toThrow('Invalid option selected');
    expect(mockClient.query.mock.calls[3][0]).toBe('ROLLBACK');

    mockClient.query
      .mockResolvedValueOnce({ rows: [] }) // BEGIN
      .mockResolvedValueOnce({ rows: [inProgress] }) // SELECT ... FOR UPDATE
      .mockResolvedValueOnce({ rows: [{ question_type: 'mcq', options: [{ id: 'a', text: '3' }, { id: 'b', text: '4' }] }] })
      .mockResolvedValueOnce({ rows: [] }); // ROLLBACK

    await expect(
      TestSeriesService.autosaveAnswer('user-1', 'attempt-6', 'q1', { selectedOptions: ['a', 'b'] })
    ).rejects.toThrow('Only one option may be selected for this question');
  });

  it('accepts valid snapshotted options and commits inside the transaction', async () => {
    const inProgress = {
      id: 'attempt-7',
      user_id: 'user-1',
      test_id: 'test-1',
      status: 'in_progress',
      expires_at: new Date(Date.now() + 60_000).toISOString(),
      answers: [{ question_id: 'q1', status: 'not_visited', selected_options: null, nat_value: null }],
    };

    mockClient.query
      .mockResolvedValueOnce({ rows: [] }) // BEGIN
      .mockResolvedValueOnce({ rows: [inProgress] }) // SELECT ... FOR UPDATE
      .mockResolvedValueOnce({ rows: [{ question_type: 'mcq', options: [{ id: 'a', text: '3' }, { id: 'b', text: '4' }] }] })
      .mockResolvedValueOnce({ rows: [{ id: 'attempt-7' }] }) // UPDATE answers
      .mockResolvedValueOnce({ rows: [] }); // COMMIT

    const out = await TestSeriesService.autosaveAnswer('user-1', 'attempt-7', 'q1', { selectedOptions: ['b'] });
    expect(out).toEqual({ attemptId: 'attempt-7', questionId: 'q1', status: 'answered' });
    expect(mockClient.query.mock.calls[4][0]).toBe('COMMIT');
    expect(mockClient.release).toHaveBeenCalledTimes(1);
  });
});
