import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {Check, Copy, Loader2, RefreshCw, ScanSearch} from 'lucide-react';
import {toast} from 'sonner';
import {fetchSystemCapabilities, type LmsCapabilities} from '../services/moodleApi';
import {Button} from './ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from './ui/dialog';

interface CapabilitiesCaptureModalProps {
  open: boolean;
  token: string | null;
  onClose: () => void;
}

const KEY_FUNCTIONS = [
  'core_user_update_users',
  'core_user_update_picture',
  'core_user_get_users_by_field',
  'core_user_get_private_files_info',
  'core_files_get_unused_draft_itemid',
  'mod_assign_save_submission',
  'mod_assign_submit_for_grading',
  'mod_quiz_start_attempt',
  'gradereport_user_get_grades_table',
  'core_calendar_create_calendar_events',
  'core_message_send_instant_messages',
];

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return 'Unknown / server default';
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  return `${Math.round(bytes / 1024)} KB`;
}

export function CapabilitiesCaptureModal({open, token, onClose}: CapabilitiesCaptureModalProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [capabilities, setCapabilities] = useState<LmsCapabilities | null>(null);
  const [capturedAt, setCapturedAt] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const preRef = useRef<HTMLPreElement | null>(null);

  const runCapture = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    setCopied(false);
    try {
      const result = await fetchSystemCapabilities(token);
      setCapabilities(result);
      setCapturedAt(new Date().toISOString());
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to capture LMS capabilities right now.',
      );
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    setCapabilities(null);
    setCapturedAt(null);
    setError(null);
    setCopied(false);
  }, [token]);

  useEffect(() => {
    if (open && token && !capabilities && !loading) {
      void runCapture();
    }
  }, [open, token, capabilities, loading, runCapture]);

  const payloadJson = useMemo(() => {
    if (!capabilities) return '';
    const fnSet = new Set(capabilities.functions);
    const keyChecks: Record<string, boolean> = {};
    for (const fn of KEY_FUNCTIONS) {
      keyChecks[fn] = fnSet.has(fn);
    }

    const safeReport = {
      capturedAt,
      release: capabilities.release,
      version: capabilities.version,
      downloadFiles: capabilities.downloadFiles,
      uploadFiles: capabilities.uploadFiles,
      maxUploadBytes: capabilities.maxUploadBytes,
      functionCount: capabilities.functions.length,
      keyChecks,
      advancedFeatures: capabilities.advancedFeatures,
      functions: capabilities.functions,
    };

    return JSON.stringify(safeReport, null, 2);
  }, [capabilities, capturedAt]);

  async function handleCopy() {
    if (!payloadJson) return;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(payloadJson);
      } else {
        throw new Error('Fallback copy');
      }
      setCopied(true);
      toast.success('Capabilities JSON copied');
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      try {
        const textarea = document.createElement('textarea');
        textarea.value = payloadJson;
        textarea.setAttribute('readonly', '');
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.select();
        const ok = document.execCommand('copy');
        document.body.removeChild(textarea);
        if (ok) {
          setCopied(true);
          toast.success('Capabilities JSON copied');
          window.setTimeout(() => setCopied(false), 2200);
          return;
        }
      } catch {
        // Fall through to selection highlight
      }
      if (preRef.current) {
        const range = document.createRange();
        range.selectNodeContents(preRef.current);
        const sel = window.getSelection();
        sel?.removeAllRanges();
        sel?.addRange(range);
      }
      toast.info('JSON selected — press Ctrl+C / Cmd+C to copy');
    }
  }

  const fnSet = useMemo(() => new Set(capabilities?.functions || []), [capabilities]);
  const canUpdateProfile = fnSet.has('core_user_update_users');
  const canUpdatePicture = fnSet.has('core_user_update_picture');

  return (
    <Dialog open={open} onOpenChange={(next) => (!next ? onClose() : undefined)}>
      <DialogContent className="flex max-h-[86vh] w-[calc(100%-1.5rem)] max-w-[700px] flex-col overflow-hidden p-0">
        <div className="p-6 pb-4 sm:p-7 sm:pb-4">
          <DialogHeader className="pr-8 text-left">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--accent-surface)] text-[var(--accent-foreground)]">
                <ScanSearch className="h-4.5 w-4.5" />
              </div>
              <div>
                <DialogTitle>API Capabilities Capture</DialogTitle>
                <DialogDescription>
                  No tokens, usernames, or personal details are included in this JSON.
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>
        </div>

        <div className="glass-scroll flex-1 space-y-4 overflow-y-auto px-6 pb-6 sm:px-7">
          {loading ? (
            <div className="surface-inset flex items-center justify-center gap-2.5 rounded-[22px] p-12 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              Scanning enabled Moodle functions…
            </div>
          ) : error ? (
            <div className="surface-inset space-y-3 rounded-[22px] p-6 text-center">
              <p className="text-sm text-rose-600 dark:text-rose-300">{error}</p>
              <Button type="button" size="sm" onClick={() => void runCapture()}>
                <RefreshCw className="h-3.5 w-3.5" />
                Retry scan
              </Button>
            </div>
          ) : capabilities ? (
            <>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="surface-inset rounded-[20px] p-3.5">
                  <p className="text-[11px] font-medium text-muted-foreground">Enabled functions</p>
                  <p className="mt-1 text-xl font-bold tracking-tight tabular-nums text-foreground">
                    {capabilities.functions.length}
                  </p>
                </div>
                <div className="surface-inset rounded-[20px] p-3.5">
                  <p className="text-[11px] font-medium text-muted-foreground">Moodle release</p>
                  <p className="mt-1 truncate text-sm font-semibold tabular-nums text-foreground">
                    {capabilities.release}
                  </p>
                </div>
                <div className="surface-inset rounded-[20px] p-3.5">
                  <p className="text-[11px] font-medium text-muted-foreground">File uploads</p>
                  <p className="mt-1 text-sm font-semibold text-foreground">
                    {capabilities.uploadFiles
                      ? `Allowed · ${formatBytes(capabilities.maxUploadBytes)}`
                      : 'Restricted'}
                  </p>
                </div>
                <div className="surface-inset rounded-[20px] p-3.5">
                  <p className="text-[11px] font-medium text-muted-foreground">Profile editing</p>
                  <p className="mt-1 text-xs font-semibold text-foreground">
                    Details: {canUpdateProfile ? 'Listed' : 'No'} · Photo:{' '}
                    {canUpdatePicture ? 'Listed' : 'No'}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-muted-foreground">
                  Copy this JSON and paste it into chat so we can see every enabled API.
                </p>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={loading}
                    onClick={() => void runCapture()}
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
                    Re-scan
                  </Button>
                  <Button type="button" size="sm" onClick={() => void handleCopy()}>
                    {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    {copied ? 'Copied' : 'Copy JSON'}
                  </Button>
                </div>
              </div>

              <pre
                ref={preRef}
                className="glass-scroll surface-inset max-h-[340px] select-all overflow-auto rounded-[22px] p-4 text-xs leading-relaxed text-foreground tabular-nums"
              >
                {payloadJson}
              </pre>
            </>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}
