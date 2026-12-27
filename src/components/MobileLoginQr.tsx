import {useEffect, useState} from 'react';
import QRCode from 'qrcode';
import {EyeOff, Loader2, QrCode, ShieldAlert, Smartphone} from 'lucide-react';
import {Button} from './ui/button';

const MOODLE_SITE_URL = 'https://lms.tech.cmb.ac.lk';
const AUTO_HIDE_SECONDS = 60;

interface MobileLoginQrProps {
  token: string | null;
}

type QrMode = 'login' | 'site';

export function MobileLoginQr({token}: MobileLoginQrProps) {
  const [mode, setMode] = useState<QrMode>(token ? 'login' : 'site');
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [secondsLeft, setSecondsLeft] = useState<number>(0);

  // Clear QR immediately if token changes or unmounts
  useEffect(() => {
    setQrDataUrl(null);
    setSecondsLeft(0);
    setError(null);
  }, [token]);

  // Auto-expire sensitive login QR code after 60 seconds
  useEffect(() => {
    if (!qrDataUrl || mode !== 'login' || secondsLeft <= 0) return;
    const timer = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          setQrDataUrl(null);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [qrDataUrl, mode, secondsLeft]);

  async function handleGenerate(targetMode: QrMode) {
    setMode(targetMode);
    setError(null);
    setGenerating(true);
    try {
      let payload = `moodlemobile://${MOODLE_SITE_URL}`;
      if (targetMode === 'login') {
        if (!token) {
          setError('Sign in first to generate a mobile login QR code.');
          return;
        }
        // Standard Moodle Mobile App QR login format (generated locally in memory only)
        const encoded = window.btoa(`${MOODLE_SITE_URL}:::${token}`);
        payload = `moodlemobile://token=${encoded}`;
      }

      const dataUrl = await QRCode.toDataURL(payload, {
        width: 220,
        margin: 2,
        color: {
          dark: '#0f172a',
          light: '#ffffff',
        },
        errorCorrectionLevel: 'M',
      });
      setQrDataUrl(dataUrl);
      setSecondsLeft(targetMode === 'login' ? AUTO_HIDE_SECONDS : 0);
    } catch {
      setError('Could not generate QR code in this browser.');
      setQrDataUrl(null);
    } finally {
      setGenerating(false);
    }
  }

  function handleHide() {
    setQrDataUrl(null);
    setSecondsLeft(0);
    setError(null);
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        {token ? (
          <Button
            type="button"
            size="sm"
            variant={qrDataUrl && mode === 'login' ? 'secondary' : 'default'}
            disabled={generating}
            onClick={() => void handleGenerate('login')}
          >
            {generating && mode === 'login' ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <QrCode className="h-3.5 w-3.5" />
            )}
            Login QR code
          </Button>
        ) : null}

        <Button
          type="button"
          size="sm"
          variant="secondary"
          disabled={generating}
          onClick={() => void handleGenerate('site')}
        >
          {generating && mode === 'site' ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Smartphone className="h-3.5 w-3.5" />
          )}
          Site link QR
        </Button>

        {qrDataUrl ? (
          <Button type="button" size="sm" variant="ghost" onClick={handleHide}>
            <EyeOff className="h-3.5 w-3.5" />
            Hide
          </Button>
        ) : null}
      </div>

      {error ? (
        <p className="text-xs font-medium text-rose-600 dark:text-rose-300">{error}</p>
      ) : null}

      {qrDataUrl ? (
        <div className="flex flex-col items-center gap-3 rounded-[20px] surface-inset p-4 text-center">
          <div className="rounded-[16px] bg-white p-2.5 shadow-sm">
            <img
              src={qrDataUrl}
              alt={mode === 'login' ? 'Moodle mobile login QR code' : 'LMS site link QR code'}
              className="h-44 w-44"
            />
          </div>
          {mode === 'login' ? (
            <div className="space-y-1 text-xs">
              <p className="inline-flex items-center gap-1.5 font-semibold text-amber-700 dark:text-amber-300">
                <ShieldAlert className="h-3.5 w-3.5" />
                Treat this like your password · Auto-hides in {secondsLeft}s
              </p>
              <p className="max-w-xs text-[11px] leading-relaxed text-muted-foreground">
                Generated locally in your browser from your in-memory session token. Scan with the
                Moodle mobile app — never share screenshots of this QR code.
              </p>
            </div>
          ) : (
            <p className="max-w-xs text-[11px] leading-relaxed text-muted-foreground">
              Safe to share. Opens <span className="font-mono">lms.tech.cmb.ac.lk</span> in the
              Moodle mobile app without embedding your login token.
            </p>
          )}
        </div>
      ) : null}
    </div>
  );
}
