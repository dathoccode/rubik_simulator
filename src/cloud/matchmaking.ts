import type { RealtimeChannel } from '@supabase/supabase-js';
import { CubeState, generateScramble } from '../core/cubeState';
import { getInverseMove, parseNotation } from '../core/moves';
import { computeEloDelta } from '../core/rank';
import type { MoveId, UserProfile } from '../core/types';
import { getSupabaseClient } from './supabaseClient';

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

function randomRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 6; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

/**
 * Manages 1v1 Realtime Speedcubing Matches:
 * - Ranked Quick Match via Supabase Realtime Presence queue + Broadcast room
 * - Private 6-char Room Code matches with friends
 * - Built-in Local Practice Bot 1v1 fallback so 1v1 HUD, live opponent mini-cube,
 *   countdown, and ELO rank progression can be tested immediately even offline!
 */
export class MatchmakingManager {
  private callbacks: MatchmakingCallbacks;
  private queueChannel: RealtimeChannel | null = null;
  private roomChannel: RealtimeChannel | null = null;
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

  /** Start Ranked Quick Match using Supabase Realtime Presence matchmaking queue */
  public async startRankedQuickMatch(profile: UserProfile): Promise<{ ok: boolean; error?: string }> {
    const sb = getSupabaseClient();
    if (!sb) {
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

    const queue = sb.channel('cubezero:ranked-queue', {
      config: { presence: { key: profile.id } },
    });
    this.queueChannel = queue;

    queue.on('broadcast', { event: 'match_found' }, ({ payload }) => {
      if (this.state.phase !== 'searching') return;
      if (payload.p1.id === profile.id || payload.p2.id === profile.id) {
        const opp = payload.p1.id === profile.id ? payload.p2 : payload.p1;
        this.cleanupQueue();
        void this.joinRoomInternal(profile, payload.roomCode, 'ranked', payload.scramble, opp, false);
      }
    });

    queue.on('presence', { event: 'sync' }, () => {
      if (this.state.phase !== 'searching') return;
      const pres = queue.presenceState<{ id: string; username: string; elo: number }>();
      const players = Object.values(pres)
        .flat()
        .filter((p) => p && p.id);

      if (players.length < 2) return;
      // Deterministic host election: lexicographically smaller ID creates room & broadcasts match
      players.sort((a, b) => a.id.localeCompare(b.id));
      const p1 = players[0];
      const p2 = players[1];
      if (p1.id === profile.id) {
        const roomCode = randomRoomCode();
        const scramble = generateScramble(20).notation;
        void queue.send({
          type: 'broadcast',
          event: 'match_found',
          payload: { roomCode, scramble, p1, p2 },
        });
        this.cleanupQueue();
        void this.joinRoomInternal(profile, roomCode, 'ranked', scramble, p2, true);
      }
    });

    queue.subscribe(async (status) => {
      if (status === 'SUBSCRIBED') {
        await queue.track({
          id: profile.id,
          username: profile.username,
          elo: profile.elo,
        });
      }
    });

    return { ok: true };
  }

  /** Create a 6-character Private Room to play 1v1 with a friend */
  public async createPrivateRoom(profile: UserProfile): Promise<{ ok: boolean; roomCode?: string; error?: string }> {
    const sb = getSupabaseClient();
    if (!sb) {
      return { ok: false, error: 'Máy chủ online hiện chưa sẵn sàng để tạo phòng.' };
    }
    this.leaveMatch();
    this.myProfile = profile;
    const roomCode = randomRoomCode();
    const scramble = generateScramble(20).notation;
    await this.joinRoomInternal(profile, roomCode, 'private', scramble, null, true);
    return { ok: true, roomCode };
  }

  /** Join an existing 6-character Private Room */
  public async joinPrivateRoom(profile: UserProfile, rawCode: string): Promise<{ ok: boolean; error?: string }> {
    const sb = getSupabaseClient();
    if (!sb) {
      return { ok: false, error: 'Máy chủ online hiện chưa sẵn sàng để vào phòng.' };
    }
    const code = rawCode.trim().toUpperCase();
    if (code.length < 4) return { ok: false, error: 'Mã phòng không hợp lệ.' };

    this.leaveMatch();
    this.myProfile = profile;
    await this.joinRoomInternal(profile, code, 'private', '', null, false);
    return { ok: true };
  }

  /** Instant 1v1 match against a live CubeBot (great for testing & offline practice!) */
  public startBotMatch(profile: UserProfile, botElo = 1050): void {
    this.leaveMatch();
    this.myProfile = profile;

    // Generate a 12-move scramble so human & bot race briskly and fairly!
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

      // Bot turns ~1 move every 700..1500ms depending on botElo, visibly solving its mini-cube!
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
    if (this.state.phase !== 'playing' || !this.roomChannel || !this.myProfile) return;
    void this.roomChannel.send({
      type: 'broadcast',
      event: 'move',
      payload: { playerId: this.myProfile.id, moveId },
    });
  }

  /** Notify match manager that I just solved the cube! */
  public reportMySolve(timeMs: number): void {
    if (this.state.phase !== 'playing' || !this.myProfile) return;

    if (this.roomChannel) {
      void this.roomChannel.send({
        type: 'broadcast',
        event: 'solved',
        payload: { playerId: this.myProfile.id, timeMs },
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
    knownOpponent: { id: string; username: string; elo: number } | null,
    isHost: boolean,
  ): Promise<void> {
    const sb = getSupabaseClient();
    if (!sb) return;

    this.updateState({
      phase: knownOpponent ? 'countdown' : 'waiting_room',
      mode,
      roomCode,
      scramble: initialScramble,
      opponent: knownOpponent
        ? this.makeOpponentSnapshot(knownOpponent, initialScramble)
        : null,
    });

    const room = sb.channel(`cubezero:room:${roomCode}`, {
      config: { presence: { key: profile.id } },
    });
    this.roomChannel = room;

    room.on('broadcast', { event: 'start_race' }, ({ payload }) => {
      if (this.state.phase === 'playing' || this.state.phase === 'finished') return;
      const oppInfo = payload.p1.id === profile.id ? payload.p2 : payload.p1;
      this.updateState({
        phase: 'countdown',
        scramble: payload.scramble,
        countdownSec: 3,
        opponent: this.makeOpponentSnapshot(oppInfo, payload.scramble),
      });
      this.runCountdown(() => {
        this.callbacks.onStartRace(payload.scramble);
        this.raceStartPerf = performance.now();
        this.updateState({ phase: 'playing' });
      });
    });

    room.on('broadcast', { event: 'move' }, ({ payload }) => {
      if (payload.playerId === profile.id || !this.state.opponent) return;
      this.state.opponent.cubeState.applyMove(payload.moveId as MoveId);
      this.state.opponent.moves += 1;
      this.emit();
    });

    room.on('broadcast', { event: 'solved' }, ({ payload }) => {
      if (payload.playerId === profile.id) return;
      this.handleOpponentFinished(Number(payload.timeMs) || 0);
    });

    room.on('presence', { event: 'sync' }, () => {
      if (this.state.phase !== 'waiting_room') return;
      const pres = room.presenceState<{ id: string; username: string; elo: number }>();
      const players = Object.values(pres).flat().filter(Boolean);
      const other = players.find((p) => p.id !== profile.id);
      if (other && isHost) {
        const scramble = this.state.scramble || generateScramble(20).notation;
        void room.send({
          type: 'broadcast',
          event: 'start_race',
          payload: {
            scramble,
            p1: { id: profile.id, username: profile.username, elo: profile.elo },
            p2: other,
          },
        });
        this.updateState({
          phase: 'countdown',
          scramble,
          countdownSec: 3,
          opponent: this.makeOpponentSnapshot(other, scramble),
        });
        this.runCountdown(() => {
          this.callbacks.onStartRace(scramble);
          this.raceStartPerf = performance.now();
          this.updateState({ phase: 'playing' });
        });
      }
    });

    room.subscribe(async (status) => {
      if (status === 'SUBSCRIBED') {
        await room.track({
          id: profile.id,
          username: profile.username,
          elo: profile.elo,
        });

        // If ranked match already paired both players, host starts race immediately
        if (knownOpponent && isHost && initialScramble) {
          void room.send({
            type: 'broadcast',
            event: 'start_race',
            payload: {
              scramble: initialScramble,
              p1: { id: profile.id, username: profile.username, elo: profile.elo },
              p2: knownOpponent,
            },
          });
          this.runCountdown(() => {
            this.callbacks.onStartRace(initialScramble);
            this.raceStartPerf = performance.now();
            this.updateState({ phase: 'playing' });
          });
        }
      }
    });
  }

  private makeOpponentSnapshot(
    info: { id: string; username: string; elo: number },
    scramble: string,
  ): OpponentSnapshot {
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
    if (this.queueChannel) {
      void this.queueChannel.unsubscribe();
      this.queueChannel = null;
    }
  }

  private cleanupRoom(): void {
    if (this.roomChannel) {
      void this.roomChannel.unsubscribe();
      this.roomChannel = null;
    }
  }

  private updateState(patch: Partial<MatchSessionState>): void {
    this.state = { ...this.state, ...patch };
    this.emit();
  }

  private emit(): void {
    this.callbacks.onStateChange({ ...this.state });
  }
}
