import React, { useEffect, useMemo, useState } from 'react';
import { OnlineRoomView, TriviaQuestion } from '../../types/dinesync';

type FinishHandler = (
  score: number,
  didWin: boolean,
  outcomeLabel: string,
  detailNote: string
) => void;

export const WordScrambleGame: React.FC<{
  onlineRoom?: OnlineRoomView | null;
  onOnlineMove?: (payload: { guessWord?: string; usedHint?: boolean; skip?: boolean }) => void;
  onGameFinished: FinishHandler;
}> = ({ onlineRoom, onOnlineMove, onGameFinished }) => {
  const isOnline = Boolean(onlineRoom && onlineRoom.gameId === 'word_scramble');
  const words = useMemo(
    () => [
      { word: 'TANDOOR', hint: 'Clay oven used for smoky paneer & naan' },
      { word: 'SAFFRON', hint: 'Golden aromatic threads in biryani & desserts' },
      { word: 'KOKUM', hint: 'Tangy coastal Konkan fruit in our sparkler' },
      { word: 'PANEER', hint: 'Fresh Indian cottage cheese' },
      { word: 'CARDAMOM', hint: 'Fragrant green pod spice in chai & mithai' },
    ],
    []
  );

  const [roundIdx, setRoundIdx] = useState(0);
  const [score, setScore] = useState(0);
  const [solvedCount, setSolvedCount] = useState(0);
  const [showHint, setShowHint] = useState(false);
  const [pickedIndices, setPickedIndices] = useState<number[]>([]);

  const onlineState = isOnline
    ? (onlineRoom?.state as {
        totalRounds: number;
        myRound: { roundIdx: number; scrambled: string[]; hint: string; letterCount: number } | null;
        progress: Record<
          number,
          { roundIdx: number; solvedCount: number; score: number; finished: boolean }
        >;
      } | null)
    : null;

  const onlineRoundIdx = onlineState?.myRound?.roundIdx ?? -1;
  useEffect(() => {
    if (!isOnline) return;
    setPickedIndices([]);
    setShowHint(false);
  }, [isOnline, onlineRoundIdx]);

  const onlineGuess =
    isOnline && onlineState?.myRound
      ? pickedIndices.map((i) => onlineState.myRound!.scrambled[i]).join('')
      : '';

  useEffect(() => {
    if (!isOnline || !onlineState?.myRound || onlineRoom?.status !== 'PLAYING') return;
    if (onlineGuess.length === onlineState.myRound.letterCount) {
      const timer = setTimeout(() => {
        onOnlineMove?.({ guessWord: onlineGuess, usedHint: showHint });
        setPickedIndices([]);
      }, 180);
      return () => clearTimeout(timer);
    }
  }, [isOnline, onlineGuess, onlineState?.myRound, onlineRoom?.status, showHint, onOnlineMove]);

  const targetWord = words[roundIdx].word;
  const hintText = words[roundIdx].hint;

  const scrambledChars = useMemo(() => {
    const chars = targetWord.split('');
    return [...chars].sort(() => Math.random() - 0.5);
  }, [roundIdx, targetWord]);

  const currentGuess = pickedIndices.map((i) => scrambledChars[i]).join('');

  const nextRoundOrFinish = (latestScore: number, latestSolved: number) => {
    if (roundIdx + 1 >= words.length) {
      onGameFinished(
        latestScore,
        latestSolved >= 3,
        `${latestSolved} / ${words.length} Words Solved!`,
        `Total culinary word score: ${latestScore} pts`
      );
    } else {
      setRoundIdx((r) => r + 1);
      setShowHint(false);
      setPickedIndices([]);
    }
  };

  useEffect(() => {
    if (isOnline) return;
    if (currentGuess === targetWord) {
      const nextSolved = solvedCount + 1;
      const nextScore = score + (showHint ? 80 : 120);
      setSolvedCount(nextSolved);
      setScore(nextScore);
      const timer = setTimeout(() => nextRoundOrFinish(nextScore, nextSolved), 450);
      return () => clearTimeout(timer);
    }
  }, [currentGuess, isOnline]);

  if (isOnline && onlineRoom && onlineState) {
    const mySeat = onlineRoom.mySeatIndex ?? 0;
    const myProg = onlineState.progress?.[mySeat];
    const myRound = onlineState.myRound;

    return (
      <div className="flex flex-col items-center gap-4">
        <div className="flex w-full flex-wrap items-center justify-between gap-2 text-xs font-bold">
          <span className="text-ink-primary">
            {myRound
              ? `Word ${myRound.roundIdx + 1} / ${onlineState.totalRounds}`
              : `Completed ${onlineState.totalRounds} / ${onlineState.totalRounds}`}
          </span>
          <div className="flex flex-wrap gap-1.5">
            {onlineRoom.players.map((p) => {
              const prog = onlineState.progress?.[p.seatIndex];
              return (
                <span
                  key={p.guestId}
                  className={`rounded-lg px-2 py-0.5 ${
                    p.seatIndex === mySeat
                      ? 'bg-coral-tint text-coral-accent'
                      : 'bg-surface-muted text-ink-secondary'
                  }`}
                >
                  {p.nickname}: {prog?.score ?? 0} pts
                  {prog?.finished ? ' ✓' : ` (W${(prog?.roundIdx ?? 0) + 1})`}
                </span>
              );
            })}
          </div>
        </div>

        {onlineRoom.status !== 'PLAYING' ? (
          <div className="w-full rounded-2xl border border-surface-border bg-surface-banner p-5 text-center text-sm font-semibold text-ink-banner">
            {onlineRoom.status === 'FINISHED'
              ? `All players finished! Your Score: ${myProg?.score ?? 0} pts`
              : `Waiting in Lobby · Room ${onlineRoom.roomCode}`}
          </div>
        ) : !myRound ? (
          <div className="w-full rounded-2xl border border-fresh-green/40 bg-green-tint p-5 text-center text-sm font-bold text-green-accent">
            You finished all {onlineState.totalRounds} words with {myProg?.score ?? 0} pts! Waiting for tablemates...
          </div>
        ) : (
          <>
            <div className="w-full rounded-2xl border border-surface-border bg-surface-banner p-5 text-center">
              <p className="font-display text-2xl font-bold tracking-[0.25em] text-ink-banner">
                {onlineGuess || '_ '.repeat(myRound.letterCount).trim()}
              </p>
              {showHint && (
                <p className="mt-2 text-xs text-soft-lavender">Hint: {myRound.hint}</p>
              )}
            </div>

            <div className="flex flex-wrap justify-center gap-2">
              {myRound.scrambled.map((ch, idx) => {
                const used = pickedIndices.includes(idx);
                return (
                  <button
                    key={idx}
                    type="button"
                    disabled={used}
                    onClick={() => setPickedIndices((p) => [...p, idx])}
                    className={`flex h-12 w-12 items-center justify-center rounded-xl font-display text-xl font-bold transition ${
                      used
                        ? 'bg-surface-muted text-ink-muted'
                        : 'bg-coral-orange text-white shadow-xs hover:bg-coral-orange/90'
                    }`}
                  >
                    {ch}
                  </button>
                );
              })}
            </div>

            <div className="flex gap-2.5">
              <button
                type="button"
                disabled={pickedIndices.length === 0}
                onClick={() => setPickedIndices([])}
                className="rounded-xl border border-surface-border px-4 py-2 text-xs font-semibold text-ink-primary hover:bg-surface-muted disabled:opacity-40"
              >
                Clear
              </button>
              <button
                type="button"
                disabled={showHint}
                onClick={() => setShowHint(true)}
                className="rounded-xl border border-surface-border px-4 py-2 text-xs font-semibold text-ink-primary hover:bg-surface-muted disabled:opacity-40"
              >
                Hint (-40 pts)
              </button>
              <button
                type="button"
                onClick={() => {
                  setPickedIndices([]);
                  onOnlineMove?.({ skip: true });
                }}
                className="rounded-xl bg-surface-banner-elevated px-4 py-2 text-xs font-semibold text-ink-banner hover:bg-coral-orange hover:text-white"
              >
                Skip
              </button>
            </div>
          </>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center gap-4">
      <div className="flex w-full items-center justify-between text-sm font-bold text-ink-primary">
        <span>
          Word {roundIdx + 1} / {words.length}
        </span>
        <span className="text-coral-accent">Score: {score}</span>
      </div>

      <div className="w-full rounded-2xl border border-surface-border bg-surface-banner p-5 text-center">
        <p
          className={`font-display text-2xl font-bold tracking-[0.25em] ${
            currentGuess === targetWord ? 'text-fresh-green' : 'text-ink-banner'
          }`}
        >
          {currentGuess || '_ '.repeat(targetWord.length).trim()}
        </p>
        {showHint && (
          <p className="mt-2 text-xs text-soft-lavender">Hint: {hintText}</p>
        )}
      </div>

      <div className="flex flex-wrap justify-center gap-2">
        {scrambledChars.map((ch, idx) => {
          const used = pickedIndices.includes(idx);
          return (
            <button
              key={idx}
              type="button"
              disabled={used}
              onClick={() => setPickedIndices((p) => [...p, idx])}
              className={`flex h-12 w-12 items-center justify-center rounded-xl font-display text-xl font-bold transition ${
                used
                  ? 'bg-surface-muted text-ink-muted'
                  : 'bg-coral-orange text-white shadow-xs hover:bg-coral-orange/90'
              }`}
            >
              {ch}
            </button>
          );
        })}
      </div>

      <div className="flex gap-2.5">
        <button
          type="button"
          disabled={pickedIndices.length === 0}
          onClick={() => setPickedIndices([])}
          className="rounded-xl border border-surface-border px-4 py-2 text-xs font-semibold text-ink-primary hover:bg-surface-muted disabled:opacity-40"
        >
          Clear
        </button>
        <button
          type="button"
          disabled={showHint}
          onClick={() => setShowHint(true)}
          className="rounded-xl border border-surface-border px-4 py-2 text-xs font-semibold text-ink-primary hover:bg-surface-muted disabled:opacity-40"
        >
          Hint (-40 pts)
        </button>
        <button
          type="button"
          onClick={() => nextRoundOrFinish(score, solvedCount)}
          className="rounded-xl bg-surface-banner-elevated px-4 py-2 text-xs font-semibold text-ink-banner hover:bg-coral-orange hover:text-white"
        >
          Skip
        </button>
      </div>
    </div>
  );
};

export const QuizArenaGame: React.FC<{
  questionsPool: TriviaQuestion[];
  onlineRoom?: OnlineRoomView | null;
  onOnlineMove?: (payload: { answerIndex?: number; action?: 'advance' }) => void;
  onGameFinished: FinishHandler;
}> = ({ questionsPool, onlineRoom, onOnlineMove, onGameFinished }) => {
  const isOnline = Boolean(onlineRoom && onlineRoom.gameId === 'food_trivia');
  const onlineState = isOnline
    ? (onlineRoom?.state as {
        qIdx: number;
        totalQuestions: number;
        questionStartedAt: string;
        durationSec: number;
        revealed: boolean;
        currentQuestion: {
          id: string;
          category: string;
          question: string;
          options: string[];
          correctIndex: number | null;
        } | null;
        myAnswer: { optionIndex: number; points: number; isCorrect: boolean } | null;
        answeredSeats: Record<number, boolean>;
        scores: Record<number, number>;
      } | null)
    : null;

  const [onlineSecondsLeft, setOnlineSecondsLeft] = useState(15);

  useEffect(() => {
    if (!isOnline || !onlineState || onlineRoom?.status !== 'PLAYING' || onlineState.revealed) return;
    const updateSec = () => {
      const elapsed = Math.floor(
        (Date.now() - new Date(onlineState.questionStartedAt).getTime()) / 1000
      );
      setOnlineSecondsLeft(Math.max(0, onlineState.durationSec - elapsed));
    };
    updateSec();
    const interval = setInterval(updateSec, 500);
    return () => clearInterval(interval);
  }, [isOnline, onlineState?.qIdx, onlineState?.questionStartedAt, onlineState?.revealed, onlineRoom?.status]);

  // Solo state
  const questions = useMemo(() => questionsPool.slice(0, 6), [questionsPool]);
  const [qIdx, setQIdx] = useState(0);
  const [secondsLeft, setSecondsLeft] = useState(15);
  const [score, setScore] = useState(0);
  const [correctCount, setCorrectCount] = useState(0);
  const [selectedOption, setSelectedOption] = useState<number | null>(null);

  const currentQ = questions[qIdx];

  useEffect(() => {
    if (isOnline) return;
    if (selectedOption !== null) return;
    setSecondsLeft(15);
    const interval = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          clearInterval(interval);
          setSelectedOption(-1);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [qIdx, selectedOption, isOnline]);

  useEffect(() => {
    if (isOnline) return;
    if (selectedOption === null) return;
    const timer = setTimeout(() => {
      if (qIdx + 1 >= questions.length) {
        onGameFinished(
          score,
          correctCount >= Math.floor(questions.length / 2) + 1,
          `${correctCount} / ${questions.length} Correct!`,
          `Quiz Arena score with speed bonuses: ${score} pts`
        );
      } else {
        setQIdx((i) => i + 1);
        setSelectedOption(null);
      }
    }, 900);
    return () => clearTimeout(timer);
  }, [selectedOption, isOnline]);

  if (isOnline && onlineRoom && onlineState?.currentQuestion) {
    const mySeat = onlineRoom.mySeatIndex ?? 0;
    const cq = onlineState.currentQuestion;
    const myAns = onlineState.myAnswer;
    const isRevealed = onlineState.revealed;
    const myScore = onlineState.scores?.[mySeat] ?? 0;

    return (
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="rounded-lg bg-lavender-tint px-2.5 py-1 text-xs font-bold text-lavender-accent">
            {cq.category}
          </span>
          <span className="text-sm font-bold text-ink-primary">
            Q{onlineState.qIdx + 1}/{onlineState.totalQuestions} · {myScore} pts
          </span>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {onlineRoom.players.map((p) => (
            <span
              key={p.guestId}
              className={`rounded-lg px-2 py-0.5 text-[11px] font-bold ${
                onlineState.answeredSeats?.[p.seatIndex]
                  ? 'bg-green-tint text-green-accent'
                  : 'bg-surface-muted text-ink-muted'
              }`}
            >
              {p.nickname}: {onlineState.scores?.[p.seatIndex] ?? 0}
              {onlineState.answeredSeats?.[p.seatIndex] ? ' ✓' : ' ...'}
            </span>
          ))}
        </div>

        <div className="h-2 w-full overflow-hidden rounded-full bg-surface-muted">
          <div
            className={`h-full transition-all duration-300 ${
              onlineSecondsLeft <= 5 ? 'bg-coral-orange' : 'bg-fresh-green'
            }`}
            style={{
              width: `${Math.min(100, (onlineSecondsLeft / (onlineState.durationSec || 15)) * 100)}%`,
            }}
          />
        </div>

        <div className="rounded-2xl border border-surface-border bg-surface-banner p-4 text-ink-banner">
          <p className="font-display text-lg font-semibold leading-snug">{cq.question}</p>
        </div>

        <div className="flex flex-col gap-2">
          {cq.options.map((opt, idx) => {
            const isChosen = myAns?.optionIndex === idx;
            const isCorrect = isRevealed && cq.correctIndex === idx;
            return (
              <button
                key={idx}
                type="button"
                disabled={onlineRoom.status !== 'PLAYING' || Boolean(myAns) || isRevealed}
                onClick={() => onOnlineMove?.({ answerIndex: idx })}
                className={`w-full rounded-xl border-2 p-3.5 text-left text-sm font-medium text-ink-primary transition ${
                  isRevealed && isCorrect
                    ? 'border-fresh-green bg-green-tint'
                    : isRevealed && isChosen && !isCorrect
                    ? 'border-coral-orange bg-coral-tint'
                    : isChosen
                    ? 'border-coral-orange bg-coral-tint/60'
                    : 'border-surface-border bg-surface-elevated hover:bg-surface-muted'
                }`}
              >
                {opt}
              </button>
            );
          })}
        </div>

        {onlineRoom.status === 'PLAYING' && (isRevealed || onlineSecondsLeft === 0) && (
          <button
            type="button"
            onClick={() => onOnlineMove?.({ action: 'advance' })}
            className="w-full rounded-xl bg-coral-orange py-3 text-sm font-bold text-white shadow-xs hover:bg-coral-orange/90"
          >
            {!isRevealed
              ? 'Time Up — Reveal Answer'
              : onlineState.qIdx + 1 < onlineState.totalQuestions
              ? `Next Question (${onlineState.qIdx + 2}/${onlineState.totalQuestions})`
              : 'Finish Quiz & Show Rankings'}
          </button>
        )}
      </div>
    );
  }

  const handleChoose = (idx: number) => {
    if (selectedOption !== null) return;
    setSelectedOption(idx);
    if (idx === currentQ.correctIndex) {
      setCorrectCount((c) => c + 1);
      setScore((s) => s + 80 + secondsLeft * 5);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <span
          className={`rounded-lg px-2.5 py-1 text-xs font-bold ${
            currentQ.isCustomRestaurantTrivia
              ? 'bg-lavender-tint text-lavender-accent'
              : 'bg-surface-muted text-ink-primary'
          }`}
        >
          {currentQ.category}
        </span>
        <span className="text-sm font-bold text-ink-primary">
          Q{qIdx + 1}/{questions.length} · {score} pts
        </span>
      </div>

      <div className="h-2 w-full overflow-hidden rounded-full bg-surface-muted">
        <div
          className={`h-full transition-all duration-300 ${
            secondsLeft <= 5 ? 'bg-coral-orange' : 'bg-fresh-green'
          }`}
          style={{ width: `${(secondsLeft / 15) * 100}%` }}
        />
      </div>

      <div className="rounded-2xl border border-surface-border bg-surface-banner p-4 text-ink-banner">
        <p className="font-display text-lg font-semibold leading-snug">{currentQ.question}</p>
      </div>

      <div className="flex flex-col gap-2">
        {currentQ.options.map((opt, idx) => {
          const isChosen = selectedOption === idx;
          const isCorrect = idx === currentQ.correctIndex;
          const revealed = selectedOption !== null;
          return (
            <button
              key={idx}
              type="button"
              disabled={revealed}
              onClick={() => handleChoose(idx)}
              className={`w-full rounded-xl border-2 p-3.5 text-left text-sm font-medium text-ink-primary transition ${
                revealed && isCorrect
                  ? 'border-fresh-green bg-green-tint'
                  : revealed && isChosen && !isCorrect
                  ? 'border-coral-orange bg-coral-tint'
                  : 'border-surface-border bg-surface-elevated hover:bg-surface-muted'
              }`}
            >
              {opt}
            </button>
          );
        })}
      </div>
    </div>
  );
};

export const EmojiMysteryGame: React.FC<{ onGameFinished: FinishHandler }> = ({
  onGameFinished,
}) => {
  const puzzles = useMemo(
    () => [
      { emojis: '🧈 🍗 🍅 🧄', category: 'Indian Dish', options: ['Butter Chicken', 'Palak Paneer', 'Dal Tadka', 'Biryani'], answerIdx: 0 },
      { emojis: '🧀 🔥 🍢 🌿', category: 'Starter', options: ['Samosa', 'Paneer Tikka', 'Masala Dosa', 'Pav Bhaji'], answerIdx: 1 },
      { emojis: '🥭 🥛 🧊', category: 'Beverage', options: ['Masala Chai', 'Mango Lassi', 'Kokum Cooler', 'Cold Coffee'], answerIdx: 1 },
      { emojis: '♟️ 👑 🐴', category: 'Classic Game', options: ['Ludo', 'Carrom', 'Chess', 'Checkers'], answerIdx: 2 },
      { emojis: '🌶️ 🥟 ☕', category: 'Pune Evening', options: ['Vada Pav & Chai', 'Pizza & Cola', 'Sushi & Tea', 'Idli & Soup'], answerIdx: 0 },
      { emojis: '🍫 🍨 ✨', category: 'Dessert', options: ['Gulab Jamun', 'Chocolate Mousse', 'Rasmalai', 'Jalebi'], answerIdx: 1 },
    ],
    []
  );

  const [idx, setIdx] = useState(0);
  const [score, setScore] = useState(0);
  const [correct, setCorrect] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);

  const p = puzzles[idx];

  useEffect(() => {
    if (picked === null) return;
    const timer = setTimeout(() => {
      if (idx + 1 >= puzzles.length) {
        onGameFinished(
          score,
          correct >= 4,
          `${correct} / ${puzzles.length} Decoded!`,
          `Emoji Mystery total score: ${score} pts`
        );
      } else {
        setIdx((i) => i + 1);
        setPicked(null);
      }
    }, 800);
    return () => clearTimeout(timer);
  }, [picked]);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between text-sm font-semibold text-ink-primary">
        <span>
          Puzzle {idx + 1} / {puzzles.length} · {p.category}
        </span>
        <span className="font-bold text-coral-accent">{score} pts</span>
      </div>

      <div className="flex items-center justify-center rounded-2xl border border-surface-border bg-surface-banner py-6 text-4xl">
        {p.emojis}
      </div>

      <div className="flex flex-col gap-2">
        {p.options.map((label, optIdx) => {
          const revealed = picked !== null;
          const isRight = optIdx === p.answerIdx;
          return (
            <button
              key={label}
              type="button"
              disabled={revealed}
              onClick={() => {
                setPicked(optIdx);
                if (optIdx === p.answerIdx) {
                  setCorrect((c) => c + 1);
                  setScore((s) => s + 90);
                }
              }}
              className={`w-full rounded-xl border p-3.5 text-left text-sm font-semibold text-ink-primary transition ${
                revealed && isRight
                  ? 'border-fresh-green bg-green-tint'
                  : revealed && picked === optIdx
                  ? 'border-coral-orange bg-coral-tint'
                  : 'border-surface-border bg-surface-elevated hover:bg-surface-muted'
              }`}
            >
              {label}
            </button>
          );
        })}
      </div>
    </div>
  );
};
