import {useEffect, useState} from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Loader2,
  Play,
  RotateCcw,
  Save,
  Send,
  XCircle,
} from 'lucide-react';
import {toast} from 'sonner';
import type {
  ParsedQuizQuestion,
  QuizAccessInfo,
  QuizAttemptItem,
  QuizAttemptPageData,
  QuizItem,
  QuizSummaryRow,
} from '../types/lms';
import {
  fetchQuizAccessInfo,
  fetchQuizAttemptPage,
  fetchQuizAttemptReview,
  fetchQuizAttemptSummary,
  fetchQuizDetails,
  processQuizAttemptAnswers,
  saveQuizAttemptAnswers,
  startQuizAttempt,
} from '../services/moodleApi';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from './ui/dialog';
import {Button} from './ui/button';
import {Input} from './ui/input';
import {Separator} from './ui/separator';

interface QuizRunnerModalProps {
  quiz: QuizItem | null;
  token: string | null;
  userId: number;
  onClose: () => void;
  onQuizAttempted?: (quizId: number, bestGrade?: string | null) => void;
}

type ModalMode = 'overview' | 'attempt' | 'summary' | 'review';

export function QuizRunnerModal({
  quiz,
  token,
  userId,
  onClose,
  onQuizAttempted,
}: QuizRunnerModalProps) {
  const [mode, setMode] = useState<ModalMode>('overview');
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [bestGrade, setBestGrade] = useState<string | null>(null);
  const [attempts, setAttempts] = useState<QuizAttemptItem[]>([]);
  const [accessInfo, setAccessInfo] = useState<QuizAccessInfo | null>(null);
  const [quizPassword, setQuizPassword] = useState('');

  // Live attempt state
  const [attemptId, setAttemptId] = useState<number | null>(null);
  const [pageData, setPageData] = useState<QuizAttemptPageData | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [summaryRows, setSummaryRows] = useState<QuizSummaryRow[]>([]);

  // Review state
  const [reviewGrade, setReviewGrade] = useState<number | null>(null);
  const [reviewQuestions, setReviewQuestions] = useState<ParsedQuizQuestion[]>([]);

  async function loadOverview(target: QuizItem) {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const [details, access] = await Promise.all([
        fetchQuizDetails(token, target.id, userId),
        fetchQuizAccessInfo(token, target.id).catch(() => null),
      ]);
      setBestGrade(details.bestGrade);
      setAttempts(details.attempts);
      setAccessInfo(access);
      if (details.attempts.some((a) => a.state.toLowerCase() === 'finished')) {
        onQuizAttempted?.(target.id, details.bestGrade);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load quiz details.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    setMode('overview');
    setAttemptId(null);
    setPageData(null);
    setAnswers({});
    setSummaryRows([]);
    setReviewQuestions([]);
    setReviewGrade(null);
    setQuizPassword('');
    setError(null);
    if (quiz && token) {
      void loadOverview(quiz);
    }
  }, [quiz?.id, token, userId]);

  function seedAnswersFromQuestions(qs: ParsedQuizQuestion[]) {
    setAnswers((prev) => {
      const next = {...prev};
      for (const q of qs) {
        if (q.sequenceCheckName && q.sequenceCheckValue !== undefined) {
          next[q.sequenceCheckName] = q.sequenceCheckValue;
        }
        for (const c of q.choices) {
          if (c.checked) {
            next[c.name] = c.value;
          } else if (c.inputType === 'checkbox' && !(c.name in next)) {
            next[c.name] = '0';
          }
        }
        for (const f of q.fields) {
          if (!(f.name in next)) {
            next[f.name] = f.value;
          }
        }
      }
      return next;
    });
  }

  async function openAttemptPage(activeAttemptId: number, page: number) {
    if (!token) return;
    setBusy(true);
    setError(null);
    try {
      const data = await fetchQuizAttemptPage(token, activeAttemptId, page);
      setAttemptId(activeAttemptId);
      setPageData(data);
      seedAnswersFromQuestions(data.questions);
      setMode('attempt');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load quiz page.');
    } finally {
      setBusy(false);
    }
  }

  async function handleStartOrResume() {
    if (!quiz || !token) return;
    const inProgress = attempts.find((a) => a.state === 'inprogress');
    if (inProgress) {
      await openAttemptPage(inProgress.id, 0);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const started = await startQuizAttempt(token, quiz.id, quizPassword);
      setAnswers({});
      await openAttemptPage(started.attemptId, started.currentPage);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not start quiz attempt.';
      setError(msg);
      toast.error(msg);
    } finally {
      setBusy(false);
    }
  }

  function buildCurrentPagePayload(): Array<{name: string; value: string}> {
    if (!pageData) return [];
    const pairs: Array<{name: string; value: string}> = [];
    for (const q of pageData.questions) {
      if (q.sequenceCheckName) {
        pairs.push({
          name: q.sequenceCheckName,
          value: answers[q.sequenceCheckName] ?? q.sequenceCheckValue ?? '1',
        });
      }
      const seenNames = new Set<string>();
      for (const c of q.choices) {
        if (seenNames.has(c.name)) continue;
        seenNames.add(c.name);
        if (c.inputType === 'radio') {
          if (answers[c.name] !== undefined && answers[c.name] !== '') {
            pairs.push({name: c.name, value: answers[c.name]});
          }
        } else {
          pairs.push({name: c.name, value: answers[c.name] === c.value ? c.value : '0'});
        }
      }
      for (const f of q.fields) {
        if (answers[f.name] !== undefined) {
          pairs.push({name: f.name, value: answers[f.name]});
        }
      }
    }
    return pairs;
  }

  async function handleSaveProgress() {
    if (!token || !attemptId) return;
    setBusy(true);
    try {
      await saveQuizAttemptAnswers(token, attemptId, buildCurrentPagePayload());
      toast.success('Progress saved to LMS.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not save progress.');
    } finally {
      setBusy(false);
    }
  }

  async function handleNavigatePage(targetPage: number) {
    if (!token || !attemptId) return;
    setBusy(true);
    setError(null);
    try {
      await saveQuizAttemptAnswers(token, attemptId, buildCurrentPagePayload());
      await openAttemptPage(attemptId, targetPage);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to change page.');
      setBusy(false);
    }
  }

  async function handleOpenSummary() {
    if (!token || !attemptId) return;
    setBusy(true);
    setError(null);
    try {
      if (mode === 'attempt') {
        await saveQuizAttemptAnswers(token, attemptId, buildCurrentPagePayload());
      }
      const rows = await fetchQuizAttemptSummary(token, attemptId);
      setSummaryRows(rows);
      setMode('summary');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load attempt summary.');
    } finally {
      setBusy(false);
    }
  }

  async function handleFinishAttempt() {
    if (!token || !attemptId || !quiz) return;
    setBusy(true);
    setError(null);
    try {
      await processQuizAttemptAnswers(token, attemptId, buildCurrentPagePayload(), true);
      onQuizAttempted?.(quiz.id, bestGrade);
      toast.success('Quiz submitted and graded on LMS.');
      await handleReviewAttempt(attemptId);
      await loadOverview(quiz);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not submit quiz attempt.';
      setError(msg);
      toast.error(msg);
    } finally {
      setBusy(false);
    }
  }

  async function handleReviewAttempt(targetAttemptId: number) {
    if (!token) return;
    setBusy(true);
    setError(null);
    try {
      const rev = await fetchQuizAttemptReview(token, targetAttemptId);
      setAttemptId(targetAttemptId);
      setReviewGrade(rev.grade);
      setReviewQuestions(rev.questions);
      setMode('review');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Review is not available for this attempt yet.',
      );
    } finally {
      setBusy(false);
    }
  }

  const inProgressAttempt = attempts.find((a) => a.state === 'inprogress');

  return (
    <Dialog open={Boolean(quiz)} onOpenChange={(next) => (!next ? onClose() : undefined)}>
      <DialogContent className="flex max-h-[90vh] w-[calc(100%-1.5rem)] max-w-[780px] flex-col overflow-hidden p-0">
        {quiz ? (
          <>
            <div className="p-6 pb-4 sm:p-7 sm:pb-4">
              <DialogHeader className="pr-8 text-left">
                <p className="text-xs font-medium text-muted-foreground">
                  {quiz.courseCode} · {quiz.courseName}
                </p>
                <DialogTitle className="pt-1 text-xl leading-snug">{quiz.title}</DialogTitle>
                <DialogDescription className="tabular-nums">
                  {quiz.dueLabel} · Max {quiz.maxGrade}
                  {mode === 'attempt' && pageData
                    ? ` · Page ${pageData.currentPage + 1} of ${pageData.totalPages}`
                    : ''}
                </DialogDescription>
              </DialogHeader>
            </div>

            <Separator />

            <div className="glass-scroll flex-1 space-y-5 overflow-y-auto p-6 sm:p-7">
              {error ? (
                <div className="flex items-start gap-2.5 rounded-[16px] border border-rose-500/25 bg-rose-500/10 px-4 py-3 text-xs font-medium text-rose-700 dark:text-rose-200">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{error}</span>
                </div>
              ) : null}

              {/* OVERVIEW MODE */}
              {mode === 'overview' ? (
                <div className="space-y-5">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="rounded-[20px] bg-slate-900/[0.04] p-4 dark:bg-white/[0.05]">
                      <p className="text-xs text-muted-foreground">Best grade</p>
                      <p className="mt-1 font-mono text-2xl font-semibold text-foreground tabular-nums">
                        {loading ? 'Loading…' : bestGrade || 'Not attempted'}
                      </p>
                    </div>
                    <div className="rounded-[20px] bg-slate-900/[0.04] p-4 dark:bg-white/[0.05]">
                      <p className="text-xs text-muted-foreground">Attempts</p>
                      <p className="mt-1 font-mono text-2xl font-semibold text-foreground tabular-nums">
                        {loading ? '—' : attempts.length}
                      </p>
                    </div>
                  </div>

                  {accessInfo && accessInfo.accessRules.length > 0 ? (
                    <div className="space-y-1.5 rounded-[18px] bg-slate-900/[0.03] p-4 text-xs text-muted-foreground dark:bg-white/[0.04]">
                      {accessInfo.accessRules.map((rule, idx) => (
                        <p key={idx}>{rule}</p>
                      ))}
                    </div>
                  ) : null}

                  {accessInfo && accessInfo.preventAccessReasons.length > 0 && !inProgressAttempt ? (
                    <div className="rounded-[18px] bg-amber-500/10 p-4 text-xs text-amber-900 dark:text-amber-200">
                      {accessInfo.preventAccessReasons.map((r, idx) => (
                        <p key={idx}>{r}</p>
                      ))}
                    </div>
                  ) : null}

                  {accessInfo?.isPreflightCheckRequired && !inProgressAttempt ? (
                    <div className="space-y-1.5">
                      <label htmlFor="quiz-pass" className="text-xs font-medium text-muted-foreground">
                        Quiz password (if required)
                      </label>
                      <Input
                        id="quiz-pass"
                        type="password"
                        value={quizPassword}
                        onChange={(e) => setQuizPassword(e.target.value)}
                        placeholder="Enter quiz access password"
                      />
                    </div>
                  ) : null}

                  <div className="flex flex-wrap items-center gap-3">
                    {inProgressAttempt || accessInfo?.canAttempt || !accessInfo ? (
                      <Button
                        type="button"
                        disabled={busy || loading}
                        onClick={handleStartOrResume}
                      >
                        {busy ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : inProgressAttempt ? (
                          <RotateCcw className="h-4 w-4" />
                        ) : (
                          <Play className="h-4 w-4" />
                        )}
                        {inProgressAttempt ? 'Resume attempt' : 'Attempt quiz now'}
                      </Button>
                    ) : null}
                  </div>

                  {/* Attempt History */}
                  <div className="space-y-2.5 pt-2">
                    <p className="text-xs font-semibold text-muted-foreground">Attempt history</p>
                    {loading ? (
                      <div className="flex items-center gap-2 py-4 text-xs text-muted-foreground">
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        Fetching attempts…
                      </div>
                    ) : attempts.length === 0 ? (
                      <p className="py-2 text-xs text-muted-foreground">No attempts recorded yet.</p>
                    ) : (
                      <div className="space-y-2">
                        {attempts.map((att) => (
                          <div
                            key={att.id}
                            className="flex flex-wrap items-center justify-between gap-3 rounded-[16px] bg-white/55 px-4 py-3 text-xs dark:bg-white/[0.05]"
                          >
                            <div>
                              <p className="font-semibold text-foreground">
                                Attempt {att.attempt} ·{' '}
                                <span className="capitalize font-normal text-muted-foreground">
                                  {att.state === 'inprogress' ? 'In progress' : att.state}
                                </span>
                              </p>
                              <p className="mt-0.5 text-muted-foreground tabular-nums">
                                {att.timeFinishLabel}
                              </p>
                            </div>
                            <div className="flex items-center gap-3">
                              {att.sumGrades !== null && att.sumGrades !== undefined ? (
                                <span className="font-mono font-semibold text-foreground tabular-nums">
                                  {att.sumGrades}
                                </span>
                              ) : null}
                              {att.state === 'inprogress' ? (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="secondary"
                                  onClick={() => openAttemptPage(att.id, 0)}
                                >
                                  Resume
                                </Button>
                              ) : (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="secondary"
                                  onClick={() => handleReviewAttempt(att.id)}
                                >
                                  Review
                                </Button>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              ) : null}

              {/* LIVE ATTEMPT MODE */}
              {mode === 'attempt' && pageData ? (
                <div className="space-y-5">
                  {pageData.questions.map((q) => (
                    <div
                      key={q.slot}
                      className="rounded-[22px] bg-white/55 p-5 dark:bg-white/[0.05]"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                        <span className="font-semibold text-foreground">{q.numberLabel}</span>
                        <span>
                          {q.statusText}
                          {q.markText ? ` · ${q.markText}` : ''}
                        </span>
                      </div>

                      <p className="mt-3 whitespace-pre-line text-[15px] leading-relaxed text-foreground">
                        {q.prompt}
                      </p>

                      {q.images.length > 0 ? (
                        <div className="mt-3 space-y-2">
                          {q.images.map((imgUrl, idx) => (
                            <img
                              key={idx}
                              src={imgUrl}
                              alt="Question illustration"
                              className="max-h-72 rounded-[14px] border border-slate-900/10 object-contain dark:border-white/10"
                            />
                          ))}
                        </div>
                      ) : null}

                      {/* Radio / Checkbox Choices */}
                      {q.choices.length > 0 ? (
                        <div className="mt-4 space-y-2">
                          {q.choices.map((opt, idx) => {
                            const selected =
                              opt.inputType === 'radio'
                                ? answers[opt.name] === opt.value
                                : answers[opt.name] === opt.value;
                            return (
                              <label
                                key={`${opt.name}-${opt.value}-${idx}`}
                                className={`flex cursor-pointer items-start gap-3 rounded-[14px] border px-4 py-3 text-sm transition-colors ${
                                  selected
                                    ? 'border-sky-500/60 bg-sky-500/10 text-foreground'
                                    : 'border-slate-900/8 bg-white/60 text-slate-700 hover:bg-white/90 dark:border-white/10 dark:bg-white/[0.04] dark:text-slate-200 dark:hover:bg-white/[0.08]'
                                }`}
                              >
                                <input
                                  type={opt.inputType}
                                  name={opt.name}
                                  value={opt.value}
                                  checked={selected}
                                  onChange={(e) => {
                                    if (opt.inputType === 'radio') {
                                      setAnswers((prev) => ({...prev, [opt.name]: opt.value}));
                                    } else {
                                      setAnswers((prev) => ({
                                        ...prev,
                                        [opt.name]: e.target.checked ? opt.value : '0',
                                      }));
                                    }
                                  }}
                                  className="mt-0.5 h-4 w-4 shrink-0 accent-sky-600"
                                />
                                <span className="leading-snug">{opt.label}</span>
                              </label>
                            );
                          })}
                        </div>
                      ) : null}

                      {/* Text / Textarea / Select Fields */}
                      {q.fields.length > 0 ? (
                        <div className="mt-4 space-y-3">
                          {q.fields.map((field) => {
                            if (field.kind === 'textarea') {
                              return (
                                <textarea
                                  key={field.name}
                                  rows={5}
                                  value={answers[field.name] ?? ''}
                                  onChange={(e) =>
                                    setAnswers((prev) => ({...prev, [field.name]: e.target.value}))
                                  }
                                  placeholder="Enter your answer…"
                                  className="w-full rounded-[16px] border border-slate-900/12 bg-white/75 p-3.5 text-sm text-foreground focus-visible:border-sky-500 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-sky-500/20 dark:border-white/15 dark:bg-white/8"
                                />
                              );
                            }
                            if (field.kind === 'select' && field.options) {
                              return (
                                <select
                                  key={field.name}
                                  value={answers[field.name] ?? field.value}
                                  onChange={(e) =>
                                    setAnswers((prev) => ({...prev, [field.name]: e.target.value}))
                                  }
                                  className="h-10 w-full rounded-[14px] border border-slate-900/12 bg-white/80 px-3 text-sm text-foreground focus-visible:border-sky-500 focus-visible:outline-none dark:border-white/15 dark:bg-slate-900/70"
                                >
                                  {field.options.map((o) => (
                                    <option key={o.value} value={o.value}>
                                      {o.label}
                                    </option>
                                  ))}
                                </select>
                              );
                            }
                            return (
                              <Input
                                key={field.name}
                                value={answers[field.name] ?? ''}
                                onChange={(e) =>
                                  setAnswers((prev) => ({...prev, [field.name]: e.target.value}))
                                }
                                placeholder="Enter your answer…"
                              />
                            );
                          })}
                        </div>
                      ) : null}

                      {q.unsupportedInteractive ? (
                        <div className="mt-4 rounded-[14px] bg-amber-500/10 px-4 py-3 text-xs text-amber-900 dark:text-amber-200">
                          This question uses an advanced interactive widget ({q.type}). Your other answers save and submit directly through the Moodle API.
                        </div>
                      ) : null}
                    </div>
                  ))}

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                    <div className="flex items-center gap-2">
                      {pageData.currentPage > 0 ? (
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          disabled={busy}
                          onClick={() => handleNavigatePage(pageData.currentPage - 1)}
                        >
                          <ArrowLeft className="h-3.5 w-3.5" />
                          Previous
                        </Button>
                      ) : (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          disabled={busy}
                          onClick={() => setMode('overview')}
                        >
                          Back
                        </Button>
                      )}
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={busy}
                        onClick={handleSaveProgress}
                      >
                        <Save className="h-3.5 w-3.5" />
                        Save
                      </Button>
                    </div>

                    <div className="flex items-center gap-2">
                      {pageData.nextPage >= 0 ? (
                        <Button
                          type="button"
                          disabled={busy}
                          onClick={() => handleNavigatePage(pageData.nextPage)}
                        >
                          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                          Next page
                          <ArrowRight className="h-4 w-4" />
                        </Button>
                      ) : (
                        <Button type="button" disabled={busy} onClick={handleOpenSummary}>
                          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                          Review summary
                          <ArrowRight className="h-4 w-4" />
                        </Button>
                      )}
                    </div>
                  </div>
                </div>
              ) : null}

              {/* SUMMARY MODE */}
              {mode === 'summary' ? (
                <div className="space-y-5">
                  <div className="space-y-2">
                    {summaryRows.map((row) => (
                      <button
                        key={row.slot}
                        type="button"
                        onClick={() => attemptId && openAttemptPage(attemptId, row.page)}
                        className="flex w-full items-center justify-between gap-3 rounded-[16px] bg-white/55 px-4 py-3 text-left text-sm transition-colors hover:bg-white/85 dark:bg-white/[0.05] dark:hover:bg-white/[0.09] cursor-pointer"
                      >
                        <span className="font-medium text-foreground">{row.numberLabel}</span>
                        <span className="text-xs text-muted-foreground">{row.status}</span>
                      </button>
                    ))}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                    <Button
                      type="button"
                      variant="secondary"
                      disabled={busy}
                      onClick={() => attemptId && openAttemptPage(attemptId, 0)}
                    >
                      <ArrowLeft className="h-4 w-4" />
                      Return to attempt
                    </Button>
                    <Button type="button" disabled={busy} onClick={handleFinishAttempt}>
                      {busy ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Send className="h-4 w-4" />
                      )}
                      Submit all and finish
                    </Button>
                  </div>
                </div>
              ) : null}

              {/* REVIEW MODE */}
              {mode === 'review' ? (
                <div className="space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-[20px] bg-sky-500/10 p-4">
                    <div>
                      <p className="text-xs text-muted-foreground">Attempt score</p>
                      <p className="mt-0.5 font-mono text-2xl font-semibold text-foreground tabular-nums">
                        {reviewGrade !== null ? `${reviewGrade} / ${quiz.maxGrade}` : 'Submitted'}
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => setMode('overview')}
                    >
                      Back to quiz
                    </Button>
                  </div>

                  {reviewQuestions.map((q) => (
                    <div
                      key={q.slot}
                      className="rounded-[20px] bg-white/55 p-5 dark:bg-white/[0.05]"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="inline-flex items-center gap-1.5 font-semibold text-foreground">
                          {q.correctness === 'correct' ? (
                            <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                          ) : q.correctness === 'incorrect' ? (
                            <XCircle className="h-4 w-4 text-rose-600 dark:text-rose-400" />
                          ) : null}
                          {q.numberLabel}
                        </span>
                        <span className="text-muted-foreground">
                          {q.statusText}
                          {q.markText ? ` · ${q.markText}` : ''}
                        </span>
                      </div>
                      <p className="mt-2.5 text-sm leading-relaxed text-foreground">{q.prompt}</p>
                      {q.feedbackText ? (
                        <p className="mt-3 rounded-[12px] bg-slate-900/[0.04] px-3.5 py-2.5 text-xs text-slate-700 dark:bg-white/[0.06] dark:text-slate-200">
                          {q.feedbackText}
                        </p>
                      ) : null}
                    </div>
                  ))}
                </div>
              ) : null}
            </div>
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
