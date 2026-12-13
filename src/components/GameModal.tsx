import { useEffect, useState } from 'react';
import { Check, Copy, Download, ShieldCheck, X } from 'lucide-react';
import { getSafeApkHref, YonoGame } from '../data/yonoGames';
import { GameEmblem } from './GameEmblem';

interface GameModalProps {
  game: YonoGame | null;
  mode: 'details' | 'download' | null;
  onClose: () => void;
  onSwitchMode: (mode: 'details' | 'download') => void;
  onTrackDownload?: (gameId: string) => void;
}

export function GameModal({
  game,
  mode,
  onClose,
  onSwitchMode,
  onTrackDownload,
}: GameModalProps) {
  const [copiedSha, setCopiedSha] = useState(false);
  const [activeScreenshot, setActiveScreenshot] = useState<string | null>(null);

  useEffect(() => {
    setActiveScreenshot(null);
  }, [game?.id, mode]);

  useEffect(() => {
    if (!game) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (activeScreenshot) {
          setActiveScreenshot(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [game, activeScreenshot, onClose]);

  if (!game || !mode) return null;

  const apkHref = getSafeApkHref(game.apkUrl);
  const isUploadedApk = Boolean(apkHref && apkHref.startsWith('/uploads/'));
  const downloadFileName =
    isUploadedApk && apkHref ? apkHref.split('/').pop() || `${game.id}.apk` : undefined;
  const screenshots = Array.isArray(game.screenshots) ? game.screenshots.filter(Boolean) : [];

  const handleCopySha = async () => {
    try {
      await navigator.clipboard.writeText(game.sha256);
      setCopiedSha(true);
      window.setTimeout(() => setCopiedSha(false), 2000);
    } catch {
      setCopiedSha(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 p-6 border-b border-slate-200 dark:border-slate-800 shrink-0">
          <div className="flex items-center gap-4 min-w-0">
            <GameEmblem game={game} size="md" />
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 mb-1">
                <span>{game.category}</span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">{game.version}</span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">{game.sizeMb} MB</span>
              </div>
              <h2
                id="modal-title"
                className="font-display text-xl font-bold text-slate-900 dark:text-slate-50 truncate"
              >
                {game.name}
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Mode Switcher */}
        <div className="px-6 pt-4 flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onSwitchMode('details')}
            className={`px-3.5 py-2 text-xs font-semibold rounded-lg transition-all whitespace-nowrap shrink-0 cursor-pointer ${
              mode === 'details'
                ? 'theme-tab-active'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            App Details &amp; Bonus
          </button>
          <button
            type="button"
            onClick={() => onSwitchMode('download')}
            className={`px-3.5 py-2 text-xs font-semibold rounded-lg transition-all whitespace-nowrap shrink-0 cursor-pointer ${
              mode === 'download'
                ? 'theme-tab-active'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            Download APK
          </button>
        </div>

        {/* Body */}
        {mode === 'details' ? (
          <div className="p-6 space-y-6 overflow-y-auto">
            {screenshots.length > 0 && (
              <div className="space-y-2.5">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  App Preview
                </h3>
                {activeScreenshot && (
                  <div className="relative rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-950">
                    <img
                      src={activeScreenshot}
                      alt={`${game.name} preview`}
                      referrerPolicy="no-referrer"
                      className="w-full max-h-64 object-contain"
                    />
                    <button
                      type="button"
                      onClick={() => setActiveScreenshot(null)}
                      aria-label="Close preview"
                      className="absolute top-2 right-2 p-1.5 rounded-lg bg-slate-950/75 text-white hover:bg-slate-900 cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                )}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {screenshots.map((shotUrl, idx) => (
                    <button
                      key={`${shotUrl}-${idx}`}
                      type="button"
                      onClick={() =>
                        setActiveScreenshot(activeScreenshot === shotUrl ? null : shotUrl)
                      }
                      className={`relative h-24 rounded-xl overflow-hidden border transition-all cursor-pointer ${
                        activeScreenshot === shotUrl
                          ? 'border-emerald-500 ring-2 ring-emerald-500/40'
                          : 'border-slate-200 dark:border-slate-800 hover:border-emerald-500/60'
                      }`}
                    >
                      <img
                        src={shotUrl}
                        alt={`${game.name} screenshot ${idx + 1}`}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">Welcome Bonus</p>
                <p className="theme-accent-text mt-1 font-display text-lg font-bold tabular-nums">
                  ₹{game.welcomeBonus}+
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">Min. Withdrawal</p>
                <p className="mt-1 font-display text-lg font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                  ₹{game.minWithdrawal}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">Payout Speed</p>
                <p className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {game.payoutSpeed}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">Rating &amp; Installs</p>
                <p className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                  {game.rating.toFixed(1)} / 5 · {game.downloadsLabel}
                </p>
              </div>
            </div>

            <div className="space-y-2">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Bonus Activation Guide
              </h3>
              <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                {game.bonusGuide}
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Included Tables &amp; Modes
                </h3>
                <p className="text-sm text-slate-600 dark:text-slate-300">
                  {game.supportedGames.join(' · ')}
                </p>
              </div>
              <div className="space-y-1.5">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Supported Payout Methods
                </h3>
                <p className="text-sm text-slate-600 dark:text-slate-300">
                  {game.payoutMethods.join(' · ')}
                </p>
              </div>
            </div>

            <div className="space-y-2">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Security &amp; Package Verification
              </h3>
              <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                {game.securityNote}
              </p>
              <div className="pt-1 flex items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
                <span className="truncate font-mono">{game.packageName}</span>
                <span className="shrink-0 tabular-nums">Updated {game.releaseDate}</span>
              </div>
            </div>

            <div className="pt-2 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2.5 text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
              >
                Close
              </button>
              {apkHref ? (
                <a
                  href={apkHref}
                  download={downloadFileName}
                  target={isUploadedApk ? undefined : '_blank'}
                  rel={isUploadedApk ? undefined : 'noopener noreferrer'}
                  onClick={() => onTrackDownload?.(game.id)}
                  className="theme-3d-btn inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-xl whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  Download APK ({game.sizeMb} MB)
                </a>
              ) : (
                <button
                  type="button"
                  onClick={() => onSwitchMode('download')}
                  className="theme-3d-btn inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-xl whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  Download APK ({game.sizeMb} MB)
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="p-6 space-y-6 overflow-y-auto">
            <div className="space-y-3">
              <div className="flex items-center justify-between text-sm">
                <span className="font-medium text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <ShieldCheck
                    className={`w-4 h-4 ${apkHref ? 'text-emerald-500' : 'text-amber-500'}`}
                  />
                  {apkHref ? 'APK Package Ready to Download' : 'APK File Not Uploaded Yet'}
                </span>
                <span className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  {game.sizeMb} MB
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Package: <span className="font-mono">{game.packageName}</span> · Payouts:{' '}
                {game.payoutMethods.join(', ')}
              </p>
              {!apkHref && (
                <p className="text-xs text-amber-600 dark:text-amber-400">
                  Upload an .apk file or add a download link for this app in the Admin Panel to
                  enable direct download.
                </p>
              )}
            </div>

            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  SHA-256 Checksum
                </span>
                <button
                  type="button"
                  onClick={handleCopySha}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer"
                >
                  {copiedSha ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      Copy Hash
                    </>
                  )}
                </button>
              </div>
              <p className="font-mono text-xs text-slate-500 dark:text-slate-400 break-all">
                {game.sha256}
              </p>
            </div>

            <div className="space-y-2 text-sm text-slate-600 dark:text-slate-300">
              <p className="font-semibold text-slate-900 dark:text-slate-100">
                Quick Install Checklist
              </p>
              <ol className="list-decimal list-inside space-y-1.5 text-sm">
                <li>Confirm Android 8.0+ device with at least 120 MB free storage.</li>
                <li>Allow browser APK installs once prompted by Android Settings.</li>
                <li>Bind your phone number via OTP to unlock {game.bonusText}.</li>
              </ol>
            </div>

            <div className="pt-2 flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => onSwitchMode('details')}
                className="px-4 py-2.5 text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
              >
                Back to Details
              </button>
              {apkHref ? (
                <a
                  href={apkHref}
                  download={downloadFileName}
                  target={isUploadedApk ? undefined : '_blank'}
                  rel={isUploadedApk ? undefined : 'noopener noreferrer'}
                  onClick={() => onTrackDownload?.(game.id)}
                  className="theme-3d-btn inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-xl whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  Download APK
                </a>
              ) : (
                <button
                  type="button"
                  disabled
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-lg bg-slate-200 dark:bg-slate-800 text-slate-400 cursor-not-allowed whitespace-nowrap shrink-0"
                >
                  <Download className="w-4 h-4" />
                  Download APK
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
