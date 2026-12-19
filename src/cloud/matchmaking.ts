import {
  get,
  onChildAdded,
  onDisconnect,
  onValue,
  push,
  ref,
  remove,
  set,
  update,
  type Unsubscribe,
} from 'firebase/database';
import { CubeState, generateScramble } from '../core/cubeState';
import { getInverseMove, parseNotation } from '../core/moves';
import { computeEloDelta } from '../core/rank';
import type { MoveId, UserProfile } from '../core/types';
import { getFirebaseServices } from './firebaseClient';

export type MatchPhase = 'idle' | 'searching' | 'waiting_room' | 'countdown' | 'playing' | 'finished';
export type MatchMode = 'ranked' | 'private' | 'bot';

export interface OpponentSnapshot {
  id: string;
  username: string;
  elo: number;
  moves: number;
  finishedMs: number | null;
  cubeState: CubeState;
}

export interface MatchSessionState {
  phase: MatchPhase;
  mode: MatchMode;
  roomCode: string;
  scramble: string;
  countdownSec: number;
  opponent: OpponentSnapshot | null;
  myFinishedMs: number | null;
  winnerId: string | null;
  eloDelta: number;
}

export interface MatchmakingCallbacks {
  onStateChange: (state: MatchSessionState) => void;
  onStartRace: (scrambleNotation: string) => void;
  onMatchFinished: (result: {
    won: boolean;
    eloDelta: number;
    myTimeMs: number | null;
    opponentTimeMs: number | null;
    mode: MatchMode;
  }) => void;
}

interface PlayerBrief {
  id: string;
  username: string;
  elo: number;
  joinedAt?: number;
}

interface MatchInvitePayload {
  roomCode: string;
  scramble: string;
  opponent: PlayerBrief;
  createdAt: number;
}

function randomRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 6; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

function sanitizeKey(id: string): string {
  return id.replace(/[.#$[\]/]/g, '_');
}

/**
 * Manages 1v1 Realtime Speedcubing Matches:
 * - Ranked Quick Match via Firebase Realtime Database queue + rooms
 * - Private 6-char Room Code matches with friends
 * - Built-in Local Practice Bot 1v1 fallback for instant offline/solo testing
 */
export class MatchmakingManager {
  private callbacks: MatchmakingCallbacks;
  private queueUnsubs: Unsubscribe[] = [];
  private roomUnsubs: Unsubscribe[] = [];
  private activeQueueKey: string | null = null;
  private activeRoomCode: string | null = null;
  private countdownTimer: number | null = null;
  private botTimer: number | null = null;
  private raceStartPerf = 0;
  private myProfile: UserProfile | null = null;

  private state: MatchSessionState = {
    phase: 'idle',
    mode: 'ranked',
    roomCode: '',
    scramble: '',
    countdownSec: 0,
    opponent: null,
    myFinishedMs: null,
    winnerId: null,
    eloDelta: 0,
  };

  constructor(callbacks: MatchmakingCallbacks) {
    this.callbacks = callbacks;
  }

  public getState(): MatchSessionState {
    return this.state;
  }

  public isActive(): boolean {
    return this.state.phase !== 'idle';
  }

  public isPlaying(): boolean {
    return this.state.phase === 'playing';
  }

  /** Start Ranked Quick Match using Firebase Realtime Database queue */
  public async startRankedQuickMatch(profile: UserProfile): Promise<{ ok: boolean; error?: string }> {
    const rtdb = getFirebaseServices()?.rtdb;
    if (!rtdb) {
      return { ok: false, error: 'Máy chủ online hiện chưa sẵn sàng — hãy thử đấu với Bot 1v1!' };
    }

    this.leaveMatch();
    this.myProfile = profile;
    this.updateState({
      phase: 'searching',
      mode: 'ranked',
      roomCode: '',
      scramble: '',
      opponent: null,
      myFinishedMs: null,
      winnerId: null,
      eloDelta: 0,
    });

    const myKey = sanitizeKey(profile.id);
    this.activeQueueKey = myKey;
    const myQueueRef = ref(rtdb, `queue/${myKey}`);
    const myInviteRef = ref(rtdb, `matchInvites/${myKey}`);
    const queueRef = ref(rtdb, 'queue');

    try {
      await remove(myInviteRef);
      await set(myQueueRef, {
        id: profile.id,
        username: profile.username,
        elo: profile.elo,
        joinedAt: Date.now(),
      });
      void onDisconnect(myQueueRef).remove();
      void onDisconnect(myInviteRef).remove();
    } catch {
      this.leaveMatch();
      return { ok: false, error: 'Không thể kết nối hàng đợi ghép trận.' };
    }

    // Listen for incoming match invite from the elected host
    const unsubInvite = onValue(myInviteRef, (snap) => {
      if (this.state.phase !== 'searching') return;
      const invite = snap.val() as MatchInvitePayload | null;
      if (!invite || !invite.roomCode || !invite.scramble || !invite.opponent) return;
      // Ignore stale invites older than 60 seconds
      if (Date.now() - Number(invite.createdAt ?? 0) > 60_000) return;

      void remove(myInviteRef);
      this.cleanupQueue();
      void this.joinRoomInternal(profile, invite.roomCode, 'ranked', invite.scramble, invite.opponent, false);
    });
    this.queueUnsubs.push(unsubInvite);

    // Watch queue for another player; lexicographically smaller ID creates room & invites opponent
    let matchingInFlight = false;
    const unsubQueue = onValue(queueRef, (snap) => {
      if (this.state.phase !== 'searching' || matchingInFlight) return;
      const val = snap.val() as Record<string, PlayerBrief> | null;
      if (!val) return;

      const cutoff = Date.now() - 5 * 60_000;
      const players = Object.values(val).filter(
        (p) => p && p.id && Number(p.joinedAt ?? Date.now()) > cutoff,
      );
      if (players.length < 2) return;

      players.sort((a, b) => a.id.localeCompare(b.id));
      const p1 = players[0];
      const p2 = players[1];

      if (p1.id === profile.id) {
        matchingInFlight = true;
        const roomCode = randomRoomCode();
        const scramble = generateScramble(20).notation;
        const roomRef = ref(rtdb, `rooms/${roomCode}`);
        const p2Key = sanitizeKey(p2.id);

        void (async () => {
          try {
            await set(roomRef, {
              mode: 'ranked',
              scramble,
              status: 'starting',
              hostId: p1.id,
              createdAt: Date.now(),
              players: {
                [sanitizeKey(p1.id)]: { id: p1.id, username: p1.username, elo: p1.elo },
                [p2Key]: { id: p2.id, username: p2.username, elo: p2.elo },
              },
            });
            await set(ref(rtdb, `matchInvites/${p2Key}`), {
              roomCode,
              scramble,
              opponent: { id: p1.id, username: p1.username, elo: p1.elo },
              createdAt: Date.now(),
            });
            this.cleanupQueue();
            await this.joinRoomInternal(profile, roomCode, 'ranked', scramble, p2, true);
          } catch {
            matchingInFlight = false;
          }
        })();
      }
    });
    this.queueUnsubs.push(unsubQueue);

    return { ok: true };
  }

  /** Create a 6-character Private Room to play 1v1 with a friend */
  public async createPrivateRoom(profile: UserProfile): Promise<{ ok: boolean; roomCode?: string; error?: string }> {
    const rtdb = getFirebaseServices()?.rtdb;
    if (!rtdb) {
      return { ok: false, error: 'Máy chủ online hiện chưa sẵn sàng để tạo phòng.' };
    }
    this.leaveMatch();
    this.myProfile = profile;
    const roomCode = randomRoomCode();
    const scramble = generateScramble(20).notation;

    try {
      const roomRef = ref(rtdb, `rooms/${roomCode}`);
      await set(roomRef, {
        mode: 'private',
        scramble,
        status: 'waiting',
        hostId: profile.id,
        createdAt: Date.now(),
        players: {
          [sanitizeKey(profile.id)]: {
            id: profile.id,
            username: profile.username,
            elo: profile.elo,
          },
        },
      });
      void onDisconnect(roomRef).remove();
    } catch {
      return { ok: false, error: 'Không thể tạo phòng online. Vui lòng thử lại.' };
    }

    await this.joinRoomInternal(profile, roomCode, 'private', scramble, null, true);
    return { ok: true, roomCode };
  }

  /** Join an existing 6-character Private Room */
  public async joinPrivateRoom(profile: UserProfile, rawCode: string): Promise<{ ok: boolean; error?: string }> {
    const rtdb = getFirebaseServices()?.rtdb;
    if (!rtdb) {
      return { ok: false, error: 'Máy chủ online hiện chưa sẵn sàng để vào phòng.' };
    }
    const code = rawCode.trim().toUpperCase();
    if (code.length < 4) return { ok: false, error: 'Mã phòng không hợp lệ.' };

    try {
      const roomRef = ref(rtdb, `rooms/${code}`);
      const snap = await get(roomRef);
      if (!snap.exists()) {
        return { ok: false, error: 'Không tìm thấy phòng với mã này.' };
      }

      const roomData = snap.val() as {
        scramble?: string;
        status?: string;
        players?: Record<string, PlayerBrief>;
      };
      if (roomData.status && roomData.status !== 'waiting') {
        return { ok: false, error: 'Phòng này đã bắt đầu hoặc đã kết thúc.' };
      }

      const existingPlayers = Object.values(roomData.players ?? {});
      const host = existingPlayers.find((p) => p && p.id !== profile.id) ?? null;

      this.leaveMatch();
      this.myProfile = profile;

      const myKey = sanitizeKey(profile.id);
      await update(roomRef, {
        [`players/${myKey}`]: {
          id: profile.id,
          username: profile.username,
          elo: profile.elo,
        },
        status: 'starting',
      });

      const scramble = roomData.scramble || generateScramble(20).notation;
      await this.joinRoomInternal(profile, code, 'private', scramble, host, false);
      return { ok: true };
    } catch {
      return { ok: false, error: 'Không thể tham gia phòng. Vui lòng thử lại.' };
    }
  }

  /** Instant 1v1 match against a live CubeBot (great for testing & offline practice!) */
  public startBotMatch(profile: UserProfile, botElo = 1050): void {
    this.leaveMatch();
    this.myProfile = profile;

    const scramble = generateScramble(12);
    const botSolution = [...scramble.quarterMoves].reverse().map(getInverseMove);
    const oppCube = new CubeState();
    oppCube.applyMoves(scramble.quarterMoves);

    const botName =
      botElo >= 1500 ? 'DiamondBot_AI' : botElo >= 1200 ? 'GoldBot_AI' : 'SilverBot_AI';

    this.updateState({
      phase: 'countdown',
      mode: 'bot',
      roomCode: 'BOT-1V1',
      scramble: scramble.notation,
      countdownSec: 3,
      opponent: {
        id: `bot-${botElo}`,
        username: botName,
        elo: botElo,
        moves: 0,
        finishedMs: null,
        cubeState: oppCube,
      },
      myFinishedMs: null,
      winnerId: null,
      eloDelta: 0,
    });

    this.runCountdown(() => {
      this.callbacks.onStartRace(scramble.notation);
      this.raceStartPerf = performance.now();
      this.updateState({ phase: 'playing' });

      const baseInterval = Math.max(420, 1850 - (botElo - 800) * 1.1);
      let idx = 0;

      const stepBot = () => {
        if (this.state.phase !== 'playing' || !this.state.opponent) return;
        if (idx >= botSolution.length) {
          const finishMs = Math.round(performance.now() - this.raceStartPerf);
          this.handleOpponentFinished(finishMs);
          return;
        }

        const m = botSolution[idx++];
        this.state.opponent.cubeState.applyMove(m);
        this.state.opponent.moves += 1;
        this.emit();

        if (idx >= botSolution.length && this.state.opponent.cubeState.isSolved()) {
          const finishMs = Math.round(performance.now() - this.raceStartPerf);
          this.handleOpponentFinished(finishMs);
          return;
        }

        const jitter = baseInterval * (0.72 + Math.random() * 0.56);
        this.botTimer = window.setTimeout(stepBot, jitter);
      };

      this.botTimer = window.setTimeout(stepBot, 900);
    });
  }

  /** Broadcast my move to opponent during an online match */
  public sendMyMove(moveId: MoveId): void {
    if (this.state.phase !== 'playing' || !this.activeRoomCode || !this.myProfile) return;
    const rtdb = getFirebaseServices()?.rtdb;
    if (!rtdb) return;

    void push(ref(rtdb, `rooms/${this.activeRoomCode}/moves`), {
      playerId: this.myProfile.id,
      moveId,
      ts: Date.now(),
    });
  }

  /** Notify match manager that I just solved the cube! */
  public reportMySolve(timeMs: number): void {
    if (this.state.phase !== 'playing' || !this.myProfile) return;

    const rtdb = getFirebaseServices()?.rtdb;
    if (rtdb && this.activeRoomCode) {
      const myKey = sanitizeKey(this.myProfile.id);
      void set(ref(rtdb, `rooms/${this.activeRoomCode}/finished/${myKey}`), {
        playerId: this.myProfile.id,
        timeMs: Math.round(timeMs),
      });
    }

    this.finalizeMatch(this.myProfile.id, timeMs, this.state.opponent?.finishedMs ?? null);
  }

  public leaveMatch(): void {
    this.cleanupQueue();
    this.cleanupRoom();
    if (this.countdownTimer !== null) {
      window.clearInterval(this.countdownTimer);
      this.countdownTimer = null;
    }
    if (this.botTimer !== null) {
      window.clearTimeout(this.botTimer);
      this.botTimer = null;
    }
    this.updateState({
      phase: 'idle',
      roomCode: '',
      scramble: '',
      countdownSec: 0,
      opponent: null,
      myFinishedMs: null,
      winnerId: null,
      eloDelta: 0,
    });
  }

  private async joinRoomInternal(
    profile: UserProfile,
    roomCode: string,
    mode: 'ranked' | 'private',
    initialScramble: string,
    knownOpponent: PlayerBrief | null,
    isHost: boolean,
  ): Promise<void> {
    const rtdb = getFirebaseServices()?.rtdb;
    if (!rtdb) return;

    this.activeRoomCode = roomCode;
    let countdownStarted = false;

    const startRaceWithOpponent = (opp: PlayerBrief, scramble: string) => {
      if (countdownStarted || this.state.phase === 'playing' || this.state.phase === 'finished') {
        return;
      }
      countdownStarted = true;
      this.updateState({
        phase: 'countdown',
        mode,
        roomCode,
        scramble,
        countdownSec: 3,
        opponent: this.makeOpponentSnapshot(opp, scramble),
      });
      this.runCountdown(() => {
        this.callbacks.onStartRace(scramble);
        this.raceStartPerf = performance.now();
        this.updateState({ phase: 'playing' });
      });
    };

    if (knownOpponent && initialScramble) {
      startRaceWithOpponent(knownOpponent, initialScramble);
    } else {
      this.updateState({
        phase: 'waiting_room',
        mode,
        roomCode,
        scramble: initialScramble,
        opponent: null,
      });
    }

    const roomRef = ref(rtdb, `rooms/${roomCode}`);
    const unsubRoom = onValue(roomRef, (snap) => {
      const data = snap.val() as {
        scramble?: string;
        status?: string;
        players?: Record<string, PlayerBrief>;
      } | null;
      if (!data) return;

      const players = Object.values(data.players ?? {});
      const other = players.find((p) => p && p.id !== profile.id);
      const scramble = data.scramble || this.state.scramble || initialScramble;

      if (other && (data.status === 'starting' || isHost)) {
        if (isHost && data.status === 'waiting') {
          void update(roomRef, { status: 'starting', scramble });
        }
        startRaceWithOpponent(other, scramble);
      }
    });
    this.roomUnsubs.push(unsubRoom);

    const movesRef = ref(rtdb, `rooms/${roomCode}/moves`);
    const unsubMoves = onChildAdded(movesRef, (snap) => {
      const payload = snap.val() as { playerId?: string; moveId?: MoveId } | null;
      if (!payload || payload.playerId === profile.id || !payload.moveId || !this.state.opponent) {
        return;
      }
      this.state.opponent.cubeState.applyMove(payload.moveId);
      this.state.opponent.moves += 1;
      this.emit();
    });
    this.roomUnsubs.push(unsubMoves);

    const finishedRef = ref(rtdb, `rooms/${roomCode}/finished`);
    const unsubFinished = onChildAdded(finishedRef, (snap) => {
      const payload = snap.val() as { playerId?: string; timeMs?: number } | null;
      if (!payload || payload.playerId === profile.id) return;
      this.handleOpponentFinished(Number(payload.timeMs) || 0);
    });
    this.roomUnsubs.push(unsubFinished);
  }

  private makeOpponentSnapshot(info: PlayerBrief, scramble: string): OpponentSnapshot {
    const cube = new CubeState();
    if (scramble) {
      try {
        cube.applyMoves(parseNotation(scramble));
      } catch {
        // ignore invalid scramble
      }
    }
    return {
      id: info.id,
      username: info.username,
      elo: info.elo,
      moves: 0,
      finishedMs: null,
      cubeState: cube,
    };
  }

  private runCountdown(onGo: () => void): void {
    if (this.countdownTimer !== null) window.clearInterval(this.countdownTimer);
    let sec = 3;
    this.updateState({ countdownSec: sec });

    this.countdownTimer = window.setInterval(() => {
      sec -= 1;
      if (sec <= 0) {
        if (this.countdownTimer !== null) {
          window.clearInterval(this.countdownTimer);
          this.countdownTimer = null;
        }
        this.updateState({ countdownSec: 0 });
        onGo();
      } else {
        this.updateState({ countdownSec: sec });
      }
    }, 850);
  }

  private handleOpponentFinished(oppTimeMs: number): void {
    if (!this.state.opponent || this.state.phase !== 'playing') return;
    this.state.opponent.finishedMs = oppTimeMs;
    this.finalizeMatch(this.state.opponent.id, null, oppTimeMs);
  }

  private finalizeMatch(winnerId: string, myTimeMs: number | null, oppTimeMs: number | null): void {
    if (this.state.phase === 'finished' || !this.myProfile) return;
    if (this.botTimer !== null) {
      window.clearTimeout(this.botTimer);
      this.botTimer = null;
    }

    const won = winnerId === this.myProfile.id;
    const oppElo = this.state.opponent?.elo ?? 1000;
    const isRated = this.state.mode === 'ranked' || this.state.mode === 'bot';
    const eloDelta = isRated
      ? computeEloDelta(this.myProfile.elo, oppElo, won ? 1 : 0, this.myProfile.wins + this.myProfile.losses)
      : 0;

    this.updateState({
      phase: 'finished',
      myFinishedMs: myTimeMs,
      winnerId,
      eloDelta,
    });

    this.callbacks.onMatchFinished({
      won,
      eloDelta,
      myTimeMs,
      opponentTimeMs: oppTimeMs,
      mode: this.state.mode,
    });
  }

  private cleanupQueue(): void {
    for (const unsub of this.queueUnsubs) {
      unsub();
    }
    this.queueUnsubs = [];

    if (this.activeQueueKey) {
      const rtdb = getFirebaseServices()?.rtdb;
      if (rtdb) {
        void remove(ref(rtdb, `queue/${this.activeQueueKey}`));
      }
      this.activeQueueKey = null;
    }
  }

  private cleanupRoom(): void {
    for (const unsub of this.roomUnsubs) {
      unsub();
    }
    this.roomUnsubs = [];
    this.activeRoomCode = null;
  }

  private updateState(patch: Partial<MatchSessionState>): void {
    this.state = { ...this.state, ...patch };
    this.emit();
  }

  private emit(): void {
    this.callbacks.onStateChange({ ...this.state });
  }
}
