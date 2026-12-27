import {useMemo, useState, type FormEvent} from 'react';
import {ChevronLeft, ChevronRight, Download, ExternalLink, Plus, Trash2} from 'lucide-react';
import type {CalendarEvent} from '../../types/lms';
import {Card} from '../ui/card';
import {Button} from '../ui/button';
import {Input} from '../ui/input';
import {Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle} from '../ui/dialog';

interface CalendarViewProps {
  events: CalendarEvent[];
  isLive: boolean;
  onAddEvent: (input: {name: string; description: string; dateIso: string}) => Promise<void>;
  onDeleteEvent: (eventId: number) => Promise<void>;
  onExportIcal?: () => Promise<void>;
  onOpenEvent?: (event: CalendarEvent) => void;
  onOpenSignIn: () => void;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const TYPE_LABEL: Record<CalendarEvent['type'], string> = {
  deadline: 'Deadline',
  lecture: 'Lecture',
  lab: 'Lab',
  exam: 'Exam',
  notice: 'Notice',
};

function getSafeExternalUrl(raw?: string): string | null {
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:' ? parsed.toString() : null;
  } catch {
    return null;
  }
}

export function CalendarView({
  events,
  isLive,
  onAddEvent,
  onDeleteEvent,
  onExportIcal,
  onOpenEvent,
  onOpenSignIn,
}: CalendarViewProps) {
  const initialDate = events[0]?.dateIso
    ? new Date(`${events[0].dateIso}T00:00:00`)
    : new Date();
  const [cursor, setCursor] = useState(
    () => new Date(initialDate.getFullYear(), initialDate.getMonth(), 1),
  );
  const [selectedIso, setSelectedIso] = useState<string>(
    events[0]?.dateIso || new Date().toISOString().slice(0, 10),
  );
  const [createOpen, setCreateOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);

  const monthLabel = cursor.toLocaleString('en-US', {month: 'long', year: 'numeric'});

  const eventsByDate = useMemo(() => {
    const map = new Map<string, CalendarEvent[]>();
    for (const ev of events) {
      const list = map.get(ev.dateIso) || [];
      list.push(ev);
      map.set(ev.dateIso, list);
    }
    return map;
  }, [events]);

  const cells = useMemo(() => {
    const year = cursor.getFullYear();
    const month = cursor.getMonth();
    const firstWeekday = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const result: Array<{iso: string | null; day: number | null}> = [];
    for (let i = 0; i < firstWeekday; i += 1) {
      result.push({iso: null, day: null});
    }
    for (let d = 1; d <= daysInMonth; d += 1) {
      const mm = String(month + 1).padStart(2, '0');
      const dd = String(d).padStart(2, '0');
      result.push({iso: `${year}-${mm}-${dd}`, day: d});
    }
    return result;
  }, [cursor]);

  const selectedEvents = eventsByDate.get(selectedIso) || [];

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    setSaving(true);
    await onAddEvent({
      name: title.trim(),
      description: description.trim() || 'Personal study reminder.',
      dateIso: selectedIso,
    });
    setSaving(false);
    setTitle('');
    setDescription('');
    setCreateOpen(false);
  }

  return (
    <div className="grid gap-6 xl:grid-cols-12">
      <Card className="p-6 xl:col-span-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">{monthLabel}</h1>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Asia/Colombo academic calendar · Click any day to view or add reminders
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {onExportIcal ? (
              <Button type="button" variant="outline" size="sm" onClick={onExportIcal}>
                <Download className="h-3.5 w-3.5" />
                Export iCal
              </Button>
            ) : null}
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setCreateOpen(true)}
            >
              <Plus className="h-3.5 w-3.5" />
              Add event
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="icon"
              aria-label="Previous month"
              onClick={() => setCursor((c) => new Date(c.getFullYear(), c.getMonth() - 1, 1))}
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="icon"
              aria-label="Next month"
              onClick={() => setCursor((c) => new Date(c.getFullYear(), c.getMonth() + 1, 1))}
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </div>

        <div className="mt-6 grid grid-cols-7 gap-2 text-center text-xs font-medium text-muted-foreground">
          {WEEKDAYS.map((day) => (
            <div key={day} className="py-1">
              {day}
            </div>
          ))}
        </div>

        <div className="mt-2 grid grid-cols-7 gap-2">
          {cells.map((cell, idx) => {
            if (!cell.iso || cell.day === null) {
              return <div key={`empty-${idx}`} className="h-14 rounded-[16px] sm:h-16" />;
            }
            const dayEvents = eventsByDate.get(cell.iso) || [];
            const isSelected = cell.iso === selectedIso;
            return (
              <button
                key={cell.iso}
                type="button"
                onClick={() => setSelectedIso(cell.iso!)}
                className={`flex h-14 flex-col items-center justify-center rounded-[18px] text-sm transition-all cursor-pointer sm:h-16 ${
                  isSelected
                    ? 'bg-primary text-primary-foreground shadow-sm'
                    : dayEvents.length > 0
                      ? 'bg-white/35 font-semibold text-foreground hover:bg-white/55 dark:bg-white/10 dark:hover:bg-white/16'
                      : 'text-slate-700 hover:bg-slate-900/5 dark:text-slate-300 dark:hover:bg-white/8'
                }`}
              >
                <span className="tabular-nums">{cell.day}</span>
                {dayEvents.length > 0 ? (
                  <span
                    className={`mt-1 text-[10px] leading-none tabular-nums ${
                      isSelected ? 'text-primary-foreground/85' : 'text-sky-700 dark:text-sky-300'
                    }`}
                  >
                    {dayEvents.length} {dayEvents.length === 1 ? 'item' : 'items'}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      </Card>

      <Card className="p-6 xl:col-span-4">
        <p className="text-xs font-medium text-muted-foreground">Selected day</p>
        <h2 className="mt-1 text-lg font-semibold tracking-tight tabular-nums">
          {new Date(`${selectedIso}T00:00:00`).toLocaleDateString('en-US', {
            weekday: 'long',
            month: 'long',
            day: 'numeric',
            year: 'numeric',
          })}
        </h2>

        <div className="mt-5 space-y-3">
          {selectedEvents.length === 0 ? (
            <div className="rounded-[20px] bg-slate-900/[0.035] p-6 text-center text-sm text-muted-foreground dark:bg-white/[0.04]">
              <p>
                {isLive
                  ? 'No scheduled classes or deadlines on this date.'
                  : 'No public calendar events published for this date.'}
              </p>
              {!isLive ? (
                <Button type="button" size="sm" variant="secondary" className="mt-4" onClick={onOpenSignIn}>
                  Sign in to sync calendar
                </Button>
              ) : null}
            </div>
          ) : (
            selectedEvents.map((ev) => {
              const isPersonal = ev.courseCode === 'Personal';
              const clickable = Boolean(onOpenEvent && !isPersonal);
              const safeUrl = !isPersonal ? getSafeExternalUrl(ev.url) : null;

              return (
                <div
                  key={ev.id}
                  role={clickable ? 'button' : undefined}
                  tabIndex={clickable ? 0 : undefined}
                  onClick={clickable ? () => onOpenEvent?.(ev) : undefined}
                  onKeyDown={
                    clickable
                      ? (e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            onOpenEvent?.(ev);
                          }
                        }
                      : undefined
                  }
                  className={`group rounded-[20px] bg-slate-900/[0.035] p-4 transition-all dark:bg-white/[0.05] ${
                    clickable
                      ? 'cursor-pointer hover:bg-white/55 hover:ring-1 hover:ring-[var(--primary)]/35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:hover:bg-white/[0.10]'
                      : ''
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-medium text-muted-foreground">
                      {TYPE_LABEL[ev.type]} · {ev.courseCode}
                    </p>
                    <div className="flex items-center gap-1">
                      {safeUrl ? (
                        <a
                          href={safeUrl}
                          target="_blank"
                          rel="noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          aria-label={`Open ${ev.title} on Moodle`}
                          className="rounded-lg p-1 text-muted-foreground transition-colors hover:bg-slate-900/10 hover:text-foreground dark:hover:bg-white/10"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      ) : null}
                      {isPersonal ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void onDeleteEvent(ev.id);
                          }}
                          aria-label={`Delete ${ev.title}`}
                          className="rounded-lg p-1 text-muted-foreground transition-colors hover:bg-rose-500/10 hover:text-rose-600 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      ) : clickable ? (
                        <ChevronRight className="h-4 w-4 text-muted-foreground/70 transition-transform group-hover:translate-x-0.5 group-hover:text-foreground" />
                      ) : null}
                    </div>
                  </div>
                  <h3 className="mt-1 text-sm font-semibold text-foreground">{ev.title}</h3>
                  <p className="mt-1 text-xs text-muted-foreground tabular-nums">
                    {ev.timeLabel} · {ev.location}
                  </p>
                  {ev.description ? (
                    <p className="mt-2 line-clamp-3 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                      {ev.description}
                    </p>
                  ) : null}
                  {clickable ? (
                    <p className="mt-2.5 text-xs font-medium text-[var(--accent-foreground)]">
                      Open item
                    </p>
                  ) : null}
                </div>
              );
            })
          )}
        </div>
      </Card>

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-w-[440px]">
          <DialogHeader className="pr-8">
            <DialogTitle>Add personal reminder</DialogTitle>
            <DialogDescription className="tabular-nums">
              Scheduled for {selectedIso} · Syncs to your Moodle calendar when signed in
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreate} className="mt-4 space-y-4">
            <div>
              <label htmlFor="ev-title" className="mb-1.5 block text-xs font-medium text-muted-foreground">
                Title
              </label>
              <Input
                id="ev-title"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Revise Distributed Systems lecture 06"
              />
            </div>
            <div>
              <label htmlFor="ev-desc" className="mb-1.5 block text-xs font-medium text-muted-foreground">
                Notes (optional)
              </label>
              <Input
                id="ev-desc"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Add room, link, or reminder details"
              />
            </div>
            <Button type="submit" disabled={saving} className="w-full">
              {saving ? 'Saving…' : 'Save event'}
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
