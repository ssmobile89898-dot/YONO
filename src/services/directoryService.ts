import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { FaqItem, YonoGame, FAQ_ITEMS, YONO_GAMES } from '../data/yonoGames';
import { DEFAULT_THEME_ID, normalizeThemeId, ThemeId } from '../data/themes';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';

export interface AdminUserRecord {
  uid: string;
  email: string;
  role: 'admin';
  addedBy: string;
}

const BOOTSTRAPPED_ADMIN_EMAIL = 'ssmobile89898@gmail.com';

export async function checkIsUserAdmin(
  uid: string,
  email: string | null,
  emailVerified: boolean
): Promise<boolean> {
  return Boolean(uid && emailVerified && email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL);
}

export async function fetchPublishedGames(): Promise<YonoGame[]> {
  const path = 'yonoGames';
  try {
    const q = query(
      collection(db, path),
      where('isPublished', '==', true),
      limit(100)
    );
    const snapshot = await getDocs(q);
    return snapshot.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        name: String(data.name ?? ''),
        category: data.category,
        isNewLaunch: Boolean(data.isNewLaunch),
        isPublished: Boolean(data.isPublished),
        version: String(data.version ?? 'v1.0.0'),
        sizeMb: Number(data.sizeMb ?? 40),
        welcomeBonus: Number(data.welcomeBonus ?? 51),
        bonusText: String(data.bonusText ?? ''),
        minWithdrawal: Number(data.minWithdrawal ?? 100),
        rating: Number(data.rating ?? 4.5),
        downloadsLabel: String(data.downloadsLabel ?? '100K+ Installs'),
        releaseDate: String(data.releaseDate ?? '2026-12-01'),
        payoutSpeed: String(data.payoutSpeed ?? '5–15 mins via UPI'),
        payoutMethods: Array.isArray(data.payoutMethods) ? data.payoutMethods.map(String) : ['UPI'],
        supportedGames: Array.isArray(data.supportedGames) ? data.supportedGames.map(String) : ['Rummy'],
        sha256: String(data.sha256 ?? ''),
        packageName: String(data.packageName ?? ''),
        apkUrl: String(data.apkUrl ?? ''),
        logoUrl: String(data.logoUrl ?? ''),
        screenshots: Array.isArray(data.screenshots)
          ? data.screenshots.map(String).filter(Boolean).slice(0, 4)
          : [],
        emblemVariant: data.emblemVariant ?? 'geometric-emerald',
        accentCode: String(data.accentCode ?? 'YG'),
        securityNote: String(data.securityNote ?? ''),
        bonusGuide: String(data.bonusGuide ?? ''),
      } as YonoGame;
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchAllGamesForAdmin(): Promise<YonoGame[]> {
  const path = 'yonoGames';
  try {
    const q = query(collection(db, path), limit(100));
    const snapshot = await getDocs(q);
    return snapshot.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        name: String(data.name ?? ''),
        category: data.category,
        isNewLaunch: Boolean(data.isNewLaunch),
        isPublished: Boolean(data.isPublished),
        version: String(data.version ?? 'v1.0.0'),
        sizeMb: Number(data.sizeMb ?? 40),
        welcomeBonus: Number(data.welcomeBonus ?? 51),
        bonusText: String(data.bonusText ?? ''),
        minWithdrawal: Number(data.minWithdrawal ?? 100),
        rating: Number(data.rating ?? 4.5),
        downloadsLabel: String(data.downloadsLabel ?? '100K+ Installs'),
        releaseDate: String(data.releaseDate ?? '2026-12-01'),
        payoutSpeed: String(data.payoutSpeed ?? '5–15 mins via UPI'),
        payoutMethods: Array.isArray(data.payoutMethods) ? data.payoutMethods.map(String) : ['UPI'],
        supportedGames: Array.isArray(data.supportedGames) ? data.supportedGames.map(String) : ['Rummy'],
        sha256: String(data.sha256 ?? ''),
        packageName: String(data.packageName ?? ''),
        apkUrl: String(data.apkUrl ?? ''),
        logoUrl: String(data.logoUrl ?? ''),
        screenshots: Array.isArray(data.screenshots)
          ? data.screenshots.map(String).filter(Boolean).slice(0, 4)
          : [],
        emblemVariant: data.emblemVariant ?? 'geometric-emerald',
        accentCode: String(data.accentCode ?? 'YG'),
        securityNote: String(data.securityNote ?? ''),
        bonusGuide: String(data.bonusGuide ?? ''),
      } as YonoGame;
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveYonoGame(game: YonoGame, isCreate: boolean): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Authentication required');

  const safeId = game.id.trim().replace(/[^a-zA-Z0-9_-]/g, '-');
  const path = `yonoGames/${safeId}`;
  const docRef = doc(db, 'yonoGames', safeId);

  const sanitized = {
    name: game.name.trim().slice(0, 80),
    category: game.category,
    isNewLaunch: Boolean(game.isNewLaunch),
    isPublished: Boolean(game.isPublished),
    version: game.version.trim().slice(0, 32),
    sizeMb: Math.max(0.1, Math.min(2000, Number(game.sizeMb))),
    welcomeBonus: Math.max(0, Math.min(100000, Number(game.welcomeBonus))),
    bonusText: game.bonusText.trim().slice(0, 100),
    minWithdrawal: Math.max(0, Math.min(100000, Number(game.minWithdrawal))),
    rating: Math.max(0, Math.min(5, Number(game.rating))),
    downloadsLabel: game.downloadsLabel.trim().slice(0, 40),
    releaseDate: game.releaseDate.trim().slice(0, 20),
    payoutSpeed: game.payoutSpeed.trim().slice(0, 60),
    payoutMethods: game.payoutMethods.filter(Boolean).slice(0, 5),
    supportedGames: game.supportedGames.filter(Boolean).slice(0, 12),
    sha256: game.sha256.trim().slice(0, 128),
    packageName: game.packageName.trim().slice(0, 120),
    apkUrl: game.apkUrl.trim().slice(0, 500),
    logoUrl: (game.logoUrl ?? '').trim().slice(0, 500),
    screenshots: Array.isArray(game.screenshots)
      ? game.screenshots
          .map((u) => String(u ?? '').trim().slice(0, 500))
          .filter(Boolean)
          .slice(0, 4)
      : [],
    emblemVariant: game.emblemVariant,
    accentCode: game.accentCode.trim().slice(0, 6),
    securityNote: game.securityNote.trim().slice(0, 400),
    bonusGuide: game.bonusGuide.trim().slice(0, 400),
    updatedBy: uid,
    updatedAt: serverTimestamp(),
  };

  if (sanitized.payoutMethods.length === 0) sanitized.payoutMethods = ['UPI'];
  if (sanitized.supportedGames.length === 0) sanitized.supportedGames = ['Rummy'];

  try {
    if (isCreate) {
      await setDoc(docRef, {
        id: safeId,
        ...sanitized,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(docRef, sanitized);
    }
  } catch (error) {
    handleFirestoreError(
      error,
      isCreate ? OperationType.CREATE : OperationType.UPDATE,
      path
    );
  }
}

export async function toggleGamePublished(gameId: string, isPublished: boolean): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Authentication required');
  const path = `yonoGames/${gameId}`;
  try {
    await updateDoc(doc(db, 'yonoGames', gameId), {
      isPublished,
      updatedBy: uid,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteYonoGame(gameId: string): Promise<void> {
  const path = `yonoGames/${gameId}`;
  try {
    await deleteDoc(doc(db, 'yonoGames', gameId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function seedStarterGamesToFirestore(): Promise<number> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Authentication required');

  const path = 'yonoGames';
  const starterBatch = YONO_GAMES.slice(0, 10);
  try {
    const batch = writeBatch(db);
    for (const game of starterBatch) {
      const ref = doc(db, 'yonoGames', game.id);
      batch.set(ref, {
        ...game,
        updatedBy: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
    return starterBatch.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchPublishedFaqs(): Promise<FaqItem[]> {
  const path = 'faqs';
  try {
    const q = query(collection(db, path), where('isPublished', '==', true), limit(50));
    const snapshot = await getDocs(q);
    return snapshot.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          question: String(data.question ?? ''),
          answer: String(data.answer ?? ''),
          order: Number(data.order ?? 0),
          isPublished: Boolean(data.isPublished),
        } as FaqItem;
      })
      .sort((a, b) => a.order - b.order);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchAllFaqsForAdmin(): Promise<FaqItem[]> {
  const path = 'faqs';
  try {
    const q = query(collection(db, path), limit(50));
    const snapshot = await getDocs(q);
    return snapshot.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          question: String(data.question ?? ''),
          answer: String(data.answer ?? ''),
          order: Number(data.order ?? 0),
          isPublished: Boolean(data.isPublished),
        } as FaqItem;
      })
      .sort((a, b) => a.order - b.order);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveFaqItem(faq: FaqItem, isCreate: boolean): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Authentication required');

  const safeId = faq.id.trim().replace(/[^a-zA-Z0-9_-]/g, '-');
  const path = `faqs/${safeId}`;
  const docRef = doc(db, 'faqs', safeId);

  const sanitized = {
    question: faq.question.trim().slice(0, 240),
    answer: faq.answer.trim().slice(0, 1200),
    order: Math.max(0, Math.min(1000, Number(faq.order))),
    isPublished: Boolean(faq.isPublished),
    updatedBy: uid,
    updatedAt: serverTimestamp(),
  };

  try {
    if (isCreate) {
      await setDoc(docRef, {
        id: safeId,
        ...sanitized,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(docRef, sanitized);
    }
  } catch (error) {
    handleFirestoreError(
      error,
      isCreate ? OperationType.CREATE : OperationType.UPDATE,
      path
    );
  }
}

export async function deleteFaqItem(faqId: string): Promise<void> {
  const path = `faqs/${faqId}`;
  try {
    await deleteDoc(doc(db, 'faqs', faqId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function seedStarterFaqsToFirestore(): Promise<number> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Authentication required');

  const path = 'faqs';
  try {
    const batch = writeBatch(db);
    for (const faq of FAQ_ITEMS) {
      const ref = doc(db, 'faqs', faq.id);
      batch.set(ref, {
        ...faq,
        updatedBy: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
    return FAQ_ITEMS.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchAdminUsers(): Promise<AdminUserRecord[]> {
  const path = 'admins';
  try {
    const q = query(collection(db, path), limit(50));
    const snapshot = await getDocs(q);
    return snapshot.docs.map((d) => {
      const data = d.data();
      return {
        uid: d.id,
        email: String(data.email ?? ''),
        role: 'admin',
        addedBy: String(data.addedBy ?? ''),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function addAdminUser(targetUid: string, targetEmail: string): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Authentication required');
  const cleanUid = targetUid.trim();
  const cleanEmail = targetEmail.trim().toLowerCase();
  const path = `admins/${cleanUid}`;

  try {
    await setDoc(doc(db, 'admins', cleanUid), {
      uid: cleanUid,
      email: cleanEmail,
      role: 'admin',
      addedBy: uid,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function removeAdminUser(targetUid: string): Promise<void> {
  const path = `admins/${targetUid}`;
  try {
    await deleteDoc(doc(db, 'admins', targetUid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

function normalizeSlots(rawUrls: unknown, fallbackSingle?: unknown): string[] {
  const slots = ['', '', '', '', ''];
  if (Array.isArray(rawUrls)) {
    for (let i = 0; i < 5; i++) {
      slots[i] = typeof rawUrls[i] === 'string' ? rawUrls[i].trim().slice(0, 500) : '';
    }
    return slots;
  }
  const single = typeof fallbackSingle === 'string' ? fallbackSingle.trim().slice(0, 500) : '';
  if (single) slots[0] = single;
  return slots;
}

export async function fetchSiteSettings(): Promise<{
  heroImageUrl: string;
  heroImageUrls: string[];
  siteLogoUrl: string;
  telegramUrl: string;
  themeId: ThemeId;
}> {
  const path = 'settings/site';
  try {
    const snap = await getDoc(doc(db, 'settings', 'site'));
    if (!snap.exists()) {
      return {
        heroImageUrl: '',
        heroImageUrls: ['', '', '', '', ''],
        siteLogoUrl: '',
        telegramUrl: '',
        themeId: DEFAULT_THEME_ID,
      };
    }
    const data = snap.data();
    const heroImageUrls = normalizeSlots(data?.heroImageUrls, data?.heroImageUrl);
    return {
      heroImageUrl: heroImageUrls.find(Boolean) || '',
      heroImageUrls,
      siteLogoUrl: String(data?.siteLogoUrl ?? ''),
      telegramUrl: String(data?.telegramUrl ?? ''),
      themeId: normalizeThemeId(data?.themeId),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveSiteSettings(
  heroImageUrlsInput: string[],
  telegramUrl = '',
  siteLogoUrl = '',
  themeId: ThemeId = DEFAULT_THEME_ID
): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Authentication required');
  const heroImageUrls = normalizeSlots(heroImageUrlsInput);
  const path = 'settings/site';
  try {
    await setDoc(doc(db, 'settings', 'site'), {
      heroImageUrl: heroImageUrls.find(Boolean) || '',
      heroImageUrls,
      siteLogoUrl: siteLogoUrl.trim().slice(0, 500),
      telegramUrl: telegramUrl.trim().slice(0, 500),
      themeId: normalizeThemeId(themeId),
      updatedBy: uid,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

