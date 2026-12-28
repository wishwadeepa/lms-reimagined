import {useState, type FormEvent} from 'react';
import {
  ArrowRight,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  ShieldCheck,
  User,
} from 'lucide-react';
import type {LmsPublicConfig, LmsUser} from '../types/lms';
import {loginWithCredentials, loginWithToken} from '../services/moodleApi';
import {unlockProfileVault, type VaultStatus} from '../lib/profileVault';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from './ui/dialog';
import {Tabs, TabsList, TabsTrigger} from './ui/tabs';
import {Button} from './ui/button';
import {Input} from './ui/input';
import {Separator} from './ui/separator';

interface LoginModalProps {
  open: boolean;
  onClose: () => void;
  publicConfig: LmsPublicConfig | null;
  onSignedIn: (token: string, user: LmsUser, vaultStatus: VaultStatus) => void;
  onSignOut: () => void;
  currentIsLive: boolean;
}

export function LoginModal({
  open,
  onClose,
  publicConfig,
  onSignedIn,
  onSignOut,
  currentIsLive,
}: LoginModalProps) {
  const [mode, setMode] = useState<'credentials' | 'token'>('credentials');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [tokenInput, setTokenInput] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const secret = mode === 'credentials' ? password : tokenInput.trim();
      const result =
        mode === 'credentials'
          ? await loginWithCredentials(username, secret)
          : await loginWithToken(secret);
      setPassword('');
      setTokenInput('');
      const vaultStatus = await unlockProfileVault(result.user.username, secret);
      onSignedIn(result.token, result.user, vaultStatus);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in right now.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => (!next ? onClose() : undefined)}>
      <DialogContent className="max-w-[464px]">
        <DialogHeader className="pr-8">
          <p className="text-lg font-bold tracking-tight text-slate-900 dark:text-white">
            LMS Technology
          </p>
          <DialogTitle className="pt-2">Sign in to your account</DialogTitle>
          <DialogDescription className="leading-relaxed">
            Authenticate directly with the Faculty of Technology Moodle API to load your courses, assignments, quizzes, messages, and grades.
          </DialogDescription>
        </DialogHeader>

        <Tabs
          value={mode}
          onValueChange={(v) => {
            setMode(v === 'token' ? 'token' : 'credentials');
            setError(null);
          }}
          className="mt-5"
        >
          <TabsList className="w-full">
            <TabsTrigger value="credentials" className="flex-1">
              Student ID & Password
            </TabsTrigger>
            <TabsTrigger value="token" className="flex-1">
              Google SSO / Token
            </TabsTrigger>
          </TabsList>
        </Tabs>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          {mode === 'credentials' ? (
            <>
              <div>
                <label
                  htmlFor="lms-username"
                  className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  LMS Username
                </label>
                <div className="relative">
                  <User className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <Input
                    id="lms-username"
                    type="text"
                    required
                    autoComplete="username"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="Enter your LMS username"
                    className="pl-10"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="lms-password"
                  className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Password
                </label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <Input
                    id="lms-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete="current-password"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your Moodle password"
                    className="pl-10 pr-11"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-slate-400 transition-colors hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
            </>
          ) : (
            <div className="space-y-3.5">
              <div className="rounded-[20px] bg-sky-500/8 p-4 text-xs leading-relaxed text-slate-700 dark:bg-sky-400/10 dark:text-slate-200">
                <p className="font-semibold text-slate-900 dark:text-white">
                  Direct Moodle Web Service token
                </p>
                <p className="mt-1">
                  If your account uses Google Workspace SSO instead of a direct password, paste your <span className="font-medium">Moodle mobile web service</span> security token below to connect directly to the server API.
                </p>
              </div>

              <div>
                <label
                  htmlFor="lms-token"
                  className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Web Service Token
                </label>
                <div className="relative">
                  <KeyRound className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <Input
                    id="lms-token"
                    type="password"
                    required
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    value={tokenInput}
                    onChange={(e) => setTokenInput(e.target.value)}
                    placeholder="Paste your Moodle security token"
                    className="pl-10 font-mono text-xs placeholder:font-sans"
                  />
                </div>
              </div>
            </div>
          )}

          {error ? (
            <div className="rounded-[16px] border border-rose-500/25 bg-rose-500/10 px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:text-rose-200">
              {error}
            </div>
          ) : null}

          <Button type="submit" disabled={submitting} size="lg" className="w-full">
            {submitting ? 'Connecting to LMS…' : 'Sign In'}
            {!submitting ? <ArrowRight className="h-4 w-4" /> : null}
          </Button>
        </form>

        <Separator className="my-5" />

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
            Token kept in memory only
          </span>
          <button
            type="button"
            onClick={() => {
              if (currentIsLive) {
                onSignOut();
              }
              onClose();
            }}
            className="font-semibold text-sky-700 hover:underline dark:text-sky-300 cursor-pointer whitespace-nowrap"
          >
            {currentIsLive ? 'Sign out to public portal' : 'Continue as guest'}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
