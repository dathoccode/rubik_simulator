import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
  updateProfile,
} from 'firebase/auth';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit as fbLimit,
  orderBy,
  query,
  runTransaction,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore/lite';
import type { MoveId, SavedScrambleSlot, SolveRecord, UserProfile } from '../core/types';
import type { StoredOverrides } from '../input/keymaps';
import { getFirebaseServices } from './firebaseClient';

const LOCAL_SAVES_KEY = 'cubezero.saved_scrambles.v1';
const GUEST_PROFILE_KEY = 'cubezero.guest_profile.v1';

function mapAuthError(err: unknown): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code ?? '')
      : '';
  switch (code) {
    case 'auth/email-already-in-use':
      return 'Email này đã được đăng ký.';
    case 'auth/invalid-email':
      return 'Email không hợp lệ.';
    case 'auth/weak-password':
      return 'Mật khẩu quá yếu (cần ít nhất 6 ký tự).';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Sai tài khoản hoặc mật khẩu.';
    case 'auth/too-many-requests':
      return 'Thử quá nhiều lần. Vui lòng đợi một lát rồi thử lại.';
    case 'auth/operation-not-allowed':
      return 'Chưa bật đăng nhập Email/Password trong Firebase Console.';
    case 'auth/network-request-failed':
      return 'Lỗi kết nối mạng. Vui lòng kiểm tra internet.';
    case 'not-found':
      return 'Chưa tạo Firestore Database (default) trong Firebase Console.';
    case 'unavailable':
      return 'Không kết nối được Firestore. Hãy kiểm tra kết nối mạng hoặc thử tải lại trang.';
    case 'permission-denied':
      return 'Bị từ chối quyền Firestore. Hãy kiểm tra đã Publish Firestore Rules.';
    default:
      return err instanceof Error ? err.message : 'Đã có lỗi xảy ra.';
  }
}

export class CloudService {
  private profile: UserProfile;
  private onProfileChange?: (profile: UserProfile) => void;
  private authUnsub: (() => void) | null = null;

  constructor(onProfileChange?: (profile: UserProfile) => void) {
    this.onProfileChange = onProfileChange;
    this.profile = this.loadGuestProfile();
  }

  public getProfile(): UserProfile {
    return this.profile;
  }

  public isSignedIn(): boolean {
    return !this.profile.isGuest;
  }

  public async initialize(): Promise<UserProfile> {
    const fb = getFirebaseServices();
    if (!fb) return this.profile;

    try {
      await fb.auth.authStateReady();
      if (fb.auth.currentUser) {
        await this.fetchProfileFromCloud(
          fb.auth.currentUser.uid,
          fb.auth.currentUser.email ?? '',
          fb.auth.currentUser.displayName ?? undefined,
        );
      }

      if (this.authUnsub) {
        this.authUnsub();
      }
      this.authUnsub = onAuthStateChanged(fb.auth, (user) => {
        if (user) {
          void this.fetchProfileFromCloud(user.uid, user.email ?? '', user.displayName ?? undefined);
        } else {
          this.profile = this.loadGuestProfile();
          this.onProfileChange?.(this.profile);
        }
      });
    } catch {
      // Keep local guest profile if network fails
    }

    return this.profile;
  }

  public async signUp(
    username: string,
    email: string,
    password: string,
  ): Promise<{ ok: boolean; error?: string; needsEmailConfirm?: boolean }> {
    const fb = getFirebaseServices();
    if (!fb) return { ok: false, error: 'Hệ thống tài khoản online hiện chưa sẵn sàng.' };

    const cleanUser = username.trim();
    const cleanEmail = email.trim().toLowerCase();
    const lowerUser = cleanUser.toLowerCase();

    if (cleanUser.length < 3 || cleanUser.length > 24) {
      return { ok: false, error: 'Username cần từ 3 đến 24 ký tự.' };
    }
    if (!/^[a-zA-Z0-9_.-]+$/.test(cleanUser)) {
      return { ok: false, error: 'Username chỉ được chứa chữ, số, _, - hoặc dấu chấm.' };
    }
    if (password.length < 6) {
      return { ok: false, error: 'Mật khẩu cần ít nhất 6 ký tự.' };
    }

    try {
      // Check username availability first
      const usernameRef = doc(fb.db, 'usernames', lowerUser);
      const existingName = await getDoc(usernameRef);
      if (existingName.exists()) {
        return { ok: false, error: 'Username này đã được sử dụng.' };
      }

      const cred = await createUserWithEmailAndPassword(fb.auth, cleanEmail, password);
      const user = cred.user;
      await updateProfile(user, { displayName: cleanUser });

      const now = Date.now();
      const batch = writeBatch(fb.db);
      batch.set(doc(fb.db, 'profiles', user.uid), {
        username: cleanUser,
        usernameLower: lowerUser,
        email: cleanEmail,
        elo: 1000,
        wins: 0,
        losses: 0,
        bestMs: null,
        solvesCount: 0,
        keybinds: {},
        updatedAt: now,
      });
      batch.set(usernameRef, {
        uid: user.uid,
        email: cleanEmail,
      });
      await batch.commit();

      this.profile = {
        id: user.uid,
        username: cleanUser,
        email: cleanEmail,
        elo: 1000,
        wins: 0,
        losses: 0,
        bestMs: null,
        solvesCount: 0,
        isGuest: false,
      };
      this.onProfileChange?.(this.profile);
      return { ok: true };
    } catch (err) {
      return { ok: false, error: mapAuthError(err) };
    }
  }

  /** Sign in with EITHER Username OR Email + Password */
  public async signIn(identifier: string, password: string): Promise<{ ok: boolean; error?: string }> {
    const fb = getFirebaseServices();
    if (!fb) return { ok: false, error: 'Hệ thống tài khoản online hiện chưa sẵn sàng.' };

    try {
      let email = identifier.trim();
      if (!email.includes('@')) {
        const snap = await getDoc(doc(fb.db, 'usernames', email.toLowerCase()));
        if (!snap.exists()) {
          return { ok: false, error: 'Không tìm thấy tài khoản với username này.' };
        }
        const resolved = snap.data().email;
        if (!resolved || typeof resolved !== 'string') {
          return { ok: false, error: 'Không tìm thấy email cho username này.' };
        }
        email = resolved;
      }

      const cred = await signInWithEmailAndPassword(fb.auth, email, password);
      await this.fetchProfileFromCloud(
        cred.user.uid,
        cred.user.email ?? email,
        cred.user.displayName ?? undefined,
      );
      return { ok: true };
    } catch (err) {
      return { ok: false, error: mapAuthError(err) };
    }
  }

  public async signOut(): Promise<void> {
    const fb = getFirebaseServices();
    if (fb) {
      await firebaseSignOut(fb.auth);
    }
    this.profile = this.loadGuestProfile();
    this.onProfileChange?.(this.profile);
  }

  public async saveScrambleSlot(
    slot: Omit<SavedScrambleSlot, 'id' | 'updatedAt' | 'syncedToCloud'>,
  ): Promise<SavedScrambleSlot> {
    const fb = getFirebaseServices();
    const now = Date.now();

    if (fb && this.isSignedIn()) {
      try {
        const colRef = collection(fb.db, 'profiles', this.profile.id, 'saved_scrambles');
        const docRef = await addDoc(colRef, {
          title: slot.title,
          scrambleNotation: slot.scrambleNotation,
          movesDone: [...slot.movesDone],
          elapsedMs: Math.round(slot.elapsedMs),
          updatedAt: now,
        });

        return {
          id: docRef.id,
          title: slot.title,
          scrambleNotation: slot.scrambleNotation,
          movesDone: [...slot.movesDone],
          elapsedMs: Math.round(slot.elapsedMs),
          updatedAt: now,
          syncedToCloud: true,
        };
      } catch {
        // Fallback to local storage if offline
      }
    }

    const localSlot: SavedScrambleSlot = {
      id: `local-${now}-${Math.random().toString(36).slice(2, 6)}`,
      title: slot.title,
      scrambleNotation: slot.scrambleNotation,
      movesDone: [...slot.movesDone],
      elapsedMs: Math.round(slot.elapsedMs),
      updatedAt: now,
      syncedToCloud: false,
    };
    const existing = this.loadLocalSaves();
    existing.unshift(localSlot);
    this.writeLocalSaves(existing.slice(0, 30));
    return localSlot;
  }

  public async listSavedScrambles(): Promise<SavedScrambleSlot[]> {
    const fb = getFirebaseServices();
    if (fb && this.isSignedIn()) {
      try {
        const colRef = collection(fb.db, 'profiles', this.profile.id, 'saved_scrambles');
        const q = query(colRef, orderBy('updatedAt', 'desc'), fbLimit(30));
        const snap = await getDocs(q);

        return snap.docs.map((d) => {
          const row = d.data();
          return {
            id: d.id,
            title: String(row.title ?? 'Saved Scramble'),
            scrambleNotation: String(row.scrambleNotation ?? ''),
            movesDone: Array.isArray(row.movesDone) ? (row.movesDone as MoveId[]) : [],
            elapsedMs: Number(row.elapsedMs ?? 0),
            updatedAt: Number(row.updatedAt ?? Date.now()),
            syncedToCloud: true,
          };
        });
      } catch {
        // Fallback to local saves
      }
    }
    return this.loadLocalSaves();
  }

  public async deleteSavedScramble(id: string): Promise<void> {
    const fb = getFirebaseServices();
    if (fb && this.isSignedIn() && !id.startsWith('local-')) {
      try {
        await deleteDoc(doc(fb.db, 'profiles', this.profile.id, 'saved_scrambles', id));
        return;
      } catch {
        // ignore
      }
    }
    const next = this.loadLocalSaves().filter((s) => s.id !== id);
    this.writeLocalSaves(next);
  }

  public async syncSolveRecord(record: SolveRecord): Promise<void> {
    const fb = getFirebaseServices();
    if (!fb || !this.isSignedIn()) return;

    try {
      const recordsCol = collection(fb.db, 'profiles', this.profile.id, 'solve_records');
      await addDoc(recordsCol, {
        timeMs: record.timeMs,
        moves: record.moves,
        tps: record.tps,
        scramble: record.scramble,
        createdAt: Date.now(),
      });

      const newBest =
        this.profile.bestMs === null || record.timeMs < this.profile.bestMs
          ? record.timeMs
          : this.profile.bestMs;
      this.profile.bestMs = newBest;
      this.profile.solvesCount += 1;

      await updateDoc(doc(fb.db, 'profiles', this.profile.id), {
        bestMs: newBest,
        solvesCount: this.profile.solvesCount,
        updatedAt: Date.now(),
      });
    } catch {
      // ignore offline sync error
    }
  }

  public async syncKeybindsToCloud(overrides: StoredOverrides): Promise<void> {
    const fb = getFirebaseServices();
    if (!fb || !this.isSignedIn()) return;
    try {
      await updateDoc(doc(fb.db, 'profiles', this.profile.id), {
        keybinds: overrides,
        updatedAt: Date.now(),
      });
    } catch {
      // ignore
    }
  }

  public async fetchCloudKeybinds(): Promise<StoredOverrides | null> {
    const fb = getFirebaseServices();
    if (!fb || !this.isSignedIn()) return null;
    try {
      const snap = await getDoc(doc(fb.db, 'profiles', this.profile.id));
      if (!snap.exists()) return null;
      return (snap.data().keybinds as StoredOverrides) ?? null;
    } catch {
      return null;
    }
  }

  public async applyRankedMatchResult(
    won: boolean,
    eloDelta: number,
    timeMs: number | null,
  ): Promise<UserProfile> {
    const fb = getFirebaseServices();
    if (fb && this.isSignedIn()) {
      try {
        const profileRef = doc(fb.db, 'profiles', this.profile.id);
        const updated = await runTransaction(fb.db, async (tx) => {
          const snap = await tx.get(profileRef);
          const cur = snap.exists() ? snap.data() : {};
          const curElo = Number(cur.elo ?? this.profile.elo ?? 1000);
          const curWins = Number(cur.wins ?? this.profile.wins ?? 0);
          const curLosses = Number(cur.losses ?? this.profile.losses ?? 0);
          const curBest = typeof cur.bestMs === 'number' ? cur.bestMs : null;
          const curSolves = Number(cur.solvesCount ?? this.profile.solvesCount ?? 0);

          const nextElo = Math.max(100, curElo + eloDelta);
          const nextWins = curWins + (won ? 1 : 0);
          const nextLosses = curLosses + (won ? 0 : 1);
          const nextBest =
            timeMs !== null && (curBest === null || timeMs < curBest) ? timeMs : curBest;
          const nextSolves = timeMs !== null ? curSolves + 1 : curSolves;

          tx.set(
            profileRef,
            {
              username: String(cur.username ?? this.profile.username),
              usernameLower: String(cur.usernameLower ?? this.profile.username.toLowerCase()),
              email: String(cur.email ?? this.profile.email),
              elo: nextElo,
              wins: nextWins,
              losses: nextLosses,
              bestMs: nextBest,
              solvesCount: nextSolves,
              updatedAt: Date.now(),
            },
            { merge: true },
          );

          return {
            id: this.profile.id,
            username: String(cur.username ?? this.profile.username),
            email: String(cur.email ?? this.profile.email),
            elo: nextElo,
            wins: nextWins,
            losses: nextLosses,
            bestMs: nextBest,
            solvesCount: nextSolves,
            isGuest: false,
          } satisfies UserProfile;
        });

        this.profile = updated;
        this.onProfileChange?.(this.profile);
        return this.profile;
      } catch {
        // Fall through to local update if offline
      }
    }

    // Local guest ELO update
    this.profile = {
      ...this.profile,
      elo: Math.max(100, this.profile.elo + eloDelta),
      wins: this.profile.wins + (won ? 1 : 0),
      losses: this.profile.losses + (won ? 0 : 1),
      bestMs:
        timeMs !== null && (this.profile.bestMs === null || timeMs < this.profile.bestMs)
          ? timeMs
          : this.profile.bestMs,
    };
    this.saveGuestProfile(this.profile);
    this.onProfileChange?.(this.profile);
    return this.profile;
  }

  public async getLeaderboard(maxRows = 20): Promise<UserProfile[]> {
    const fb = getFirebaseServices();
    if (fb) {
      try {
        const q = query(collection(fb.db, 'profiles'), orderBy('elo', 'desc'), fbLimit(maxRows));
        const snap = await getDocs(q);
        if (!snap.empty) {
          return snap.docs.map((d) => {
            const row = d.data();
            return {
              id: d.id,
              username: String(row.username ?? 'Cuber'),
              email: '',
              elo: Number(row.elo ?? 1000),
              wins: Number(row.wins ?? 0),
              losses: Number(row.losses ?? 0),
              bestMs: typeof row.bestMs === 'number' ? row.bestMs : null,
              solvesCount: Number(row.solvesCount ?? 0),
            };
          });
        }
      } catch {
        // Fallback to demo leaderboard
      }
    }

    // Offline/demo leaderboard including local player
    const demo: UserProfile[] = [
      { id: 'bot-1', username: 'SpeedBot_Master', email: '', elo: 1740, wins: 42, losses: 11, bestMs: 11840, solvesCount: 90 },
      { id: 'bot-2', username: 'CFOP_Ninja', email: '', elo: 1460, wins: 29, losses: 14, bestMs: 16420, solvesCount: 62 },
      { id: 'bot-3', username: 'RouxRunner', email: '', elo: 1210, wins: 18, losses: 15, bestMs: 22910, solvesCount: 44 },
      { id: 'bot-4', username: 'CubeRookie', email: '', elo: 940, wins: 8, losses: 12, bestMs: 38500, solvesCount: 25 },
      this.profile,
    ];
    return demo.sort((a, b) => b.elo - a.elo);
  }

  private async fetchProfileFromCloud(
    userId: string,
    email: string,
    fallbackUsername?: string,
  ): Promise<void> {
    const fb = getFirebaseServices();
    if (!fb) return;

    try {
      const profileRef = doc(fb.db, 'profiles', userId);
      const snap = await getDoc(profileRef);

      if (snap.exists()) {
        const data = snap.data();
        this.profile = {
          id: userId,
          username: String(data.username ?? fallbackUsername ?? email.split('@')[0] ?? 'Cuber'),
          email: String(data.email ?? email),
          elo: Number(data.elo ?? 1000),
          wins: Number(data.wins ?? 0),
          losses: Number(data.losses ?? 0),
          bestMs: typeof data.bestMs === 'number' ? data.bestMs : null,
          solvesCount: Number(data.solvesCount ?? 0),
          isGuest: false,
        };
      } else {
        const desiredName = fallbackUsername || email.split('@')[0] || 'Cuber';
        const now = Date.now();
        await setDoc(profileRef, {
          username: desiredName,
          usernameLower: desiredName.toLowerCase(),
          email,
          elo: 1000,
          wins: 0,
          losses: 0,
          bestMs: null,
          solvesCount: 0,
          keybinds: {},
          updatedAt: now,
        });
        this.profile = {
          id: userId,
          username: desiredName,
          email,
          elo: 1000,
          wins: 0,
          losses: 0,
          bestMs: null,
          solvesCount: 0,
          isGuest: false,
        };
      }
      this.onProfileChange?.(this.profile);
    } catch {
      // Keep current profile on transient error
    }
  }

  private loadGuestProfile(): UserProfile {
    try {
      const raw = localStorage.getItem(GUEST_PROFILE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as UserProfile;
        if (parsed && parsed.username) return { ...parsed, isGuest: true };
      }
    } catch {
      // ignore
    }
    const created: UserProfile = {
      id: `guest-${Math.random().toString(36).slice(2, 9)}`,
      username: `Guest_${Math.floor(1000 + Math.random() * 9000)}`,
      email: '',
      elo: 1000,
      wins: 0,
      losses: 0,
      bestMs: null,
      solvesCount: 0,
      isGuest: true,
    };
    this.saveGuestProfile(created);
    return created;
  }

  private saveGuestProfile(profile: UserProfile): void {
    try {
      localStorage.setItem(GUEST_PROFILE_KEY, JSON.stringify(profile));
    } catch {
      // ignore
    }
  }

  private loadLocalSaves(): SavedScrambleSlot[] {
    try {
      const raw = localStorage.getItem(LOCAL_SAVES_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  private writeLocalSaves(slots: SavedScrambleSlot[]): void {
    try {
      localStorage.setItem(LOCAL_SAVES_KEY, JSON.stringify(slots));
    } catch {
      // ignore
    }
  }
}
