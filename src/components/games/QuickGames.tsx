import React, { useEffect, useMemo, useRef, useState } from 'react';
import { OnlineRoomView } from '../../types/dinesync';

type FinishHandler = (
  score: number,
  didWin: boolean,
  outcomeLabel: string,
  detailNote: string
) => void;

type RpsChoice = 'rock' | 'paper' | 'scissors';

export const RockPaperScissorsGame: React.FC<{
  onlineRoom?: OnlineRoomView | null;
  onOnlineMove?: (payload: { choice: RpsChoice }) => void;
  onGameFinished: FinishHandler;
}> = ({ onlineRoom, onOnlineMove, onGameFinished }) => {
  const choices: Array<{ id: RpsChoice; label: string; emoji: string }> = [
    { id: 'rock', label: 'Rock', emoji: '🪨' },
    { id: 'paper', label: 'Paper', emoji: '📄' },
    { id: 'scissors', label: 'Scissors', emoji: '✂️' },
  ];

  const isOnline = Boolean(onlineRoom && onlineRoom.gameId === 'rock_paper_scissors');

  const [round, setRound] = useState(1);
  const [myWins, setMyWins] = useState(0);
  const [botWins, setBotWins] = useState(0);
  const [lastReveal, setLastReveal] = useState<string | null>(null);

  if (isOnline && onlineRoom) {
    const mySeat = onlineRoom.mySeatIndex as 0 | 1 | null;
    const otherSeat = mySeat === 0 ? 1 : 0;
    const rpsState = onlineRoom.state as {
      round: number;
      scores: [number, number];
      myPick: RpsChoice | null;
      hasPicked: Record<number, boolean>;
      history: Array<{
        round: number;
        seat0Pick: RpsChoice;
        seat1Pick: RpsChoice;
        winnerSeat: 0 | 1 | null;
      }>;
    };
    const myScore = mySeat !== null ? rpsState?.scores?.[mySeat] ?? 0 : 0;
    const oppScore = mySeat !== null ? rpsState?.scores?.[otherSeat] ?? 0 : 0;
    const myPicked = mySeat !== null && Boolean(rpsState?.hasPicked?.[mySeat]);
    const oppPicked = mySeat !== null && Boolean(rpsState?.hasPicked?.[otherSeat]);
    const latestRound = rpsState?.history?.[rpsState.history.length - 1];

    return (
      <div className="flex flex-col items-center gap-4">
        <div className="flex w-full items-center justify-between rounded-2xl border border-surface-border bg-surface-banner p-4 text-ink-banner">
          <div>
            <p className="text-xs font-bold text-gold-amber">
              Round {rpsState?.round ?? 1} of 3 · Online Match
            </p>
            <p className="font-display text-base font-semibold">Best of 3 Showdown</p>
          </div>
          <span className="font-display text-2xl font-bold text-fresh-green">
            {myScore} — {oppScore}
          </span>
        </div>

        <div className="w-full rounded-xl bg-lavender-tint p-3 text-center text-xs font-semibold text-lavender-accent">
          {onlineRoom.status === 'WAITING'
            ? `Waiting in Lobby · Room ${onlineRoom.roomCode}`
            : onlineRoom.status === 'STARTING'
            ? 'Countdown in progress...'
            : myPicked
            ? `Locked in ${rpsState.myPick?.toUpperCase()} — ${oppPicked ? 'Revealing...' : 'Waiting for opponent pick...'}`
            : oppPicked
            ? 'Opponent locked in! Pick Rock, Paper, or Scissors.'
            : 'Both players pick simultaneously.'}
        </div>

        {latestRound && (
          <div className="w-full rounded-xl bg-surface-muted px-3 py-2 text-center text-xs font-medium text-ink-primary">
            Last Round ({latestRound.round}): Seat 1 chose {latestRound.seat0Pick} vs Seat 2 chose{' '}
            {latestRound.seat1Pick}
          </div>
        )}

        <div className="grid w-full grid-cols-3 gap-2.5 sm:gap-3">
          {choices.map((c) => {
            const selected = rpsState?.myPick === c.id;
            return (
              <button
                key={c.id}
                type="button"
                disabled={onlineRoom.status !== 'PLAYING' || myPicked}
                onClick={() => onOnlineMove?.({ choice: c.id })}
                className={`flex aspect-square flex-col items-center justify-center gap-1.5 rounded-2xl border-2 p-2.5 transition sm:p-3 ${
                  selected
                    ? 'border-coral-orange bg-coral-tint'
                    : 'border-coral-orange/45 bg-surface-elevated hover:border-coral-orange hover:bg-coral-tint/60 disabled:opacity-55'
                }`}
              >
                <span className="text-3xl sm:text-4xl">{c.emoji}</span>
                <span className="text-xs font-bold text-ink-primary sm:text-sm">{c.label}</span>
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  const playRound = (pickIndex: number) => {
    const botIndex = Math.floor(Math.random() * 3);
    const myChoice = choices[pickIndex];
    const botChoice = choices[botIndex];

    let nextMyWins = myWins;
    let nextBotWins = botWins;
    let outcome = '';

    if (pickIndex === botIndex) {
      outcome = `Tie! Both chose ${myChoice.label}`;
    } else if (
      (pickIndex === 0 && botIndex === 2) ||
      (pickIndex === 1 && botIndex === 0) ||
      (pickIndex === 2 && botIndex === 1)
    ) {
      nextMyWins++;
      setMyWins(nextMyWins);
      outcome = `You won Round ${round}! ${myChoice.emoji} beats ${botChoice.emoji}`;
    } else {
      nextBotWins++;
      setBotWins(nextBotWins);
      outcome = `Bot took Round ${round} (${botChoice.emoji} beats ${myChoice.emoji})`;
    }
    setLastReveal(outcome);

    if (nextMyWins >= 2 || nextBotWins >= 2 || round >= 3) {
      const won = nextMyWins > nextBotWins;
      onGameFinished(
        nextMyWins * 60 + 20,
        won,
        won ? 'Best-of-3 Victory!' : nextMyWins === nextBotWins ? 'Split Match' : 'Bot Won',
        `Final Score: You ${nextMyWins} — Demo Bot ${nextBotWins}`
      );
    } else {
      setRound((r) => r + 1);
    }
  };

  return (
    <div className="flex flex-col items-center gap-4">
      <div className="flex w-full items-center justify-between rounded-2xl border border-surface-border bg-surface-banner p-4 text-ink-banner">
        <div>
          <p className="text-xs font-bold text-gold-amber">Round {round} of 3 · Solo vs Bot</p>
          <p className="font-display text-base font-semibold">Best of 3 Showdown</p>
        </div>
        <span className="font-display text-2xl font-bold text-fresh-green">
          {myWins} — {botWins}
        </span>
      </div>

      {lastReveal && (
        <div className="w-full rounded-xl bg-lavender-tint p-3.5 text-center text-sm font-semibold text-lavender-accent">
          {lastReveal}
        </div>
      )}

      <div className="grid w-full grid-cols-3 gap-2.5 sm:gap-3">
        {choices.map((c, idx) => (
          <button
            key={c.label}
            type="button"
            onClick={() => playRound(idx)}
            className="flex aspect-square flex-col items-center justify-center gap-1.5 rounded-2xl border-2 border-coral-orange/45 bg-surface-elevated p-2.5 transition hover:border-coral-orange hover:bg-coral-tint/60 sm:p-3"
          >
            <span className="text-3xl sm:text-4xl">{c.emoji}</span>
            <span className="text-xs font-bold text-ink-primary sm:text-sm">{c.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
};

export const ReactionRushGame: React.FC<{
  onlineRoom?: OnlineRoomView | null;
  onOnlineMove?: (payload: { action: 'tap' | 'nextRound' }) => void;
  onGameFinished: FinishHandler;
}> = ({ onlineRoom, onOnlineMove, onGameFinished }) => {
  const isOnline = Boolean(onlineRoom && onlineRoom.gameId === 'reaction_rush');

  // Synchronized clock offset for online Reaction Rush
  const [nowTick, setNowTick] = useState(() => Date.now());
  const clockOffsetRef = useRef(0);

  const onlineState = isOnline
    ? (onlineRoom?.state as {
        round: number;
        totalRounds: number;
        roundPhase: 'ARMING' | 'GO' | 'ROUND_RESULT';
        goAtMs: number;
        serverNowMs: number;
        tappedSeats: Record<number, boolean>;
        taps: Record<number, { reactionMs: number | null; falseStart: boolean }>;
        scores: Record<number, number>;
      } | null)
    : null;

  useEffect(() => {
    if (!isOnline || !onlineState?.serverNowMs) return;
    clockOffsetRef.current = onlineState.serverNowMs - Date.now();
  }, [isOnline, onlineState?.serverNowMs, onlineState?.round]);

  useEffect(() => {
    if (!isOnline || !onlineState || onlineRoom?.status !== 'PLAYING') return;
    if (onlineState.roundPhase !== 'ARMING') return;
    const interval = setInterval(() => {
      setNowTick(Date.now());
    }, 60);
    return () => clearInterval(interval);
  }, [isOnline, onlineState?.roundPhase, onlineState?.round, onlineRoom?.status]);

  // Solo state
  // 0 = Ready, 1 = Waiting, 2 = GO!, 3 = Too Soon
  const [phase, setPhase] = useState<0 | 1 | 2 | 3>(0);
  const [round, setRound] = useState(1);
  const [resultsMs, setResultsMs] = useState<number[]>([]);
  const goTimestampRef = useRef(0);

  useEffect(() => {
    if (isOnline) return;
    if (phase !== 1) return;
    const waitMs = 1200 + Math.floor(Math.random() * 1700);
    const timer = setTimeout(() => {
      goTimestampRef.current = performance.now();
      setPhase(2);
    }, waitMs);
    return () => clearTimeout(timer);
  }, [phase, round, isOnline]);

  if (isOnline && onlineRoom && onlineState) {
    const mySeat = onlineRoom.mySeatIndex ?? 0;
    const estimatedServerNow = nowTick + clockOffsetRef.current;
    const effectivePhase =
      onlineState.roundPhase === 'ARMING' && estimatedServerNow >= onlineState.goAtMs
        ? 'GO'
        : onlineState.roundPhase;
    const myTap = onlineState.taps?.[mySeat];
    const hasTapped = Boolean(onlineState.tappedSeats?.[mySeat] || myTap);

    const padClass =
      effectivePhase === 'GO'
        ? 'bg-fresh-green text-deep-charcoal'
        : effectivePhase === 'ROUND_RESULT'
        ? 'bg-surface-banner text-ink-banner border border-surface-border'
        : 'bg-deep-charcoal text-warm-ivory';

    const padLabel =
      onlineRoom.status !== 'PLAYING'
        ? `Lobby · Room ${onlineRoom.roomCode}`
        : effectivePhase === 'ROUND_RESULT'
        ? myTap?.falseStart
          ? 'False Start! (-20 pts)'
          : `Round ${onlineState.round} Complete (${myTap?.reactionMs ?? '—'}ms)`
        : hasTapped
        ? myTap?.falseStart
          ? 'False Start! Waiting for tablemates...'
          : `Tapped in ${myTap?.reactionMs ?? '...'}ms — Waiting for tablemates...`
        : effectivePhase === 'GO'
        ? 'TAP NOW!'
        : `Round ${onlineState.round}/${onlineState.totalRounds} · Wait for Green...`;

    return (
      <div className="flex flex-col items-center gap-3.5">
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          <span className="rounded-lg bg-surface-muted px-2.5 py-1 text-xs font-bold text-ink-primary">
            Round {onlineState.round} / {onlineState.totalRounds}
          </span>
          <div className="flex flex-wrap gap-1.5">
            {onlineRoom.players.map((p) => {
              const tapped = Boolean(onlineState.tappedSeats?.[p.seatIndex]);
              const t = onlineState.taps?.[p.seatIndex];
              return (
                <span
                  key={p.guestId}
                  className={`rounded-lg px-2.5 py-1 text-xs font-bold ${
                    p.seatIndex === mySeat
                      ? 'bg-coral-tint text-coral-accent'
                      : 'bg-surface-muted text-ink-secondary'
                  }`}
                >
                  {p.nickname}: {onlineState.scores?.[p.seatIndex] ?? 0} pts
                  {t?.falseStart
                    ? ' (False)'
                    : t?.reactionMs
                    ? ` (${t.reactionMs}ms)`
                    : tapped
                    ? ' ✓'
                    : ''}
                </span>
              );
            })}
          </div>
        </div>

        <button
          type="button"
          disabled={
            onlineRoom.status !== 'PLAYING' ||
            effectivePhase === 'ROUND_RESULT' ||
            hasTapped
          }
          onClick={() => onOnlineMove?.({ action: 'tap' })}
          className={`flex h-56 w-full items-center justify-center rounded-3xl p-6 text-center font-display text-2xl font-bold shadow-sm transition disabled:opacity-90 ${padClass}`}
        >
          {padLabel}
        </button>

        {onlineRoom.status === 'PLAYING' &&
          effectivePhase === 'ROUND_RESULT' &&
          onlineState.round < onlineState.totalRounds && (
            <button
              type="button"
              onClick={() => onOnlineMove?.({ action: 'nextRound' })}
              className="w-full rounded-xl bg-coral-orange py-3 text-sm font-bold text-white shadow-xs hover:bg-coral-orange/90"
            >
              Start Round {onlineState.round + 1} / {onlineState.totalRounds}
            </button>
          )}
      </div>
    );
  }

  const onPadTapped = () => {
    if (phase === 0 || phase === 3) {
      setPhase(1);
    } else if (phase === 1) {
      setPhase(3);
    } else if (phase === 2) {
      const reaction = Math.max(80, Math.round(performance.now() - goTimestampRef.current));
      const updated = [...resultsMs, reaction];
      setResultsMs(updated);
      if (round >= 3) {
        const avg = Math.round(updated.reduce((a, b) => a + b, 0) / updated.length);
        const score = Math.max(50, Math.min(520, 600 - avg));
        onGameFinished(
          score,
          avg <= 380,
          `${avg}ms Average`,
          `Rounds: ${updated.join('ms, ')}ms`
        );
      } else {
        setRound((r) => r + 1);
        setPhase(0);
      }
    }
  };

  const padStyles =
    phase === 1
      ? 'bg-deep-charcoal text-warm-ivory'
      : phase === 2
      ? 'bg-fresh-green text-deep-charcoal'
      : phase === 3
      ? 'bg-coral-orange text-white'
      : 'bg-surface-muted text-ink-primary border border-surface-border';

  const padText =
    phase === 0
      ? `Tap to Start Round ${round} / 3`
      : phase === 1
      ? 'Wait for Green...'
      : phase === 2
      ? 'TAP NOW!'
      : `Too Early! Tap to Retry Round ${round}`;

  return (
    <div className="flex flex-col items-center gap-3.5">
      {resultsMs.length > 0 && (
        <div className="flex flex-wrap justify-center gap-2">
          {resultsMs.map((ms, idx) => (
            <span
              key={idx}
              className="rounded-lg bg-green-tint px-2.5 py-1 text-xs font-bold text-green-accent"
            >
              R{idx + 1}: {ms}ms
            </span>
          ))}
        </div>
      )}

      <button
        type="button"
        onClick={onPadTapped}
        className={`flex h-60 w-full items-center justify-center rounded-3xl p-6 text-center font-display text-2xl font-bold shadow-sm transition ${padStyles}`}
      >
        {padText}
      </button>
    </div>
  );
};

export const MemoryMatchGame: React.FC<{ onGameFinished: FinishHandler }> = ({
  onGameFinished,
}) => {
  const symbols = useMemo(() => {
    const base = ['🍛', '🌮', '🥟', '🥭', '🎲', '🏆', '☕', '🍨'];
    return [...base, ...base].sort(() => Math.random() - 0.5);
  }, []);

  const [matchedIndices, setMatchedIndices] = useState<Set<number>>(new Set());
  const [flipped, setFlipped] = useState<number[]>([]);
  const [moves, setMoves] = useState(0);
  const [locked, setLocked] = useState(false);

  useEffect(() => {
    if (flipped.length !== 2) return;
    setLocked(true);
    const nextMoves = moves + 1;
    setMoves(nextMoves);
    const [a, b] = flipped;
    if (symbols[a] === symbols[b]) {
      const nextMatched = new Set(matchedIndices);
      nextMatched.add(a);
      nextMatched.add(b);
      setMatchedIndices(nextMatched);
      setFlipped([]);
      setLocked(false);
      if (nextMatched.size === symbols.length) {
        const score = Math.max(100, 400 - nextMoves * 12);
        setTimeout(() => {
          onGameFinished(score, true, 'All 8 Pairs Matched!', `Cleared in ${nextMoves} moves`);
        }, 350);
      }
    } else {
      const timer = setTimeout(() => {
        setFlipped([]);
        setLocked(false);
      }, 650);
      return () => clearTimeout(timer);
    }
  }, [flipped]);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between text-sm font-bold text-ink-primary">
        <span>Pairs: {matchedIndices.size / 2} / 8</span>
        <span className="text-coral-accent">Moves: {moves}</span>
      </div>

      <div className="mx-auto grid w-full max-w-sm grid-cols-4 gap-2">
        {symbols.map((sym, idx) => {
          const isMatched = matchedIndices.has(idx);
          const isRevealed = isMatched || flipped.includes(idx);
          return (
            <button
              key={idx}
              type="button"
              disabled={locked || isRevealed}
              onClick={() => setFlipped((prev) => [...prev, idx])}
              className={`flex aspect-square items-center justify-center rounded-2xl border text-2xl font-bold transition ${
                isMatched
                  ? 'border-fresh-green bg-green-tint text-green-accent'
                  : isRevealed
                  ? 'border-surface-border bg-surface-elevated text-ink-primary'
                  : 'border-surface-border bg-surface-banner-elevated text-coral-orange hover:bg-coral-orange hover:text-white'
              }`}
            >
              {isRevealed ? sym : '?'}
            </button>
          );
        })}
      </div>
    </div>
  );
};
