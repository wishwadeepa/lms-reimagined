import {useState} from 'react';
import {
  ArrowDown,
  ArrowRight,
  ArrowUpRight,
  Download,
  FileText,
  Loader2,
  LogIn,
  Moon,
  Sun,
} from 'lucide-react';
import {toast} from 'sonner';
import {MEDIA_ASSETS} from '../data/mockData';
import type {Announcement} from '../types/lms';
import {
  buildSafeProxyFileUrl,
  downloadMoodleFile,
} from '../services/moodleApi';
import {Button} from './ui/button';
import {Card} from './ui/card';
import {UserAvatar} from './ui/avatar';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from './ui/dialog';
import {Separator} from './ui/separator';

interface PublicHomeViewProps {
  sitename: string;
  bannerUrl: string | null;
  announcements: Announcement[];
  loading: boolean;
  dark: boolean;
  onToggleDark: () => void;
  onOpenSignIn: () => void;
}

function formatCompactDate(raw: string): string {
  // Turns "Tuesday, 24 November 2026, 11:22 AM" into "24 Nov 2026" when possible, else leaves as-is
  const match = raw.match(/(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})/);
  if (!match) return raw;
  return `${match[1]} ${match[2].slice(0, 3)} ${match[3]}`;
}

export function PublicHomeView({
  sitename,
  announcements,
  loading,
  dark,
  onToggleDark,
  onOpenSignIn,
}: PublicHomeViewProps) {
  const [activeAnnouncement, setActiveAnnouncement] = useState<Announcement | null>(null);
  const [downloadingUrl, setDownloadingUrl] = useState<string | null>(null);

  const featured = announcements[0] ?? null;
  const secondary = announcements.slice(1, 3);
  const overflow = announcements.slice(3);

  async function handleDownload(url: string, name: string) {
    setDownloadingUrl(url);
    const ok = await downloadMoodleFile(url, name, null);
    setDownloadingUrl(null);
    if (!ok) {
      toast.error('Unable to download attachment right now.');
    }
  }

  return (
    <div
      className={`relative min-h-screen transition-colors duration-500 ${
        dark ? 'ambient-canvas-dark text-slate-100' : 'ambient-canvas-light text-slate-900'
      }`}
    >
      {/* Atmospheric refractive backdrop */}
      {!dark ? (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-0 opacity-75"
          style={{
            backgroundImage: `url(${MEDIA_ASSETS.ambientLight})`,
            backgroundSize: 'cover',
            backgroundPosition: 'center',
          }}
        />
      ) : null}

      {/* Soft optical light orbs so glass panels refract real color depth */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed -left-24 top-20 z-0 h-[480px] w-[480px] rounded-full bg-sky-400/24 blur-[120px] dark:bg-sky-500/20"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed -right-28 top-[30%] z-0 h-[520px] w-[520px] rounded-full bg-teal-300/24 blur-[130px] dark:bg-indigo-500/18"
      />

      <div className="relative z-10 mx-auto flex min-h-screen w-full max-w-[1440px] flex-col px-4 pb-16 pt-4 sm:px-6 sm:pt-5 lg:px-8">
        {/* Whisper-thin floating glass header */}
        <header className="glass-surface sticky top-4 z-30 flex items-center justify-between gap-4 rounded-full px-4 py-2.5 sm:px-6">
          <div className="flex items-center gap-7">
            <a href="#top" className="flex items-center gap-2.5 whitespace-nowrap">
              <span className="font-brand text-[23px] font-normal leading-none tracking-normal text-foreground sm:text-[25px]">
                LMS Technology
              </span>
            </a>

            <nav aria-label="Home sections" className="hidden items-center gap-5 sm:flex">
              <a
                href="#top"
                className="text-sm font-medium text-foreground transition-opacity hover:opacity-75 whitespace-nowrap"
              >
                Home
              </a>
              <a
                href="#announcements"
                className="text-sm font-medium text-muted-foreground transition-colors hover:text-foreground whitespace-nowrap"
              >
                Announcements
                {announcements.length > 0 ? (
                  <span className="ml-1.5 font-mono text-[11px] opacity-70 tabular-nums">
                    {announcements.length}
                  </span>
                ) : null}
              </a>
            </nav>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
              onClick={onToggleDark}
              className="rounded-full"
            >
              {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={onOpenSignIn}
              className="rounded-full px-4"
            >
              <LogIn className="h-3.5 w-3.5" />
              Log in
            </Button>
          </div>
        </header>

        <main id="top" className="mt-7 flex-1 space-y-14 sm:mt-9 sm:space-y-16">
          {/* Editorial Glass Hero — crisp live typography over high-res campus glass photography */}
          <section className="animate-glass-enter">
            <div className="relative overflow-hidden rounded-[36px] border border-white/65 shadow-[0_32px_80px_-30px_rgba(15,23,42,0.34)] dark:border-white/14 dark:shadow-[0_34px_84px_-28px_rgba(0,0,0,0.72)]">
              <div className="relative min-h-[470px] sm:min-h-[540px] lg:min-h-[580px]">
                <img
                  src={MEDIA_ASSETS.campusHero}
                  alt="Faculty of Technology, University of Colombo"
                  className="absolute inset-0 h-full w-full object-cover object-center"
                />
                {/* Layered cinematic scrim for crisp white typography while preserving architectural sunlight */}
                <div className="absolute inset-0 bg-gradient-to-r from-slate-950/88 via-slate-950/56 to-slate-950/18" />
                <div className="absolute inset-0 bg-gradient-to-t from-slate-950/82 via-transparent to-slate-950/24" />

                <div className="relative flex h-full min-h-[470px] flex-col justify-between p-7 sm:min-h-[540px] sm:p-11 lg:min-h-[580px] lg:p-14">
                  {/* Subtle top eyebrow */}
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <p className="text-xs font-medium tracking-[0.04em] text-white/80 sm:text-[13px]">
                      Faculty of Technology · University of Colombo
                    </p>
                  </div>

                  {/* Main editorial display block */}
                  <div className="my-10 max-w-2xl">
                    <h1 className="text-balance text-[clamp(2.6rem,5.4vw,4.5rem)] font-bold leading-[1.03] tracking-[-0.03em] text-white">
                      Technology for a changing world.
                    </h1>
                    <p className="mt-5 max-w-xl text-pretty text-[15px] leading-[1.6] text-white/82 sm:text-[17px]">
                      Multidisciplinary education, research and innovation across agriculture, environment, engineering and digital technology.
                    </p>

                    <div className="mt-8 flex flex-wrap items-center gap-3.5">
                      <Button
                        type="button"
                        size="lg"
                        onClick={onOpenSignIn}
                        className="rounded-full bg-white px-6 text-slate-950 shadow-lg hover:bg-white/92 dark:bg-white dark:text-slate-950"
                      >
                        Sign in to LMS
                        <ArrowRight className="h-4 w-4" />
                      </Button>
                      <Button
                        asChild
                        variant="glass"
                        size="lg"
                        className="rounded-full border-white/25 bg-white/12 px-6 text-white backdrop-blur-xl hover:bg-white/22 dark:border-white/20 dark:bg-white/12 dark:hover:bg-white/22"
                      >
                        <a href="#announcements">
                          Site announcements
                          <ArrowDown className="h-4 w-4" />
                        </a>
                      </Button>
                    </div>
                  </div>

                  {/* Floating glass strip highlighting the actual latest live announcement */}
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                    <p className="max-w-md text-xs leading-relaxed text-white/70">
                      {sitename}
                    </p>

                    {featured ? (
                      <button
                        type="button"
                        onClick={() => setActiveAnnouncement(featured)}
                        className="group flex max-w-md items-center gap-3.5 rounded-[22px] border border-white/22 bg-slate-950/38 px-4 py-3 text-left backdrop-blur-2xl transition-all duration-200 hover:border-white/38 hover:bg-slate-950/52 cursor-pointer"
                      >
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[12px] bg-white/14 text-white">
                          <FileText className="h-4 w-4" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-[11px] font-medium text-white/65 tabular-nums">
                            Latest notice · {formatCompactDate(featured.date)}
                          </p>
                          <p className="truncate text-sm font-semibold text-white">
                            {featured.title}
                          </p>
                        </div>
                        <ArrowRight className="h-4 w-4 shrink-0 text-white/75 transition-transform group-hover:translate-x-0.5 group-hover:text-white" />
                      </button>
                    ) : null}
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* Editorial Asymmetric Site Announcements Section */}
          <section id="announcements" className="scroll-mt-28 space-y-7">
            <div className="flex flex-wrap items-end justify-between gap-4 px-1">
              <div>
                <p className="text-xs font-medium tracking-[0.04em] text-muted-foreground">
                  Faculty notices · Live Moodle API
                </p>
                <h2 className="mt-1 text-[clamp(1.7rem,2.6vw,2.2rem)] font-bold tracking-[-0.025em] text-foreground">
                  Site announcements
                </h2>
              </div>
            </div>

            {loading && announcements.length === 0 ? (
              <Card className="flex items-center justify-center gap-2.5 p-16 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" />
                Loading live announcements…
              </Card>
            ) : announcements.length === 0 ? (
              <Card className="p-12 text-center text-sm text-muted-foreground">
                No site announcements are currently published.
              </Card>
            ) : (
              <div className="space-y-5">
                <div className="grid gap-5 lg:grid-cols-12">
                  {/* Featured lead notice */}
                  {featured ? (
                    <article
                      className={`glass-surface glass-interactive flex flex-col justify-between rounded-[30px] p-7 sm:p-8 ${
                        secondary.length > 0 ? 'lg:col-span-7' : 'lg:col-span-12'
                      }`}
                    >
                      <div>
                        <div className="flex items-center justify-between gap-3">
                          <span className="text-xs font-semibold tracking-wide text-sky-700 dark:text-sky-300">
                            Latest announcement
                          </span>
                          <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
                            {formatCompactDate(featured.date)}
                          </span>
                        </div>

                        <h3 className="mt-3 text-balance text-2xl font-bold leading-[1.2] tracking-[-0.02em] text-foreground sm:text-[26px]">
                          <button
                            type="button"
                            onClick={() => setActiveAnnouncement(featured)}
                            className="text-left transition-opacity hover:opacity-80 cursor-pointer"
                          >
                            {featured.title}
                          </button>
                        </h3>

                        <div className="mt-4 flex items-center gap-3">
                          <UserAvatar
                            src={
                              featured.authorAvatarUrl
                                ? buildSafeProxyFileUrl(featured.authorAvatarUrl)
                                : undefined
                            }
                            name={featured.author}
                            size="md"
                          />
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium text-foreground">
                              {featured.author}
                            </p>
                            <p className="truncate text-xs text-muted-foreground tabular-nums">
                              {featured.date}
                            </p>
                          </div>
                        </div>

                        {featured.summary ? (
                          <p className="mt-5 line-clamp-5 whitespace-pre-line text-[15px] leading-[1.68] text-slate-600 dark:text-slate-300">
                            {featured.summary}
                          </p>
                        ) : null}
                      </div>

                      <div className="mt-7 flex flex-wrap items-center justify-between gap-3 border-t border-slate-900/8 pt-5 dark:border-white/10">
                        <div className="flex flex-wrap items-center gap-2.5">
                          {featured.attachments.map((file) => (
                            <Button
                              key={file.url}
                              type="button"
                              variant="secondary"
                              size="sm"
                              disabled={downloadingUrl === file.url}
                              onClick={() => handleDownload(file.url, file.name)}
                              className="rounded-full"
                            >
                              {downloadingUrl === file.url ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <Download className="h-3.5 w-3.5" />
                              )}
                              {file.name}
                            </Button>
                          ))}
                        </div>

                        <button
                          type="button"
                          onClick={() => setActiveAnnouncement(featured)}
                          className="inline-flex items-center gap-1.5 text-sm font-semibold text-foreground transition-colors hover:text-sky-700 dark:hover:text-sky-300 cursor-pointer whitespace-nowrap"
                        >
                          Read full notice
                          <ArrowRight className="h-4 w-4" />
                        </button>
                      </div>
                    </article>
                  ) : null}

                  {/* Stacked secondary notices */}
                  {secondary.length > 0 ? (
                    <div className="flex flex-col gap-5 lg:col-span-5">
                      {secondary.map((ann) => (
                        <article
                          key={ann.id}
                          className="glass-surface glass-interactive flex flex-1 flex-col justify-between rounded-[28px] p-6"
                        >
                          <div>
                            <div className="flex items-center gap-3">
                              <UserAvatar
                                src={
                                  ann.authorAvatarUrl
                                    ? buildSafeProxyFileUrl(ann.authorAvatarUrl)
                                    : undefined
                                }
                                name={ann.author}
                                size="sm"
                              />
                              <div className="min-w-0 flex-1">
                                <p className="truncate text-xs font-medium text-foreground">
                                  {ann.author}
                                </p>
                                <p className="truncate font-mono text-[11px] text-muted-foreground tabular-nums">
                                  {formatCompactDate(ann.date)}
                                </p>
                              </div>
                            </div>

                            <h3 className="mt-3.5 text-[18px] font-semibold leading-snug tracking-tight text-foreground">
                              <button
                                type="button"
                                onClick={() => setActiveAnnouncement(ann)}
                                className="text-left transition-opacity hover:opacity-80 cursor-pointer"
                              >
                                {ann.title}
                              </button>
                            </h3>

                            {ann.summary ? (
                              <p className="mt-2.5 line-clamp-3 whitespace-pre-line text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                                {ann.summary}
                              </p>
                            ) : null}
                          </div>

                          <div className="mt-5 flex flex-wrap items-center justify-between gap-2.5 border-t border-slate-900/6 pt-4 dark:border-white/8">
                            {ann.attachments.length > 0 ? (
                              <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                disabled={downloadingUrl === ann.attachments[0].url}
                                onClick={() =>
                                  handleDownload(ann.attachments[0].url, ann.attachments[0].name)
                                }
                                className="max-w-[220px] truncate rounded-full"
                              >
                                <Download className="h-3.5 w-3.5 shrink-0" />
                                <span className="truncate">{ann.attachments[0].name}</span>
                              </Button>
                            ) : (
                              <span className="text-xs text-muted-foreground">Notice</span>
                            )}

                            <button
                              type="button"
                              onClick={() => setActiveAnnouncement(ann)}
                              className="inline-flex items-center gap-1 text-xs font-semibold text-sky-700 hover:underline dark:text-sky-300 cursor-pointer whitespace-nowrap"
                            >
                              Open
                              <ArrowRight className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </article>
                      ))}
                    </div>
                  ) : null}
                </div>

                {/* Any additional live notices */}
                {overflow.length > 0 ? (
                  <div className="grid gap-5 md:grid-cols-2">
                    {overflow.map((ann) => (
                      <article
                        key={ann.id}
                        className="glass-surface glass-interactive flex flex-col justify-between rounded-[26px] p-6"
                      >
                        <div>
                          <div className="flex items-center gap-3">
                            <UserAvatar
                              src={
                                ann.authorAvatarUrl
                                  ? buildSafeProxyFileUrl(ann.authorAvatarUrl)
                                  : undefined
                              }
                              name={ann.author}
                              size="sm"
                            />
                            <div className="min-w-0">
                              <p className="truncate text-xs font-medium text-foreground">
                                {ann.author}
                              </p>
                              <p className="truncate font-mono text-[11px] text-muted-foreground tabular-nums">
                                {ann.date}
                              </p>
                            </div>
                          </div>
                          <h3 className="mt-3 text-base font-semibold tracking-tight text-foreground">
                            <button
                              type="button"
                              onClick={() => setActiveAnnouncement(ann)}
                              className="text-left hover:opacity-80 cursor-pointer"
                            >
                              {ann.title}
                            </button>
                          </h3>
                          {ann.summary ? (
                            <p className="mt-2 line-clamp-3 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                              {ann.summary}
                            </p>
                          ) : null}
                        </div>
                        <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => setActiveAnnouncement(ann)}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-sky-700 hover:underline dark:text-sky-300 cursor-pointer"
                          >
                            Read notice
                            <ArrowRight className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </article>
                    ))}
                  </div>
                ) : null}
              </div>
            )}
          </section>
        </main>

        <footer className="mt-16 flex flex-wrap items-center justify-between gap-3 border-t border-slate-900/8 px-1 pt-6 text-xs text-muted-foreground dark:border-white/10">
          <span>{sitename}</span>
          <span>Direct Moodle API</span>
        </footer>
      </div>

      {/* Serene frosted-glass reading dialog for full announcements */}
      <Dialog
        open={Boolean(activeAnnouncement)}
        onOpenChange={(open) => (!open ? setActiveAnnouncement(null) : undefined)}
      >
        <DialogContent className="flex max-h-[86vh] w-[calc(100%-1.5rem)] max-w-[680px] flex-col overflow-hidden p-0">
          {activeAnnouncement ? (
            <>
              <div className="p-6 pb-4 sm:p-8 sm:pb-5">
                <DialogHeader className="pr-8 text-left">
                  <div className="flex items-center gap-3">
                    <UserAvatar
                      src={
                        activeAnnouncement.authorAvatarUrl
                          ? buildSafeProxyFileUrl(activeAnnouncement.authorAvatarUrl)
                          : undefined
                      }
                      name={activeAnnouncement.author}
                      size="md"
                    />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-foreground">
                        {activeAnnouncement.author}
                      </p>
                      <DialogDescription className="truncate text-xs tabular-nums">
                        {activeAnnouncement.date}
                      </DialogDescription>
                    </div>
                  </div>
                  <DialogTitle className="pt-4 text-2xl leading-snug tracking-tight">
                    {activeAnnouncement.title}
                  </DialogTitle>
                </DialogHeader>
              </div>

              <Separator />

              <div className="glass-scroll flex-1 overflow-y-auto p-6 sm:p-8">
                <div className="whitespace-pre-line text-[15px] leading-[1.75] text-slate-700 dark:text-slate-200">
                  {activeAnnouncement.summary || 'No additional body text was included with this announcement.'}
                </div>

                {activeAnnouncement.attachments.length > 0 ? (
                  <div className="mt-7 flex flex-wrap items-center gap-3 border-t border-slate-900/8 pt-5 dark:border-white/10">
                    {activeAnnouncement.attachments.map((file) => (
                      <Button
                        key={file.url}
                        type="button"
                        variant="secondary"
                        size="sm"
                        disabled={downloadingUrl === file.url}
                        onClick={() => handleDownload(file.url, file.name)}
                        className="rounded-full"
                      >
                        {downloadingUrl === file.url ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Download className="h-3.5 w-3.5" />
                        )}
                        {file.name}
                      </Button>
                    ))}
                  </div>
                ) : null}
              </div>
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
