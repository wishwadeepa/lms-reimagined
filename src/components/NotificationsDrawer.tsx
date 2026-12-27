import {Bell, CheckCheck, FileText, GraduationCap, MessageSquare} from 'lucide-react';
import type {NotificationItem} from '../types/lms';
import {Sheet, SheetContent, SheetDescription, SheetTitle} from './ui/sheet';
import {Button} from './ui/button';
import {Separator} from './ui/separator';

interface NotificationsDrawerProps {
  open: boolean;
  onClose: () => void;
  notifications: NotificationItem[];
  onMarkAllRead: () => void;
  onMarkOneRead: (id: number) => void;
  onOpenNotification?: (item: NotificationItem) => void;
}

export function NotificationsDrawer({
  open,
  onClose,
  notifications,
  onMarkAllRead,
  onMarkOneRead,
  onOpenNotification,
}: NotificationsDrawerProps) {
  const unreadCount = notifications.filter((n) => !n.read).length;

  function iconFor(kind: NotificationItem['kind']) {
    switch (kind) {
      case 'assignment':
        return <FileText className="h-4 w-4 text-amber-600 dark:text-amber-300" />;
      case 'grade':
        return <GraduationCap className="h-4 w-4 text-emerald-600 dark:text-emerald-300" />;
      case 'forum':
        return <MessageSquare className="h-4 w-4 text-sky-600 dark:text-sky-300" />;
      default:
        return <Bell className="h-4 w-4 text-slate-500 dark:text-slate-300" />;
    }
  }

  return (
    <Sheet open={open} onOpenChange={(next) => (!next ? onClose() : undefined)}>
      <SheetContent>
        <div className="flex items-start justify-between pr-10">
          <div>
            <SheetTitle>Notifications</SheetTitle>
            <SheetDescription className="mt-0.5 tabular-nums">
              {unreadCount === 0 ? 'All caught up' : `${unreadCount} unread updates`}
            </SheetDescription>
          </div>
          {unreadCount > 0 ? (
            <Button type="button" variant="secondary" size="sm" onClick={onMarkAllRead}>
              <CheckCheck className="h-3.5 w-3.5" />
              Mark read
            </Button>
          ) : null}
        </div>

        <Separator className="my-4" />

        <div className="glass-scroll flex-1 space-y-2.5 overflow-y-auto pr-1">
          {notifications.length === 0 ? (
            <div className="flex h-48 flex-col items-center justify-center text-center text-sm text-muted-foreground">
              <Bell className="mb-2 h-6 w-6 opacity-45" />
              <p>No notifications yet.</p>
            </div>
          ) : (
            notifications.map((n) => (
              <button
                key={n.id}
                type="button"
                onClick={() => {
                  onMarkOneRead(n.id);
                  if (onOpenNotification) {
                    onOpenNotification(n);
                    onClose();
                  }
                }}
                className={`flex w-full items-start gap-3 rounded-[20px] p-3.5 text-left transition-all cursor-pointer ${
                  n.read
                    ? 'bg-slate-900/[0.025] hover:bg-slate-900/[0.055] dark:bg-white/[0.03] dark:hover:bg-white/[0.07]'
                    : 'bg-white/75 shadow-sm hover:bg-white/90 dark:bg-white/10 dark:hover:bg-white/14'
                }`}
              >
                <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-[12px] bg-slate-900/5 dark:bg-white/10">
                  {iconFor(n.kind)}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium leading-snug text-foreground">{n.title}</p>
                  <p className="mt-1 truncate text-xs text-muted-foreground">
                    {n.context} · {n.timeAgo}
                  </p>
                </div>
                {!n.read ? (
                  <span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-sky-500" aria-label="Unread" />
                ) : null}
              </button>
            ))
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
