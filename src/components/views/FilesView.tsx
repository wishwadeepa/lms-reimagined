import {useMemo, useState} from 'react';
import {Download, File, FileImage, FileSpreadsheet, FileText, FolderOpen, LogIn, Search} from 'lucide-react';
import {toast} from 'sonner';
import type {PrivateFileItem} from '../../types/lms';
import {downloadMoodleFile} from '../../services/moodleApi';
import {Card} from '../ui/card';
import {Button} from '../ui/button';
import {Input} from '../ui/input';

interface FilesViewProps {
  files: PrivateFileItem[];
  token: string | null;
  onOpenSignIn: () => void;
}

function formatSize(bytes: number): string {
  if (!bytes || bytes <= 0) return '—';
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${bytes} B`;
}

function fileIcon(mime: string) {
  if (mime.includes('image')) return <FileImage className="h-4 w-4 text-cyan-600 dark:text-cyan-300" />;
  if (mime.includes('csv') || mime.includes('spreadsheet')) {
    return <FileSpreadsheet className="h-4 w-4 text-emerald-600 dark:text-emerald-300" />;
  }
  if (mime.includes('pdf') || mime.includes('word') || mime.includes('document')) {
    return <FileText className="h-4 w-4 text-sky-600 dark:text-sky-300" />;
  }
  return <File className="h-4 w-4 text-slate-500 dark:text-slate-300" />;
}

export function FilesView({files, token, onOpenSignIn}: FilesViewProps) {
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return files;
    return files.filter(
      (f) => f.filename.toLowerCase().includes(q) || f.filepath.toLowerCase().includes(q),
    );
  }, [files, query]);

  const totalBytes = files.reduce((sum, f) => sum + (f.filesize || 0), 0);

  async function handleDownload(file: PrivateFileItem) {
    if (!file.url) {
      toast.error('Download URL is unavailable for this file.');
      return;
    }
    const ok = await downloadMoodleFile(file.url, file.filename, token);
    if (!ok) {
      toast.error('Could not download file from Moodle private storage.');
    }
  }

  if (!token) {
    return (
      <Card className="flex flex-col items-center justify-center p-12 text-center sm:p-16">
        <div className="flex h-12 w-12 items-center justify-center rounded-[16px] bg-sky-500/12 text-sky-700 dark:bg-sky-400/15 dark:text-sky-300">
          <FolderOpen className="h-5 w-5" />
        </div>
        <h1 className="mt-4 text-xl font-semibold tracking-tight">Private Files</h1>
        <p className="mt-2 max-w-md text-sm text-muted-foreground">
          Your personal Moodle file storage is private. Sign in to browse and download your files.
        </p>
        <Button type="button" className="mt-6" onClick={onOpenSignIn}>
          <LogIn className="h-4 w-4" />
          Sign in to open files
        </Button>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <Card className="p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Private Files</h1>
            <p className="mt-1 text-sm text-muted-foreground tabular-nums">
              {files.length} files · {formatSize(totalBytes)} stored · 64 MB per-file upload limit
            </p>
          </div>
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search filenames…"
              className="h-10 pl-10"
            />
          </div>
        </div>
      </Card>

      {filtered.length === 0 ? (
        <Card className="p-12 text-center text-sm text-muted-foreground">
          No private files found.
        </Card>
      ) : (
        <Card className="divide-y divide-slate-900/6 p-0 dark:divide-white/8">
          {filtered.map((file) => (
            <div
              key={file.id}
              className="flex flex-col gap-3 px-6 py-4 transition-colors first:rounded-t-[26px] last:rounded-b-[26px] hover:bg-white/40 sm:flex-row sm:items-center sm:justify-between dark:hover:bg-white/[0.04]"
            >
              <div className="flex min-w-0 items-center gap-3.5">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-slate-900/5 dark:bg-white/10">
                  {fileIcon(file.mimetype)}
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-foreground">{file.filename}</p>
                  <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
                    {file.filepath} · {formatSize(file.filesize)} · {file.timeModified}
                  </p>
                </div>
              </div>

              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => handleDownload(file)}
              >
                <Download className="h-3.5 w-3.5" />
                Download
              </Button>
            </div>
          ))}
        </Card>
      )}
    </div>
  );
}
