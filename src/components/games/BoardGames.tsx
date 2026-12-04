import React, { useEffect, useState } from 'react';
import { OnlineRoomView, PlayMode } from '../../types/dinesync';

type FinishHandler = (
  score: number,
  didWin: boolean,
  outcomeLabel: string,
  detailNote: string
) => void;

export const TicTacToeGame: React.FC<{
  mode: PlayMode;
  onlineRoom?: OnlineRoomView | null;
  onOnlineMove?: (payload: { cellIndex: number }) => void;
  onGameFinished: FinishHandler;
}> = ({ mode, onlineRoom, onOnlineMove, onGameFinished }) => {
  const isOnline = Boolean(onlineRoom && onlineRoom.gameId === 'tic_tac_toe');

  const [board, setBoard] = useState<string[]>(Array(9).fill(''));
  const [currentTurn, setCurrentTurn] = useState<'X' | 'O'>('X');
  const [finished, setFinished] = useState(false);
  const [statusText, setStatusText] = useState('Your turn (X)');

  const checkWinner = (b: string[]): string | null => {
    const lines = [
      [0, 1, 2],
      [3, 4, 5],
      [6, 7, 8],
      [0, 3, 6],
      [1, 4, 7],
      [2, 5, 8],
      [0, 4, 8],
      [2, 4, 6],
    ];
    for (const [a, c, d] of lines) {
      if (b[a] && b[a] === b[c] && b[a] === b[d]) return b[a];
    }
    return null;
  };

  const pickBotMove = (b: string[]): number => {
    const open = b.map((v, i) => (v === '' ? i : -1)).filter((i) => i >= 0);
    for (const idx of open) {
      const test = [...b];
      test[idx] = 'O';
      if (checkWinner(test) === 'O') return idx;
    }
    for (const idx of open) {
      const test = [...b];
      test[idx] = 'X';
      if (checkWinner(test) === 'X') return idx;
    }
    if (open.includes(4)) return 4;
    return open[Math.floor(Math.random() * open.length)];
  };

  useEffect(() => {
    if (isOnline) return;
    if (!finished && currentTurn === 'O') {
      const timer = setTimeout(() => {
        const botMove = pickBotMove(board);
        const next = [...board];
        next[botMove] = 'O';
        setBoard(next);
        const w = checkWinner(next);
        if (w) {
          setFinished(true);
          setStatusText('Demo Bot (O) wins!');
          setTimeout(
            () => onGameFinished(40, false, 'Bot Won', "Demo Bot connected 3 O's in a row."),
            450
          );
        } else if (next.every((c) => c !== '')) {
          setFinished(true);
          setStatusText('Draw match!');
          setTimeout(
            () => onGameFinished(70, false, 'Draw Match', 'Clean tactical tie on the 3x3 grid.'),
            450
          );
        } else {
          setCurrentTurn('X');
          setStatusText('Your turn (X)');
        }
      }, 420);
      return () => clearTimeout(timer);
    }
  }, [board, currentTurn, finished, isOnline, onGameFinished]);

  if (isOnline && onlineRoom) {
    const serverBoard: string[] = onlineRoom.state?.board ?? Array(9).fill('');
    const mySeat = onlineRoom.mySeatIndex;
    const currentTurnSeat: number = onlineRoom.state?.currentTurnSeat ?? 0;
    const isMyTurn = onlineRoom.status === 'PLAYING' && mySeat !== null && currentTurnSeat === mySeat;
    const mySymbol = mySeat === 0 ? 'X' : 'O';
    const turnOwner = onlineRoom.players.find((p) => p.seatIndex === currentTurnSeat);

    return (
      <div className="flex flex-col items-center gap-4">
        <div className="rounded-xl bg-surface-muted px-4 py-2 text-center text-xs font-semibold text-ink-primary sm:text-sm">
          {onlineRoom.status === 'WAITING'
            ? `Waiting in Lobby · Share Room Code ${onlineRoom.roomCode}`
            : onlineRoom.status === 'STARTING'
            ? 'Match starting in a moment...'
            : onlineRoom.status === 'FINISHED'
            ? onlineRoom.state?.isDraw
              ? 'Draw Match!'
              : onlineRoom.state?.winnerSeat === mySeat
              ? 'You Won!'
              : 'Opponent Won!'
            : isMyTurn
            ? `Your Turn (${mySymbol})`
            : `${turnOwner?.nickname || 'Opponent'}'s Turn (${currentTurnSeat === 0 ? 'X' : 'O'})`}
        </div>

        <div className="grid w-full max-w-[280px] grid-cols-3 gap-2.5">
          {serverBoard.map((cell, idx) => (
            <button
              key={idx}
              type="button"
              disabled={!isMyTurn || cell !== ''}
              onClick={() => onOnlineMove?.({ cellIndex: idx })}
              className={`flex aspect-square items-center justify-center rounded-2xl border-2 font-display text-4xl font-bold transition ${
                cell === 'X'
                  ? 'border-coral-orange bg-coral-tint text-coral-accent'
                  : cell === 'O'
                  ? 'border-fresh-green bg-green-tint text-green-accent'
                  : 'border-surface-border bg-surface-elevated hover:bg-surface-muted disabled:opacity-70'
              }`}
            >
              {cell}
            </button>
          ))}
        </div>
      </div>
    );
  }

  const handleCellClick = (idx: number) => {
    if (finished || board[idx] !== '' || currentTurn !== 'X') return;
    const next = [...board];
    next[idx] = 'X';
    setBoard(next);
    const w = checkWinner(next);
    if (w) {
      setFinished(true);
      setStatusText('You win!');
      onGameFinished(120, true, 'Victory!', '3 in a row on Tic-Tac-Toe.');
    } else if (next.every((c) => c !== '')) {
      setFinished(true);
      setStatusText('Draw match!');
      onGameFinished(70, false, 'Draw Match', 'Tight 3x3 standoff!');
    } else {
      setCurrentTurn('O');
      setStatusText('Demo Bot thinking...');
    }
  };

  return (
    <div className="flex flex-col items-center gap-4">
      <div className="rounded-xl bg-surface-muted px-4 py-2 text-sm font-semibold text-ink-primary">
        {statusText} · {mode}
      </div>

      <div className="grid w-full max-w-[280px] grid-cols-3 gap-2.5">
        {board.map((cell, idx) => (
          <button
            key={idx}
            type="button"
            disabled={finished || cell !== '' || currentTurn !== 'X'}
            onClick={() => handleCellClick(idx)}
            className={`flex aspect-square items-center justify-center rounded-2xl border-2 font-display text-4xl font-bold transition ${
              cell === 'X'
                ? 'border-coral-orange bg-coral-tint text-coral-accent'
                : cell === 'O'
                ? 'border-fresh-green bg-green-tint text-green-accent'
                : 'border-surface-border bg-surface-elevated hover:bg-surface-muted'
            }`}
          >
            {cell}
          </button>
        ))}
      </div>
    </div>
  );
};

export const ConnectFourGame: React.FC<{
  mode: PlayMode;
  onlineRoom?: OnlineRoomView | null;
  onOnlineMove?: (payload: { column: number }) => void;
  onGameFinished: FinishHandler;
}> = ({ mode, onlineRoom, onOnlineMove, onGameFinished }) => {
  const rows = 6;
  const cols = 7;
  const isOnline = Boolean(onlineRoom && onlineRoom.gameId === 'connect_four');

  const [grid, setGrid] = useState<number[][]>(() =>
    Array.from({ length: rows }, () => Array(cols).fill(0))
  );
  const [turn, setTurn] = useState<1 | 2>(1);
  const [finished, setFinished] = useState(false);

  const dropRow = (g: number[][], col: number): number => {
    for (let r = rows - 1; r >= 0; r--) {
      if (g[r][col] === 0) return r;
    }
    return -1;
  };

  const hasFour = (g: number[][], player: number): boolean => {
    const dirs = [
      [0, 1],
      [1, 0],
      [1, 1],
      [1, -1],
    ];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (g[r][c] !== player) continue;
        for (const [dr, dc] of dirs) {
          let count = 1;
          for (let step = 1; step <= 3; step++) {
            const nr = r + dr * step;
            const nc = c + dc * step;
            if (nr >= 0 && nr < rows && nc >= 0 && nc < cols && g[nr][nc] === player) {
              count++;
            }
          }
          if (count === 4) return true;
        }
      }
    }
    return false;
  };

  const pickBotColumn = (g: number[][]): number => {
    const validCols = Array.from({ length: cols }, (_, c) => c).filter((c) => dropRow(g, c) >= 0);
    for (const c of validCols) {
      const r = dropRow(g, c);
      const copy = g.map((row, ri) => (ri === r ? row.map((v, ci) => (ci === c ? 2 : v)) : row));
      if (hasFour(copy, 2)) return c;
    }
    for (const c of validCols) {
      const r = dropRow(g, c);
      const copy = g.map((row, ri) => (ri === r ? row.map((v, ci) => (ci === c ? 1 : v)) : row));
      if (hasFour(copy, 1)) return c;
    }
    if (validCols.includes(3)) return 3;
    return validCols[Math.floor(Math.random() * validCols.length)];
  };

  useEffect(() => {
    if (isOnline) return;
    if (!finished && turn === 2) {
      const timer = setTimeout(() => {
        const c = pickBotColumn(grid);
        const r = dropRow(grid, c);
        if (r >= 0) {
          const next = grid.map((row, ri) =>
            ri === r ? row.map((v, ci) => (ci === c ? 2 : v)) : row
          );
          setGrid(next);
          if (hasFour(next, 2)) {
            setFinished(true);
            setTimeout(() => onGameFinished(50, false, 'Demo Bot Won', 'Bot connected 4 Sage discs.'), 400);
          } else if (next[0].every((v) => v !== 0)) {
            setFinished(true);
            setTimeout(
              () => onGameFinished(90, false, 'Board Full Draw', 'Every column filled without a winner.'),
              400
            );
          } else {
            setTurn(1);
          }
        }
      }, 450);
      return () => clearTimeout(timer);
    }
  }, [turn, finished, grid, isOnline, onGameFinished]);

  if (isOnline && onlineRoom) {
    const serverGrid: number[][] =
      onlineRoom.state?.grid ?? Array.from({ length: rows }, () => Array(cols).fill(0));
    const mySeat = onlineRoom.mySeatIndex;
    const currentTurnSeat: number = onlineRoom.state?.currentTurnSeat ?? 0;
    const isMyTurn = onlineRoom.status === 'PLAYING' && mySeat !== null && currentTurnSeat === mySeat;
    const p0 = onlineRoom.players.find((p) => p.seatIndex === 0);
    const p1 = onlineRoom.players.find((p) => p.seatIndex === 1);

    return (
      <div className="flex flex-col items-center gap-3">
        <div className="flex flex-wrap items-center justify-center gap-2">
          <span
            className={`rounded-xl px-3 py-1.5 text-xs font-bold ${
              currentTurnSeat === 0 && onlineRoom.status === 'PLAYING'
                ? 'bg-coral-orange text-white'
                : 'bg-surface-muted text-ink-muted'
            }`}
          >
            {p0 ? p0.nickname : 'Seat 1'} (Coral)
          </span>
          <span
            className={`rounded-xl px-3 py-1.5 text-xs font-bold ${
              currentTurnSeat === 1 && onlineRoom.status === 'PLAYING'
                ? 'bg-fresh-green text-deep-charcoal'
                : 'bg-surface-muted text-ink-muted'
            }`}
          >
            {p1 ? p1.nickname : 'Waiting...'} (Sage)
          </span>
        </div>

        <div className="w-full max-w-sm rounded-2xl border border-surface-border bg-surface-banner p-2 shadow-md sm:p-2.5">
          <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
            {serverGrid.map((row, r) =>
              row.map((val, c) => (
                <button
                  key={`${r}-${c}`}
                  type="button"
                  disabled={!isMyTurn}
                  onClick={() => onOnlineMove?.({ column: c })}
                  aria-label={`Drop in column ${c + 1}`}
                  className={`aspect-square w-full rounded-full transition ${
                    val === 1
                      ? 'bg-coral-orange'
                      : val === 2
                      ? 'bg-fresh-green'
                      : 'bg-white/15 hover:bg-white/25'
                  }`}
                />
              ))
            )}
          </div>
        </div>
        <p className="text-xs text-ink-muted">
          {onlineRoom.status === 'WAITING'
            ? `Waiting in Lobby · Room ${onlineRoom.roomCode}`
            : onlineRoom.status === 'STARTING'
            ? 'Countdown in progress...'
            : isMyTurn
            ? 'Your turn — tap any column to drop your disc'
            : 'Waiting for opponent move...'}
        </p>
      </div>
    );
  }

  const handleColClick = (c: number) => {
    if (finished || turn !== 1) return;
    const r = dropRow(grid, c);
    if (r < 0) return;
    const next = grid.map((row, ri) =>
      ri === r ? row.map((v, ci) => (ci === c ? 1 : v)) : row
    );
    setGrid(next);
    if (hasFour(next, 1)) {
      setFinished(true);
      onGameFinished(180, true, 'Connect Four!', 'Connected 4 discs in a line.');
    } else if (next[0].every((v) => v !== 0)) {
      setFinished(true);
      onGameFinished(90, false, 'Draw Match', 'Board completely filled.');
    } else {
      setTurn(2);
    }
  };

  return (
    <div className="flex flex-col items-center gap-3">
      <div className="flex items-center gap-3">
        <span
          className={`rounded-xl px-3 py-1.5 text-xs font-bold ${
            turn === 1 ? 'bg-coral-orange text-white' : 'bg-surface-muted text-ink-muted'
          }`}
        >
          You (Coral)
        </span>
        <span
          className={`rounded-xl px-3 py-1.5 text-xs font-bold ${
            turn === 2 ? 'bg-fresh-green text-deep-charcoal' : 'bg-surface-muted text-ink-muted'
          }`}
        >
          Demo Bot (Sage)
        </span>
      </div>

      <div className="w-full max-w-sm rounded-2xl border border-surface-border bg-surface-banner p-2 shadow-md sm:p-2.5">
        <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
          {grid.map((row, r) =>
            row.map((val, c) => (
              <button
                key={`${r}-${c}`}
                type="button"
                disabled={finished || turn !== 1}
                onClick={() => handleColClick(c)}
                aria-label={`Drop in column ${c + 1}`}
                className={`aspect-square w-full rounded-full transition ${
                  val === 1
                    ? 'bg-coral-orange'
                    : val === 2
                    ? 'bg-fresh-green'
                    : 'bg-white/15 hover:bg-white/25'
                }`}
              />
            ))
          )}
        </div>
      </div>
      <p className="text-xs text-ink-muted">Tap any column to drop your disc ({mode})</p>
    </div>
  );
};

export const DotsAndBoxesGame: React.FC<{ mode: PlayMode; onGameFinished: FinishHandler }> = ({
  mode,
  onGameFinished,
}) => {
  const vsBot = mode !== PlayMode.TABLE_ROOM;
  const [hEdges, setHEdges] = useState<number[][]>(() =>
    Array.from({ length: 4 }, () => Array(3).fill(0))
  );
  const [vEdges, setVEdges] = useState<number[][]>(() =>
    Array.from({ length: 3 }, () => Array(4).fill(0))
  );
  const [boxes, setBoxes] = useState<number[][]>(() =>
    Array.from({ length: 3 }, () => Array(3).fill(0))
  );
  const [turn, setTurn] = useState<1 | 2>(1);
  const [finished, setFinished] = useState(false);

  const evaluateBoxes = (
    h: number[][],
    v: number[][],
    prev: number[][],
    player: number
  ): { nextBoxes: number[][]; gained: number } => {
    let gained = 0;
    const nextBoxes = Array.from({ length: 3 }, (_, r) =>
      Array.from({ length: 3 }, (_, c) => {
        if (prev[r][c] !== 0) return prev[r][c];
        if (h[r][c] !== 0 && h[r + 1][c] !== 0 && v[r][c] !== 0 && v[r][c + 1] !== 0) {
          gained++;
          return player;
        }
        return 0;
      })
    );
    return { nextBoxes, gained };
  };

  const checkGameOver = (b: number[][]) => {
    const flat = b.flat();
    if (flat.every((v) => v !== 0) && !finished) {
      setFinished(true);
      const p1 = flat.filter((v) => v === 1).length;
      const p2 = flat.filter((v) => v === 2).length;
      onGameFinished(
        p1 * 30,
        p1 >= p2,
        p1 > p2 ? `Box Master (${p1}-${p2})` : p1 === p2 ? `Tie (${p1}-${p2})` : `P2/Bot Won (${p2}-${p1})`,
        `Claimed ${p1} of 9 boxes on the grid.`
      );
    }
  };

  const applyMove = (isHorizontal: boolean, r: number, c: number) => {
    if (finished) return;
    if (isHorizontal) {
      if (hEdges[r][c] !== 0) return;
      const nextH = hEdges.map((row, ri) => (ri === r ? row.map((v, ci) => (ci === c ? turn : v)) : row));
      const { nextBoxes, gained } = evaluateBoxes(nextH, vEdges, boxes, turn);
      setHEdges(nextH);
      setBoxes(nextBoxes);
      checkGameOver(nextBoxes);
      if (nextBoxes.flat().some((v) => v === 0) && gained === 0) {
        setTurn(turn === 1 ? 2 : 1);
      }
    } else {
      if (vEdges[r][c] !== 0) return;
      const nextV = vEdges.map((row, ri) => (ri === r ? row.map((v, ci) => (ci === c ? turn : v)) : row));
      const { nextBoxes, gained } = evaluateBoxes(hEdges, nextV, boxes, turn);
      setVEdges(nextV);
      setBoxes(nextBoxes);
      checkGameOver(nextBoxes);
      if (nextBoxes.flat().some((v) => v === 0) && gained === 0) {
        setTurn(turn === 1 ? 2 : 1);
      }
    }
  };

  useEffect(() => {
    if (!finished && vsBot && turn === 2) {
      const timer = setTimeout(() => {
        let chosen: { isH: boolean; r: number; c: number } | null = null;
        for (let br = 0; br < 3; br++) {
          for (let bc = 0; bc < 3; bc++) {
            if (boxes[br][bc] === 0) {
              const sides = [
                { isH: true, r: br, c: bc, val: hEdges[br][bc] },
                { isH: true, r: br + 1, c: bc, val: hEdges[br + 1][bc] },
                { isH: false, r: br, c: bc, val: vEdges[br][bc] },
                { isH: false, r: br, c: bc + 1, val: vEdges[br][bc + 1] },
              ];
              if (sides.filter((s) => s.val !== 0).length === 3) {
                const missing = sides.find((s) => s.val === 0)!;
                chosen = { isH: missing.isH, r: missing.r, c: missing.c };
              }
            }
          }
        }
        if (!chosen) {
          const moves: { isH: boolean; r: number; c: number }[] = [];
          for (let r = 0; r < 4; r++) {
            for (let c = 0; c < 3; c++) {
              if (hEdges[r][c] === 0) moves.push({ isH: true, r, c });
            }
          }
          for (let r = 0; r < 3; r++) {
            for (let c = 0; c < 4; c++) {
              if (vEdges[r][c] === 0) moves.push({ isH: false, r, c });
            }
          }
          if (moves.length > 0) chosen = moves[Math.floor(Math.random() * moves.length)];
        }
        if (chosen) applyMove(chosen.isH, chosen.r, chosen.c);
      }, 380);
      return () => clearTimeout(timer);
    }
  }, [turn, hEdges, vEdges, boxes, finished, vsBot]);

  const p1Score = boxes.flat().filter((v) => v === 1).length;
  const p2Score = boxes.flat().filter((v) => v === 2).length;

  return (
    <div className="flex flex-col items-center gap-3">
      <div className="flex flex-wrap items-center justify-center gap-3 text-xs font-bold sm:text-sm">
        <span className="text-coral-accent">P1: {p1Score}</span>
        <span className="text-green-accent">{vsBot ? `Bot: ${p2Score}` : `P2: ${p2Score}`}</span>
        <span className="font-medium text-ink-muted">
          {vsBot
            ? turn === 1
              ? '· Your Turn'
              : '· Bot Turn'
            : `· Local Pass & Play (${turn === 1 ? 'P1' : 'P2'})`}
        </span>
      </div>

      <div className="max-w-full overflow-x-auto rounded-2xl border border-surface-border bg-surface-elevated p-3.5 shadow-xs sm:p-5">
        {[0, 1, 2, 3].map((r) => (
          <React.Fragment key={r}>
            <div className="flex items-center">
              {[0, 1, 2, 3].map((c) => (
                <React.Fragment key={c}>
                  <div className="h-3 w-3 shrink-0 rounded-full bg-ink-primary sm:h-3.5 sm:w-3.5" />
                  {c < 3 && (
                    <button
                      type="button"
                      disabled={finished || hEdges[r][c] !== 0 || (vsBot && turn !== 1)}
                      onClick={() => applyMove(true, r, c)}
                      className={`mx-1 h-3.5 w-11 rounded-md transition sm:w-14 ${
                        hEdges[r][c] === 1
                          ? 'bg-coral-orange'
                          : hEdges[r][c] === 2
                          ? 'bg-fresh-green'
                          : 'bg-surface-muted hover:bg-surface-border'
                      }`}
                    />
                  )}
                </React.Fragment>
              ))}
            </div>
            {r < 3 && (
              <div className="flex items-center">
                {[0, 1, 2, 3].map((c) => (
                  <React.Fragment key={c}>
                    <button
                      type="button"
                      disabled={finished || vEdges[r][c] !== 0 || (vsBot && turn !== 1)}
                      onClick={() => applyMove(false, r, c)}
                      className={`my-1 h-10 w-3 shrink-0 rounded-md transition sm:h-12 sm:w-3.5 ${
                        vEdges[r][c] === 1
                          ? 'bg-coral-orange'
                          : vEdges[r][c] === 2
                          ? 'bg-fresh-green'
                          : 'bg-surface-muted hover:bg-surface-border'
                      }`}
                    />
                    {c < 3 && (
                      <div
                        className={`mx-1 flex h-10 w-11 items-center justify-center rounded-lg text-[11px] font-bold sm:h-12 sm:w-14 sm:text-xs ${
                          boxes[r][c] === 1
                            ? 'bg-coral-tint text-coral-accent'
                            : boxes[r][c] === 2
                            ? 'bg-green-tint text-green-accent'
                            : 'bg-transparent'
                        }`}
                      >
                        {boxes[r][c] === 1 ? 'P1' : boxes[r][c] === 2 ? (vsBot ? 'BOT' : 'P2') : ''}
                      </div>
                    )}
                  </React.Fragment>
                ))}
              </div>
            )}
          </React.Fragment>
        ))}
      </div>
    </div>
  );
};

// ==================== CHESS (SOLO + ONLINE 2P) ====================

type ChessColor = 'w' | 'b';
type ChessPromo = 'Q' | 'R' | 'B' | 'N';

interface LocalChessState {
  board: string[];
  currentTurnSeat: 0 | 1;
  castling: { wK: boolean; wQ: boolean; bK: boolean; bQ: boolean };
  enPassantTarget: number | null;
  inCheck: ChessColor | null;
  lastMove: { from: number; to: number } | null;
  moveHistory: string[];
  winnerSeat: 0 | 1 | null;
  isDraw: boolean;
  drawReason?: string | null;
}

const CHESS_GLYPHS: Record<string, string> = {
  wK: '♔',
  wQ: '♕',
  wR: '♖',
  wB: '♗',
  wN: '♘',
  wP: '♙',
  bK: '♚',
  bQ: '♛',
  bR: '♜',
  bB: '♝',
  bN: '♞',
  bP: '♟',
};

function createInitialChessLocal(): LocalChessState {
  return {
    board: [
      'bR', 'bN', 'bB', 'bQ', 'bK', 'bB', 'bN', 'bR',
      'bP', 'bP', 'bP', 'bP', 'bP', 'bP', 'bP', 'bP',
      '', '', '', '', '', '', '', '',
      '', '', '', '', '', '', '', '',
      '', '', '', '', '', '', '', '',
      '', '', '', '', '', '', '', '',
      'wP', 'wP', 'wP', 'wP', 'wP', 'wP', 'wP', 'wP',
      'wR', 'wN', 'wB', 'wQ', 'wK', 'wB', 'wN', 'wR',
    ],
    currentTurnSeat: 0,
    castling: { wK: true, wQ: true, bK: true, bQ: true },
    enPassantTarget: null,
    inCheck: null,
    lastMove: null,
    moveHistory: [],
    winnerSeat: null,
    isDraw: false,
    drawReason: null,
  };
}

function chessSqAlg(idx: number): string {
  return `${'abcdefgh'[idx % 8]}${8 - Math.floor(idx / 8)}`;
}

function isChessSqAttacked(board: string[], targetIdx: number, attacker: ChessColor): boolean {
  const tr = Math.floor(targetIdx / 8);
  const tc = targetIdx % 8;
  const pawnDir = attacker === 'w' ? 1 : -1;
  const pr = tr + pawnDir;
  if (pr >= 0 && pr < 8) {
    for (const dc of [-1, 1]) {
      const pc = tc + dc;
      if (pc >= 0 && pc < 8 && board[pr * 8 + pc] === `${attacker}P`) return true;
    }
  }
  const knightDeltas = [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]];
  for (const [dr, dc] of knightDeltas) {
    const nr = tr + dr;
    const nc = tc + dc;
    if (nr >= 0 && nr < 8 && nc >= 0 && nc < 8 && board[nr * 8 + nc] === `${attacker}N`) return true;
  }
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (dr === 0 && dc === 0) continue;
      const nr = tr + dr;
      const nc = tc + dc;
      if (nr >= 0 && nr < 8 && nc >= 0 && nc < 8 && board[nr * 8 + nc] === `${attacker}K`) return true;
    }
  }
  for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
    let nr = tr + dr;
    let nc = tc + dc;
    while (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
      const p = board[nr * 8 + nc];
      if (p) {
        if (p === `${attacker}R` || p === `${attacker}Q`) return true;
        break;
      }
      nr += dr;
      nc += dc;
    }
  }
  for (const [dr, dc] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) {
    let nr = tr + dr;
    let nc = tc + dc;
    while (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
      const p = board[nr * 8 + nc];
      if (p) {
        if (p === `${attacker}B` || p === `${attacker}Q`) return true;
        break;
      }
      nr += dr;
      nc += dc;
    }
  }
  return false;
}

function isChessKingCheck(board: string[], color: ChessColor): boolean {
  const kingIdx = board.indexOf(`${color}K`);
  if (kingIdx < 0) return false;
  return isChessSqAttacked(board, kingIdx, color === 'w' ? 'b' : 'w');
}

function getPseudoChessTargets(state: LocalChessState, fromIdx: number): number[] {
  const piece = state.board[fromIdx];
  if (!piece) return [];
  const color = piece[0] as ChessColor;
  const kind = piece[1];
  const enemy: ChessColor = color === 'w' ? 'b' : 'w';
  const r = Math.floor(fromIdx / 8);
  const c = fromIdx % 8;
  const targets: number[] = [];

  if (kind === 'P') {
    const dir = color === 'w' ? -1 : 1;
    const startRow = color === 'w' ? 6 : 1;
    const oneR = r + dir;
    if (oneR >= 0 && oneR < 8 && !state.board[oneR * 8 + c]) {
      targets.push(oneR * 8 + c);
      const twoR = r + dir * 2;
      if (r === startRow && !state.board[twoR * 8 + c]) {
        targets.push(twoR * 8 + c);
      }
    }
    for (const dc of [-1, 1]) {
      const nc = c + dc;
      if (nc >= 0 && nc < 8 && oneR >= 0 && oneR < 8) {
        const capIdx = oneR * 8 + nc;
        const tp = state.board[capIdx];
        if ((tp && tp[0] === enemy) || state.enPassantTarget === capIdx) {
          targets.push(capIdx);
        }
      }
    }
    return targets;
  }

  if (kind === 'N') {
    for (const [dr, dc] of [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]]) {
      const nr = r + dr;
      const nc = c + dc;
      if (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
        const p = state.board[nr * 8 + nc];
        if (!p || p[0] === enemy) targets.push(nr * 8 + nc);
      }
    }
    return targets;
  }

  if (kind === 'K') {
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        if (dr === 0 && dc === 0) continue;
        const nr = r + dr;
        const nc = c + dc;
        if (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
          const p = state.board[nr * 8 + nc];
          if (!p || p[0] === enemy) targets.push(nr * 8 + nc);
        }
      }
    }
    if (!isChessSqAttacked(state.board, fromIdx, enemy)) {
      if (color === 'w' && fromIdx === 60) {
        if (
          state.castling.wK &&
          !state.board[61] &&
          !state.board[62] &&
          state.board[63] === 'wR' &&
          !isChessSqAttacked(state.board, 61, 'b') &&
          !isChessSqAttacked(state.board, 62, 'b')
        ) targets.push(62);
        if (
          state.castling.wQ &&
          !state.board[59] &&
          !state.board[58] &&
          !state.board[57] &&
          state.board[56] === 'wR' &&
          !isChessSqAttacked(state.board, 59, 'b') &&
          !isChessSqAttacked(state.board, 58, 'b')
        ) targets.push(58);
      }
      if (color === 'b' && fromIdx === 4) {
        if (
          state.castling.bK &&
          !state.board[5] &&
          !state.board[6] &&
          state.board[7] === 'bR' &&
          !isChessSqAttacked(state.board, 5, 'w') &&
          !isChessSqAttacked(state.board, 6, 'w')
        ) targets.push(6);
        if (
          state.castling.bQ &&
          !state.board[3] &&
          !state.board[2] &&
          !state.board[1] &&
          state.board[0] === 'bR' &&
          !isChessSqAttacked(state.board, 3, 'w') &&
          !isChessSqAttacked(state.board, 2, 'w')
        ) targets.push(2);
      }
    }
    return targets;
  }

  const dirs: number[][] = [];
  if (kind === 'R' || kind === 'Q') dirs.push([-1, 0], [1, 0], [0, -1], [0, 1]);
  if (kind === 'B' || kind === 'Q') dirs.push([-1, -1], [-1, 1], [1, -1], [1, 1]);
  for (const [dr, dc] of dirs) {
    let nr = r + dr;
    let nc = c + dc;
    while (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
      const idx = nr * 8 + nc;
      const p = state.board[idx];
      if (!p) targets.push(idx);
      else {
        if (p[0] === enemy) targets.push(idx);
        break;
      }
      nr += dr;
      nc += dc;
    }
  }
  return targets;
}

function applyChessMoveLocal(
  state: LocalChessState,
  from: number,
  to: number,
  promotion: ChessPromo = 'Q'
): LocalChessState {
  const nextBoard = [...state.board];
  const piece = nextBoard[from];
  const color = piece[0] as ChessColor;
  const kind = piece[1];
  const nextCastling = { ...state.castling };
  let nextEp: number | null = null;
  let notation = `${chessSqAlg(from)}→${chessSqAlg(to)}`;

  if (kind === 'P' && state.enPassantTarget === to && !nextBoard[to]) {
    const capRow = color === 'w' ? Math.floor(to / 8) + 1 : Math.floor(to / 8) - 1;
    nextBoard[capRow * 8 + (to % 8)] = '';
  }
  if (kind === 'P' && Math.abs(Math.floor(to / 8) - Math.floor(from / 8)) === 2) {
    nextEp = ((Math.floor(from / 8) + Math.floor(to / 8)) / 2) * 8 + (from % 8);
  }
  if (kind === 'K' && Math.abs((to % 8) - (from % 8)) === 2) {
    if (to === 62) { nextBoard[61] = 'wR'; nextBoard[63] = ''; notation = 'O-O'; }
    else if (to === 58) { nextBoard[59] = 'wR'; nextBoard[56] = ''; notation = 'O-O-O'; }
    else if (to === 6) { nextBoard[5] = 'bR'; nextBoard[7] = ''; notation = 'O-O'; }
    else if (to === 2) { nextBoard[3] = 'bR'; nextBoard[0] = ''; notation = 'O-O-O'; }
  }

  nextBoard[to] = piece;
  nextBoard[from] = '';

  const destRow = Math.floor(to / 8);
  if (kind === 'P' && (destRow === 0 || destRow === 7)) {
    nextBoard[to] = `${color}${promotion}`;
    notation += `=${promotion}`;
  }
  if (piece === 'wK') { nextCastling.wK = false; nextCastling.wQ = false; }
  if (piece === 'bK') { nextCastling.bK = false; nextCastling.bQ = false; }
  if (from === 63 || to === 63) nextCastling.wK = false;
  if (from === 56 || to === 56) nextCastling.wQ = false;
  if (from === 7 || to === 7) nextCastling.bK = false;
  if (from === 0 || to === 0) nextCastling.bQ = false;

  const nextSeat: 0 | 1 = color === 'w' ? 1 : 0;
  const nextColor: ChessColor = nextSeat === 0 ? 'w' : 'b';
  const check = isChessKingCheck(nextBoard, nextColor) ? nextColor : null;
  if (check) notation += '+';

  return {
    ...state,
    board: nextBoard,
    currentTurnSeat: nextSeat,
    castling: nextCastling,
    enPassantTarget: nextEp,
    inCheck: check,
    lastMove: { from, to },
    moveHistory: [...state.moveHistory, notation],
  };
}

function getLegalTargetsForSquare(state: LocalChessState, fromIdx: number): number[] {
  const piece = state.board[fromIdx];
  if (!piece) return [];
  const color = piece[0] as ChessColor;
  return getPseudoChessTargets(state, fromIdx).filter((to) => {
    const candidate = applyChessMoveLocal(state, fromIdx, to);
    return !isChessKingCheck(candidate.board, color);
  });
}

function getAllLegalMovesLocal(state: LocalChessState, color: ChessColor): Array<{ from: number; to: number }> {
  const list: Array<{ from: number; to: number }> = [];
  for (let from = 0; from < 64; from++) {
    if (state.board[from]?.[0] !== color) continue;
    for (const to of getLegalTargetsForSquare(state, from)) {
      list.push({ from, to });
    }
  }
  return list;
}

const PIECE_VALUES: Record<string, number> = { P: 10, N: 30, B: 32, R: 50, Q: 90, K: 900 };

export const ChessGame: React.FC<{
  mode: PlayMode;
  onlineRoom?: OnlineRoomView | null;
  onOnlineMove?: (payload: { from?: number; to?: number; promotion?: ChessPromo; resign?: boolean }) => void;
  onGameFinished: FinishHandler;
}> = ({ mode, onlineRoom, onOnlineMove, onGameFinished }) => {
  const isOnline = Boolean(onlineRoom && onlineRoom.gameId === 'chess');
  const [localChess, setLocalChess] = useState<LocalChessState>(() => createInitialChessLocal());
  const [selectedSq, setSelectedSq] = useState<number | null>(null);
  const [pendingPromo, setPendingPromo] = useState<{ from: number; to: number } | null>(null);

  const activeState: LocalChessState = isOnline && onlineRoom?.state
    ? (onlineRoom.state as LocalChessState)
    : localChess;

  const mySeat = isOnline ? onlineRoom?.mySeatIndex ?? 0 : 0;
  const myColor: ChessColor = mySeat === 1 ? 'b' : 'w';
  const flipped = isOnline && mySeat === 1;
  const isPlayable = isOnline
    ? onlineRoom?.status === 'PLAYING' && activeState.currentTurnSeat === mySeat
    : activeState.winnerSeat === null && !activeState.isDraw && activeState.currentTurnSeat === 0;

  const legalTargets = React.useMemo(() => {
    if (selectedSq === null || !isPlayable) return new Set<number>();
    const p = activeState.board[selectedSq];
    if (!p || p[0] !== myColor) return new Set<number>();
    return new Set(getLegalTargetsForSquare(activeState, selectedSq));
  }, [selectedSq, activeState, isPlayable, myColor]);

  // Solo bot move for Black (seat 1)
  useEffect(() => {
    if (isOnline || localChess.winnerSeat !== null || localChess.isDraw || localChess.currentTurnSeat !== 1) {
      return;
    }
    const timer = setTimeout(() => {
      const moves = getAllLegalMovesLocal(localChess, 'b');
      if (moves.length === 0) {
        const won = localChess.inCheck === 'b';
        setLocalChess((prev) => ({ ...prev, winnerSeat: won ? 0 : null, isDraw: !won }));
        onGameFinished(
          won ? 240 : 100,
          won,
          won ? 'Checkmate!' : 'Stalemate Draw',
          won ? 'You checkmated the Dining Chess Bot.' : 'Clean stalemate draw.'
        );
        return;
      }
      // Prefer captures or checks
      let bestMove = moves[0];
      let bestScore = -999;
      for (const m of moves) {
        const cap = localChess.board[m.to];
        let sc = cap ? PIECE_VALUES[cap[1]] ?? 10 : Math.random() * 4;
        const cand = applyChessMoveLocal(localChess, m.from, m.to, 'Q');
        if (isChessKingCheck(cand.board, 'w')) sc += 15;
        if (sc > bestScore) {
          bestScore = sc;
          bestMove = m;
        }
      }
      const next = applyChessMoveLocal(localChess, bestMove.from, bestMove.to, 'Q');
      const whiteMoves = getAllLegalMovesLocal(next, 'w');
      if (whiteMoves.length === 0) {
        const lost = next.inCheck === 'w';
        const finalState: LocalChessState = {
          ...next,
          winnerSeat: lost ? 1 : null,
          isDraw: !lost,
          moveHistory: lost
            ? [...next.moveHistory.slice(0, -1), `${next.moveHistory.at(-1)?.replace(/\+$/, '')}#`]
            : next.moveHistory,
        };
        setLocalChess(finalState);
        setTimeout(() => {
          onGameFinished(
            lost ? 60 : 100,
            false,
            lost ? 'Bot Checkmated You' : 'Stalemate',
            lost ? 'Demo Chess Bot found checkmate.' : 'No legal moves left.'
          );
        }, 450);
      } else {
        setLocalChess(next);
      }
    }, 450);
    return () => clearTimeout(timer);
  }, [isOnline, localChess, onGameFinished]);

  const executePlayerMove = (from: number, to: number, promo: ChessPromo = 'Q') => {
    setSelectedSq(null);
    setPendingPromo(null);
    if (isOnline) {
      onOnlineMove?.({ from, to, promotion: promo });
      return;
    }
    const next = applyChessMoveLocal(localChess, from, to, promo);
    const blackMoves = getAllLegalMovesLocal(next, 'b');
    if (blackMoves.length === 0) {
      const won = next.inCheck === 'b';
      const finalState: LocalChessState = {
        ...next,
        winnerSeat: won ? 0 : null,
        isDraw: !won,
        moveHistory: won
          ? [...next.moveHistory.slice(0, -1), `${next.moveHistory.at(-1)?.replace(/\+$/, '')}#`]
          : next.moveHistory,
      };
      setLocalChess(finalState);
      setTimeout(() => {
        onGameFinished(
          won ? 240 : 110,
          won,
          won ? 'Checkmate!' : 'Stalemate Draw',
          won ? `Victory in ${finalState.moveHistory.length} half-moves!` : 'Game ended in stalemate.'
        );
      }, 450);
    } else {
      setLocalChess(next);
    }
  };

  const handleSquareTap = (sqIdx: number) => {
    if (!isPlayable) return;
    if (selectedSq !== null && legalTargets.has(sqIdx)) {
      const movingPiece = activeState.board[selectedSq];
      const destRow = Math.floor(sqIdx / 8);
      if (movingPiece?.[1] === 'P' && (destRow === 0 || destRow === 7)) {
        setPendingPromo({ from: selectedSq, to: sqIdx });
        return;
      }
      executePlayerMove(selectedSq, sqIdx);
      return;
    }
    const clickedPiece = activeState.board[sqIdx];
    if (clickedPiece && clickedPiece[0] === myColor) {
      setSelectedSq(selectedSq === sqIdx ? null : sqIdx);
    } else {
      setSelectedSq(null);
    }
  };

  const turnPlayer = isOnline
    ? onlineRoom?.players.find((p) => p.seatIndex === activeState.currentTurnSeat)
    : null;

  const displayOrder = React.useMemo(() => {
    const indices: number[] = [];
    for (let vr = 0; vr < 8; vr++) {
      for (let vc = 0; vc < 8; vc++) {
        const r = flipped ? 7 - vr : vr;
        const c = flipped ? 7 - vc : vc;
        indices.push(r * 8 + c);
      }
    }
    return indices;
  }, [flipped]);

  return (
    <div className="flex flex-col items-center gap-3">
      <div className="flex w-full flex-wrap items-center justify-between gap-2 rounded-xl bg-surface-muted px-3.5 py-2 text-xs font-semibold text-ink-primary">
        <span>
          {isOnline && onlineRoom?.status !== 'PLAYING' && onlineRoom?.status !== 'FINISHED'
            ? `Lobby · Room ${onlineRoom?.roomCode}`
            : activeState.winnerSeat !== null
            ? activeState.winnerSeat === mySeat
              ? 'Checkmate — You Won!'
              : 'Match Over'
            : activeState.isDraw
            ? activeState.drawReason || 'Draw'
            : activeState.currentTurnSeat === mySeat
            ? `Your Turn (${myColor === 'w' ? 'White' : 'Black'})${activeState.inCheck === myColor ? ' · CHECK!' : ''}`
            : `${turnPlayer?.nickname || (isOnline ? 'Opponent' : 'Chess Bot')}'s Turn${activeState.inCheck ? ' · CHECK!' : ''}`}
        </span>

        {((isOnline && onlineRoom?.status === 'PLAYING') || (!isOnline && activeState.winnerSeat === null)) && (
          <button
            type="button"
            onClick={() => {
              if (isOnline) {
                onOnlineMove?.({ resign: true });
              } else {
                onGameFinished(40, false, 'Resigned', 'Resigned the match against Chess Bot.');
              }
            }}
            className="rounded-lg border border-surface-border bg-surface-card px-2.5 py-1 text-[11px] font-bold text-coral-accent hover:bg-coral-tint"
          >
            Resign
          </button>
        )}
      </div>

      {pendingPromo && (
        <div className="flex w-full items-center justify-center gap-2 rounded-xl border border-coral-orange bg-coral-tint p-2">
          <span className="text-xs font-bold text-coral-accent">Promote Pawn:</span>
          {(['Q', 'R', 'B', 'N'] as ChessPromo[]).map((promo) => (
            <button
              key={promo}
              type="button"
              onClick={() => executePlayerMove(pendingPromo.from, pendingPromo.to, promo)}
              className="flex h-9 w-9 items-center justify-center rounded-lg bg-white text-xl shadow-xs hover:bg-surface-muted"
            >
              {CHESS_GLYPHS[`${myColor}${promo}`]}
            </button>
          ))}
        </div>
      )}

      <div className="grid w-full max-w-[340px] grid-cols-8 overflow-hidden rounded-2xl border-2 border-deep-charcoal shadow-md">
        {displayOrder.map((sqIdx) => {
          const r = Math.floor(sqIdx / 8);
          const c = sqIdx % 8;
          const isDarkSq = (r + c) % 2 === 1;
          const piece = activeState.board[sqIdx];
          const isSelected = selectedSq === sqIdx;
          const isLegal = legalTargets.has(sqIdx);
          const isLast =
            activeState.lastMove &&
            (activeState.lastMove.from === sqIdx || activeState.lastMove.to === sqIdx);
          const isKingInDanger = piece && piece[1] === 'K' && activeState.inCheck === piece[0];

          return (
            <button
              key={sqIdx}
              type="button"
              onClick={() => handleSquareTap(sqIdx)}
              aria-label={`Chess square ${chessSqAlg(sqIdx)}`}
              className={`relative flex aspect-square items-center justify-center text-2xl transition sm:text-[26px] ${
                isKingInDanger
                  ? 'bg-red-500/80'
                  : isSelected
                  ? 'bg-coral-orange/75'
                  : isLast
                  ? isDarkSq
                    ? 'bg-amber-700/70'
                    : 'bg-amber-300/80'
                  : isDarkSq
                  ? 'bg-[#6F5846]'
                  : 'bg-[#F3ECE0]'
              }`}
            >
              {piece && (
                <span
                  className={
                    piece[0] === 'w'
                      ? 'text-white drop-shadow-[0_1.5px_1.5px_rgba(20,22,20,0.95)]'
                      : 'text-[#181A18] drop-shadow-[0_1px_1px_rgba(255,255,255,0.45)]'
                  }
                >
                  {CHESS_GLYPHS[piece]}
                </span>
              )}
              {isLegal && !piece && (
                <span className="h-2.5 w-2.5 rounded-full bg-fresh-green/90 ring-2 ring-deep-charcoal/40" />
              )}
              {isLegal && piece && (
                <span className="pointer-events-none absolute inset-0.5 rounded-full border-2 border-fresh-green" />
              )}
            </button>
          );
        })}
      </div>

      <div className="flex w-full max-w-[340px] items-center justify-between text-[11px] text-ink-muted">
        <span>You: {myColor === 'w' ? 'White ♔' : 'Black ♚'}</span>
        <span className="truncate pl-2">
          {activeState.moveHistory.length > 0
            ? `Last moves: ${activeState.moveHistory.slice(-4).join(' · ')}`
            : `Classic Rules · ${mode}`}
        </span>
      </div>
    </div>
  );
};

// ==================== LUDO (SOLO + ONLINE 2-4P) ====================

interface LudoStateView {
  activeSeats: number[];
  tokens: Record<number, number[]>;
  currentTurnSeat: number;
  phase: 'ROLL' | 'MOVE';
  diceValue: number | null;
  lastDiceValue: number | null;
  consecutiveSixes: number;
  lastEvent: string;
  winnerSeat: number | null;
}

const LUDO_SEAT_META = [
  { name: 'Coral', fill: '#FF795E', bgClass: 'bg-coral-orange', textClass: 'text-white' },
  { name: 'Sage', fill: '#64A95B', bgClass: 'bg-fresh-green', textClass: 'text-deep-charcoal' },
  { name: 'Amber', fill: '#E5A119', bgClass: 'bg-gold-amber', textClass: 'text-deep-charcoal' },
  { name: 'Lavender', fill: '#8B72BE', bgClass: 'bg-soft-lavender', textClass: 'text-deep-charcoal' },
];

const LUDO_RING_COORDS: Array<[number, number]> = [
  [6, 1], [6, 2], [6, 3], [6, 4], [6, 5],
  [5, 6], [4, 6], [3, 6], [2, 6], [1, 6], [0, 6],
  [0, 7], [0, 8],
  [1, 8], [2, 8], [3, 8], [4, 8], [5, 8],
  [6, 9], [6, 10], [6, 11], [6, 12], [6, 13], [6, 14],
  [7, 14], [8, 14],
  [8, 13], [8, 12], [8, 11], [8, 10], [8, 9],
  [9, 8], [10, 8], [11, 8], [12, 8], [13, 8], [14, 8],
  [14, 7], [14, 6],
  [13, 6], [12, 6], [11, 6], [10, 6], [9, 6],
  [8, 5], [8, 4], [8, 3], [8, 2], [8, 1], [8, 0],
  [7, 0], [6, 0],
];

const LUDO_HOME_COORDS: Record<number, Array<[number, number]>> = {
  0: [[7, 1], [7, 2], [7, 3], [7, 4], [7, 5]],
  1: [[1, 7], [2, 7], [3, 7], [4, 7], [5, 7]],
  2: [[7, 13], [7, 12], [7, 11], [7, 10], [7, 9]],
  3: [[13, 7], [12, 7], [11, 7], [10, 7], [9, 7]],
};

const LUDO_YARD_COORDS: Record<number, Array<[number, number]>> = {
  0: [[1.6, 1.6], [1.6, 3.6], [3.6, 1.6], [3.6, 3.6]],
  1: [[1.6, 10.6], [1.6, 12.6], [3.6, 10.6], [3.6, 12.6]],
  2: [[10.6, 10.6], [10.6, 12.6], [12.6, 10.6], [12.6, 12.6]],
  3: [[10.6, 1.6], [10.6, 3.6], [12.6, 1.6], [12.6, 3.6]],
};

const LUDO_CENTER_FINISH: Record<number, [number, number]> = {
  0: [7, 6.2],
  1: [6.2, 7],
  2: [7, 7.8],
  3: [7.8, 7],
};

const LUDO_SAFE_RINGS = new Set([0, 8, 13, 21, 26, 34, 39, 47]);
const LUDO_OFFSETS = [0, 13, 26, 39];

function getLudoCoord(seat: number, tokenIdx: number, progress: number): [number, number] {
  const s = seat % 4;
  if (progress < 0) return LUDO_YARD_COORDS[s][tokenIdx];
  if (progress >= 56) return LUDO_CENTER_FINISH[s];
  if (progress >= 51) return LUDO_HOME_COORDS[s][progress - 51];
  const ringIdx = (LUDO_OFFSETS[s] + progress) % 52;
  return LUDO_RING_COORDS[ringIdx];
}

function getLegalLudoIndices(tokens: number[], dice: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i] === -1 && dice === 6) out.push(i);
    else if (tokens[i] >= 0 && tokens[i] < 56 && tokens[i] + dice <= 56) out.push(i);
  }
  return out;
}

export const LudoGame: React.FC<{
  mode: PlayMode;
  onlineRoom?: OnlineRoomView | null;
  onOnlineMove?: (payload: { action: 'roll' | 'moveToken'; tokenIndex?: number }) => void;
  onGameFinished: FinishHandler;
}> = ({ mode, onlineRoom, onOnlineMove, onGameFinished }) => {
  const isOnline = Boolean(onlineRoom && onlineRoom.gameId === 'ludo');
  const [localState, setLocalState] = useState<LudoStateView>(() => ({
    activeSeats: [0, 1],
    tokens: { 0: [-1, -1, -1, -1], 1: [-1, -1, -1, -1] },
    currentTurnSeat: 0,
    phase: 'ROLL',
    diceValue: null,
    lastDiceValue: null,
    consecutiveSixes: 0,
    lastEvent: 'Roll the dice! (Solo vs Ludo Bot)',
    winnerSeat: null,
  }));

  const state: LudoStateView = isOnline && onlineRoom?.state
    ? (onlineRoom.state as LudoStateView)
    : localState;

  const mySeat = isOnline ? onlineRoom?.mySeatIndex ?? 0 : 0;
  const isMyTurn = isOnline
    ? onlineRoom?.status === 'PLAYING' && state.currentTurnSeat === mySeat
    : state.winnerSeat === null && state.currentTurnSeat === 0;

  const legalTokenIndices = React.useMemo(() => {
    if (!isMyTurn || state.phase !== 'MOVE' || state.diceValue === null) return [];
    return getLegalLudoIndices(state.tokens[mySeat] ?? [-1, -1, -1, -1], state.diceValue);
  }, [isMyTurn, state, mySeat]);

  const applyLocalTokenMove = (prev: LudoStateView, seat: number, tokenIdx: number): LudoStateView => {
    const dice = prev.diceValue ?? 1;
    const myTokens = [...(prev.tokens[seat] ?? [-1, -1, -1, -1])];
    const oldPos = myTokens[tokenIdx];
    const newPos = oldPos === -1 ? 0 : oldPos + dice;
    myTokens[tokenIdx] = newPos;

    const nextTokens = { ...prev.tokens, [seat]: myTokens };
    let captured = false;
    if (newPos >= 0 && newPos <= 50) {
      const ringIdx = (LUDO_OFFSETS[seat % 4] + newPos) % 52;
      if (!LUDO_SAFE_RINGS.has(ringIdx)) {
        for (const other of prev.activeSeats) {
          if (other === seat) continue;
          const ot = [...(nextTokens[other] ?? [-1, -1, -1, -1])];
          for (let ti = 0; ti < ot.length; ti++) {
            if (ot[ti] >= 0 && ot[ti] <= 50 && (LUDO_OFFSETS[other % 4] + ot[ti]) % 52 === ringIdx) {
              ot[ti] = -1;
              captured = true;
            }
          }
          nextTokens[other] = ot;
        }
      }
    }

    const won = myTokens.every((p) => p === 56);
    const bonus = dice === 6 || captured || newPos === 56;
    const nextSeat = prev.activeSeats[(prev.activeSeats.indexOf(seat) + 1) % prev.activeSeats.length];

    return {
      ...prev,
      tokens: nextTokens,
      phase: 'ROLL',
      diceValue: null,
      consecutiveSixes: bonus ? prev.consecutiveSixes : 0,
      currentTurnSeat: won || bonus ? seat : nextSeat,
      winnerSeat: won ? seat : null,
      lastEvent: won
        ? `${seat === 0 ? 'You' : 'Ludo Bot'} brought all 4 tokens home!`
        : captured
        ? `${seat === 0 ? 'You' : 'Bot'} captured an opponent token — bonus roll!`
        : bonus
        ? `${seat === 0 ? 'You' : 'Bot'} rolled 6 — bonus roll!`
        : `${seat === 0 ? 'You' : 'Bot'} moved token #${tokenIdx + 1}.`,
    };
  };

  // Solo bot turn runner
  useEffect(() => {
    if (isOnline || localState.winnerSeat !== null || localState.currentTurnSeat !== 1) return;
    const timer = setTimeout(() => {
      if (localState.phase === 'ROLL') {
        const dice = 1 + Math.floor(Math.random() * 6);
        const legal = getLegalLudoIndices(localState.tokens[1], dice);
        if (legal.length === 0) {
          setLocalState((prev) => ({
            ...prev,
            lastDiceValue: dice,
            diceValue: null,
            phase: 'ROLL',
            consecutiveSixes: 0,
            currentTurnSeat: 0,
            lastEvent: `Bot rolled ${dice} — no moves. Your turn!`,
          }));
        } else {
          setLocalState((prev) => ({
            ...prev,
            lastDiceValue: dice,
            diceValue: dice,
            phase: 'MOVE',
            lastEvent: `Bot rolled ${dice}...`,
          }));
        }
      } else {
        const dice = localState.diceValue ?? 1;
        const legal = getLegalLudoIndices(localState.tokens[1], dice);
        // Prefer bringing token out or advancing furthest token
        const pick = legal.sort((a, b) => localState.tokens[1][b] - localState.tokens[1][a])[0] ?? legal[0];
        const next = applyLocalTokenMove(localState, 1, pick);
        setLocalState(next);
        if (next.winnerSeat === 1) {
          setTimeout(() => onGameFinished(60, false, 'Ludo Bot Won', 'Bot got all 4 tokens home first.'), 450);
        }
      }
    }, 550);
    return () => clearTimeout(timer);
  }, [isOnline, localState, onGameFinished]);

  const handleLocalRoll = () => {
    if (!isMyTurn || localState.phase !== 'ROLL') return;
    const dice = 1 + Math.floor(Math.random() * 6);
    const legal = getLegalLudoIndices(localState.tokens[0], dice);
    if (legal.length === 0) {
      setLocalState((prev) => ({
        ...prev,
        lastDiceValue: dice,
        diceValue: null,
        consecutiveSixes: 0,
        phase: 'ROLL',
        currentTurnSeat: 1,
        lastEvent: `You rolled ${dice} — no moves available.`,
      }));
    } else {
      setLocalState((prev) => ({
        ...prev,
        lastDiceValue: dice,
        diceValue: dice,
        consecutiveSixes: dice === 6 ? prev.consecutiveSixes + 1 : 0,
        phase: 'MOVE',
        lastEvent: `You rolled ${dice}! Tap a pulsing Coral token.`,
      }));
    }
  };

  const handleTokenClick = (seat: number, tokenIdx: number) => {
    if (seat !== mySeat || !legalTokenIndices.includes(tokenIdx)) return;
    if (isOnline) {
      onOnlineMove?.({ action: 'moveToken', tokenIndex: tokenIdx });
      return;
    }
    const next = applyLocalTokenMove(localState, 0, tokenIdx);
    setLocalState(next);
    if (next.winnerSeat === 0) {
      setTimeout(() => onGameFinished(220, true, 'Ludo Champion!', 'All 4 Coral tokens reached home!'), 450);
    }
  };

  const turnOwner = isOnline
    ? onlineRoom?.players.find((p) => p.seatIndex === state.currentTurnSeat)
    : null;

  return (
    <div className="flex flex-col items-center gap-3">
      <div className="flex w-full flex-wrap items-center justify-between gap-2 rounded-xl bg-surface-muted px-3 py-2 text-xs font-semibold text-ink-primary">
        <span>{state.lastEvent}</span>
        <span className="rounded-lg bg-surface-card px-2 py-0.5 text-[11px] font-bold text-coral-accent">
          {isOnline ? `${state.activeSeats.length} Players` : mode}
        </span>
      </div>

      {/* Custom 15x15 SVG Ludo Board */}
      <div className="w-full max-w-[330px] overflow-hidden rounded-2xl border-2 border-deep-charcoal bg-[#FAF7F2] shadow-md">
        <svg viewBox="0 0 15 15" className="block h-auto w-full select-none">
          {/* Base grid lines */}
          {Array.from({ length: 15 }, (_, r) =>
            Array.from({ length: 15 }, (_, c) => {
              let fill = '#FFFFFF';
              // Home stretches
              if (r === 7 && c >= 1 && c <= 5) fill = '#FFD8CF';
              if (c === 7 && r >= 1 && r <= 5) fill = '#D7EED3';
              if (r === 7 && c >= 9 && c <= 13) fill = '#FCE5B4';
              if (c === 7 && r >= 9 && r <= 13) fill = '#E5DCF8';
              // Start cells
              if (r === 6 && c === 1) fill = '#FF795E';
              if (r === 1 && c === 8) fill = '#8BBF83';
              if (r === 8 && c === 13) fill = '#F4B840';
              if (r === 13 && c === 6) fill = '#B8A2E6';
              return (
                <rect
                  key={`${r}-${c}`}
                  x={c}
                  y={r}
                  width={1}
                  height={1}
                  fill={fill}
                  stroke="#D8D4CA"
                  strokeWidth={0.04}
                />
              );
            })
          )}

          {/* 4 Corner Yards */}
          <rect x={0} y={0} width={6} height={6} fill="#FF795E" stroke="#222522" strokeWidth={0.08} />
          <rect x={0.75} y={0.75} width={4.5} height={4.5} rx={0.4} fill="#FFFFFF" />

          <rect x={9} y={0} width={6} height={6} fill="#8BBF83" stroke="#222522" strokeWidth={0.08} />
          <rect x={9.75} y={0.75} width={4.5} height={4.5} rx={0.4} fill="#FFFFFF" />

          <rect x={9} y={9} width={6} height={6} fill="#F4B840" stroke="#222522" strokeWidth={0.08} />
          <rect x={9.75} y={9.75} width={4.5} height={4.5} rx={0.4} fill="#FFFFFF" />

          <rect x={0} y={9} width={6} height={6} fill="#B8A2E6" stroke="#222522" strokeWidth={0.08} />
          <rect x={0.75} y={9.75} width={4.5} height={4.5} rx={0.4} fill="#FFFFFF" />

          {/* Center 3x3 Home Triangles */}
          <polygon points="6,6 7.5,7.5 6,9" fill="#FF795E" stroke="#222522" strokeWidth={0.06} />
          <polygon points="6,6 9,6 7.5,7.5" fill="#8BBF83" stroke="#222522" strokeWidth={0.06} />
          <polygon points="9,6 9,9 7.5,7.5" fill="#F4B840" stroke="#222522" strokeWidth={0.06} />
          <polygon points="6,9 9,9 7.5,7.5" fill="#B8A2E6" stroke="#222522" strokeWidth={0.06} />

          {/* Star markers on Safe Tiles */}
          {[0, 8, 13, 21, 26, 34, 39, 47].map((ringIdx) => {
            const [r, c] = LUDO_RING_COORDS[ringIdx];
            return (
              <text
                key={`star-${ringIdx}`}
                x={c + 0.5}
                y={r + 0.68}
                textAnchor="middle"
                fontSize={0.55}
                fill="#5C605C"
                opacity={0.75}
              >
                ★
              </text>
            );
          })}

          {/* Tokens */}
          {state.activeSeats.map((seat) => {
            const seatTokens = state.tokens[seat] ?? [-1, -1, -1, -1];
            const meta = LUDO_SEAT_META[seat % 4];
            return seatTokens.map((pos, ti) => {
              const [r, c] = getLudoCoord(seat, ti, pos);
              // Slight micro-offset so stacked tokens stay distinct
              const jitterX = (ti % 2 === 0 ? -0.1 : 0.1) + (seat % 2 === 0 ? -0.04 : 0.04);
              const jitterY = ti < 2 ? -0.08 : 0.08;
              const cx = (pos < 0 ? c : c + 0.5) + (pos < 0 ? 0.4 : jitterX);
              const cy = (pos < 0 ? r : r + 0.5) + (pos < 0 ? 0.4 : jitterY);
              const isMovable = seat === mySeat && legalTokenIndices.includes(ti);

              return (
                <g
                  key={`t-${seat}-${ti}`}
                  onClick={() => isMovable && handleTokenClick(seat, ti)}
                  style={{ cursor: isMovable ? 'pointer' : 'default' }}
                >
                  {isMovable && (
                    <circle
                      cx={cx}
                      cy={cy}
                      r={0.44}
                      fill="none"
                      stroke="#141614"
                      strokeWidth={0.09}
                      strokeDasharray="0.18 0.1"
                    />
                  )}
                  <circle
                    cx={cx}
                    cy={cy}
                    r={0.33}
                    fill={meta.fill}
                    stroke="#141614"
                    strokeWidth={0.07}
                  />
                  <text
                    x={cx}
                    y={cy + 0.11}
                    textAnchor="middle"
                    fontSize={0.3}
                    fontWeight="bold"
                    fill="#141614"
                  >
                    {ti + 1}
                  </text>
                </g>
              );
            });
          })}
        </svg>
      </div>

      {/* Controls */}
      <div className="flex w-full max-w-[330px] items-center justify-between gap-2 rounded-2xl border border-surface-border bg-surface-card p-3">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold text-ink-muted">
            {isMyTurn
              ? state.phase === 'ROLL'
                ? 'Your Turn — Roll the Dice'
                : `Rolled ${state.diceValue} — Tap a highlighted token`
              : `${turnOwner?.nickname || (isOnline ? `Seat ${state.currentTurnSeat + 1}` : 'Ludo Bot')}'s Turn`}
          </p>
          <p className="text-xs font-bold text-ink-primary">
            Last Roll: {state.lastDiceValue ?? '—'}
          </p>
        </div>

        <button
          type="button"
          disabled={!isMyTurn || state.phase !== 'ROLL'}
          onClick={() => (isOnline ? onOnlineMove?.({ action: 'roll' }) : handleLocalRoll())}
          className="flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl bg-coral-orange px-4 py-2 text-xs font-bold text-white transition hover:bg-coral-orange/90 disabled:opacity-45"
        >
          <span className="text-base">🎲</span>
          <span>{state.phase === 'MOVE' && isMyTurn ? `Pick (${state.diceValue})` : 'Roll Dice'}</span>
        </button>
      </div>
    </div>
  );
};

