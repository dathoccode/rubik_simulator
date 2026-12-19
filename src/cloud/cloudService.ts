import type { MoveId, SavedScrambleSlot, SolveRecord, UserProfile } from '../core/types';
import type { StoredOverrides } from '../input/keymaps';
import { getSupabaseClient } from './supabaseClient';

const LOCAL_SAVES_KEY = 'cubezero.saved_scrambles.v1';
const GUEST_PROFILE_KEY = 'cubezero.guest_profile.v1';

export class CloudService {
  private profile: UserProfile;
  private onProfileChange?: (profile: UserProfile) => void;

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
    const sb = getSupabaseClient();
    if (!sb) return this.profile;

    try {
      const { data } = await sb.auth.getSession();
      if (data.session?.user) {
        await this.fetchProfileFromCloud(data.session.user.id, data.session.user.email ?? '');
      }
      sb.auth.onAuthStateChange((_event, session) => {
        if (session?.user) {
          void this.fetchProfileFromCloud(session.user.id, session.user.email ?? '');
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
    const sb = getSupabaseClient();
    if (!sb) return { ok: false, error: 'Hệ thống tài khoản online hiện chưa sẵn sàng.' };

    const cleanUser = username.trim();
    const cleanEmail = email.trim().toLowerCase();
    if (cleanUser.length < 3) return { ok: false, error: 'Username cần ít nhất 3 ký tự.' };
    if (password.length < 6) return { ok: false, error: 'Mật khẩu cần ít nhất 6 ký tự.' };

    const { data, error } = await sb.auth.signUp({
      email: cleanEmail,
      password,
      options: {
        data: { username: cleanUser },
      },
    });

    if (error) return { ok: false, error: error.message };

    if (data.session && data.user) {
      await this.fetchProfileFromCloud(data.user.id, cleanEmail, cleanUser);
      return { ok: true };
    }

    return { ok: true, needsEmailConfirm: true };
  }

  /** Sign in with EITHER Username OR Email + Password */
  public async signIn(identifier: string, password: string): Promise<{ ok: boolean; error?: string }> {
    const sb = getSupabaseClient();
    if (!sb) return { ok: false, error: 'Hệ thống tài khoản online hiện chưa sẵn sàng.' };

    let email = identifier.trim();
    if (!email.includes('@')) {
      const { data: resolvedEmail, error: rpcErr } = await sb.rpc('get_email_by_username', {
        p_username: email,
      });
      if (rpcErr || !resolvedEmail) {
        return { ok: false, error: 'Không tìm thấy tài khoản với username này.' };
      }
      email = String(resolvedEmail);
    }

    const { data, error } = await sb.auth.signInWithPassword({ email, password });
    if (error) return { ok: false, error: error.message };

    if (data.user) {
      await this.fetchProfileFromCloud(data.user.id, data.user.email ?? email);
    }
    return { ok: true };
  }

  public async signOut(): Promise<void> {
    const sb = getSupabaseClient();
    if (sb) {
      await sb.auth.signOut();
    }
    this.profile = this.loadGuestProfile();
    this.onProfileChange?.(this.profile);
  }

  public async saveScrambleSlot(slot: Omit<SavedScrambleSlot, 'id' | 'updatedAt' | 'syncedToCloud'>): Promise<SavedScrambleSlot> {
    const sb = getSupabaseClient();
    const now = Date.now();

    if (sb && this.isSignedIn()) {
      const { data, error } = await sb
        .from('saved_scrambles')
        .insert({
          user_id: this.profile.id,
          title: slot.title,
          scramble_notation: slot.scrambleNotation,
          moves_done: slot.movesDone,
          elapsed_ms: Math.round(slot.elapsedMs),
        })
        .select()
        .single();

      if (!error && data) {
        return {
          id: data.id,
          title: data.title,
          scrambleNotation: data.scramble_notation,
          movesDone: Array.isArray(data.moves_done) ? (data.moves_done as MoveId[]) : [],
          elapsedMs: data.elapsed_ms ?? 0,
          updatedAt: new Date(data.updated_at).getTime(),
          syncedToCloud: true,
        };
      }
    }

    // Local storage fallback for Guest or offline mode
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
    const sb = getSupabaseClient();
    if (sb && this.isSignedIn()) {
      const { data, error } = await sb
        .from('saved_scrambles')
        .select('*')
        .eq('user_id', this.profile.id)
        .order('updated_at', { ascending: false })
        .limit(30);

      if (!error && data) {
        return data.map((row) => ({
          id: row.id,
          title: row.title,
          scrambleNotation: row.scramble_notation,
          movesDone: Array.isArray(row.moves_done) ? (row.moves_done as MoveId[]) : [],
          elapsedMs: row.elapsed_ms ?? 0,
          updatedAt: new Date(row.updated_at).getTime(),
          syncedToCloud: true,
        }));
      }
    }
    return this.loadLocalSaves();
  }

  public async deleteSavedScramble(id: string): Promise<void> {
    const sb = getSupabaseClient();
    if (sb && this.isSignedIn() && !id.startsWith('local-')) {
      await sb.from('saved_scrambles').delete().eq('id', id).eq('user_id', this.profile.id);
      return;
    }
    const next = this.loadLocalSaves().filter((s) => s.id !== id);
    this.writeLocalSaves(next);
  }

  public async syncSolveRecord(record: SolveRecord): Promise<void> {
    const sb = getSupabaseClient();
    if (!sb || !this.isSignedIn()) return;

    try {
      await sb.from('solve_records').insert({
        user_id: this.profile.id,
        time_ms: record.timeMs,
        moves: record.moves,
        tps: record.tps,
        scramble: record.scramble,
      });

      const newBest =
        this.profile.bestMs === null || record.timeMs < this.profile.bestMs
          ? record.timeMs
          : this.profile.bestMs;
      this.profile.bestMs = newBest;
      this.profile.solvesCount += 1;

      await sb
        .from('profiles')
        .update({
          best_ms: newBest,
          solves_count: this.profile.solvesCount,
          updated_at: new Date().toISOString(),
        })
        .eq('id', this.profile.id);
    } catch {
      // ignore offline sync error
    }
  }

  public async syncKeybindsToCloud(overrides: StoredOverrides): Promise<void> {
    const sb = getSupabaseClient();
    if (!sb || !this.isSignedIn()) return;
    try {
      await sb
        .from('profiles')
        .update({ keybinds: overrides, updated_at: new Date().toISOString() })
        .eq('id', this.profile.id);
    } catch {
      // ignore
    }
  }

  public async fetchCloudKeybinds(): Promise<StoredOverrides | null> {
    const sb = getSupabaseClient();
    if (!sb || !this.isSignedIn()) return null;
    try {
      const { data } = await sb
        .from('profiles')
        .select('keybinds')
        .eq('id', this.profile.id)
        .single();
      return (data?.keybinds as StoredOverrides) ?? null;
    } catch {
      return null;
    }
  }

  public async applyRankedMatchResult(
    won: boolean,
    eloDelta: number,
    timeMs: number | null,
  ): Promise<UserProfile> {
    const sb = getSupabaseClient();
    if (sb && this.isSignedIn()) {
      const { data, error } = await sb.rpc('apply_ranked_result', {
        p_won: won,
        p_elo_delta: eloDelta,
        p_time_ms: timeMs,
      });
      if (!error && data) {
        this.profile = {
          id: data.id,
          username: data.username,
          email: data.email,
          elo: data.elo,
          wins: data.wins,
          losses: data.losses,
          bestMs: data.best_ms,
          solvesCount: data.solves_count,
          isGuest: false,
        };
        this.onProfileChange?.(this.profile);
        return this.profile;
      }
    }

    // Local guest ELO update (persisted locally so Guest/Bot matches feel rewarding!)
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

  public async getLeaderboard(limit = 20): Promise<UserProfile[]> {
    const sb = getSupabaseClient();
    if (sb) {
      const { data, error } = await sb
        .from('profiles')
        .select('id, username, email, elo, wins, losses, best_ms, solves_count')
        .order('elo', { ascending: false })
        .limit(limit);

      if (!error && data && data.length > 0) {
        return data.map((row) => ({
          id: row.id,
          username: row.username,
          email: row.email,
          elo: row.elo,
          wins: row.wins,
          losses: row.losses,
          bestMs: row.best_ms,
          solvesCount: row.solves_count,
        }));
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
    const sb = getSupabaseClient();
    if (!sb) return;
    const { data } = await sb.from('profiles').select('*').eq('id', userId).single();
    if (data) {
      this.profile = {
        id: data.id,
        username: data.username,
        email: data.email,
        elo: data.elo,
        wins: data.wins,
        losses: data.losses,
        bestMs: data.best_ms,
        solvesCount: data.solves_count,
        isGuest: false,
      };
    } else {
      this.profile = {
        id: userId,
        username: fallbackUsername || email.split('@')[0] || 'Cuber',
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
