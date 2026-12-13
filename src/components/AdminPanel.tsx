import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, User } from 'firebase/auth';
import {
  ArrowLeft,
  Check,
  Copy,
  Database,
  Download,
  Eye,
  EyeOff,
  HelpCircle,
  KeyRound,
  LayoutGrid,
  LogOut,
  Moon,
  Palette,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Shield,
  Sun,
  Trash2,
  Upload,
  UserPlus,
  X,
} from 'lucide-react';
import {
  FaqItem,
  GameCategory,
  getSafeApkHref,
  HERO_IMAGE_PATH,
  YonoGame,
} from '../data/yonoGames';
import {
  DEFAULT_THEME_ID,
  normalizeThemeId,
  SITE_THEMES,
  ThemeId,
} from '../data/themes';
import { auth, googleProvider } from '../firebase';
import {
  addAdminUser,
  AdminUserRecord,
  checkIsUserAdmin,
  deleteFaqItem,
  deleteYonoGame,
  fetchAdminUsers,
  fetchAllFaqsForAdmin,
  fetchAllGamesForAdmin,
  fetchSiteSettings,
  removeAdminUser,
  saveFaqItem,
  saveSiteSettings,
  saveYonoGame,
  seedStarterFaqsToFirestore,
  seedStarterGamesToFirestore,
  toggleGamePublished,
} from '../services/directoryService';
import { GameEmblem } from './GameEmblem';
import { GameModal } from './GameModal';

type AdminTab = 'games' | 'faqs' | 'admins';
type AuthStatusMode = 'loading' | 'unclaimed' | 'claimed' | 'env';

interface AdminPanelProps {
  isDark: boolean;
  onToggleTheme: () => void;
  onBackToPublic: () => void;
  onCatalogMutated: () => void;
}

const CATEGORIES: GameCategory[] = [
  'Yono Rummy',
  'Yono Slots',
  'Teen Patti',
  'New Launches',
];

function createEmptyGame(): YonoGame {
  const today = new Date().toISOString().slice(0, 10);
  return {
    id: '',
    name: '',
    category: 'Yono Rummy',
    isNewLaunch: false,
    isPublished: true,
    version: 'v1.0.0',
    sizeMb: 45.0,
    welcomeBonus: 100,
    bonusText: 'Up to ₹100 Welcome Bonus',
    minWithdrawal: 100,
    rating: 4.8,
    downloadsLabel: '100K+ Installs',
    releaseDate: today,
    payoutSpeed: '5–15 mins via UPI',
    payoutMethods: ['UPI', 'IMPS'],
    supportedGames: ['Points Rummy', 'Dragon vs Tiger', 'Crash'],
    sha256: 'a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90',
    packageName: 'com.yono.app.release',
    apkUrl: '',
    logoUrl: '',
    screenshots: [],
    emblemVariant: 'geometric-emerald',
    accentCode: 'YG',
    securityNote: 'Verified official APK package with SSL-encrypted UPI payouts.',
    bonusGuide: 'Bind mobile number via OTP after install to claim welcome credits.',
  };
}

function createEmptyFaq(nextOrder: number): FaqItem {
  return {
    id: '',
    question: '',
    answer: '',
    order: nextOrder,
    isPublished: true,
  };
}

export function AdminPanel({
  isDark,
  onToggleTheme,
  onBackToPublic,
  onCatalogMutated,
}: AdminPanelProps) {
  // Firebase Google Auth state
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [isFirebaseAdmin, setIsFirebaseAdmin] = useState(false);
  const [checkingAdmin, setCheckingAdmin] = useState(false);

  // Server-side Username/Password Bearer session state (held strictly in memory)
  const [authStatusMode, setAuthStatusMode] = useState<AuthStatusMode>('loading');
  const [passcodeToken, setPasscodeToken] = useState<string | null>(null);
  const [passcodeUsername, setPasscodeUsername] = useState<string | null>(null);
  const [usernameInput, setUsernameInput] = useState('admin');
  const [passwordInput, setPasswordInput] = useState('');
  const [confirmPasswordInput, setConfirmPasswordInput] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submittingAuth, setSubmittingAuth] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<AdminTab>('games');
  const [games, setGames] = useState<YonoGame[]>([]);
  const [faqs, setFaqs] = useState<FaqItem[]>([]);
  const [admins, setAdmins] = useState<AdminUserRecord[]>([]);
  const [loadingData, setLoadingData] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'All' | GameCategory>('All');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [copiedUid, setCopiedUid] = useState(false);

  // Game form modal state
  const [editingGame, setEditingGame] = useState<YonoGame | null>(null);
  const [isCreatingGame, setIsCreatingGame] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [uploadingScreenshot, setUploadingScreenshot] = useState(false);
  const [uploadingApk, setUploadingApk] = useState(false);
  const [uploadedApkName, setUploadedApkName] = useState<string | null>(null);
  const [payoutMethodsText, setPayoutMethodsText] = useState('UPI, IMPS');
  const [supportedGamesText, setSupportedGamesText] = useState(
    'Points Rummy, Dragon vs Tiger, Crash'
  );
  const [savingGame, setSavingGame] = useState(false);

  // Hero banner (5 slots), Site Logo, Telegram & 3D Color Theme settings state
  const [heroImageUrls, setHeroImageUrls] = useState<string[]>(['', '', '', '', '']);
  const [siteLogoUrl, setSiteLogoUrl] = useState<string>('');
  const [uploadingSiteLogo, setUploadingSiteLogo] = useState(false);
  const [telegramUrl, setTelegramUrl] = useState<string>('https://t.me/apandiwayono');
  const [savingTelegram, setSavingTelegram] = useState(false);
  const [themeId, setThemeId] = useState<ThemeId>(DEFAULT_THEME_ID);
  const [savingTheme, setSavingTheme] = useState(false);
  const [uploadingHeroSlot, setUploadingHeroSlot] = useState<number | null>(null);

  // Download & View activity metrics and Admin preview modal state
  const [metrics, setMetrics] = useState<{
    totalViews: number;
    totalDownloads: number;
    byGame: Record<string, { views: number; downloads: number; lastActivityAt?: string }>;
  }>({ totalViews: 0, totalDownloads: 0, byGame: {} });
  const [loadingMetrics, setLoadingMetrics] = useState(false);
  const [previewGame, setPreviewGame] = useState<YonoGame | null>(null);
  const [previewMode, setPreviewMode] = useState<'details' | 'download' | null>(null);

  // FAQ form modal state
  const [editingFaq, setEditingFaq] = useState<FaqItem | null>(null);
  const [isCreatingFaq, setIsCreatingFaq] = useState(false);
  const [savingFaq, setSavingFaq] = useState(false);

  // Admin add form state
  const [newAdminUid, setNewAdminUid] = useState('');
  const [newAdminEmail, setNewAdminEmail] = useState('');
  const [addingAdmin, setAddingAdmin] = useState(false);

  const isPasscodeSession = Boolean(passcodeToken);
  const isAuthenticatedAdmin = isPasscodeSession || isFirebaseAdmin;

  const fetchAuthStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/auth/status');
      if (!res.ok) {
        setAuthStatusMode('claimed');
        return;
      }
      const data = (await res.json()) as {
        mode?: 'env' | 'claimed' | 'unclaimed';
        usernameHint?: string;
      };
      setAuthStatusMode(data.mode ?? 'unclaimed');
      if (data.usernameHint) {
        setUsernameInput(data.usernameHint);
      }
    } catch {
      setAuthStatusMode('unclaimed');
    }
  }, []);

  useEffect(() => {
    void fetchAuthStatus();
  }, [fetchAuthStatus]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      if (!nextUser) {
        setUser(null);
        setIsFirebaseAdmin(false);
        setAuthReady(true);
        return;
      }
      setCheckingAdmin(true);
      try {
        const adminOk = await checkIsUserAdmin(
          nextUser.uid,
          nextUser.email,
          nextUser.emailVerified
        );
        if (!adminOk) {
          await signOut(auth);
          setUser(null);
          setIsFirebaseAdmin(false);
          setAuthError('Only ssmobile89898@gmail.com is authorized for Google Sign-In.');
          return;
        }
        setUser(nextUser);
        setIsFirebaseAdmin(true);
      } catch (err) {
        setIsFirebaseAdmin(false);
        setAuthError(err instanceof Error ? err.message : 'Unable to verify admin access.');
      } finally {
        setCheckingAdmin(false);
        setAuthReady(true);
      }
    });
    return unsub;
  }, []);

  const fetchAdminMetrics = useCallback(async () => {
    setLoadingMetrics(true);
    try {
      let token = passcodeToken;
      if (!token && auth.currentUser) {
        token = await auth.currentUser.getIdToken();
      }
      if (!token) return;
      const res = await fetch('/api/admin/metrics', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) return;
      const data = (await res.json()) as {
        totalViews?: number;
        totalDownloads?: number;
        byGame?: Record<string, { views: number; downloads: number; lastActivityAt?: string }>;
      };
      setMetrics({
        totalViews: Number(data.totalViews) || 0,
        totalDownloads: Number(data.totalDownloads) || 0,
        byGame: data.byGame && typeof data.byGame === 'object' ? data.byGame : {},
      });
    } catch {
      // Non-blocking metrics refresh
    } finally {
      setLoadingMetrics(false);
    }
  }, [passcodeToken]);

  const loadAdminWorkspaceData = useCallback(async () => {
    setLoadingData(true);
    setErrorMessage(null);
    try {
      if (passcodeToken) {
        const res = await fetch('/api/admin/directory', {
          headers: { Authorization: `Bearer ${passcodeToken}` },
        });
        if (res.status === 401) {
          setPasscodeToken(null);
          setPasscodeUsername(null);
          setAuthError('Your admin session expired. Please sign in again.');
          return;
        }
        if (!res.ok) {
          throw new Error('Failed to load server directory.');
        }
        const data = (await res.json()) as {
          heroImageUrl?: string;
          heroImageUrls?: string[];
          siteLogoUrl?: string;
          telegramUrl?: string;
          themeId?: ThemeId;
          games: YonoGame[];
          faqs: FaqItem[];
        };
        const nextSlots = ['', '', '', '', ''];
        if (Array.isArray(data.heroImageUrls)) {
          for (let i = 0; i < 5; i++) nextSlots[i] = data.heroImageUrls[i] ?? '';
        } else if (data.heroImageUrl) {
          nextSlots[0] = data.heroImageUrl;
        }
        setHeroImageUrls(nextSlots);
        setSiteLogoUrl(data.siteLogoUrl ?? '');
        setTelegramUrl(data.telegramUrl || 'https://t.me/apandiwayono');
        setThemeId(normalizeThemeId(data.themeId));
        setGames(data.games);
        setFaqs(data.faqs);
        setAdmins([]);
      } else if (isFirebaseAdmin) {
        const [fetchedGames, fetchedFaqs, fetchedAdmins, fetchedSettings] = await Promise.all([
          fetchAllGamesForAdmin(),
          fetchAllFaqsForAdmin(),
          fetchAdminUsers(),
          fetchSiteSettings().catch(() => ({
            heroImageUrl: '',
            heroImageUrls: ['', '', '', '', ''],
            siteLogoUrl: '',
            telegramUrl: '',
            themeId: DEFAULT_THEME_ID,
          })),
        ]);
        setHeroImageUrls(fetchedSettings.heroImageUrls);
        setSiteLogoUrl(fetchedSettings.siteLogoUrl);
        setTelegramUrl(fetchedSettings.telegramUrl || 'https://t.me/apandiwayono');
        setThemeId(normalizeThemeId(fetchedSettings.themeId));
        setGames(fetchedGames);
        setFaqs(fetchedFaqs);
        setAdmins(fetchedAdmins);
      }
      void fetchAdminMetrics();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to load admin records.');
    } finally {
      setLoadingData(false);
    }
  }, [passcodeToken, isFirebaseAdmin, fetchAdminMetrics]);

  useEffect(() => {
    if (authReady && isAuthenticatedAdmin) {
      void loadAdminWorkspaceData();
    }
  }, [authReady, isAuthenticatedAdmin, loadAdminWorkspaceData]);

  const showToast = (msg: string) => {
    setStatusMessage(msg);
    window.setTimeout(() => setStatusMessage(null), 3500);
  };

  const handlePasscodeClaim = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (passwordInput !== confirmPasswordInput) {
      setAuthError('Passwords do not match.');
      return;
    }
    setSubmittingAuth(true);
    try {
      const res = await fetch('/api/admin/auth/claim', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: usernameInput.trim(),
          password: passwordInput,
        }),
      });
      const data = (await res.json()) as {
        token?: string;
        username?: string;
        error?: string;
      };
      if (!res.ok || !data.token) {
        setAuthError(data.error || 'Could not claim admin password.');
        await fetchAuthStatus();
        return;
      }
      setPasscodeToken(data.token);
      setPasscodeUsername(data.username || usernameInput.trim());
      setPasswordInput('');
      setConfirmPasswordInput('');
      setAuthStatusMode('claimed');
    } catch {
      setAuthError('Network error while setting admin credentials.');
    } finally {
      setSubmittingAuth(false);
    }
  };

  const handlePasscodeLogin = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setSubmittingAuth(true);
    try {
      const res = await fetch('/api/admin/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: usernameInput.trim(),
          password: passwordInput,
        }),
      });
      const data = (await res.json()) as {
        token?: string;
        username?: string;
        error?: string;
      };
      if (!res.ok || !data.token) {
        setAuthError(data.error || 'Invalid username or password.');
        return;
      }
      setPasscodeToken(data.token);
      setPasscodeUsername(data.username || usernameInput.trim());
      setPasswordInput('');
    } catch {
      setAuthError('Network error while signing in.');
    } finally {
      setSubmittingAuth(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setAuthError(null);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      if (
        !cred.user.emailVerified ||
        cred.user.email?.toLowerCase() !== 'ssmobile89898@gmail.com'
      ) {
        await signOut(auth);
        setAuthError('Only ssmobile89898@gmail.com is authorized for Google Sign-In.');
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Google sign-in was cancelled or failed.');
    }
  };

  const handleSignOut = async () => {
    if (passcodeToken) {
      try {
        await fetch('/api/admin/auth/logout', {
          method: 'POST',
          headers: { Authorization: `Bearer ${passcodeToken}` },
        });
      } catch {
        // Ignore network errors during logout
      }
      setPasscodeToken(null);
      setPasscodeUsername(null);
    }
    if (user) {
      await signOut(auth);
    }
    setGames([]);
    setFaqs([]);
    setAdmins([]);
    setActiveTab('games');
  };

  const handleCopyUid = async () => {
    if (!user?.uid) return;
    try {
      await navigator.clipboard.writeText(user.uid);
      setCopiedUid(true);
      window.setTimeout(() => setCopiedUid(false), 2000);
    } catch {
      setCopiedUid(false);
    }
  };

  const filteredGames = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return games.filter((g) => {
      if (categoryFilter !== 'All' && g.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        g.name.toLowerCase().includes(q) ||
        g.packageName.toLowerCase().includes(q) ||
        g.id.toLowerCase().includes(q)
      );
    });
  }, [games, searchQuery, categoryFilter]);

  const kpis = useMemo(() => {
    const publishedCount = games.filter((g) => g.isPublished).length;
    const avgBonus =
      games.length > 0
        ? Math.round(games.reduce((sum, g) => sum + g.welcomeBonus, 0) / games.length)
        : 0;
    const publishedFaqs = faqs.filter((f) => f.isPublished).length;
    return {
      totalGames: games.length,
      publishedCount,
      avgBonus,
      publishedFaqs,
    };
  }, [games, faqs]);

  const openNewGameModal = () => {
    const blank = createEmptyGame();
    setEditingGame(blank);
    setPayoutMethodsText(blank.payoutMethods.join(', '));
    setSupportedGamesText(blank.supportedGames.join(', '));
    setUploadedApkName(null);
    setIsCreatingGame(true);
    setErrorMessage(null);
  };

  const openEditGameModal = (game: YonoGame) => {
    setEditingGame({
      ...game,
      screenshots: Array.isArray(game.screenshots) ? [...game.screenshots] : [],
    });
    setPayoutMethodsText(game.payoutMethods.join(', '));
    setSupportedGamesText(game.supportedGames.join(', '));
    setUploadedApkName(null);
    setIsCreatingGame(false);
    setErrorMessage(null);
  };

  const getUploadBearerToken = async (): Promise<string> => {
    if (passcodeToken) return passcodeToken;
    if (auth.currentUser) {
      return await auth.currentUser.getIdToken();
    }
    throw new Error('Authentication required for file upload.');
  };

  const handleLogoFileChange = async (file: File | undefined) => {
    if (!file || !editingGame) return;
    if (file.size > 2 * 1024 * 1024) {
      setErrorMessage('Logo image must be under 2 MB.');
      return;
    }
    setUploadingLogo(true);
    setErrorMessage(null);
    try {
      const token = await getUploadBearerToken();
      const res = await fetch('/api/admin/upload/logo', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': file.type || 'application/octet-stream',
        },
        body: file,
      });
      const data = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !data.url) {
        throw new Error(data.error || 'Failed to upload logo image.');
      }
      setEditingGame((prev) => (prev ? { ...prev, logoUrl: data.url! } : prev));
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Logo upload failed.');
    } finally {
      setUploadingLogo(false);
    }
  };

  const handleScreenshotFileChange = async (file: File | undefined) => {
    if (!file || !editingGame) return;
    const currentShots = editingGame.screenshots ?? [];
    if (currentShots.length >= 4) {
      setErrorMessage('You can upload up to 4 preview screenshots per app.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setErrorMessage('Screenshot must be 5 MB or smaller.');
      return;
    }
    setUploadingScreenshot(true);
    setErrorMessage(null);
    try {
      const token = await getUploadBearerToken();
      const res = await fetch('/api/admin/upload/screenshot', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': file.type || 'application/octet-stream',
        },
        body: file,
      });
      const data = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !data.url) {
        throw new Error(data.error || 'Failed to upload screenshot.');
      }
      setEditingGame((prev) =>
        prev
          ? {
              ...prev,
              screenshots: [...(prev.screenshots ?? []), data.url!].slice(0, 4),
            }
          : prev
      );
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Screenshot upload failed.');
    } finally {
      setUploadingScreenshot(false);
    }
  };

  const handleRemoveScreenshot = (index: number) => {
    setEditingGame((prev) =>
      prev
        ? {
            ...prev,
            screenshots: (prev.screenshots ?? []).filter((_, idx) => idx !== index),
          }
        : prev
    );
  };

  const handleApkFileChange = async (file: File | undefined) => {
    if (!file || !editingGame) return;
    if (!file.name.toLowerCase().endsWith('.apk')) {
      setErrorMessage('Please select a valid .apk file.');
      return;
    }
    if (file.size > 150 * 1024 * 1024) {
      setErrorMessage('APK file must be 150 MB or smaller.');
      return;
    }
    setUploadingApk(true);
    setErrorMessage(null);
    try {
      const token = await getUploadBearerToken();
      const res = await fetch('/api/admin/upload/apk', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/vnd.android.package-archive',
          'X-Filename': file.name,
        },
        body: file,
      });
      const data = (await res.json()) as {
        url?: string;
        sizeMb?: number;
        sha256?: string;
        fileName?: string;
        error?: string;
      };
      if (!res.ok || !data.url) {
        throw new Error(data.error || 'Failed to upload .apk file.');
      }
      setUploadedApkName(file.name);
      setEditingGame((prev) =>
        prev
          ? {
              ...prev,
              apkUrl: data.url!,
              sizeMb: data.sizeMb ?? prev.sizeMb,
              sha256: data.sha256 ?? prev.sha256,
            }
          : prev
      );
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'APK upload failed.');
    } finally {
      setUploadingApk(false);
    }
  };

  const persistSiteSettings = async (
    nextHeroUrls: string[],
    nextTelegramUrl: string,
    nextSiteLogoUrl = siteLogoUrl,
    nextThemeId: ThemeId = themeId
  ) => {
    if (passcodeToken) {
      const res = await fetch('/api/admin/settings', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${passcodeToken}`,
        },
        body: JSON.stringify({
          heroImageUrls: nextHeroUrls,
          siteLogoUrl: nextSiteLogoUrl,
          telegramUrl: nextTelegramUrl,
          themeId: nextThemeId,
        }),
      });
      const data = (await res.json()) as {
        heroImageUrls?: string[];
        siteLogoUrl?: string;
        telegramUrl?: string;
        themeId?: ThemeId;
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || 'Failed to save site settings.');
      setHeroImageUrls(
        Array.isArray(data.heroImageUrls) && data.heroImageUrls.length === 5
          ? data.heroImageUrls
          : nextHeroUrls
      );
      setSiteLogoUrl(data.siteLogoUrl ?? nextSiteLogoUrl);
      setTelegramUrl(data.telegramUrl ?? '');
      setThemeId(normalizeThemeId(data.themeId ?? nextThemeId));
    } else {
      await saveSiteSettings(nextHeroUrls, nextTelegramUrl, nextSiteLogoUrl, nextThemeId);
      setHeroImageUrls(nextHeroUrls);
      setSiteLogoUrl(nextSiteLogoUrl);
      setTelegramUrl(nextTelegramUrl);
      setThemeId(nextThemeId);
    }
    onCatalogMutated();
  };

  const handleSelectTheme = async (nextThemeId: ThemeId, themeName: string) => {
    setSavingTheme(true);
    setErrorMessage(null);
    try {
      await persistSiteSettings(heroImageUrls, telegramUrl, siteLogoUrl, nextThemeId);
      showToast(`Applied ${themeName} 3D theme`);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to update theme.');
    } finally {
      setSavingTheme(false);
    }
  };

  const handleSiteLogoFileChange = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      setErrorMessage('Site logo must be 2 MB or smaller.');
      return;
    }
    setUploadingSiteLogo(true);
    setErrorMessage(null);
    try {
      const token = await getUploadBearerToken();
      const res = await fetch('/api/admin/upload/logo', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': file.type || 'application/octet-stream',
        },
        body: file,
      });
      const data = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !data.url) {
        throw new Error(data.error || 'Failed to upload site logo.');
      }
      await persistSiteSettings(heroImageUrls, telegramUrl, data.url);
      showToast('Updated site header logo');
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Site logo upload failed.');
    } finally {
      setUploadingSiteLogo(false);
    }
  };

  const handleRemoveSiteLogo = async () => {
    setUploadingSiteLogo(true);
    setErrorMessage(null);
    try {
      await persistSiteSettings(heroImageUrls, telegramUrl, '');
      showToast('Restored default site header logo');
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to remove site logo.');
    } finally {
      setUploadingSiteLogo(false);
    }
  };

  const handleHeroFileChange = async (slotIndex: number, file: File | undefined) => {
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setErrorMessage('Banner image must be 5 MB or smaller.');
      return;
    }
    setUploadingHeroSlot(slotIndex);
    setErrorMessage(null);
    try {
      const token = await getUploadBearerToken();
      const res = await fetch('/api/admin/upload/hero', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': file.type || 'application/octet-stream',
        },
        body: file,
      });
      const data = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !data.url) {
        throw new Error(data.error || 'Failed to upload banner image.');
      }
      const nextSlots = [...heroImageUrls];
      nextSlots[slotIndex] = data.url;
      await persistSiteSettings(nextSlots, telegramUrl, siteLogoUrl);
      showToast(`Updated Banner Image ${slotIndex + 1}`);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Banner image upload failed.');
    } finally {
      setUploadingHeroSlot(null);
    }
  };

  const handleRemoveHeroSlot = async (slotIndex: number) => {
    setUploadingHeroSlot(slotIndex);
    setErrorMessage(null);
    try {
      const nextSlots = [...heroImageUrls];
      nextSlots[slotIndex] = '';
      await persistSiteSettings(nextSlots, telegramUrl, siteLogoUrl);
      showToast(`Removed Banner Image ${slotIndex + 1}`);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to remove banner image.');
    } finally {
      setUploadingHeroSlot(null);
    }
  };

  const handleSaveTelegramUrl = async (e: FormEvent) => {
    e.preventDefault();
    setSavingTelegram(true);
    setErrorMessage(null);
    try {
      const cleaned = telegramUrl.trim().startsWith('@')
        ? `https://t.me/${telegramUrl.trim().slice(1)}`
        : telegramUrl.trim();
      await persistSiteSettings(heroImageUrls, cleaned, siteLogoUrl);
      showToast('Saved Telegram link');
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to save Telegram link.');
    } finally {
      setSavingTelegram(false);
    }
  };

  const handleSaveGame = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingGame) return;

    const cleanName = editingGame.name.trim();
    const generatedId = isCreatingGame
      ? (editingGame.id.trim() ||
          cleanName
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/(^-|-$)/g, '') ||
          `yono-app-${Date.now()}`)
      : editingGame.id;

    if (!cleanName || cleanName.length < 2 || !generatedId || generatedId.length < 2) {
      setErrorMessage('Please enter an app name (at least 2 characters).');
      return;
    }

    const derivedAccent =
      cleanName
        .replace(/[^a-zA-Z0-9]/g, '')
        .slice(0, 2)
        .toUpperCase() || 'YG';

    const parsedPayoutMethods = payoutMethodsText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 5);

    const parsedSupportedGames = supportedGamesText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 12);

    const rawPackage = editingGame.packageName.trim();
    const resolvedPackage =
      isCreatingGame && (!rawPackage || rawPackage === 'com.yono.app.release')
        ? `com.yono.${generatedId.replace(/-/g, '')}`
        : rawPackage || `com.yono.${generatedId.replace(/-/g, '')}`;

    const payload: YonoGame = {
      ...editingGame,
      id: generatedId,
      name: cleanName,
      isNewLaunch: editingGame.category === 'New Launches' || editingGame.isNewLaunch,
      bonusText: `Up to ₹${editingGame.welcomeBonus} Welcome Bonus`,
      version: editingGame.version.trim() || 'v1.0.0',
      downloadsLabel: editingGame.downloadsLabel.trim() || '100K+ Installs',
      payoutSpeed: editingGame.payoutSpeed.trim() || '5–15 mins via UPI',
      payoutMethods: parsedPayoutMethods.length > 0 ? parsedPayoutMethods : ['UPI'],
      supportedGames: parsedSupportedGames.length > 0 ? parsedSupportedGames : ['Rummy'],
      packageName: resolvedPackage,
      screenshots: (editingGame.screenshots ?? []).filter(Boolean).slice(0, 4),
      securityNote:
        editingGame.securityNote.trim().length >= 4
          ? editingGame.securityNote.trim()
          : 'Verified official APK package with SSL-encrypted UPI payouts.',
      bonusGuide:
        editingGame.bonusGuide.trim().length >= 4
          ? editingGame.bonusGuide.trim()
          : 'Bind mobile number via OTP after install to claim welcome credits.',
      accentCode: isCreatingGame ? derivedAccent : editingGame.accentCode,
    };

    setSavingGame(true);
    setErrorMessage(null);
    try {
      if (passcodeToken) {
        const url = isCreatingGame
          ? '/api/admin/games'
          : `/api/admin/games/${encodeURIComponent(payload.id)}`;
        const res = await fetch(url, {
          method: isCreatingGame ? 'POST' : 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${passcodeToken}`,
          },
          body: JSON.stringify(payload),
        });
        const data = (await res.json()) as { error?: string };
        if (!res.ok) throw new Error(data.error || 'Unable to save Yono app.');
      } else {
        await saveYonoGame(payload, isCreatingGame);
      }
      await loadAdminWorkspaceData();
      onCatalogMutated();
      setEditingGame(null);
      showToast(isCreatingGame ? `Added ${payload.name}` : `Updated ${payload.name}`);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to save Yono app.');
    } finally {
      setSavingGame(false);
    }
  };

  const handleTogglePublished = async (game: YonoGame) => {
    setErrorMessage(null);
    try {
      if (passcodeToken) {
        const res = await fetch(`/api/admin/games/${encodeURIComponent(game.id)}/publish`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${passcodeToken}`,
          },
          body: JSON.stringify({ isPublished: !game.isPublished }),
        });
        if (!res.ok) throw new Error('Failed to update status.');
      } else {
        await toggleGamePublished(game.id, !game.isPublished);
      }
      await loadAdminWorkspaceData();
      onCatalogMutated();
      showToast(
        !game.isPublished ? `${game.name} published` : `${game.name} moved to draft`
      );
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to update status.');
    }
  };

  const handleDeleteGame = async (game: YonoGame) => {
    setErrorMessage(null);
    try {
      if (passcodeToken) {
        const res = await fetch(`/api/admin/games/${encodeURIComponent(game.id)}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${passcodeToken}` },
        });
        if (!res.ok) throw new Error('Failed to delete app.');
      } else {
        await deleteYonoGame(game.id);
      }
      setConfirmDeleteId(null);
      await loadAdminWorkspaceData();
      onCatalogMutated();
      showToast(`Deleted ${game.name}`);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to delete app.');
    }
  };

  const handleSeedStarterGames = async () => {
    if (passcodeToken) return;
    setLoadingData(true);
    setErrorMessage(null);
    try {
      const count = await seedStarterGamesToFirestore();
      await loadAdminWorkspaceData();
      onCatalogMutated();
      showToast(`Imported ${count} starter Yono apps into Firestore`);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to seed starter catalog.');
      setLoadingData(false);
    }
  };

  const openNewFaqModal = () => {
    const nextOrder = faqs.length > 0 ? Math.max(...faqs.map((f) => f.order)) + 1 : 1;
    setEditingFaq(createEmptyFaq(nextOrder));
    setIsCreatingFaq(true);
    setErrorMessage(null);
  };

  const handleSaveFaq = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingFaq) return;

    const generatedId = isCreatingFaq
      ? (editingFaq.id.trim() || `faq-${Date.now()}`)
      : editingFaq.id;

    const payload = { ...editingFaq, id: generatedId };
    setSavingFaq(true);
    setErrorMessage(null);
    try {
      if (passcodeToken) {
        const url = isCreatingFaq
          ? '/api/admin/faqs'
          : `/api/admin/faqs/${encodeURIComponent(payload.id)}`;
        const res = await fetch(url, {
          method: isCreatingFaq ? 'POST' : 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${passcodeToken}`,
          },
          body: JSON.stringify(payload),
        });
        const data = (await res.json()) as { error?: string };
        if (!res.ok) throw new Error(data.error || 'Unable to save FAQ entry.');
      } else {
        await saveFaqItem(payload, isCreatingFaq);
      }
      await loadAdminWorkspaceData();
      onCatalogMutated();
      setEditingFaq(null);
      showToast(isCreatingFaq ? 'Added FAQ entry' : 'Updated FAQ entry');
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to save FAQ entry.');
    } finally {
      setSavingFaq(false);
    }
  };

  const handleDeleteFaq = async (faqId: string) => {
    setErrorMessage(null);
    try {
      if (passcodeToken) {
        const res = await fetch(`/api/admin/faqs/${encodeURIComponent(faqId)}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${passcodeToken}` },
        });
        if (!res.ok) throw new Error('Unable to delete FAQ.');
      } else {
        await deleteFaqItem(faqId);
      }
      setConfirmDeleteId(null);
      await loadAdminWorkspaceData();
      onCatalogMutated();
      showToast('Deleted FAQ entry');
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to delete FAQ.');
    }
  };

  const handleSeedStarterFaqs = async () => {
    if (passcodeToken) return;
    setLoadingData(true);
    setErrorMessage(null);
    try {
      const count = await seedStarterFaqsToFirestore();
      await loadAdminWorkspaceData();
      onCatalogMutated();
      showToast(`Imported ${count} starter FAQ entries`);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to seed FAQs.');
      setLoadingData(false);
    }
  };

  const handleAddAdmin = async (e: FormEvent) => {
    e.preventDefault();
    if (!newAdminUid.trim() || !newAdminEmail.trim()) return;
    setAddingAdmin(true);
    setErrorMessage(null);
    try {
      await addAdminUser(newAdminUid, newAdminEmail);
      setNewAdminUid('');
      setNewAdminEmail('');
      await loadAdminWorkspaceData();
      showToast('Admin access granted');
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to add admin.');
    } finally {
      setAddingAdmin(false);
    }
  };

  const handleRemoveAdmin = async (targetUid: string) => {
    setErrorMessage(null);
    try {
      await removeAdminUser(targetUid);
      setConfirmDeleteId(null);
      await loadAdminWorkspaceData();
      showToast('Removed admin access');
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to remove admin.');
    }
  };

  // Auth loading state
  if (!authReady || checkingAdmin || authStatusMode === 'loading') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC] dark:bg-[#0B1120] p-6">
        <div className="max-w-sm w-full rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-8 text-center space-y-3">
          <div className="w-8 h-8 mx-auto rounded-full border-2 border-emerald-500 border-t-transparent animate-spin" />
          <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
            Verifying Admin Console session...
          </p>
        </div>
      </div>
    );
  }

  // Sign-In / First-Run Setup Gate
  if (!isAuthenticatedAdmin) {
    // If Firebase user is signed in with Google but lacks Firestore admin permissions and hasn't used passcode login
    const showGoogleUnauthorizedNotice = Boolean(user && !isFirebaseAdmin);

    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC] dark:bg-[#0B1120] p-6">
        <div className="max-w-md w-full rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-8 space-y-6">
          <div className="space-y-2">
            <p className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
              APNA DIWA Yono Directory
            </p>
            <h1 className="font-display text-2xl font-bold text-slate-950 dark:text-white">
              YONO DIWA
            </h1>
            <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              {authStatusMode === 'unclaimed'
                ? 'Choose your admin username and password for first-time setup to unlock the management console.'
                : 'Enter your admin username and password or sign in with an authorized Google account.'}
            </p>
          </div>

          {authError && (
            <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/20 text-xs text-red-600 dark:text-red-400">
              {authError}
            </div>
          )}

          {showGoogleUnauthorizedNotice && user && (
            <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/25 space-y-2">
              <p className="text-xs font-semibold text-amber-700 dark:text-amber-300">
                Google account ({user.email}) is not in the Firestore admin allowlist.
              </p>
              <div className="flex items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-300">
                <span className="font-mono truncate">{user.uid}</span>
                <button
                  type="button"
                  onClick={handleCopyUid}
                  className="inline-flex items-center gap-1 font-medium text-emerald-600 dark:text-emerald-400 hover:underline shrink-0 cursor-pointer"
                >
                  {copiedUid ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedUid ? 'Copied' : 'Copy UID'}
                </button>
              </div>
              <button
                type="button"
                onClick={handleSignOut}
                className="text-xs font-semibold text-slate-700 dark:text-slate-200 underline cursor-pointer"
              >
                Sign out Google account
              </button>
            </div>
          )}

          {/* Username & Password Form (First-run Claim OR Login) */}
          {authStatusMode === 'unclaimed' ? (
            <form onSubmit={handlePasscodeClaim} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Admin Username
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={64}
                  autoComplete="username"
                  value={usernameInput}
                  onChange={(e) => setUsernameInput(e.target.value)}
                  placeholder="admin"
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/50"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Choose Admin Password
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={4}
                    maxLength={128}
                    autoComplete="new-password"
                    value={passwordInput}
                    onChange={(e) => setPasswordInput(e.target.value)}
                    placeholder="Enter password"
                    className="w-full pl-3.5 pr-10 py-2.5 text-sm rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/50"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Confirm Password
                </label>
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={4}
                  maxLength={128}
                  autoComplete="new-password"
                  value={confirmPasswordInput}
                  onChange={(e) => setConfirmPasswordInput(e.target.value)}
                  placeholder="Re-enter password"
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/50"
                />
              </div>
              <button
                type="submit"
                disabled={submittingAuth}
                className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white transition-colors cursor-pointer disabled:opacity-60"
              >
                <KeyRound className="w-4 h-4" />
                {submittingAuth ? 'Saving Credentials...' : 'Set Password & Sign In'}
              </button>
            </form>
          ) : (
            <form onSubmit={handlePasscodeLogin} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Username
                </label>
                <input
                  type="text"
                  required
                  autoComplete="username"
                  value={usernameInput}
                  onChange={(e) => setUsernameInput(e.target.value)}
                  placeholder="admin"
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/50"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Password
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete="current-password"
                    value={passwordInput}
                    onChange={(e) => setPasswordInput(e.target.value)}
                    placeholder="Enter admin password"
                    className="w-full pl-3.5 pr-10 py-2.5 text-sm rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/50"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
              <button
                type="submit"
                disabled={submittingAuth}
                className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white transition-colors cursor-pointer disabled:opacity-60"
              >
                <KeyRound className="w-4 h-4" />
                {submittingAuth ? 'Signing In...' : 'Sign In'}
              </button>
            </form>
          )}

          <div className="relative flex items-center py-1">
            <div className="flex-grow border-t border-slate-200 dark:border-slate-800" />
            <span className="mx-3 text-xs text-slate-400">or</span>
            <div className="flex-grow border-t border-slate-200 dark:border-slate-800" />
          </div>

          <div className="space-y-3">
            <button
              type="button"
              onClick={handleGoogleSignIn}
              className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-lg border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <Shield className="w-4 h-4 text-emerald-500" />
              Sign in with Google
            </button>

            <button
              type="button"
              onClick={onBackToPublic}
              className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium rounded-lg text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              Back to Public Directory
            </button>
          </div>
        </div>
      </div>
    );
  }

  const breadcrumbLabel = {
    games: 'Games Catalog',
    faqs: 'FAQ Manager',
    admins: 'Admin Access',
  }[activeTab];

  const signedInIdentity = isPasscodeSession
    ? `User: ${passcodeUsername ?? 'admin'}`
    : user?.email ?? 'Admin';

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-[#F8FAFC] dark:bg-[#0B1120] text-[#1E293B] dark:text-slate-100">
      {/* Sidebar */}
      <aside className="lg:w-64 shrink-0 border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/90 flex flex-col justify-between">
        <div className="p-5 space-y-6">
          <div className="flex items-center justify-between gap-3">
            <span className="font-display text-base font-extrabold tracking-tight text-slate-950 dark:text-white whitespace-nowrap">
              APNA DIWA Admin
            </span>
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              {isDark ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>

          <nav className="flex lg:flex-col gap-1.5 overflow-x-auto" aria-label="Admin sections">
            <button
              type="button"
              onClick={() => setActiveTab('games')}
              className={`inline-flex items-center gap-2.5 px-3.5 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'games'
                  ? 'bg-emerald-600 text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <LayoutGrid className="w-4 h-4" />
              Games Catalog
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('faqs')}
              className={`inline-flex items-center gap-2.5 px-3.5 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'faqs'
                  ? 'bg-emerald-600 text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <HelpCircle className="w-4 h-4" />
              FAQ Manager
            </button>
            {isFirebaseAdmin && (
              <button
                type="button"
                onClick={() => setActiveTab('admins')}
                className={`inline-flex items-center gap-2.5 px-3.5 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === 'admins'
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <Shield className="w-4 h-4" />
                Admin Access
              </button>
            )}
          </nav>
        </div>

        <div className="p-5 border-t border-slate-200 dark:border-slate-800 space-y-3">
          <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
            Signed in as{' '}
            <span className="font-medium text-slate-800 dark:text-slate-200">
              {signedInIdentity}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onBackToPublic}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Directory
            </button>
            <button
              type="button"
              onClick={handleSignOut}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign Out
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Header */}
        <header className="h-16 px-6 border-b border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-slate-900/60 flex items-center justify-between gap-4">
          <div className="text-sm text-slate-500 dark:text-slate-400 truncate">
            <span>Admin Console</span>
            <span className="mx-2">/</span>
            <span className="font-semibold text-slate-900 dark:text-white">{breadcrumbLabel}</span>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {activeTab === 'games' && (
              <button
                type="button"
                onClick={openNewGameModal}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Add Yono App
              </button>
            )}
            {activeTab === 'faqs' && (
              <button
                type="button"
                onClick={openNewFaqModal}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Add FAQ Entry
              </button>
            )}
          </div>
        </header>

        <main className="p-6 space-y-6 max-w-7xl w-full mx-auto">
          {statusMessage && (
            <div className="px-4 py-3 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-sm font-medium text-emerald-700 dark:text-emerald-300 flex items-center justify-between">
              <span>{statusMessage}</span>
              <button type="button" onClick={() => setStatusMessage(null)} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
          )}
          {errorMessage && (
            <div className="px-4 py-3 rounded-xl bg-red-500/10 border border-red-500/25 text-sm font-medium text-red-600 dark:text-red-400 flex items-center justify-between gap-4">
              <span className="break-all">{errorMessage}</span>
              <button type="button" onClick={() => setErrorMessage(null)} className="shrink-0 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* 4-Column KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
              <p className="text-xs text-slate-500 dark:text-slate-400">Listed Apps</p>
              <p className="mt-1 font-display text-2xl font-bold text-slate-950 dark:text-white tabular-nums">
                {kpis.totalGames}
              </p>
            </div>
            <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
              <p className="text-xs text-slate-500 dark:text-slate-400">Published Live</p>
              <p className="mt-1 font-display text-2xl font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                {kpis.publishedCount}
              </p>
            </div>
            <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
              <p className="text-xs text-slate-500 dark:text-slate-400">Avg. Welcome Bonus</p>
              <p className="mt-1 font-display text-2xl font-bold text-slate-950 dark:text-white tabular-nums">
                ₹{kpis.avgBonus}
              </p>
            </div>
            <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
              <p className="text-xs text-slate-500 dark:text-slate-400">Published FAQs</p>
              <p className="mt-1 font-display text-2xl font-bold text-slate-950 dark:text-white tabular-nums">
                {kpis.publishedFaqs}
              </p>
            </div>
          </div>

          {/* TAB 1: GAMES CATALOG */}
          {activeTab === 'games' && (
            <div className="space-y-4">
              {/* Home Hero Banner (5 Images) & Telegram Settings */}
              <div className="space-y-4">
                <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-3">
                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <p className="text-sm font-semibold text-slate-900 dark:text-white">
                        Home Banner Images (5 Slots)
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Upload up to 5 images to display as a sliding showcase on the home page.
                      </p>
                    </div>
                    <span className="text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                      {heroImageUrls.filter(Boolean).length} / 5 Uploaded
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                    {heroImageUrls.map((slotUrl, idx) => (
                      <div
                        key={idx}
                        className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-2 space-y-2"
                      >
                        <div className="relative h-20 rounded-md overflow-hidden bg-slate-900 border border-slate-200 dark:border-slate-800">
                          <img
                            src={slotUrl || HERO_IMAGE_PATH}
                            alt={`Banner ${idx + 1}`}
                            referrerPolicy="no-referrer"
                            className={`w-full h-full object-cover ${
                              slotUrl ? '' : 'opacity-35 grayscale'
                            }`}
                          />
                          <span className="absolute top-1 left-1 px-1.5 py-0.5 text-[10px] font-bold rounded bg-slate-950/75 text-white">
                            #{idx + 1}
                          </span>
                          {slotUrl && (
                            <button
                              type="button"
                              disabled={uploadingHeroSlot !== null}
                              onClick={() => handleRemoveHeroSlot(idx)}
                              aria-label={`Remove banner ${idx + 1}`}
                              className="absolute top-1 right-1 p-1 rounded bg-slate-950/75 hover:bg-red-600 text-white transition-colors cursor-pointer"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                        <label className="w-full inline-flex items-center justify-center gap-1.5 px-2 py-1.5 text-xs font-semibold rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer">
                          <Upload className="w-3 h-3 text-emerald-500" />
                          <span>
                            {uploadingHeroSlot === idx
                              ? 'Uploading...'
                              : slotUrl
                                ? 'Replace'
                                : `Image ${idx + 1}`}
                          </span>
                          <input
                            type="file"
                            accept="image/png,image/jpeg,image/webp"
                            disabled={uploadingHeroSlot !== null}
                            onChange={(e) => {
                              void handleHeroFileChange(idx, e.target.files?.[0]);
                              e.target.value = '';
                            }}
                            className="sr-only"
                          />
                        </label>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                  <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 flex items-center justify-between gap-4">
                    <div className="flex items-center gap-3 min-w-0">
                      {siteLogoUrl ? (
                        <img
                          src={siteLogoUrl}
                          alt="Site Header Logo"
                          referrerPolicy="no-referrer"
                          className="w-10 h-10 rounded-lg object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                        />
                      ) : (
                        <span
                          aria-hidden="true"
                          className="w-10 h-10 rounded-lg bg-gradient-to-br from-emerald-500 to-teal-700 flex items-center justify-center shrink-0"
                        >
                          <svg viewBox="0 0 24 24" className="w-5 h-5 text-white" fill="none">
                            <path
                              d="M12 3L4 9.5L12 21L20 9.5L12 3Z"
                              stroke="currentColor"
                              strokeWidth="2"
                              strokeLinejoin="round"
                            />
                            <path d="M8.5 9.5L12 15L15.5 9.5L12 6.5L8.5 9.5Z" fill="#FBBF24" />
                          </svg>
                        </span>
                      )}
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-slate-900 dark:text-white">
                          Site Header Logo
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {siteLogoUrl ? 'Custom logo active' : 'Default brand emblem active'}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer">
                        <Upload className="w-3.5 h-3.5 text-emerald-500" />
                        <span>
                          {uploadingSiteLogo
                            ? 'Uploading...'
                            : siteLogoUrl
                              ? 'Replace'
                              : 'Upload Logo'}
                        </span>
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          disabled={uploadingSiteLogo}
                          onChange={(e) => {
                            void handleSiteLogoFileChange(e.target.files?.[0]);
                            e.target.value = '';
                          }}
                          className="sr-only"
                        />
                      </label>
                      {siteLogoUrl && (
                        <button
                          type="button"
                          disabled={uploadingSiteLogo}
                          onClick={handleRemoveSiteLogo}
                          className="px-2.5 py-1.5 text-xs font-semibold rounded-lg text-red-600 dark:text-red-400 hover:bg-red-500/10 transition-colors cursor-pointer"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  </div>

                  <form
                    onSubmit={handleSaveTelegramUrl}
                    className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 flex flex-wrap items-center gap-3"
                  >
                    <img
                      src="/assets/aistudio/GGGGGGG_48f4461c.JPG"
                      alt="Telegram"
                      className="w-9 h-9 rounded-full object-cover shrink-0"
                    />
                    <div className="flex-1 min-w-[140px]">
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Telegram Channel Link
                      </label>
                      <input
                        type="text"
                        maxLength={500}
                        value={telegramUrl}
                        onChange={(e) => setTelegramUrl(e.target.value)}
                        placeholder="https://t.me/apandiwayono"
                        className="w-full px-3 py-1.5 text-xs rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500/50"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={savingTelegram}
                      className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-sky-600 hover:bg-sky-500 text-white transition-colors shrink-0 cursor-pointer disabled:opacity-60"
                    >
                      {savingTelegram ? 'Saving...' : 'Save Link'}
                    </button>
                  </form>

                  {/* Live Downloads & Views Tracker */}
                  <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 flex items-center justify-between gap-4">
                    <div className="flex items-center gap-5 min-w-0">
                      <div className="min-w-0">
                        <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 flex items-center gap-1">
                          <Download className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                          <span>Total Downloads</span>
                        </p>
                        <p className="mt-0.5 font-display text-xl font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                          {metrics.totalDownloads.toLocaleString()}
                        </p>
                      </div>
                      <div className="h-8 w-px bg-slate-200 dark:bg-slate-800 shrink-0" />
                      <div className="min-w-0">
                        <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 flex items-center gap-1">
                          <Eye className="w-3.5 h-3.5 text-sky-500 shrink-0" />
                          <span>Total Views</span>
                        </p>
                        <p className="mt-0.5 font-display text-xl font-bold text-slate-900 dark:text-white tabular-nums">
                          {metrics.totalViews.toLocaleString()}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => void fetchAdminMetrics()}
                      disabled={loadingMetrics}
                      title="Refresh download & view counts"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0 cursor-pointer disabled:opacity-60"
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 ${loadingMetrics ? 'animate-spin' : ''}`}
                      />
                      <span>Refresh</span>
                    </button>
                  </div>
                </div>

                {/* 7-Color 3D Theme Editor */}
                <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Palette className="w-4 h-4 text-emerald-500" />
                      <div>
                        <p className="text-sm font-semibold text-slate-900 dark:text-white">
                          3D Design Theme (7 Colors)
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          Choose one of 7 3D color palettes for buttons, cards, and brand highlights.
                        </p>
                      </div>
                    </div>
                    {savingTheme && (
                      <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
                        Applying theme...
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
                    {SITE_THEMES.map((theme) => {
                      const isActive = themeId === theme.id;
                      return (
                        <button
                          key={theme.id}
                          type="button"
                          disabled={savingTheme}
                          onClick={() => void handleSelectTheme(theme.id, theme.name)}
                          className={`group relative rounded-xl p-2.5 text-left border transition-all cursor-pointer disabled:opacity-60 ${
                            isActive
                              ? `border-slate-900 dark:border-white ring-2 ${theme.ringClass} bg-slate-50 dark:bg-slate-800/80 shadow-md`
                              : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/70 hover:border-slate-400 dark:hover:border-slate-600'
                          }`}
                        >
                          <div
                            className={`h-7 w-full rounded-lg bg-gradient-to-br ${theme.swatchClass} shadow-[0_3px_0_0_rgba(15,23,42,0.35)] mb-2 flex items-center justify-end px-1.5`}
                          >
                            {isActive && <Check className="w-3.5 h-3.5 text-white drop-shadow" />}
                          </div>
                          <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                            {theme.name}
                          </p>
                          <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                            {theme.subtitle}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-3">
                  <div className="relative w-64">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Filter by app or package..."
                      className="w-full pl-9 pr-3 py-2 text-sm rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500/50"
                    />
                  </div>
                  <select
                    value={categoryFilter}
                    onChange={(e) => setCategoryFilter(e.target.value as 'All' | GameCategory)}
                    className="px-3 py-2 text-sm rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 cursor-pointer"
                  >
                    <option value="All">All Categories</option>
                    {CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                {!isPasscodeSession && games.length === 0 && !loadingData && (
                  <button
                    type="button"
                    onClick={handleSeedStarterGames}
                    className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg border border-emerald-600/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/10 transition-colors cursor-pointer"
                  >
                    <Database className="w-4 h-4" />
                    Import Starter Catalog (10 Apps)
                  </button>
                )}
              </div>

              {loadingData ? (
                <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 divide-y divide-slate-200 dark:divide-slate-800">
                  {[1, 2, 3, 4].map((row) => (
                    <div key={row} className="h-14 px-4 flex items-center gap-4 animate-pulse">
                      <div className="w-8 h-8 rounded-lg bg-slate-200 dark:bg-slate-800" />
                      <div className="h-4 w-40 rounded bg-slate-200 dark:bg-slate-800" />
                      <div className="ml-auto h-4 w-24 rounded bg-slate-200 dark:bg-slate-800" />
                    </div>
                  ))}
                </div>
              ) : filteredGames.length === 0 ? (
                <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-10 text-center space-y-4">
                  <p className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                    {games.length === 0
                      ? 'Your catalog is empty'
                      : 'No matching Yono apps found'}
                  </p>
                  <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                    {games.length === 0
                      ? 'Add a new Yono app entry or import the starter catalog to begin managing live listings.'
                      : 'Clear your search filter or add a new app listing.'}
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-3">
                    {!isPasscodeSession && games.length === 0 && (
                      <button
                        type="button"
                        onClick={handleSeedStarterGames}
                        className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                      >
                        <Database className="w-4 h-4" />
                        Import Starter Catalog (10 Apps)
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={openNewGameModal}
                      className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white transition-colors cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      Add Yono App
                    </button>
                  </div>
                </div>
              ) : (
                <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-500 dark:text-slate-400">
                        <th className="py-3 px-4">Application</th>
                        <th className="py-3 px-4">Category</th>
                        <th className="py-3 px-4">Build</th>
                        <th className="py-3 px-4 text-right">Bonus</th>
                        <th className="py-3 px-4 text-right">Min Withdraw</th>
                        <th className="py-3 px-4 text-right">Downloads / Views</th>
                        <th className="py-3 px-4">Status</th>
                        <th className="py-3 px-4 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-sm">
                      {filteredGames.map((game) => {
                        const gameStat = metrics.byGame[game.id] ?? { views: 0, downloads: 0 };
                        const apkHref = getSafeApkHref(game.apkUrl);
                        const isUploadedApk = Boolean(apkHref && apkHref.startsWith('/uploads/'));
                        return (
                          <tr
                            key={game.id}
                            className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                          >
                            <td className="py-3 px-4">
                              <div className="flex items-center gap-3">
                                <GameEmblem game={game} size="sm" />
                                <div className="min-w-0">
                                  <p className="font-semibold text-slate-900 dark:text-white truncate">
                                    {game.name}
                                  </p>
                                  <p className="font-mono text-xs text-slate-500 dark:text-slate-400 truncate max-w-[200px]">
                                    {game.packageName}
                                  </p>
                                </div>
                              </div>
                            </td>
                            <td className="py-3 px-4 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                              {game.category}
                            </td>
                            <td className="py-3 px-4 text-slate-600 dark:text-slate-300 tabular-nums whitespace-nowrap">
                              {game.version} · {game.sizeMb} MB
                            </td>
                            <td className="py-3 px-4 text-right font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums whitespace-nowrap">
                              ₹{game.welcomeBonus}
                            </td>
                            <td className="py-3 px-4 text-right text-slate-800 dark:text-slate-200 tabular-nums whitespace-nowrap">
                              ₹{game.minWithdrawal}
                            </td>
                            <td className="py-3 px-4 text-right whitespace-nowrap tabular-nums">
                              <span className="inline-flex items-center gap-2 text-xs">
                                <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                                  {gameStat.downloads} DL
                                </span>
                                <span className="text-slate-400">·</span>
                                <span className="font-semibold text-sky-600 dark:text-sky-400">
                                  {gameStat.views} Views
                                </span>
                              </span>
                            </td>
                            <td className="py-3 px-4 whitespace-nowrap">
                              <span
                                className={`text-xs font-semibold ${
                                  game.isPublished
                                    ? 'text-emerald-600 dark:text-emerald-400'
                                    : 'text-amber-600 dark:text-amber-400'
                                }`}
                              >
                                {game.isPublished ? 'Published' : 'Draft'}
                              </span>
                            </td>
                            <td className="py-3 px-4 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setPreviewGame(game);
                                    setPreviewMode('details');
                                  }}
                                  title="Preview View Details"
                                  className="px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                                >
                                  View
                                </button>
                                {apkHref && (
                                  <a
                                    href={apkHref}
                                    download={
                                      isUploadedApk
                                        ? apkHref.split('/').pop() || `${game.id}.apk`
                                        : undefined
                                    }
                                    target={isUploadedApk ? undefined : '_blank'}
                                    rel={isUploadedApk ? undefined : 'noopener noreferrer'}
                                    title="Download APK"
                                    className="p-2 rounded-lg text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10 transition-colors cursor-pointer"
                                  >
                                    <Download className="w-4 h-4" />
                                  </a>
                                )}
                                <button
                                  type="button"
                                  onClick={() => handleTogglePublished(game)}
                                  title={game.isPublished ? 'Move to Draft' : 'Publish'}
                                  className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                                >
                                  {game.isPublished ? (
                                    <EyeOff className="w-4 h-4" />
                                  ) : (
                                    <Eye className="w-4 h-4" />
                                  )}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openEditGameModal(game)}
                                  title="Edit app"
                                  className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                                >
                                  <Pencil className="w-4 h-4" />
                                </button>
                                {confirmDeleteId === game.id ? (
                                  <div className="inline-flex items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteGame(game)}
                                      className="px-2.5 py-1 text-xs font-semibold rounded bg-red-600 text-white hover:bg-red-500 cursor-pointer"
                                    >
                                      Confirm
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteId(null)}
                                      className="px-2 py-1 text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                                    >
                                      Cancel
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(game.id)}
                                    title="Delete app"
                                    className="p-2 rounded-lg text-slate-500 hover:text-red-600 dark:text-slate-400 dark:hover:text-red-400 hover:bg-red-500/10 transition-colors cursor-pointer"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* TAB 2: FAQ MANAGER */}
          {activeTab === 'faqs' && (
            <div className="space-y-4">
              {faqs.length === 0 && !loadingData ? (
                <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-10 text-center space-y-4">
                  <p className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                    No FAQ entries stored yet
                  </p>
                  <p className="text-sm text-slate-500 dark:text-slate-400">
                    Create a new question &amp; answer for the directory FAQ section.
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-3">
                    {!isPasscodeSession && (
                      <button
                        type="button"
                        onClick={handleSeedStarterFaqs}
                        className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                      >
                        <Database className="w-4 h-4" />
                        Import Default FAQs (5)
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={openNewFaqModal}
                      className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white transition-colors cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      Add FAQ Entry
                    </button>
                  </div>
                </div>
              ) : (
                <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 divide-y divide-slate-200 dark:divide-slate-800">
                  {faqs.map((faq) => (
                    <div
                      key={faq.id}
                      className="p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4"
                    >
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                          <span className="tabular-nums font-semibold">Order #{faq.order}</span>
                          <span aria-hidden="true">·</span>
                          <span
                            className={
                              faq.isPublished
                                ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                                : 'text-amber-600 dark:text-amber-400 font-semibold'
                            }
                          >
                            {faq.isPublished ? 'Published' : 'Draft'}
                          </span>
                        </div>
                        <h3 className="font-display text-base font-bold text-slate-950 dark:text-white">
                          {faq.question}
                        </h3>
                        <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                          {faq.answer}
                        </p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingFaq({ ...faq });
                            setIsCreatingFaq(false);
                          }}
                          className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        {confirmDeleteId === faq.id ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleDeleteFaq(faq.id)}
                              className="px-2.5 py-1 text-xs font-semibold rounded bg-red-600 text-white hover:bg-red-500 cursor-pointer"
                            >
                              Confirm
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2 py-1 text-xs text-slate-500 cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(faq.id)}
                            className="p-2 rounded-lg text-slate-500 hover:text-red-600 dark:text-slate-400 dark:hover:text-red-400 hover:bg-red-500/10 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB 3: ADMIN ACCESS (Firebase mode) */}
          {activeTab === 'admins' && isFirebaseAdmin && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
                <h2 className="font-display text-lg font-bold text-slate-950 dark:text-white">
                  Grant Admin Access
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-300">
                  Add another team member&apos;s Firebase UID and verified Google email to let them
                  manage the Yono Games directory.
                </p>

                <form onSubmit={handleAddAdmin} className="space-y-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                      Firebase User UID
                    </label>
                    <input
                      type="text"
                      required
                      value={newAdminUid}
                      onChange={(e) => setNewAdminUid(e.target.value)}
                      placeholder="e.g. XyZ92kLm..."
                      className="w-full px-3.5 py-2 text-sm font-mono rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                      Google Email Address
                    </label>
                    <input
                      type="email"
                      required
                      value={newAdminEmail}
                      onChange={(e) => setNewAdminEmail(e.target.value)}
                      placeholder="colleague@example.com"
                      className="w-full px-3.5 py-2 text-sm rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={addingAdmin}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white transition-colors cursor-pointer disabled:opacity-60"
                  >
                    <UserPlus className="w-4 h-4" />
                    {addingAdmin ? 'Adding Admin...' : 'Add Admin User'}
                  </button>
                </form>
              </div>

              <div className="lg:col-span-7 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-lg font-bold text-slate-950 dark:text-white">
                    Authorized Administrators
                  </h2>
                  <button
                    type="button"
                    onClick={handleCopyUid}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer"
                  >
                    {copiedUid ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedUid ? 'Copied Your UID' : 'Copy Your UID'}
                  </button>
                </div>

                <div className="divide-y divide-slate-200 dark:divide-slate-800">
                  <div className="py-3 flex items-center justify-between gap-4">
                    <div>
                      <p className="text-sm font-semibold text-slate-900 dark:text-white">
                        ssmobile89898@gmail.com
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Primary Bootstrapped Owner
                      </p>
                    </div>
                    <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                      Protected
                    </span>
                  </div>

                  {admins.map((admin) => (
                    <div
                      key={admin.uid}
                      className="py-3 flex items-center justify-between gap-4"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                          {admin.email}
                        </p>
                        <p className="font-mono text-xs text-slate-500 dark:text-slate-400 truncate">
                          {admin.uid}
                        </p>
                      </div>
                      {admin.uid !== user?.uid && (
                        <button
                          type="button"
                          onClick={() => handleRemoveAdmin(admin.uid)}
                          className="p-2 rounded-lg text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-500/10 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* Add / Edit Game Modal */}
      {editingGame && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-sm overflow-y-auto"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSaveGame}
            className="w-full max-w-2xl my-8 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden"
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
              <h2 className="font-display text-lg font-bold text-slate-950 dark:text-white">
                {isCreatingGame ? 'Add New Yono App' : `Edit ${editingGame.name}`}
              </h2>
              <button
                type="button"
                onClick={() => setEditingGame(null)}
                className="p-2 rounded-lg text-slate-400 hover:text-slate-800 dark:hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-5 max-h-[70vh] overflow-y-auto">
              {/* 1. App Name */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  App Name
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={80}
                  value={editingGame.name}
                  onChange={(e) => setEditingGame({ ...editingGame, name: e.target.value })}
                  placeholder="e.g. Yono Rummy"
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/50"
                />
              </div>

              {/* 2. Category & 3. Welcome Bonus */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Category
                  </label>
                  <select
                    value={editingGame.category}
                    onChange={(e) =>
                      setEditingGame({ ...editingGame, category: e.target.value as GameCategory })
                    }
                    className="w-full px-3.5 py-2.5 text-sm rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/50 cursor-pointer"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Welcome Bonus (₹)
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="100000"
                    required
                    value={editingGame.welcomeBonus}
                    onChange={(e) =>
                      setEditingGame({ ...editingGame, welcomeBonus: Number(e.target.value) })
                    }
                    className="w-full px-3.5 py-2.5 text-sm tabular-nums rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/50"
                  />
                </div>
              </div>

              {/* 4. App Logo */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Logo
                </label>
                <div className="flex items-center gap-4">
                  <GameEmblem game={editingGame} size="md" />
                  <div className="flex-1 flex flex-wrap items-center gap-2.5">
                    <label className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer">
                      <Upload className="w-3.5 h-3.5" />
                      <span>{uploadingLogo ? 'Uploading Logo...' : 'Upload Logo Image'}</span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        disabled={uploadingLogo}
                        onChange={(e) => {
                          void handleLogoFileChange(e.target.files?.[0]);
                          e.target.value = '';
                        }}
                        className="sr-only"
                      />
                    </label>
                    {editingGame.logoUrl && (
                      <button
                        type="button"
                        onClick={() => setEditingGame({ ...editingGame, logoUrl: '' })}
                        className="text-xs font-medium text-slate-500 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* 5. .apk File Upload */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  .apk File
                </label>
                <div className="flex flex-wrap items-center gap-3">
                  <label className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer">
                    <Upload className="w-3.5 h-3.5 text-emerald-500" />
                    <span>{uploadingApk ? 'Uploading .apk...' : 'Choose .apk File'}</span>
                    <input
                      type="file"
                      accept=".apk,application/vnd.android.package-archive"
                      disabled={uploadingApk}
                      onChange={(e) => {
                        void handleApkFileChange(e.target.files?.[0]);
                        e.target.value = '';
                      }}
                      className="sr-only"
                    />
                  </label>
                  {(uploadedApkName || editingGame.apkUrl.startsWith('/uploads/apks/')) && (
                    <span className="text-xs text-emerald-600 dark:text-emerald-400 font-medium truncate max-w-xs">
                      {uploadedApkName || editingGame.apkUrl.split('/').pop()} ({editingGame.sizeMb} MB)
                    </span>
                  )}
                </div>
              </div>

              {/* 6. Link */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Link
                </label>
                <input
                  type="text"
                  maxLength={500}
                  value={editingGame.apkUrl}
                  onChange={(e) => setEditingGame({ ...editingGame, apkUrl: e.target.value })}
                  placeholder="https://... or upload an .apk file above"
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/50"
                />
              </div>

              {/* View Details Content (Shown When Clicked) */}
              <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-4">
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                    View Details Content
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Information and screenshots shown when users click View Details on this app.
                  </p>
                </div>

                {/* App Preview Screenshots */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Preview Screenshots (Up to 4)
                    </label>
                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer">
                      <Upload className="w-3.5 h-3.5 text-emerald-500" />
                      <span>
                        {uploadingScreenshot ? 'Uploading...' : 'Add Screenshot'}
                      </span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        disabled={
                          uploadingScreenshot || (editingGame.screenshots?.length ?? 0) >= 4
                        }
                        onChange={(e) => {
                          void handleScreenshotFileChange(e.target.files?.[0]);
                          e.target.value = '';
                        }}
                        className="sr-only"
                      />
                    </label>
                  </div>
                  {(editingGame.screenshots?.length ?? 0) > 0 && (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                      {(editingGame.screenshots ?? []).map((shotUrl, idx) => (
                        <div
                          key={`${shotUrl}-${idx}`}
                          className="relative h-20 rounded-lg overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-900"
                        >
                          <img
                            src={shotUrl}
                            alt={`Screenshot ${idx + 1}`}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                          <button
                            type="button"
                            onClick={() => handleRemoveScreenshot(idx)}
                            aria-label={`Remove screenshot ${idx + 1}`}
                            className="absolute top-1 right-1 p-1 rounded bg-slate-950/75 hover:bg-red-600 text-white transition-colors cursor-pointer"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Min. Withdraw (₹)
                    </label>
                    <input
                      type="number"
                      min="0"
                      max="100000"
                      value={editingGame.minWithdrawal}
                      onChange={(e) =>
                        setEditingGame({ ...editingGame, minWithdrawal: Number(e.target.value) })
                      }
                      className="w-full px-3 py-2 text-sm tabular-nums rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Version
                    </label>
                    <input
                      type="text"
                      maxLength={32}
                      value={editingGame.version}
                      onChange={(e) => setEditingGame({ ...editingGame, version: e.target.value })}
                      className="w-full px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Rating (0-5)
                    </label>
                    <input
                      type="number"
                      step="0.1"
                      min="0"
                      max="5"
                      value={editingGame.rating}
                      onChange={(e) =>
                        setEditingGame({ ...editingGame, rating: Number(e.target.value) })
                      }
                      className="w-full px-3 py-2 text-sm tabular-nums rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Size (MB)
                    </label>
                    <input
                      type="number"
                      step="0.1"
                      min="0.1"
                      max="2000"
                      value={editingGame.sizeMb}
                      onChange={(e) =>
                        setEditingGame({ ...editingGame, sizeMb: Number(e.target.value) })
                      }
                      className="w-full px-3 py-2 text-sm tabular-nums rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Payout Speed
                    </label>
                    <input
                      type="text"
                      maxLength={60}
                      value={editingGame.payoutSpeed}
                      onChange={(e) =>
                        setEditingGame({ ...editingGame, payoutSpeed: e.target.value })
                      }
                      placeholder="5–15 mins via UPI"
                      className="w-full px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Installs Label
                    </label>
                    <input
                      type="text"
                      maxLength={40}
                      value={editingGame.downloadsLabel}
                      onChange={(e) =>
                        setEditingGame({ ...editingGame, downloadsLabel: e.target.value })
                      }
                      placeholder="100K+ Installs"
                      className="w-full px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Payout Methods (comma-separated)
                    </label>
                    <input
                      type="text"
                      value={payoutMethodsText}
                      onChange={(e) => setPayoutMethodsText(e.target.value)}
                      placeholder="UPI, IMPS, Bank Transfer"
                      className="w-full px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Package Name
                    </label>
                    <input
                      type="text"
                      maxLength={120}
                      value={editingGame.packageName}
                      onChange={(e) =>
                        setEditingGame({ ...editingGame, packageName: e.target.value })
                      }
                      placeholder="com.yono.app.release"
                      className="w-full px-3 py-2 text-sm font-mono rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Included Tables &amp; Modes (comma-separated)
                  </label>
                  <input
                    type="text"
                    value={supportedGamesText}
                    onChange={(e) => setSupportedGamesText(e.target.value)}
                    placeholder="Points Rummy, Pool Rummy, Dragon vs Tiger, Crash"
                    className="w-full px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Bonus Activation Guide
                  </label>
                  <textarea
                    rows={2}
                    maxLength={400}
                    value={editingGame.bonusGuide}
                    onChange={(e) => setEditingGame({ ...editingGame, bonusGuide: e.target.value })}
                    className="w-full px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Security &amp; Verification Note
                  </label>
                  <textarea
                    rows={2}
                    maxLength={400}
                    value={editingGame.securityNote}
                    onChange={(e) =>
                      setEditingGame({ ...editingGame, securityNote: e.target.value })
                    }
                    className="w-full px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800"
                  />
                </div>
              </div>
            </div>

            <div className="px-6 py-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setEditingGame(null)}
                className="px-4 py-2 text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingGame || uploadingLogo || uploadingApk || uploadingScreenshot}
                className="px-5 py-2 text-sm font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white transition-colors cursor-pointer disabled:opacity-60"
              >
                {savingGame ? 'Saving...' : isCreatingGame ? 'Create App' : 'Save Changes'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Add / Edit FAQ Modal */}
      {editingFaq && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSaveFaq}
            className="w-full max-w-lg rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden"
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
              <h2 className="font-display text-lg font-bold text-slate-950 dark:text-white">
                {isCreatingFaq ? 'Add FAQ Entry' : 'Edit FAQ Entry'}
              </h2>
              <button
                type="button"
                onClick={() => setEditingFaq(null)}
                className="p-2 rounded-lg text-slate-400 hover:text-slate-800 dark:hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-semibold mb-1">Question</label>
                <input
                  type="text"
                  required
                  minLength={4}
                  maxLength={240}
                  value={editingFaq.question}
                  onChange={(e) => setEditingFaq({ ...editingFaq, question: e.target.value })}
                  className="w-full px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">Answer</label>
                <textarea
                  rows={4}
                  required
                  minLength={4}
                  maxLength={1200}
                  value={editingFaq.answer}
                  onChange={(e) => setEditingFaq({ ...editingFaq, answer: e.target.value })}
                  className="w-full px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800"
                />
              </div>

              <div className="flex items-center justify-between gap-4">
                <div className="w-32">
                  <label className="block text-xs font-semibold mb-1">Display Order</label>
                  <input
                    type="number"
                    min="0"
                    max="1000"
                    required
                    value={editingFaq.order}
                    onChange={(e) =>
                      setEditingFaq({ ...editingFaq, order: Number(e.target.value) })
                    }
                    className="w-full px-3 py-2 text-sm tabular-nums rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800"
                  />
                </div>
                <label className="inline-flex items-center gap-2 text-sm pt-4 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editingFaq.isPublished}
                    onChange={(e) =>
                      setEditingFaq({ ...editingFaq, isPublished: e.target.checked })
                    }
                    className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                  />
                  <span>Published</span>
                </label>
              </div>
            </div>

            <div className="px-6 py-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setEditingFaq(null)}
                className="px-4 py-2 text-sm font-medium text-slate-600 dark:text-slate-300 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingFaq}
                className="px-5 py-2 text-sm font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white transition-colors cursor-pointer disabled:opacity-60"
              >
                {savingFaq ? 'Saving...' : 'Save FAQ'}
              </button>
            </div>
          </form>
        </div>
      )}

      <GameModal
        game={previewGame}
        mode={previewMode}
        onClose={() => {
          setPreviewGame(null);
          setPreviewMode(null);
        }}
        onSwitchMode={(nextMode) => setPreviewMode(nextMode)}
      />
    </div>
  );
}
