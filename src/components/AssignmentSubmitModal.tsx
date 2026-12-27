import {useEffect, useRef, useState} from 'react';
import {
  CheckCircle2,
  Download,
  FileText,
  Loader2,
  Send,
  Trash2,
  Upload,
} from 'lucide-react';
import {toast} from 'sonner';
import type {Assignment, AssignmentSubmissionDetails} from '../types/lms';
import {
  downloadMoodleFile,
  fetchAssignmentSubmissionDetails,
  saveAssignmentSubmission,
  submitAssignmentForGrading,
  uploadDraftFiles,
} from '../services/moodleApi';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from './ui/dialog';
import {Button} from './ui/button';
import {Separator} from './ui/separator';

interface AssignmentSubmitModalProps {
  assignment: Assignment | null;
  token: string | null;
  userId: number;
  onClose: () => void;
  onStatusUpdated: (
    assignmentId: number,
    nextStatus: Assignment['status'],
    note?: string,
    grade?: string,
    submissionState?: Assignment['submissionState'],
  ) => void;
}

function formatSize(bytes?: number): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${bytes} B`;
}

export function AssignmentSubmitModal({
  assignment,
  token,
  userId,
  onClose,
  onStatusUpdated,
}: AssignmentSubmitModalProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [loading, setLoading] = useState(false);
  const [details, setDetails] = useState<AssignmentSubmissionDetails | null>(null);
  const [queuedFiles, setQueuedFiles] = useState<File[]>([]);
  const [onlineText, setOnlineText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [finalizing, setFinalizing] = useState(false);
  const [downloadingUrl, setDownloadingUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function loadDetails(target: Assignment) {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const next = await fetchAssignmentSubmissionDetails(token, target.id, userId);
      setDetails(next);
      setOnlineText(next.onlineText || '');
      if (next.gradingStatus === 'graded' || next.gradeForDisplay) {
        const subState: Assignment['submissionState'] =
          next.submissionStatus === 'submitted'
            ? 'submitted'
            : next.submissionStatus === 'draft'
              ? 'draft'
              : undefined;
        onStatusUpdated(target.id, 'graded', next.feedbackText, next.gradeForDisplay, subState);
      } else if (next.submissionStatus === 'submitted') {
        onStatusUpdated(
          target.id,
          'submitted',
          'Submitted for grading on LMS.',
          undefined,
          'submitted',
        );
      } else if (next.submissionStatus === 'draft') {
        onStatusUpdated(
          target.id,
          target.status,
          'Draft saved — not yet submitted for grading.',
          undefined,
          'draft',
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load submission details.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    setQueuedFiles([]);
    setDetails(null);
    setError(null);
    if (assignment && token) {
      void loadDetails(assignment);
    }
  }, [assignment?.id, token, userId]);

  function handleAddFiles(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    const next = Array.from(fileList);
    const tooLarge = next.find((f) => f.size > 25 * 1024 * 1024);
    if (tooLarge) {
      toast.error(`"${tooLarge.name}" exceeds the 25 MB upload limit.`);
      return;
    }
    setQueuedFiles((prev) => [...prev, ...next].slice(0, 10));
    if (fileInputRef.current) fileInputRef.current.value = '';
  }

  async function handleDownload(url: string, name: string) {
    setDownloadingUrl(url);
    const ok = await downloadMoodleFile(url, name, token);
    setDownloadingUrl(null);
    if (!ok) {
      toast.error('Unable to download file from LMS.');
    }
  }

  async function handleSaveSubmission() {
    if (!assignment || !token) return;
    if (queuedFiles.length === 0 && !onlineText.trim()) {
      toast.message('Attach a file or enter submission text first.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      let draftItemId: number | undefined;
      if (queuedFiles.length > 0) {
        const uploaded = await uploadDraftFiles(token, queuedFiles);
        draftItemId = uploaded.itemid;
      }
      const warnings = await saveAssignmentSubmission(token, assignment.id, {
        draftItemId,
        onlineText: details?.allowOnlineText ? onlineText : undefined,
      });
      if (warnings.length > 0) {
        toast.message(warnings[0]?.message || 'Saved with LMS notice.');
      } else {
        toast.success('Submission saved to lms.tech.cmb.ac.lk.');
      }
      setQueuedFiles([]);
      await loadDetails(assignment);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to save submission.';
      setError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleFinalizeSubmission() {
    if (!assignment || !token) return;
    setFinalizing(true);
    setError(null);
    try {
      const warnings = await submitAssignmentForGrading(token, assignment.id);
      if (warnings.length > 0) {
        toast.message(warnings[0]?.message || 'Submitted with LMS notice.');
      } else {
        toast.success('Submitted for grading on lms.tech.cmb.ac.lk.');
      }
      await loadDetails(assignment);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not finalize submission.';
      setError(msg);
      toast.error(msg);
    } finally {
      setFinalizing(false);
    }
  }

  const canEdit = details ? details.canEdit : true;
  const showFileUpload = details ? details.allowFileSubmissions && canEdit : canEdit;
  const showOnlineText = details ? details.allowOnlineText && canEdit : false;

  return (
    <Dialog open={Boolean(assignment)} onOpenChange={(next) => (!next ? onClose() : undefined)}>
      <DialogContent className="flex max-h-[90vh] w-[calc(100%-1.5rem)] max-w-[660px] flex-col overflow-hidden p-0">
        {assignment ? (
          <>
            <div className="p-6 pb-4 sm:p-7 sm:pb-4">
              <DialogHeader className="pr-8 text-left">
                <p className="text-xs font-medium text-muted-foreground">
                  {assignment.courseCode} · {assignment.courseName}
                </p>
                <DialogTitle className="pt-1 text-xl leading-snug">{assignment.title}</DialogTitle>
                <DialogDescription className="tabular-nums">
                  Due {assignment.dueLabel} · Max {assignment.maxGrade}
                </DialogDescription>
              </DialogHeader>
            </div>

            <Separator />

            <div className="glass-scroll flex-1 space-y-5 overflow-y-auto p-6 sm:p-7">
              {/* Brief & Lecturer Attachments */}
              <div className="space-y-3">
                <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-200">
                  {assignment.brief}
                </p>

                {assignment.introAttachments && assignment.introAttachments.length > 0 ? (
                  <div className="space-y-2">
                    <p className="text-xs font-semibold text-muted-foreground">
                      Attached instructions
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {assignment.introAttachments.map((f) => (
                        <Button
                          key={f.fileurl}
                          type="button"
                          variant="secondary"
                          size="sm"
                          disabled={downloadingUrl === f.fileurl}
                          onClick={() => handleDownload(f.fileurl, f.filename)}
                          className="rounded-full"
                        >
                          {downloadingUrl === f.fileurl ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Download className="h-3.5 w-3.5" />
                          )}
                          {f.filename}
                          {f.filesize ? (
                            <span className="opacity-65">· {formatSize(f.filesize)}</span>
                          ) : null}
                        </Button>
                      ))}
                    </div>
                  </div>
                ) : null}
              </div>

              <Separator />

              {/* Live Submission Status */}
              {loading ? (
                <div className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Loading submission status from lms.tech.cmb.ac.lk…
                </div>
              ) : (
                <div className="space-y-5">
                  {details ? (
                    <div
                      className={`rounded-[20px] p-4 ${
                        details.gradingStatus === 'graded' || details.submissionStatus === 'submitted'
                          ? 'bg-emerald-500/10 text-emerald-950 dark:text-emerald-100'
                          : 'bg-slate-900/[0.04] text-foreground dark:bg-white/[0.05]'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          {details.gradingStatus === 'graded' ||
                          details.submissionStatus === 'submitted' ? (
                            <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                          ) : null}
                          <span className="text-sm font-semibold capitalize">
                            {details.gradingStatus === 'graded'
                              ? `Graded${details.gradeForDisplay ? ` · ${details.gradeForDisplay}` : ''}`
                              : details.submissionStatus === 'submitted'
                                ? 'Submitted for grading'
                                : details.submissionStatus === 'draft'
                                  ? 'Draft saved'
                                  : 'Not submitted yet'}
                          </span>
                        </div>
                        {details.lastModifiedLabel ? (
                          <span className="font-mono text-[11px] opacity-75 tabular-nums">
                            {details.lastModifiedLabel}
                          </span>
                        ) : null}
                      </div>

                      {details.feedbackText ? (
                        <p className="mt-2 text-xs leading-relaxed opacity-90">
                          Feedback: {details.feedbackText}
                        </p>
                      ) : null}

                      {details.submittedFiles.length > 0 ? (
                        <div className="mt-3 space-y-1.5">
                          <p className="text-[11px] font-semibold uppercase tracking-wide opacity-70">
                            Submitted files
                          </p>
                          <div className="flex flex-wrap gap-2">
                            {details.submittedFiles.map((f) => (
                              <Button
                                key={f.fileurl}
                                type="button"
                                variant="secondary"
                                size="sm"
                                disabled={downloadingUrl === f.fileurl}
                                onClick={() => handleDownload(f.fileurl, f.filename)}
                                className="rounded-full"
                              >
                                {downloadingUrl === f.fileurl ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                  <Download className="h-3.5 w-3.5" />
                                )}
                                {f.filename}
                                {f.filesize ? (
                                  <span className="opacity-65">· {formatSize(f.filesize)}</span>
                                ) : null}
                              </Button>
                            ))}
                          </div>
                        </div>
                      ) : null}
                    </div>
                  ) : null}

                  {error ? (
                    <div className="rounded-[16px] border border-rose-500/25 bg-rose-500/10 px-4 py-3 text-xs font-medium text-rose-700 dark:text-rose-200">
                      {error}
                    </div>
                  ) : null}

                  {/* Real File Uploader */}
                  {showFileUpload ? (
                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <p className="text-xs font-semibold text-muted-foreground">
                          Upload submission files
                        </p>
                        <span className="text-[11px] text-muted-foreground">
                          Up to 10 files · 25 MB max each
                        </span>
                      </div>

                      <input
                        ref={fileInputRef}
                        type="file"
                        multiple
                        onChange={(e) => handleAddFiles(e.target.files)}
                        className="hidden"
                      />

                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={(e) => {
                          e.preventDefault();
                          handleAddFiles(e.dataTransfer.files);
                        }}
                        className="flex w-full flex-col items-center justify-center rounded-[22px] border border-dashed border-slate-900/20 bg-white/40 px-5 py-7 text-center transition-colors hover:border-sky-500/60 hover:bg-white/65 dark:border-white/20 dark:bg-white/[0.04] dark:hover:border-sky-400/50 dark:hover:bg-white/[0.07] cursor-pointer"
                      >
                        <Upload className="h-5 w-5 text-sky-700 dark:text-sky-300" />
                        <p className="mt-2 text-sm font-medium text-foreground">
                          Choose files or drop them here
                        </p>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          Uploads directly to your Moodle submission draft area
                        </p>
                      </button>

                      {queuedFiles.length > 0 ? (
                        <div className="space-y-2">
                          {queuedFiles.map((file, idx) => (
                            <div
                              key={`${file.name}-${idx}`}
                              className="flex items-center justify-between gap-3 rounded-[14px] bg-white/60 px-3.5 py-2.5 text-xs dark:bg-white/[0.06]"
                            >
                              <div className="flex min-w-0 items-center gap-2.5">
                                <FileText className="h-4 w-4 shrink-0 text-sky-700 dark:text-sky-300" />
                                <span className="truncate font-medium text-foreground">
                                  {file.name}
                                </span>
                                <span className="shrink-0 font-mono text-muted-foreground tabular-nums">
                                  {formatSize(file.size)}
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() =>
                                  setQueuedFiles((prev) => prev.filter((_, i) => i !== idx))
                                }
                                aria-label={`Remove ${file.name}`}
                                className="rounded-lg p-1 text-muted-foreground hover:bg-rose-500/10 hover:text-rose-600 cursor-pointer"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          ))}
                        </div>
                      ) : null}
                    </div>
                  ) : null}

                  {/* Real Online Text Editor */}
                  {showOnlineText ? (
                    <div className="space-y-2">
                      <label
                        htmlFor="assign-online-text"
                        className="block text-xs font-semibold text-muted-foreground"
                      >
                        Online text submission
                      </label>
                      <textarea
                        id="assign-online-text"
                        rows={4}
                        value={onlineText}
                        onChange={(e) => setOnlineText(e.target.value)}
                        placeholder="Write your submission text here…"
                        className="w-full rounded-[16px] border border-slate-900/12 bg-white/70 p-3.5 text-sm text-foreground placeholder:text-slate-400 focus-visible:border-sky-500 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-sky-500/20 dark:border-white/15 dark:bg-white/8"
                      />
                    </div>
                  ) : null}

                  {/* Actions */}
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                    <div className="flex flex-wrap items-center gap-2.5">
                      {showFileUpload || showOnlineText ? (
                        <Button
                          type="button"
                          disabled={submitting || (queuedFiles.length === 0 && !onlineText.trim())}
                          onClick={handleSaveSubmission}
                        >
                          {submitting ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <Upload className="h-4 w-4" />
                          )}
                          {submitting ? 'Uploading…' : 'Save submission'}
                        </Button>
                      ) : null}

                      {details?.canSubmit ? (
                        <Button
                          type="button"
                          variant="secondary"
                          disabled={finalizing}
                          onClick={handleFinalizeSubmission}
                        >
                          {finalizing ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <Send className="h-4 w-4" />
                          )}
                          Submit for grading
                        </Button>
                      ) : null}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
