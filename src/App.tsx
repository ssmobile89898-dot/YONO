import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bookmark,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  Moon,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
  X,
} from 'lucide-react';
import { AdminPanel } from './components/AdminPanel';
import { GameEmblem } from './components/GameEmblem';
import { GameModal } from './components/GameModal';
import {
  FAQ_ITEMS,
  FaqItem,
  GameCategory,
  getSafeApkHref,
  HERO_IMAGE_PATH,
  INSTALL_STEPS,
  YONO_GAMES,
  YonoGame,
} from './data/yonoGames';
import { DEFAULT_THEME_ID, normalizeThemeId, ThemeId } from './data/themes';
import {
  fetchPublishedFaqs,
  fetchPublishedGames,
  fetchSiteSettings,
} from './services/directoryService';

type FilterTab = 'All Games' | GameCategory | 'Saved';
type SortKey = 'bonus' | 'rating' | 'newest' | 'size';
type AppView = 'directory' | 'admin';

const FILTER_TABS: FilterTab[] = [
  'All Games',
  'Yono Rummy',
  'Yono Slots',
  'Teen Patti',
  'New Launches',
  'Saved',
];

const STORAGE_SAVED_KEY = 'apna_diwa_saved_yono_ids';
const STORAGE_THEME_KEY = 'apna_diwa_theme';

export default function App() {
  const [view, setView] = useState<AppView>(() => {
    if (typeof window !== 'undefined' && window.location.hash === '#admin') {
      return 'admin';
    }
    return 'directory';
  });

  const [isDark, setIsDark] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    const stored = window.localStorage.getItem(STORAGE_THEME_KEY);
    if (stored === 'light') return false;
    if (stored === 'dark') return true;
    return document.documentElement.classList.contains('dark');
  });

  const [games, setGames] = useState<YonoGame[]>(YONO_GAMES);
  const [faqs, setFaqs] = useState<FaqItem[]>(FAQ_ITEMS);
  const [usingLiveCatalog, setUsingLiveCatalog] = useState(false);

  const [activeTab, setActiveTab] = useState<FilterTab>('All Games');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortKey>('bonus');
  const [savedIds, setSavedIds] = useState<string[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      const raw = window.localStorage.getItem(STORAGE_SAVED_KEY);
      return raw ? (JSON.parse(raw) as string[]) : [];
    } catch {
      return [];
    }
  });

  const [selectedGame, setSelectedGame] = useState<YonoGame | null>(null);
  const [modalMode, setModalMode] = useState<'details' | 'download' | null>(null);
  const [openFaqId, setOpenFaqId] = useState<string | null>(FAQ_ITEMS[0].id);
  const [heroImageUrls, setHeroImageUrls] = useState<string[]>([]);
  const [heroSlideIndex, setHeroSlideIndex] = useState(0);
  const [siteLogoUrl, setSiteLogoUrl] = useState<string>('');
  const [siteLogoError, setSiteLogoError] = useState(false);
  const [telegramUrl, setTelegramUrl] = useState<string>('');
  const [themeId, setThemeId] = useState<ThemeId>(DEFAULT_THEME_ID);
  const [heroImgError, setHeroImgError] = useState(false);

  const syncLiveDirectory = useCallback(async () => {
    try {
      const serverRes = await fetch('/api/directory');
      if (serverRes.ok) {
        const serverData = (await serverRes.json()) as {
          customized?: boolean;
          heroImageUrl?: string;
          heroImageUrls?: string[];
          siteLogoUrl?: string;
          telegramUrl?: string;
          themeId?: ThemeId;
          games?: YonoGame[];
          faqs?: FaqItem[];
        };
        const serverSlides = Array.isArray(serverData.heroImageUrls)
          ? serverData.heroImageUrls.filter(Boolean)
          : serverData.heroImageUrl
            ? [serverData.heroImageUrl]
            : [];
        if (serverSlides.length > 0) {
          setHeroImageUrls(serverSlides);
          setHeroImgError(false);
        }
        if (typeof serverData.siteLogoUrl === 'string') {
          setSiteLogoUrl(serverData.siteLogoUrl);
          setSiteLogoError(false);
        }
        if (typeof serverData.telegramUrl === 'string' && serverData.telegramUrl) {
          setTelegramUrl(serverData.telegramUrl);
        }
        if (serverData.themeId) {
          setThemeId(normalizeThemeId(serverData.themeId));
        }
        if (serverData.customized && Array.isArray(serverData.games)) {
          setGames(serverData.games);
          setHeroImageUrls(serverSlides);
          setSiteLogoUrl(serverData.siteLogoUrl ?? '');
          setSiteLogoError(false);
          setTelegramUrl(serverData.telegramUrl ?? '');
          setThemeId(normalizeThemeId(serverData.themeId));
          setHeroImgError(false);
          setUsingLiveCatalog(true);
          if (Array.isArray(serverData.faqs)) {
            setFaqs(serverData.faqs);
            setOpenFaqId((prev) => prev ?? serverData.faqs?.[0]?.id ?? null);
          }
          return;
        }
      }

      const [liveGames, liveFaqs, liveSettings] = await Promise.all([
        fetchPublishedGames(),
        fetchPublishedFaqs(),
        fetchSiteSettings().catch(() => ({
          heroImageUrl: '',
          heroImageUrls: [] as string[],
          siteLogoUrl: '',
          telegramUrl: '',
          themeId: DEFAULT_THEME_ID,
        })),
      ]);
      const fbSlides = liveSettings.heroImageUrls.filter(Boolean);
      if (fbSlides.length > 0) {
        setHeroImageUrls(fbSlides);
        setHeroImgError(false);
      } else if (liveSettings.heroImageUrl) {
        setHeroImageUrls([liveSettings.heroImageUrl]);
        setHeroImgError(false);
      }
      if (liveSettings.siteLogoUrl) {
        setSiteLogoUrl(liveSettings.siteLogoUrl);
        setSiteLogoError(false);
      }
      if (liveSettings.telegramUrl) {
        setTelegramUrl(liveSettings.telegramUrl);
      }
      setThemeId(normalizeThemeId(liveSettings.themeId));
      if (liveGames.length > 0) {
        setGames(liveGames);
        setUsingLiveCatalog(true);
      } else {
        setGames(YONO_GAMES);
        setUsingLiveCatalog(false);
      }
      if (liveFaqs.length > 0) {
        setFaqs(liveFaqs);
        setOpenFaqId((prev) => prev ?? liveFaqs[0].id);
      } else {
        setFaqs(FAQ_ITEMS);
      }
    } catch {
      // Keep starter catalog visible if network/offline
    }
  }, []);

  useEffect(() => {
    void syncLiveDirectory();
  }, [syncLiveDirectory]);

  useEffect(() => {
    const onHashChange = () => {
      if (window.location.hash === '#admin') {
        setView('admin');
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add('dark');
      window.localStorage.setItem(STORAGE_THEME_KEY, 'dark');
    } else {
      root.classList.remove('dark');
      window.localStorage.setItem(STORAGE_THEME_KEY, 'light');
    }
  }, [isDark]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_SAVED_KEY, JSON.stringify(savedIds));
    } catch {
      // Ignore storage quota errors
    }
  }, [savedIds]);

  const toggleSaved = (id: string) => {
    setSavedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const filteredGames = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();

    const list = games.filter((game) => {
      if (activeTab === 'Saved') {
        if (!savedIds.includes(game.id)) return false;
      } else if (activeTab === 'New Launches') {
        if (!game.isNewLaunch) return false;
      } else if (activeTab !== 'All Games') {
        if (game.category !== activeTab) return false;
      }

      if (!query) return true;

      const haystack = [
        game.name,
        game.category,
        game.packageName,
        ...game.supportedGames,
      ]
        .join(' ')
        .toLowerCase();

      return haystack.includes(query);
    });

    return [...list].sort((a, b) => {
      switch (sortBy) {
        case 'bonus':
          return b.welcomeBonus - a.welcomeBonus;
        case 'rating':
          return b.rating - a.rating;
        case 'newest':
          return b.releaseDate.localeCompare(a.releaseDate);
        case 'size':
          return a.sizeMb - b.sizeMb;
        default:
          return 0;
      }
    });
  }, [games, activeTab, searchQuery, sortBy, savedIds]);

  const trackGameEvent = useCallback((gameId: string, event: 'view' | 'download') => {
    if (!gameId) return;
    void fetch('/api/metrics/track', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ gameId, event }),
      keepalive: true,
    }).catch(() => {});
  }, []);

  const openModal = (game: YonoGame, mode: 'details' | 'download') => {
    if (mode === 'details') {
      trackGameEvent(game.id, 'view');
    }
    setSelectedGame(game);
    setModalMode(mode);
  };

  const closeModal = () => {
    setSelectedGame(null);
    setModalMode(null);
  };

  const openAdminPanel = () => {
    window.history.replaceState(null, '', '#admin');
    setView('admin');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const backToDirectory = () => {
    if (window.location.hash === '#admin') {
      window.history.replaceState(null, '', '#top');
    }
    setView('directory');
  };

  const scrollToSection = (id: string) => {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const heroSlides = useMemo(() => {
    const active = heroImageUrls.filter(Boolean).slice(0, 5);
    return active.length > 0 ? active : [HERO_IMAGE_PATH];
  }, [heroImageUrls]);

  useEffect(() => {
    setHeroSlideIndex((prev) => (prev >= heroSlides.length ? 0 : prev));
    setHeroImgError(false);
  }, [heroSlides]);

  useEffect(() => {
    if (heroSlides.length <= 1) return;
    const timer = window.setInterval(() => {
      setHeroSlideIndex((prev) => (prev + 1) % heroSlides.length);
      setHeroImgError(false);
    }, 4500);
    return () => window.clearInterval(timer);
  }, [heroSlides.length]);

  const safeTelegramHref = useMemo(() => {
    const raw = telegramUrl.trim();
    if (!raw) return 'https://t.me/apandiwayono';
    const normalized = raw.startsWith('@') ? `https://t.me/${raw.slice(1)}` : raw;
    try {
      const parsed = new URL(normalized);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        return parsed.toString();
      }
    } catch {
      // Fallback below
    }
    return 'https://t.me/apandiwayono';
  }, [telegramUrl]);

  if (view === 'admin') {
    return (
      <AdminPanel
        isDark={isDark}
        onToggleTheme={() => setIsDark((prev) => !prev)}
        onBackToPublic={backToDirectory}
        onCatalogMutated={() => {
          void syncLiveDirectory();
        }}
      />
    );
  }

  return (
    <div
      data-yono-theme={themeId}
      className="min-h-screen flex flex-col bg-[#F8FAFC] dark:bg-[#0B1120] text-[#1E293B] dark:text-slate-100 transition-colors duration-200"
    >
      {/* Top Bar — 3-Zone Contract */}
      <header className="sticky top-0 z-40 border-b border-slate-200/80 dark:border-slate-800/90 bg-[#F8FAFC]/90 dark:bg-[#0B1120]/90 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: 3D Animated Brand Logo + Wordmark */}
          <a
            href="#top"
            className="group inline-flex items-center gap-3 font-display text-lg font-extrabold tracking-tight whitespace-nowrap shrink-0"
          >
            {siteLogoUrl && !siteLogoError ? (
              <span className="brand-3d-badge relative w-9 h-9 rounded-xl overflow-hidden shrink-0 border border-white/30 ring-1 ring-inset ring-white/30">
                <img
                  src={siteLogoUrl}
                  alt="APNA DIWA Yono Logo"
                  referrerPolicy="no-referrer"
                  onError={() => setSiteLogoError(true)}
                  className="w-full h-full object-cover"
                />
                <span
                  aria-hidden="true"
                  className="brand-3d-shine pointer-events-none absolute inset-y-0 w-1/2 bg-gradient-to-r from-transparent via-white/45 to-transparent"
                />
              </span>
            ) : (
              <span
                aria-hidden="true"
                className="brand-3d-badge relative w-9 h-9 rounded-xl flex items-center justify-center shrink-0 overflow-hidden ring-1 ring-inset ring-white/35"
              >
                <span className="brand-3d-shine pointer-events-none absolute inset-y-0 w-1/2 bg-gradient-to-r from-transparent via-white/40 to-transparent" />
                <svg viewBox="0 0 24 24" className="relative w-5 h-5 text-white drop-shadow" fill="none">
                  <path
                    d="M12 3L4 9.5L12 21L20 9.5L12 3Z"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinejoin="round"
                  />
                  <path
                    d="M8.5 9.5L12 15L15.5 9.5L12 6.5L8.5 9.5Z"
                    fill="#FBBF24"
                  />
                </svg>
              </span>
            )}
            <span className="brand-3d-text bg-clip-text text-transparent transition-transform duration-300 group-hover:scale-[1.03]">
              APNA DIWA Yono
            </span>
          </a>

          {/* Zone 2: 5 concise single-line nav links */}
          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600 dark:text-slate-300"
          >
            <button
              type="button"
              onClick={() => {
                setActiveTab('All Games');
                scrollToSection('catalog');
              }}
              className="hover:text-slate-950 dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              All Games
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('security')}
              className="hover:text-slate-950 dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Security
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('install-guide')}
              className="hover:text-slate-950 dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Install Guide
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('faq')}
              className="hover:text-slate-950 dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              FAQ
            </button>
            <button
              type="button"
              onClick={openAdminPanel}
              className="theme-accent-text hover:opacity-80 transition-opacity whitespace-nowrap shrink-0 cursor-pointer font-semibold"
            >
              IFN
            </button>
          </nav>

          {/* Zone 3: Header Actions */}
          <div className="shrink-0 flex items-center gap-2.5">
            <a
              href={safeTelegramHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-semibold rounded-lg border border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300 hover:bg-sky-500/20 transition-colors whitespace-nowrap shrink-0"
            >
              <img
                src="/assets/aistudio/GGGGGGG_48f4461c.JPG"
                alt="Telegram"
                className="w-5 h-5 rounded-full object-cover shrink-0"
              />
              <span>Telegram</span>
            </a>
            <button
              type="button"
              onClick={() => scrollToSection('catalog')}
              className="theme-3d-btn px-4 py-2 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
            >
              Browse List
            </button>
          </div>
        </div>
      </header>

      <main id="top" className="flex-1">
        {/* Hero Section */}
        <section className="theme-ambient-hero pt-10 pb-14 md:pt-14 md:pb-16 border-b border-slate-200/80 dark:border-slate-800/80">
          <div className="max-w-7xl mx-auto px-6">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
              {/* Left Column */}
              <div className="lg:col-span-6 flex flex-col justify-center py-2">
                <p className="theme-accent-text text-xs font-semibold tracking-wide mb-3">
                  Verified Yono Rummy, Slots &amp; Teen Patti Directory
                </p>

                <h1 className="font-display text-[clamp(2.25rem,4vw,3.5rem)] font-extrabold leading-[1.1] tracking-tight text-slate-950 dark:text-white text-balance">
                  All Yono Games Complete Verified List
                </h1>

                <div className="mt-8 flex flex-wrap items-center gap-4">
                  <button
                    type="button"
                    onClick={() => scrollToSection('catalog')}
                    className="theme-3d-btn inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold rounded-xl whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Download className="w-4 h-4" />
                    Explore All Yono Apps
                  </button>
                  <button
                    type="button"
                    onClick={() => scrollToSection('install-guide')}
                    className="px-4 py-3 text-sm font-medium text-slate-700 dark:text-slate-200 hover:opacity-80 transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Read APK Install Guide
                  </button>
                </div>
              </div>

              {/* Right Column — Visual Focal Carrier (up to 5 Banner Slides) */}
              <div className="lg:col-span-6">
                <div className="theme-3d-hero relative h-64 sm:h-80 lg:h-full min-h-[280px] rounded-2xl overflow-hidden border border-white/15 bg-slate-900">
                  {!heroImgError ? (
                    <img
                      src={heroSlides[heroSlideIndex % heroSlides.length]}
                      alt="Verified Yono mobile card and slots gaming showcase"
                      referrerPolicy="no-referrer"
                      onError={() => setHeroImgError(true)}
                      className="w-full h-full object-cover transition-opacity duration-300"
                    />
                  ) : (
                    <div className="w-full h-full bg-gradient-to-br from-slate-900 via-emerald-950 to-slate-950 flex items-center justify-center p-8">
                      <span className="font-display text-2xl font-bold text-emerald-300">
                        APNA DIWA Yono Directory
                      </span>
                    </div>
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/25 to-transparent pointer-events-none" />

                  {heroSlides.length > 1 && (
                    <>
                      <button
                        type="button"
                        aria-label="Previous banner image"
                        onClick={() => {
                          setHeroImgError(false);
                          setHeroSlideIndex(
                            (prev) => (prev - 1 + heroSlides.length) % heroSlides.length
                          );
                        }}
                        className="absolute left-3 top-1/2 -translate-y-1/2 p-2 rounded-full bg-slate-950/60 hover:bg-slate-950/85 text-white border border-white/15 transition-colors cursor-pointer"
                      >
                        <ChevronLeft className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        aria-label="Next banner image"
                        onClick={() => {
                          setHeroImgError(false);
                          setHeroSlideIndex((prev) => (prev + 1) % heroSlides.length);
                        }}
                        className="absolute right-3 top-1/2 -translate-y-1/2 p-2 rounded-full bg-slate-950/60 hover:bg-slate-950/85 text-white border border-white/15 transition-colors cursor-pointer"
                      >
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </>
                  )}

                  <div className="absolute bottom-0 inset-x-0 p-6 flex items-end justify-between gap-4">
                    <div>
                      <p className="text-xs font-medium text-emerald-300">
                        {usingLiveCatalog ? 'Live Directory Index' : 'December 2026 Build Index'}
                      </p>
                      <p className="mt-1 font-display text-lg font-bold text-white">
                        Official APK Mirrors &amp; Bonus Audits
                      </p>
                    </div>
                    <div className="flex flex-col items-end gap-2 shrink-0">
                      {heroSlides.length > 1 && (
                        <div className="flex items-center gap-1.5">
                          {heroSlides.map((_, idx) => (
                            <button
                              key={idx}
                              type="button"
                              aria-label={`Banner slide ${idx + 1}`}
                              onClick={() => {
                                setHeroImgError(false);
                                setHeroSlideIndex(idx);
                              }}
                              className={`h-1.5 rounded-full transition-all cursor-pointer ${
                                idx === heroSlideIndex % heroSlides.length
                                  ? 'w-5 theme-dot-active'
                                  : 'w-1.5 bg-white/45 hover:bg-white/75'
                              }`}
                            />
                          ))}
                        </div>
                      )}
                      <span className="font-mono text-xs text-slate-200 tabular-nums">
                        {games.length} Apps Listed
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* 4-Column Full-Width KPI Strip */}
            <div className="mt-12 grid grid-cols-2 lg:grid-cols-4 border-t border-slate-200 dark:border-slate-800 pt-8 gap-6 lg:gap-8">
              <div>
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Verified Directory
                </p>
                <p className="mt-1.5 font-display text-2xl font-bold text-slate-950 dark:text-white tabular-nums">
                  {games.length} Yono Apps
                </p>
              </div>
              <div>
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Welcome Bonus Range
                </p>
                <p className="theme-accent-text mt-1.5 font-display text-2xl font-bold tabular-nums">
                  ₹41 – ₹550
                </p>
              </div>
              <div>
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Minimum Withdrawal
                </p>
                <p className="mt-1.5 font-display text-2xl font-bold text-slate-950 dark:text-white tabular-nums">
                  ₹100 UPI / IMPS
                </p>
              </div>
              <div>
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Installer Integrity
                </p>
                <p className="mt-1.5 font-display text-2xl font-bold text-slate-950 dark:text-white">
                  SHA-256 Verified
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Directory Catalog */}
        <section id="catalog" className="py-14 md:py-16">
          <div className="max-w-7xl mx-auto px-6">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-8">
              <div>
                <h2 className="font-display text-2xl md:text-3xl font-bold tracking-tight text-slate-950 dark:text-white">
                  Verified Yono Apps Catalog
                </h2>
                <p className="mt-2 text-sm md:text-base text-slate-600 dark:text-slate-300">
                  Filter by category, search supported tables, or bookmark apps for later.
                </p>
              </div>

              {/* Toolbar Controls: Search, Sort, Theme Toggle */}
              <div className="flex flex-wrap items-center gap-3">
                <div className="relative flex-1 sm:flex-initial sm:w-64">
                  <Search
                    className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search Yono, Rummy, Crash..."
                    aria-label="Search Yono games"
                    className="w-full pl-10 pr-8 py-2.5 text-sm rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/50"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      aria-label="Clear search"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>

                <div className="relative">
                  <SlidersHorizontal
                    className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <select
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as SortKey)}
                    aria-label="Sort Yono games"
                    className="pl-9 pr-8 py-2.5 text-sm rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/50 cursor-pointer"
                  >
                    <option value="bonus">Highest Bonus</option>
                    <option value="rating">Top Rated</option>
                    <option value="newest">Newest Release</option>
                    <option value="size">Smallest APK</option>
                  </select>
                </div>

                <button
                  type="button"
                  onClick={() => setIsDark((prev) => !prev)}
                  aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
                  className="inline-flex items-center gap-2 px-3.5 py-2.5 text-sm font-medium rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {isDark ? (
                    <Sun className="w-4 h-4 text-amber-400" />
                  ) : (
                    <Moon className="w-4 h-4 text-slate-600" />
                  )}
                  <span>{isDark ? 'Light' : 'Dark'}</span>
                </button>
              </div>
            </div>

            {/* Category Filter Tabs */}
            <div
              className="flex items-center gap-1.5 overflow-x-auto pb-2 mb-8"
              role="tablist"
              aria-label="Filter games by category"
            >
              {FILTER_TABS.map((tab) => {
                const isActive = activeTab === tab;
                const label =
                  tab === 'Saved' && savedIds.length > 0 ? `Saved (${savedIds.length})` : tab;

                return (
                  <button
                    key={tab}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => setActiveTab(tab)}
                    className={`px-4 py-2 text-xs font-semibold rounded-lg transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                      isActive
                        ? 'theme-tab-active'
                        : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800 hover:text-slate-950 dark:hover:text-white'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>

            {/* Games Grid */}
            {filteredGames.length === 0 ? (
              <div className="theme-3d-card rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-12 text-center">
                <p className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                  No Yono apps matched your filter
                </p>
                <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
                  {activeTab === 'Saved'
                    ? 'Bookmark any app card to build your personal quick-access list.'
                    : 'Try clearing your search query or switching back to All Games.'}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('All Games');
                    setSearchQuery('');
                  }}
                  className="theme-3d-btn mt-6 px-5 py-2.5 text-sm font-semibold rounded-lg cursor-pointer"
                >
                  Reset Filters
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {filteredGames.map((game) => {
                  const isSaved = savedIds.includes(game.id);

                  return (
                    <article
                      key={game.id}
                      className="theme-3d-card flex flex-col justify-between rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 p-6"
                    >
                      <div>
                        {/* Card Top Row */}
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-center gap-3.5 min-w-0">
                            <GameEmblem game={game} size="md" />
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 truncate">
                                <span>{game.category}</span>
                                <span aria-hidden="true">·</span>
                                <span className="tabular-nums">{game.version}</span>
                                <span aria-hidden="true">·</span>
                                <span className="tabular-nums">{game.sizeMb} MB</span>
                              </div>
                              <h3 className="mt-1 font-display text-lg font-bold text-slate-950 dark:text-white truncate">
                                {game.name}
                              </h3>
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => toggleSaved(game.id)}
                            aria-label={isSaved ? `Remove ${game.name} from saved` : `Save ${game.name}`}
                            aria-pressed={isSaved}
                            className={`p-2 rounded-lg transition-colors shrink-0 cursor-pointer ${
                              isSaved
                                ? 'theme-accent-text bg-slate-100 dark:bg-slate-800'
                                : 'text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                            }`}
                          >
                            <Bookmark className={`w-4 h-4 ${isSaved ? 'fill-current' : ''}`} />
                          </button>
                        </div>

                        {/* Tabular Key Metrics */}
                        <div className="mt-5 pt-4 pb-4 border-y border-slate-100 dark:border-slate-800/90 grid grid-cols-3 gap-3">
                          <div>
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              Welcome Bonus
                            </p>
                            <p className="theme-accent-text mt-1 font-display text-base font-bold tabular-nums">
                              ₹{game.welcomeBonus}+
                            </p>
                          </div>
                          <div>
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              Min. Withdraw
                            </p>
                            <p className="mt-1 font-display text-base font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                              ₹{game.minWithdrawal}
                            </p>
                          </div>
                          <div>
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              User Rating
                            </p>
                            <p className="mt-1 font-display text-base font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                              {game.rating.toFixed(1)} / 5
                            </p>
                          </div>
                        </div>

                        {/* Supported Games Text */}
                        <p className="mt-4 text-xs leading-relaxed text-slate-600 dark:text-slate-300 line-clamp-2">
                          {game.supportedGames.slice(0, 4).join(' · ')}
                        </p>
                      </div>

                      {/* Card Actions */}
                      <div className="mt-6 flex items-center gap-3">
                        {(() => {
                          const apkHref = getSafeApkHref(game.apkUrl);
                          if (apkHref) {
                            const isUploadedApk = apkHref.startsWith('/uploads/');
                            return (
                              <a
                                href={apkHref}
                                download={
                                  isUploadedApk
                                    ? apkHref.split('/').pop() || `${game.id}.apk`
                                    : undefined
                                }
                                target={isUploadedApk ? undefined : '_blank'}
                                rel={isUploadedApk ? undefined : 'noopener noreferrer'}
                                onClick={() => trackGameEvent(game.id, 'download')}
                                className="theme-3d-btn flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-xl whitespace-nowrap shrink-0 cursor-pointer"
                              >
                                <Download className="w-3.5 h-3.5" />
                                Download APK
                              </a>
                            );
                          }
                          return (
                            <button
                              type="button"
                              onClick={() => openModal(game, 'download')}
                              className="theme-3d-btn flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-xl whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              <Download className="w-3.5 h-3.5" />
                              Download APK
                            </button>
                          );
                        })()}
                        <button
                          type="button"
                          onClick={() => openModal(game, 'details')}
                          className="px-4 py-2.5 text-xs font-semibold rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          View Details
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        {/* Security & Verification Section */}
        <section
          id="security"
          className="py-14 md:py-16 border-t border-slate-200/80 dark:border-slate-800/80 bg-white/60 dark:bg-slate-900/40"
        >
          <div className="max-w-7xl mx-auto px-6">
            <div className="max-w-2xl">
              <h2 className="font-display text-2xl md:text-3xl font-bold tracking-tight text-slate-950 dark:text-white">
                App Security &amp; Payout Verification
              </h2>
              <p className="mt-3 text-sm md:text-base leading-relaxed text-slate-600 dark:text-slate-300">
                Every Yono Rummy and Yono Slots build listed on APNA DIWA undergoes package
                signature matching and payout channel checks before publication.
              </p>
            </div>

            <div className="mt-10 grid grid-cols-1 md:grid-cols-3 gap-8">
              <div className="pt-6 border-t border-slate-200 dark:border-slate-800">
                <div className="theme-accent-text flex items-center gap-2 text-sm font-semibold mb-2">
                  <ShieldCheck className="w-4 h-4" />
                  <span>01. Checksum Verification</span>
                </div>
                <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                  Each APK entry publishes its full SHA-256 hash and Android package identifier so
                  you can confirm the installer has not been modified by third parties.
                </p>
              </div>

              <div className="pt-6 border-t border-slate-200 dark:border-slate-800">
                <div className="theme-accent-text flex items-center gap-2 text-sm font-semibold mb-2">
                  <ShieldCheck className="w-4 h-4" />
                  <span>02. Minimum Withdrawal Audits</span>
                </div>
                <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                  All active apps in the list maintain ₹100 minimum UPI and IMPS bank withdrawals
                  with transparent settlement windows documented on each detail sheet.
                </p>
              </div>

              <div className="pt-6 border-t border-slate-200 dark:border-slate-800">
                <div className="theme-accent-text flex items-center gap-2 text-sm font-semibold mb-2">
                  <ShieldCheck className="w-4 h-4" />
                  <span>03. Permission Screening</span>
                </div>
                <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                  Verified releases request standard network and storage access only—never
                  contacts, SMS inbox reading, or intrusive background accessibility rights.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Step-by-Step APK Install Guide */}
        <section
          id="install-guide"
          className="py-14 md:py-16 border-t border-slate-200/80 dark:border-slate-800/80"
        >
          <div className="max-w-7xl mx-auto px-6">
            <div className="max-w-2xl mb-10">
              <h2 className="font-display text-2xl md:text-3xl font-bold tracking-tight text-slate-950 dark:text-white">
                How to Install Yono Games APK on Android
              </h2>
              <p className="mt-3 text-sm md:text-base leading-relaxed text-slate-600 dark:text-slate-300">
                Follow these four steps to install safely and claim your starter welcome bonus.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
              {INSTALL_STEPS.map((step) => (
                <div
                  key={step.number}
                  className="theme-3d-card rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 flex flex-col justify-between"
                >
                  <div>
                    <span className="theme-accent-text font-display text-lg font-extrabold tabular-nums">
                      {step.number}
                    </span>
                    <h3 className="mt-3 font-display text-base font-bold text-slate-950 dark:text-white">
                      {step.title}
                    </h3>
                    <p className="mt-2.5 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                      {step.description}
                    </p>
                  </div>
                  <p className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-800 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                    {step.detail}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* FAQ Section */}
        <section
          id="faq"
          className="py-14 md:py-16 border-t border-slate-200/80 dark:border-slate-800/80 bg-white/60 dark:bg-slate-900/40"
        >
          <div className="max-w-4xl mx-auto px-6">
            <h2 className="font-display text-2xl md:text-3xl font-bold tracking-tight text-slate-950 dark:text-white">
              Frequently Asked Questions
            </h2>
            <p className="mt-2 text-sm md:text-base text-slate-600 dark:text-slate-300">
              Key details about welcome bonuses, withdrawal minimums, and safe APK installation.
            </p>

            <div className="mt-8 divide-y divide-slate-200 dark:divide-slate-800 border-y border-slate-200 dark:border-slate-800">
              {faqs.map((item) => {
                const isOpen = openFaqId === item.id;
                return (
                  <div key={item.id}>
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      onClick={() => setOpenFaqId(isOpen ? null : item.id)}
                      className="w-full py-5 flex items-center justify-between gap-4 text-left cursor-pointer"
                    >
                      <span className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                        {item.question}
                      </span>
                      <ChevronDown
                        className={`w-5 h-5 text-slate-400 shrink-0 transition-transform duration-200 ${
                          isOpen ? 'rotate-180 text-emerald-500' : ''
                        }`}
                      />
                    </button>
                    {isOpen && (
                      <div className="pb-5 pr-8 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                        {item.answer}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-slate-200 dark:border-slate-800 py-10">
        <div className="max-w-7xl mx-auto px-6 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div>
            <p className="font-display text-base font-bold text-slate-950 dark:text-white">
              APNA DIWA Yono All Games
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              18+ Only · Informational directory for verified Yono Rummy &amp; Slots APK builds.
              Play responsibly.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-6 text-xs font-medium text-slate-500 dark:text-slate-400">
            <button
              type="button"
              onClick={() => scrollToSection('catalog')}
              className="hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
            >
              All Games
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('security')}
              className="hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
            >
              Security
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('install-guide')}
              className="hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
            >
              Install Guide
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('faq')}
              className="hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
            >
              FAQ
            </button>
            <button
              type="button"
              onClick={openAdminPanel}
              className="hover:text-emerald-600 dark:hover:text-emerald-400 transition-colors cursor-pointer"
            >
              Admin Panel
            </button>
            <span>© 2026 APNA DIWA</span>
          </div>
        </div>
      </footer>

      <GameModal
        game={selectedGame}
        mode={modalMode}
        onClose={closeModal}
        onSwitchMode={(nextMode) => setModalMode(nextMode)}
        onTrackDownload={(gameId) => trackGameEvent(gameId, 'download')}
      />
    </div>
  );
}
