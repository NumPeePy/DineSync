import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { gameRegistry, initialTriviaQuestions } from '../src/data/urbanForkSeedData';

export type OnlineMultiplayerGameId =
  | 'tic_tac_toe'
  | 'connect_four'
  | 'rock_paper_scissors'
  | 'chess'
  | 'ludo'
  | 'food_trivia'
  | 'word_scramble'
  | 'reaction_rush';

export const ONLINE_MULTIPLAYER_GAME_IDS: ReadonlySet<string> = new Set([
  'tic_tac_toe',
  'connect_four',
  'rock_paper_scissors',
  'chess',
  'ludo',
  'food_trivia',
  'word_scramble',
  'reaction_rush',
]);

export function getPlayerBoundsForGame(gameId: OnlineMultiplayerGameId): {
  minPlayers: number;
  maxPlayers: number;
} {
  switch (gameId) {
    case 'ludo':
    case 'word_scramble':
    case 'reaction_rush':
      return { minPlayers: 2, maxPlayers: 4 };
    case 'food_trivia':
      return { minPlayers: 2, maxPlayers: 8 };
    default:
      return { minPlayers: 2, maxPlayers: 2 };
  }
}

export type RpsChoice = 'rock' | 'paper' | 'scissors';
export type ChessPromotionPiece = 'Q' | 'R' | 'B' | 'N';

export interface TicTacToeState {
  kind: 'tic_tac_toe';
  board: string[]; // 9 cells: '', 'X', 'O'
  currentTurnSeat: 0 | 1;
  winnerSeat: 0 | 1 | null;
  isDraw: boolean;
  winningLine: number[] | null;
}

export interface ConnectFourState {
  kind: 'connect_four';
  grid: number[][]; // 6x7: 0 empty, 1 seat0, 2 seat1
  currentTurnSeat: 0 | 1;
  winnerSeat: 0 | 1 | null;
  isDraw: boolean;
}

export interface RpsRoundRecord {
  round: number;
  seat0Pick: RpsChoice;
  seat1Pick: RpsChoice;
  winnerSeat: 0 | 1 | null;
}

export interface RpsState {
  kind: 'rock_paper_scissors';
  round: number;
  scores: [number, number];
  picks: Partial<Record<0 | 1, RpsChoice>>;
  history: RpsRoundRecord[];
  winnerSeat: 0 | 1 | null;
  isDraw: boolean;
}

export interface ChessState {
  kind: 'chess';
  board: string[]; // 64 squares: 'wK','bP','', idx = r*8 + c
  currentTurnSeat: 0 | 1; // 0 = white, 1 = black
  castling: { wK: boolean; wQ: boolean; bK: boolean; bQ: boolean };
  enPassantTarget: number | null;
  inCheck: 'w' | 'b' | null;
  lastMove: { from: number; to: number } | null;
  moveHistory: string[];
  winnerSeat: 0 | 1 | null;
  isDraw: boolean;
  drawReason: string | null;
}

export interface LudoState {
  kind: 'ludo';
  activeSeats: number[];
  tokens: Record<number, number[]>; // -1 yard, 0..50 shared ring progress, 51..55 home stretch, 56 finished
  currentTurnSeat: number;
  phase: 'ROLL' | 'MOVE';
  diceValue: number | null;
  lastDiceValue: number | null;
  consecutiveSixes: number;
  lastEvent: string;
  winnerSeat: number | null;
  isDraw: boolean;
}

export interface TriviaRoundQuestion {
  id: string;
  category: string;
  question: string;
  options: string[];
  correctIndex: number;
}

export interface FoodTriviaState {
  kind: 'food_trivia';
  questions: TriviaRoundQuestion[];
  qIdx: number;
  questionStartedAt: string;
  durationSec: number;
  answers: Record<number, { optionIndex: number; points: number; isCorrect: boolean }>;
  scores: Record<number, number>;
  revealed: boolean;
  winnerSeat: number | null;
  isDraw: boolean;
}

export interface WordScrambleRound {
  word: string;
  scrambled: string[];
  hint: string;
}

export interface WordScrambleState {
  kind: 'word_scramble';
  rounds: WordScrambleRound[];
  progress: Record<
    number,
    { roundIdx: number; solvedCount: number; score: number; finished: boolean }
  >;
  winnerSeat: number | null;
  isDraw: boolean;
}

export interface ReactionRushState {
  kind: 'reaction_rush';
  round: number;
  totalRounds: number;
  roundPhase: 'ARMING' | 'GO' | 'ROUND_RESULT';
  goAtMs: number;
  taps: Record<number, { reactionMs: number | null; falseStart: boolean; tappedAtMs: number }>;
  scores: Record<number, number>;
  history: Array<{
    round: number;
    results: Record<number, { reactionMs: number | null; falseStart: boolean }>;
  }>;
  winnerSeat: number | null;
  isDraw: boolean;
}

export type ServerGameState =
  | TicTacToeState
  | ConnectFourState
  | RpsState
  | ChessState
  | LudoState
  | FoodTriviaState
  | WordScrambleState
  | ReactionRushState;

export interface RoomPlayerView {
  guestId: string;
  nickname: string;
  avatarId: string;
  seatIndex: number;
  ready: boolean;
  score: number;
  connected: boolean;
}

export interface RoomScoreboardEntry {
  guestId: string;
  nickname: string;
  avatarId: string;
  seatIndex: number;
  score: number;
  rank: number;
  isWinner: boolean;
}

export interface SanitizedRoomView {
  id: string;
  roomCode: string;
  gameId: string;
  gameTitle: string;
  hostGuestId: string;
  hostName: string;
  tableCode: string;
  mode: string;
  visibility: 'TABLE' | 'CROSS_TABLE';
  minPlayers: number;
  maxPlayers: number;
  status: 'WAITING' | 'STARTING' | 'PLAYING' | 'FINISHED' | 'EXPIRED';
  countdownEndsAt: string | null;
  version: number;
  matchSeq: number;
  players: RoomPlayerView[];
  scoreboard: RoomScoreboardEntry[];
  mySeatIndex: number | null;
  expiresAt: string;
  state: unknown;
}

const CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

export function generateRoomCode(): string {
  const bytes = crypto.randomBytes(6);
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  }
  return code;
}

// ==================== CHESS ENGINE ====================

function createInitialChessBoard(): string[] {
  return [
    'bR', 'bN', 'bB', 'bQ', 'bK', 'bB', 'bN', 'bR',
    'bP', 'bP', 'bP', 'bP', 'bP', 'bP', 'bP', 'bP',
    '', '', '', '', '', '', '', '',
    '', '', '', '', '', '', '', '',
    '', '', '', '', '', '', '', '',
    '', '', '', '', '', '', '', '',
    'wP', 'wP', 'wP', 'wP', 'wP', 'wP', 'wP', 'wP',
    'wR', 'wN', 'wB', 'wQ', 'wK', 'wB', 'wN', 'wR',
  ];
}

function squareToAlg(idx: number): string {
  const r = Math.floor(idx / 8);
  const c = idx % 8;
  return `${'abcdefgh'[c]}${8 - r}`;
}

function isSquareAttackedBy(board: string[], targetIdx: number, attackerColor: 'w' | 'b'): boolean {
  const tr = Math.floor(targetIdx / 8);
  const tc = targetIdx % 8;

  // Pawn attacks
  const pawnDir = attackerColor === 'w' ? 1 : -1; // attacker sits at tr + pawnDir
  const pr = tr + pawnDir;
  if (pr >= 0 && pr < 8) {
    for (const dc of [-1, 1]) {
      const pc = tc + dc;
      if (pc >= 0 && pc < 8 && board[pr * 8 + pc] === `${attackerColor}P`) return true;
    }
  }

  // Knight attacks
  const knightDeltas = [
    [-2, -1], [-2, 1], [-1, -2], [-1, 2],
    [1, -2], [1, 2], [2, -1], [2, 1],
  ];
  for (const [dr, dc] of knightDeltas) {
    const nr = tr + dr;
    const nc = tc + dc;
    if (nr >= 0 && nr < 8 && nc >= 0 && nc < 8 && board[nr * 8 + nc] === `${attackerColor}N`) {
      return true;
    }
  }

  // King attacks
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (dr === 0 && dc === 0) continue;
      const nr = tr + dr;
      const nc = tc + dc;
      if (nr >= 0 && nr < 8 && nc >= 0 && nc < 8 && board[nr * 8 + nc] === `${attackerColor}K`) {
        return true;
      }
    }
  }

  // Rook / Queen orthogonal rays
  const ortho = [[-1, 0], [1, 0], [0, -1], [0, 1]];
  for (const [dr, dc] of ortho) {
    let nr = tr + dr;
    let nc = tc + dc;
    while (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
      const p = board[nr * 8 + nc];
      if (p) {
        if (p === `${attackerColor}R` || p === `${attackerColor}Q`) return true;
        break;
      }
      nr += dr;
      nc += dc;
    }
  }

  // Bishop / Queen diagonal rays
  const diag = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
  for (const [dr, dc] of diag) {
    let nr = tr + dr;
    let nc = tc + dc;
    while (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
      const p = board[nr * 8 + nc];
      if (p) {
        if (p === `${attackerColor}B` || p === `${attackerColor}Q`) return true;
        break;
      }
      nr += dr;
      nc += dc;
    }
  }

  return false;
}

function isKingInCheck(board: string[], color: 'w' | 'b'): boolean {
  const kingIdx = board.indexOf(`${color}K`);
  if (kingIdx < 0) return false;
  return isSquareAttackedBy(board, kingIdx, color === 'w' ? 'b' : 'w');
}

function getPseudoMovesForSquare(state: ChessState, fromIdx: number): number[] {
  const piece = state.board[fromIdx];
  if (!piece) return [];
  const color = piece[0] as 'w' | 'b';
  const kind = piece[1];
  const enemy = color === 'w' ? 'b' : 'w';
  const r = Math.floor(fromIdx / 8);
  const c = fromIdx % 8;
  const targets: number[] = [];

  if (kind === 'P') {
    const dir = color === 'w' ? -1 : 1;
    const startRow = color === 'w' ? 6 : 1;
    const oneStepR = r + dir;
    if (oneStepR >= 0 && oneStepR < 8 && !state.board[oneStepR * 8 + c]) {
      targets.push(oneStepR * 8 + c);
      const twoStepR = r + dir * 2;
      if (r === startRow && !state.board[twoStepR * 8 + c]) {
        targets.push(twoStepR * 8 + c);
      }
    }
    for (const dc of [-1, 1]) {
      const nc = c + dc;
      if (nc >= 0 && nc < 8 && oneStepR >= 0 && oneStepR < 8) {
        const capIdx = oneStepR * 8 + nc;
        const targetPiece = state.board[capIdx];
        if ((targetPiece && targetPiece[0] === enemy) || state.enPassantTarget === capIdx) {
          targets.push(capIdx);
        }
      }
    }
    return targets;
  }

  if (kind === 'N') {
    const deltas = [
      [-2, -1], [-2, 1], [-1, -2], [-1, 2],
      [1, -2], [1, 2], [2, -1], [2, 1],
    ];
    for (const [dr, dc] of deltas) {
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
    // Castling
    if (!isSquareAttackedBy(state.board, fromIdx, enemy)) {
      if (color === 'w' && fromIdx === 60) {
        if (
          state.castling.wK &&
          !state.board[61] &&
          !state.board[62] &&
          state.board[63] === 'wR' &&
          !isSquareAttackedBy(state.board, 61, 'b') &&
          !isSquareAttackedBy(state.board, 62, 'b')
        ) {
          targets.push(62);
        }
        if (
          state.castling.wQ &&
          !state.board[59] &&
          !state.board[58] &&
          !state.board[57] &&
          state.board[56] === 'wR' &&
          !isSquareAttackedBy(state.board, 59, 'b') &&
          !isSquareAttackedBy(state.board, 58, 'b')
        ) {
          targets.push(58);
        }
      }
      if (color === 'b' && fromIdx === 4) {
        if (
          state.castling.bK &&
          !state.board[5] &&
          !state.board[6] &&
          state.board[7] === 'bR' &&
          !isSquareAttackedBy(state.board, 5, 'w') &&
          !isSquareAttackedBy(state.board, 6, 'w')
        ) {
          targets.push(6);
        }
        if (
          state.castling.bQ &&
          !state.board[3] &&
          !state.board[2] &&
          !state.board[1] &&
          state.board[0] === 'bR' &&
          !isSquareAttackedBy(state.board, 3, 'w') &&
          !isSquareAttackedBy(state.board, 2, 'w')
        ) {
          targets.push(2);
        }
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
      if (!p) {
        targets.push(idx);
      } else {
        if (p[0] === enemy) targets.push(idx);
        break;
      }
      nr += dr;
      nc += dc;
    }
  }
  return targets;
}

function applyChessTransform(
  state: ChessState,
  from: number,
  to: number,
  promotion: ChessPromotionPiece = 'Q'
): ChessState {
  const nextBoard = [...state.board];
  const piece = nextBoard[from];
  const color = piece[0] as 'w' | 'b';
  const kind = piece[1];
  const nextCastling = { ...state.castling };
  let nextEnPassant: number | null = null;
  let notation = `${squareToAlg(from)}→${squareToAlg(to)}`;

  // En passant capture
  if (kind === 'P' && state.enPassantTarget === to && !nextBoard[to]) {
    const capRow = color === 'w' ? Math.floor(to / 8) + 1 : Math.floor(to / 8) - 1;
    nextBoard[capRow * 8 + (to % 8)] = '';
  }

  // Pawn double move sets en passant target
  if (kind === 'P' && Math.abs(Math.floor(to / 8) - Math.floor(from / 8)) === 2) {
    nextEnPassant = ((Math.floor(from / 8) + Math.floor(to / 8)) / 2) * 8 + (from % 8);
  }

  // Castling rook movement
  if (kind === 'K' && Math.abs((to % 8) - (from % 8)) === 2) {
    if (to === 62) {
      nextBoard[61] = 'wR';
      nextBoard[63] = '';
      notation = 'O-O';
    } else if (to === 58) {
      nextBoard[59] = 'wR';
      nextBoard[56] = '';
      notation = 'O-O-O';
    } else if (to === 6) {
      nextBoard[5] = 'bR';
      nextBoard[7] = '';
      notation = 'O-O';
    } else if (to === 2) {
      nextBoard[3] = 'bR';
      nextBoard[0] = '';
      notation = 'O-O-O';
    }
  }

  nextBoard[to] = piece;
  nextBoard[from] = '';

  // Pawn promotion
  const destRow = Math.floor(to / 8);
  if (kind === 'P' && (destRow === 0 || destRow === 7)) {
    const promoPiece: ChessPromotionPiece =
      promotion === 'R' || promotion === 'B' || promotion === 'N' ? promotion : 'Q';
    nextBoard[to] = `${color}${promoPiece}`;
    notation += `=${promoPiece}`;
  }

  // Update castling flags
  if (piece === 'wK') {
    nextCastling.wK = false;
    nextCastling.wQ = false;
  } else if (piece === 'bK') {
    nextCastling.bK = false;
    nextCastling.bQ = false;
  }
  if (from === 63 || to === 63) nextCastling.wK = false;
  if (from === 56 || to === 56) nextCastling.wQ = false;
  if (from === 7 || to === 7) nextCastling.bK = false;
  if (from === 0 || to === 0) nextCastling.bQ = false;

  const nextSeat: 0 | 1 = color === 'w' ? 1 : 0;
  const nextColor: 'w' | 'b' = nextSeat === 0 ? 'w' : 'b';
  const check = isKingInCheck(nextBoard, nextColor) ? nextColor : null;
  if (check) notation += '+';

  return {
    ...state,
    board: nextBoard,
    currentTurnSeat: nextSeat,
    castling: nextCastling,
    enPassantTarget: nextEnPassant,
    inCheck: check,
    lastMove: { from, to },
    moveHistory: [...state.moveHistory, notation],
  };
}

function getAllLegalChessMoves(state: ChessState, color: 'w' | 'b'): Array<{ from: number; to: number }> {
  const legal: Array<{ from: number; to: number }> = [];
  for (let from = 0; from < 64; from++) {
    const p = state.board[from];
    if (!p || p[0] !== color) continue;
    const pseudo = getPseudoMovesForSquare(state, from);
    for (const to of pseudo) {
      const candidate = applyChessTransform(state, from, to);
      if (!isKingInCheck(candidate.board, color)) {
        legal.push({ from, to });
      }
    }
  }
  return legal;
}

// ==================== LUDO ENGINE ====================

const LUDO_PLAYER_OFFSETS = [0, 13, 26, 39];
const LUDO_SAFE_RING_INDICES = new Set([0, 8, 13, 21, 26, 34, 39, 47]);

function getLegalLudoTokens(tokensForSeat: number[], dice: number): number[] {
  const legal: number[] = [];
  for (let i = 0; i < tokensForSeat.length; i++) {
    const pos = tokensForSeat[i];
    if (pos === -1) {
      if (dice === 6) legal.push(i);
    } else if (pos < 56 && pos + dice <= 56) {
      legal.push(i);
    }
  }
  return legal;
}

function createInitialLudoState(activeSeats: number[]): LudoState {
  const seats = activeSeats.length >= 2 ? activeSeats : [0, 1];
  const tokens: Record<number, number[]> = {};
  for (const s of seats) {
    tokens[s] = [-1, -1, -1, -1];
  }
  return {
    kind: 'ludo',
    activeSeats: seats,
    tokens,
    currentTurnSeat: seats[0],
    phase: 'ROLL',
    diceValue: null,
    lastDiceValue: null,
    consecutiveSixes: 0,
    lastEvent: 'Roll the dice to begin!',
    winnerSeat: null,
    isDraw: false,
  };
}

// ==================== WORD SCRAMBLE POOL ====================

const SCRAMBLE_SEED_WORDS: Array<{ word: string; hint: string }> = [
  { word: 'SAFFRON', hint: 'Golden aromatic spice used in royal biryanis' },
  { word: 'PANEER', hint: 'Fresh Indian cottage cheese grilled in tandoors' },
  { word: 'CHUTNEY', hint: 'Vibrant mint or tamarind condiment' },
  { word: 'TRUFFLE', hint: 'Earthy luxury mushroom infused into butter & naan' },
  { word: 'MASALA', hint: 'Signature blend of roasted whole spices' },
  { word: 'CARDAMOM', hint: 'Fragrant green pod in masala chai' },
  { word: 'KULCHA', hint: 'Stuffed flaky tandoor flatbread' },
  { word: 'SIZZLER', hint: 'Cast-iron platter served piping hot' },
];

function deterministicScramble(word: string): string[] {
  const chars = word.split('');
  for (let i = chars.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  if (chars.join('') === word && chars.length > 1) {
    [chars[0], chars[chars.length - 1]] = [chars[chars.length - 1], chars[0]];
  }
  return chars;
}

function buildTriviaState(db: DatabaseSync, activeSeats: number[]): FoodTriviaState {
  const rows = db
    .prepare('SELECT id, category, question, options_json, correct_index FROM trivia_questions ORDER BY rowid ASC')
    .all() as Array<{
    id: string;
    category: string;
    question: string;
    options_json: string;
    correct_index: number;
  }>;

  const pool: TriviaRoundQuestion[] =
    rows.length > 0
      ? rows.map((r) => ({
          id: r.id,
          category: r.category,
          question: r.question,
          options: JSON.parse(r.options_json) as string[],
          correctIndex: r.correct_index,
        }))
      : initialTriviaQuestions.map((q) => ({
          id: q.id,
          category: q.category,
          question: q.question,
          options: q.options,
          correctIndex: q.correctIndex,
        }));

  // Shuffle deterministically with crypto
  const shuffled = [...pool];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  const questions = shuffled.slice(0, Math.min(6, shuffled.length));
  const scores: Record<number, number> = {};
  for (const s of activeSeats) scores[s] = 0;

  return {
    kind: 'food_trivia',
    questions,
    qIdx: 0,
    questionStartedAt: new Date().toISOString(),
    durationSec: 15,
    answers: {},
    scores,
    revealed: false,
    winnerSeat: null,
    isDraw: false,
  };
}

function buildWordScrambleState(activeSeats: number[]): WordScrambleState {
  const pool = [...SCRAMBLE_SEED_WORDS];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const rounds = pool.slice(0, 5).map((item) => ({
    word: item.word,
    scrambled: deterministicScramble(item.word),
    hint: item.hint,
  }));
  const progress: WordScrambleState['progress'] = {};
  for (const s of activeSeats) {
    progress[s] = { roundIdx: 0, solvedCount: 0, score: 0, finished: false };
  }
  return {
    kind: 'word_scramble',
    rounds,
    progress,
    winnerSeat: null,
    isDraw: false,
  };
}

function buildReactionRushState(activeSeats: number[]): ReactionRushState {
  const scores: Record<number, number> = {};
  for (const s of activeSeats) scores[s] = 0;
  return {
    kind: 'reaction_rush',
    round: 1,
    totalRounds: 3,
    roundPhase: 'ARMING',
    goAtMs: Date.now() + crypto.randomInt(1500, 2700),
    taps: {},
    scores,
    history: [],
    winnerSeat: null,
    isDraw: false,
  };
}

export function createInitialGameState(
  gameId: OnlineMultiplayerGameId,
  db?: DatabaseSync,
  activeSeats: number[] = [0, 1]
): ServerGameState {
  if (gameId === 'tic_tac_toe') {
    return {
      kind: 'tic_tac_toe',
      board: Array(9).fill(''),
      currentTurnSeat: 0,
      winnerSeat: null,
      isDraw: false,
      winningLine: null,
    };
  }
  if (gameId === 'connect_four') {
    return {
      kind: 'connect_four',
      grid: Array.from({ length: 6 }, () => Array(7).fill(0)),
      currentTurnSeat: 0,
      winnerSeat: null,
      isDraw: false,
    };
  }
  if (gameId === 'chess') {
    return {
      kind: 'chess',
      board: createInitialChessBoard(),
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
  if (gameId === 'ludo') {
    return createInitialLudoState(activeSeats);
  }
  if (gameId === 'food_trivia') {
    if (db) return buildTriviaState(db, activeSeats);
    const fallbackQuestions = initialTriviaQuestions.slice(0, 6).map((q) => ({
      id: q.id,
      category: q.category,
      question: q.question,
      options: q.options,
      correctIndex: q.correctIndex,
    }));
    const scores: Record<number, number> = {};
    for (const s of activeSeats) scores[s] = 0;
    return {
      kind: 'food_trivia',
      questions: fallbackQuestions,
      qIdx: 0,
      questionStartedAt: new Date().toISOString(),
      durationSec: 15,
      answers: {},
      scores,
      revealed: false,
      winnerSeat: null,
      isDraw: false,
    };
  }
  if (gameId === 'word_scramble') {
    return buildWordScrambleState(activeSeats);
  }
  if (gameId === 'reaction_rush') {
    return buildReactionRushState(activeSeats);
  }
  return {
    kind: 'rock_paper_scissors',
    round: 1,
    scores: [0, 0],
    picks: {},
    history: [],
    winnerSeat: null,
    isDraw: false,
  };
}

function syncSeatsIntoState(state: ServerGameState, activeSeats: number[]): ServerGameState {
  if (state.kind === 'ludo') {
    const tokens = { ...state.tokens };
    for (const s of activeSeats) {
      if (!tokens[s]) tokens[s] = [-1, -1, -1, -1];
    }
    return {
      ...state,
      activeSeats,
      tokens,
      currentTurnSeat: activeSeats.includes(state.currentTurnSeat)
        ? state.currentTurnSeat
        : (activeSeats[0] ?? 0),
    };
  }
  if (state.kind === 'food_trivia') {
    const scores = { ...state.scores };
    for (const s of activeSeats) {
      if (typeof scores[s] !== 'number') scores[s] = 0;
    }
    return { ...state, scores };
  }
  if (state.kind === 'word_scramble') {
    const progress = { ...state.progress };
    for (const s of activeSeats) {
      if (!progress[s]) {
        progress[s] = { roundIdx: 0, solvedCount: 0, score: 0, finished: false };
      }
    }
    return { ...state, progress };
  }
  if (state.kind === 'reaction_rush') {
    const scores = { ...state.scores };
    for (const s of activeSeats) {
      if (typeof scores[s] !== 'number') scores[s] = 0;
    }
    return { ...state, scores };
  }
  return state;
}

function checkTttWinner(board: string[]): { winnerSymbol: string; line: number[] } | null {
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
  for (const line of lines) {
    const [a, b, c] = line;
    if (board[a] && board[a] === board[b] && board[a] === board[c]) {
      return { winnerSymbol: board[a], line };
    }
  }
  return null;
}

function checkConnectFourWinner(grid: number[][], playerNum: number): boolean {
  const rows = 6;
  const cols = 7;
  const dirs = [
    [0, 1],
    [1, 0],
    [1, 1],
    [1, -1],
  ];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (grid[r][c] !== playerNum) continue;
      for (const [dr, dc] of dirs) {
        let count = 1;
        for (let step = 1; step <= 3; step++) {
          const nr = r + dr * step;
          const nc = c + dc * step;
          if (nr >= 0 && nr < rows && nc >= 0 && nc < cols && grid[nr][nc] === playerNum) {
            count++;
          }
        }
        if (count === 4) return true;
      }
    }
  }
  return false;
}

export function sanitizeStateForGuest(state: ServerGameState, seatIndex: number | null): unknown {
  if (state.kind === 'rock_paper_scissors') {
    const hasPicked = {
      0: state.picks[0] !== undefined,
      1: state.picks[1] !== undefined,
    };
    return {
      kind: state.kind,
      round: state.round,
      scores: state.scores,
      myPick: seatIndex === 0 || seatIndex === 1 ? state.picks[seatIndex] ?? null : null,
      hasPicked,
      history: state.history,
      winnerSeat: state.winnerSeat,
      isDraw: state.isDraw,
    };
  }

  if (state.kind === 'food_trivia') {
    const curQ = state.questions[state.qIdx] ?? null;
    const isFinished = state.winnerSeat !== null || state.isDraw;
    const revealAnswer = state.revealed || isFinished;
    const answeredSeats: Record<number, boolean> = {};
    for (const [k] of Object.entries(state.answers)) {
      answeredSeats[Number(k)] = true;
    }
    return {
      kind: state.kind,
      qIdx: state.qIdx,
      totalQuestions: state.questions.length,
      questionStartedAt: state.questionStartedAt,
      durationSec: state.durationSec,
      revealed: revealAnswer,
      currentQuestion: curQ
        ? {
            id: curQ.id,
            category: curQ.category,
            question: curQ.question,
            options: curQ.options,
            correctIndex: revealAnswer ? curQ.correctIndex : null,
          }
        : null,
      myAnswer:
        seatIndex !== null && state.answers[seatIndex] ? state.answers[seatIndex] : null,
      answeredSeats,
      answers: revealAnswer ? state.answers : {},
      scores: state.scores,
      winnerSeat: state.winnerSeat,
      isDraw: state.isDraw,
    };
  }

  if (state.kind === 'word_scramble') {
    const myProg = seatIndex !== null ? state.progress[seatIndex] : undefined;
    const myRound =
      myProg && !myProg.finished && state.rounds[myProg.roundIdx]
        ? {
            roundIdx: myProg.roundIdx,
            scrambled: state.rounds[myProg.roundIdx].scrambled,
            hint: state.rounds[myProg.roundIdx].hint,
            letterCount: state.rounds[myProg.roundIdx].word.length,
          }
        : null;
    return {
      kind: state.kind,
      totalRounds: state.rounds.length,
      myRound,
      progress: state.progress,
      winnerSeat: state.winnerSeat,
      isDraw: state.isDraw,
    };
  }

  if (state.kind === 'reaction_rush') {
    const nowMs = Date.now();
    const effectivePhase =
      state.roundPhase === 'ARMING' && nowMs >= state.goAtMs ? 'GO' : state.roundPhase;
    const tappedSeats: Record<number, boolean> = {};
    for (const [k] of Object.entries(state.taps)) {
      tappedSeats[Number(k)] = true;
    }
    return {
      kind: state.kind,
      round: state.round,
      totalRounds: state.totalRounds,
      roundPhase: effectivePhase,
      goAtMs: state.goAtMs,
      serverNowMs: nowMs,
      tappedSeats,
      taps: state.taps,
      scores: state.scores,
      history: state.history,
      winnerSeat: state.winnerSeat,
      isDraw: state.isDraw,
    };
  }

  return state;
}

function buildScoreboard(
  players: Array<{
    guest_id: string;
    nickname: string;
    avatar_id: string;
    seat_index: number;
    score: number;
  }>,
  state: ServerGameState
): RoomScoreboardEntry[] {
  const entries = players.map((p) => {
    let score = p.score ?? 0;
    let isWinner = false;
    if (state.kind === 'rock_paper_scissors' && (p.seat_index === 0 || p.seat_index === 1)) {
      score = state.scores[p.seat_index] * 50;
      isWinner = !state.isDraw && state.winnerSeat === p.seat_index;
    } else if (state.kind === 'food_trivia' || state.kind === 'reaction_rush') {
      score = state.scores[p.seat_index] ?? score;
      isWinner = !state.isDraw && state.winnerSeat === p.seat_index;
    } else if (state.kind === 'word_scramble') {
      score = state.progress[p.seat_index]?.score ?? score;
      isWinner = !state.isDraw && state.winnerSeat === p.seat_index;
    } else if (state.kind === 'ludo') {
      const toks = state.tokens[p.seat_index] ?? [-1, -1, -1, -1];
      score = toks.reduce((sum, pos) => sum + (pos < 0 ? 0 : pos === 56 ? 100 : pos + 5), 0);
      isWinner = !state.isDraw && state.winnerSeat === p.seat_index;
    } else {
      isWinner = !state.isDraw && state.winnerSeat === p.seat_index;
      if (isWinner) score = Math.max(score, 150);
    }
    return {
      guestId: p.guest_id,
      nickname: p.nickname,
      avatarId: p.avatar_id,
      seatIndex: p.seat_index,
      score,
      rank: 1,
      isWinner,
    };
  });

  entries.sort((a, b) => {
    if (a.isWinner !== b.isWinner) return a.isWinner ? -1 : 1;
    if (b.score !== a.score) return b.score - a.score;
    return a.seatIndex - b.seatIndex;
  });

  return entries.map((e, i) => ({
    ...e,
    rank: i + 1,
  }));
}

export function promoteStartingRoomIfReady(db: DatabaseSync, roomCode: string): boolean {
  const normalized = roomCode.trim().toUpperCase();
  const room = db
    .prepare('SELECT id, game_id, status, countdown_ends_at, state_json, version FROM game_rooms WHERE room_code = ?')
    .get(normalized) as
    | {
        id: string;
        game_id: OnlineMultiplayerGameId;
        status: string;
        countdown_ends_at: string | null;
        state_json: string;
        version: number;
      }
    | undefined;
  if (!room || room.status !== 'STARTING' || !room.countdown_ends_at) return false;
  if (Date.now() < new Date(room.countdown_ends_at).getTime()) return false;

  const seats = (
    db
      .prepare('SELECT seat_index FROM game_room_players WHERE room_id = ? ORDER BY seat_index ASC')
      .all(room.id) as Array<{ seat_index: number }>
  ).map((p) => p.seat_index);

  let parsed = JSON.parse(room.state_json) as ServerGameState;
  parsed = syncSeatsIntoState(parsed, seats);
  if (parsed.kind === 'food_trivia') {
    parsed.questionStartedAt = new Date().toISOString();
  } else if (parsed.kind === 'reaction_rush') {
    parsed.roundPhase = 'ARMING';
    parsed.goAtMs = Date.now() + crypto.randomInt(1500, 2700);
  }

  db.prepare(
    "UPDATE game_rooms SET status = 'PLAYING', countdown_ends_at = NULL, state_json = ?, version = ?, updated_at = ? WHERE id = ? AND status = 'STARTING'"
  ).run(JSON.stringify(parsed), room.version + 1, new Date().toISOString(), room.id);
  return true;
}

export function getRoomViewForGuest(
  db: DatabaseSync,
  roomCode: string,
  guestId: string | null
): SanitizedRoomView | null {
  const normalized = roomCode.toUpperCase();
  promoteStartingRoomIfReady(db, normalized);

  const room = db
    .prepare('SELECT * FROM game_rooms WHERE room_code = ?')
    .get(normalized) as
    | {
        id: string;
        room_code: string;
        game_id: string;
        game_title: string;
        host_guest_id: string;
        host_name: string;
        table_code: string;
        mode: string;
        visibility: 'TABLE' | 'CROSS_TABLE';
        min_players: number;
        max_players: number;
        status: 'WAITING' | 'STARTING' | 'PLAYING' | 'FINISHED' | 'EXPIRED';
        countdown_ends_at: string | null;
        state_json: string;
        version: number;
        match_seq: number;
        expires_at: string;
      }
    | undefined;

  if (!room) return null;

  let status = room.status;
  if (status !== 'EXPIRED' && new Date(room.expires_at).getTime() < Date.now()) {
    db.prepare("UPDATE game_rooms SET status = 'EXPIRED' WHERE id = ?").run(room.id);
    status = 'EXPIRED';
  }

  const players = db
    .prepare(
      'SELECT guest_id, nickname, avatar_id, seat_index, ready, score, connected FROM game_room_players WHERE room_id = ? ORDER BY seat_index ASC'
    )
    .all(room.id) as Array<{
    guest_id: string;
    nickname: string;
    avatar_id: string;
    seat_index: number;
    ready: number;
    score: number;
    connected: number;
  }>;

  const myPlayer = guestId ? players.find((p) => p.guest_id === guestId) : undefined;
  const parsedState = JSON.parse(room.state_json) as ServerGameState;
  const scoreboard = buildScoreboard(players, parsedState);

  return {
    id: room.id,
    roomCode: room.room_code,
    gameId: room.game_id,
    gameTitle: room.game_title,
    hostGuestId: room.host_guest_id,
    hostName: room.host_name,
    tableCode: room.table_code,
    mode: room.mode,
    visibility: room.visibility === 'CROSS_TABLE' ? 'CROSS_TABLE' : 'TABLE',
    minPlayers: room.min_players ?? 2,
    maxPlayers: room.max_players,
    status,
    countdownEndsAt: room.countdown_ends_at ?? null,
    version: room.version,
    matchSeq: room.match_seq,
    players: players.map((p) => ({
      guestId: p.guest_id,
      nickname: p.nickname,
      avatarId: p.avatar_id,
      seatIndex: p.seat_index,
      ready: p.ready === 1,
      score: p.score ?? 0,
      connected: p.connected === 1,
    })),
    scoreboard,
    mySeatIndex: myPlayer ? myPlayer.seat_index : null,
    expiresAt: room.expires_at,
    state: sanitizeStateForGuest(parsedState, myPlayer ? myPlayer.seat_index : null),
  };
}

export function getActiveRoomForGuest(db: DatabaseSync, guestId: string): SanitizedRoomView | null {
  const row = db
    .prepare(
      `SELECT gr.room_code
       FROM game_room_players grp
       JOIN game_rooms gr ON gr.id = grp.room_id
       WHERE grp.guest_id = ? AND gr.status IN ('WAITING', 'STARTING', 'PLAYING')
       ORDER BY gr.updated_at DESC
       LIMIT 1`
    )
    .get(guestId) as { room_code: string } | undefined;
  if (!row) return null;
  const view = getRoomViewForGuest(db, row.room_code, guestId);
  if (!view || view.status === 'EXPIRED') return null;
  return view;
}

export function createMultiplayerRoom(
  db: DatabaseSync,
  params: {
    gameId: OnlineMultiplayerGameId;
    guestId: string;
    nickname: string;
    avatarId: string;
    tableCode: string;
    sessionId: string | null;
    mode: string;
    visibility?: 'TABLE' | 'CROSS_TABLE';
  }
): SanitizedRoomView {
  const gameDef = gameRegistry.find((g) => g.id === params.gameId);
  if (!gameDef) {
    throw new Error('Unsupported multiplayer game.');
  }

  const bounds = getPlayerBoundsForGame(params.gameId);
  const visibility: 'TABLE' | 'CROSS_TABLE' =
    params.visibility === 'CROSS_TABLE' || params.mode.toLowerCase().includes('cross-table')
      ? 'CROSS_TABLE'
      : 'TABLE';

  const now = new Date();
  const expiresAt = new Date(now.getTime() + 45 * 60_000).toISOString();
  const roomId = `room_${crypto.randomBytes(8).toString('hex')}`;

  let roomCode = generateRoomCode();
  for (let i = 0; i < 8; i++) {
    const exists = db.prepare('SELECT 1 FROM game_rooms WHERE room_code = ?').get(roomCode);
    if (!exists) break;
    roomCode = generateRoomCode();
  }

  const initialState = createInitialGameState(params.gameId, db, [0]);

  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare(
      `INSERT INTO game_rooms (
        id, room_code, game_id, game_title, host_guest_id, host_name, table_code, session_id,
        mode, visibility, min_players, max_players, status, countdown_ends_at, is_demo_room,
        state_json, version, match_seq, rewarded_match_seq, created_at, updated_at, expires_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'WAITING', NULL, 0, ?, 1, 1, 0, ?, ?, ?)`
    ).run(
      roomId,
      roomCode,
      params.gameId,
      gameDef.title,
      params.guestId,
      params.nickname,
      params.tableCode,
      params.sessionId,
      params.mode,
      visibility,
      bounds.minPlayers,
      bounds.maxPlayers,
      JSON.stringify(initialState),
      now.toISOString(),
      now.toISOString(),
      expiresAt
    );

    db.prepare(
      `INSERT INTO game_room_players (room_id, guest_id, nickname, avatar_id, seat_index, ready, score, connected, joined_at, last_seen_at)
       VALUES (?, ?, ?, ?, 0, 1, 0, 1, ?, ?)`
    ).run(
      roomId,
      params.guestId,
      params.nickname,
      params.avatarId,
      now.toISOString(),
      now.toISOString()
    );

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  return getRoomViewForGuest(db, roomCode, params.guestId)!;
}

export function joinMultiplayerRoom(
  db: DatabaseSync,
  params: {
    roomCode: string;
    guestId: string;
    nickname: string;
    avatarId: string;
    sessionId?: string | null;
  }
): { ok: true; room: SanitizedRoomView } | { ok: false; code: number; error: string } {
  const normalizedCode = params.roomCode.trim().toUpperCase();
  const now = new Date().toISOString();

  db.exec('BEGIN IMMEDIATE');
  try {
    const room = db
      .prepare('SELECT * FROM game_rooms WHERE room_code = ?')
      .get(normalizedCode) as
      | {
          id: string;
          status: string;
          visibility: 'TABLE' | 'CROSS_TABLE';
          session_id: string | null;
          table_code: string;
          max_players: number;
          state_json: string;
          version: number;
          expires_at: string;
        }
      | undefined;

    if (!room) {
      db.exec('ROLLBACK');
      return { ok: false, code: 404, error: 'Room not found.' };
    }
    if (room.status === 'EXPIRED' || new Date(room.expires_at).getTime() < Date.now()) {
      db.prepare("UPDATE game_rooms SET status = 'EXPIRED' WHERE id = ?").run(room.id);
      db.exec('COMMIT');
      return { ok: false, code: 410, error: 'This room has expired.' };
    }

    const existingMember = db
      .prepare('SELECT seat_index FROM game_room_players WHERE room_id = ? AND guest_id = ?')
      .get(room.id, params.guestId) as { seat_index: number } | undefined;

    if (existingMember) {
      db.prepare(
        'UPDATE game_room_players SET connected = 1, nickname = ?, avatar_id = ?, last_seen_at = ? WHERE room_id = ? AND guest_id = ?'
      ).run(params.nickname, params.avatarId, now, room.id, params.guestId);
      db.exec('COMMIT');
      return { ok: true, room: getRoomViewForGuest(db, normalizedCode, params.guestId)! };
    }

    // Enforce physical table isolation for TABLE rooms when the room belongs to a table session
    if (room.visibility === 'TABLE' && room.session_id) {
      const joinerSessionId =
        params.sessionId !== undefined
          ? params.sessionId
          : (
              db.prepare('SELECT active_session_id FROM guests WHERE id = ?').get(params.guestId) as
                | { active_session_id: string | null }
                | undefined
            )?.active_session_id ?? null;

      if (joinerSessionId !== room.session_id) {
        db.exec('ROLLBACK');
        return {
          ok: false,
          code: 403,
          error: `This private room is for Table ${room.table_code} diners only. Scan Table ${room.table_code}'s QR code or ask the host to create a Cross-Table room.`,
        };
      }
    }

    if (room.status === 'PLAYING' || room.status === 'STARTING') {
      db.exec('ROLLBACK');
      return {
        ok: false,
        code: 409,
        error: 'Match is already in progress. Ask the host to rematch or create a new lobby.',
      };
    }

    const players = db
      .prepare('SELECT seat_index FROM game_room_players WHERE room_id = ? ORDER BY seat_index ASC')
      .all(room.id) as Array<{ seat_index: number }>;

    if (players.length >= room.max_players) {
      db.exec('ROLLBACK');
      return {
        ok: false,
        code: 409,
        error: `Room is already full (${players.length}/${room.max_players} players).`,
      };
    }

    const usedSeats = new Set(players.map((p) => p.seat_index));
    let nextSeat = 0;
    while (usedSeats.has(nextSeat) && nextSeat < room.max_players) {
      nextSeat += 1;
    }

    db.prepare(
      `INSERT INTO game_room_players (room_id, guest_id, nickname, avatar_id, seat_index, ready, score, connected, joined_at, last_seen_at)
       VALUES (?, ?, ?, ?, ?, 0, 0, 1, ?, ?)`
    ).run(room.id, params.guestId, params.nickname, params.avatarId, nextSeat, now, now);

    const seats = [...players.map((p) => p.seat_index), nextSeat].sort((a, b) => a - b);
    const updatedState = syncSeatsIntoState(JSON.parse(room.state_json) as ServerGameState, seats);

    db.prepare(
      'UPDATE game_rooms SET state_json = ?, version = ?, updated_at = ? WHERE id = ?'
    ).run(JSON.stringify(updatedState), room.version + 1, now, room.id);

    db.exec('COMMIT');
    return { ok: true, room: getRoomViewForGuest(db, normalizedCode, params.guestId)! };
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function toggleRoomReady(
  db: DatabaseSync,
  roomCode: string,
  guestId: string,
  explicitReady?: boolean
): { ok: true; room: SanitizedRoomView } | { ok: false; code: number; error: string } {
  const normalizedCode = roomCode.trim().toUpperCase();
  const now = new Date().toISOString();

  db.exec('BEGIN IMMEDIATE');
  try {
    const room = db
      .prepare('SELECT id, status, version FROM game_rooms WHERE room_code = ?')
      .get(normalizedCode) as { id: string; status: string; version: number } | undefined;
    if (!room) {
      db.exec('ROLLBACK');
      return { ok: false, code: 404, error: 'Room not found.' };
    }
    if (room.status !== 'WAITING') {
      db.exec('ROLLBACK');
      return { ok: false, code: 409, error: 'Readiness can only be toggled while in the lobby.' };
    }

    const player = db
      .prepare('SELECT ready FROM game_room_players WHERE room_id = ? AND guest_id = ?')
      .get(room.id, guestId) as { ready: number } | undefined;
    if (!player) {
      db.exec('ROLLBACK');
      return { ok: false, code: 403, error: 'You are not a member of this game room.' };
    }

    const nextReady = typeof explicitReady === 'boolean' ? (explicitReady ? 1 : 0) : player.ready === 1 ? 0 : 1;
    db.prepare(
      'UPDATE game_room_players SET ready = ?, last_seen_at = ? WHERE room_id = ? AND guest_id = ?'
    ).run(nextReady, now, room.id, guestId);
    db.prepare('UPDATE game_rooms SET version = ?, updated_at = ? WHERE id = ?').run(
      room.version + 1,
      now,
      room.id
    );

    db.exec('COMMIT');
    return { ok: true, room: getRoomViewForGuest(db, normalizedCode, guestId)! };
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function startMultiplayerRoom(
  db: DatabaseSync,
  roomCode: string,
  guestId: string,
  countdownMs = 3000
):
  | { ok: true; room: SanitizedRoomView; countdownMs: number }
  | { ok: false; code: number; error: string } {
  const normalizedCode = roomCode.trim().toUpperCase();
  const clampedCountdown = Math.max(0, Math.min(5000, countdownMs));
  const now = new Date();

  db.exec('BEGIN IMMEDIATE');
  try {
    const room = db
      .prepare(
        'SELECT id, host_guest_id, status, min_players, state_json, version FROM game_rooms WHERE room_code = ?'
      )
      .get(normalizedCode) as
      | {
          id: string;
          host_guest_id: string;
          status: string;
          min_players: number;
          state_json: string;
          version: number;
        }
      | undefined;

    if (!room) {
      db.exec('ROLLBACK');
      return { ok: false, code: 404, error: 'Room not found.' };
    }
    if (room.host_guest_id !== guestId) {
      db.exec('ROLLBACK');
      return { ok: false, code: 403, error: 'Only the room host can start the game.' };
    }
    if (room.status !== 'WAITING') {
      db.exec('ROLLBACK');
      return { ok: false, code: 409, error: 'Room is not in WAITING state.' };
    }

    const players = db
      .prepare('SELECT guest_id, nickname, seat_index, ready FROM game_room_players WHERE room_id = ? ORDER BY seat_index ASC')
      .all(room.id) as Array<{ guest_id: string; nickname: string; seat_index: number; ready: number }>;

    if (players.length < room.min_players) {
      db.exec('ROLLBACK');
      return {
        ok: false,
        code: 409,
        error: `Need at least ${room.min_players} human players to start (currently ${players.length}).`,
      };
    }

    const unready = players.filter((p) => p.guest_id !== room.host_guest_id && p.ready !== 1);
    if (unready.length > 0) {
      db.exec('ROLLBACK');
      return {
        ok: false,
        code: 409,
        error: `Waiting for ${unready.map((u) => u.nickname).join(', ')} to mark Ready.`,
      };
    }

    const seats = players.map((p) => p.seat_index);
    let parsedState = syncSeatsIntoState(JSON.parse(room.state_json) as ServerGameState, seats);

    if (clampedCountdown === 0) {
      if (parsedState.kind === 'food_trivia') {
        parsedState.questionStartedAt = now.toISOString();
      } else if (parsedState.kind === 'reaction_rush') {
        parsedState.roundPhase = 'ARMING';
        parsedState.goAtMs = now.getTime() + crypto.randomInt(1500, 2700);
      }
      db.prepare(
        "UPDATE game_rooms SET status = 'PLAYING', countdown_ends_at = NULL, state_json = ?, version = ?, updated_at = ? WHERE id = ?"
      ).run(JSON.stringify(parsedState), room.version + 1, now.toISOString(), room.id);
    } else {
      const countdownEndsAt = new Date(now.getTime() + clampedCountdown).toISOString();
      db.prepare(
        "UPDATE game_rooms SET status = 'STARTING', countdown_ends_at = ?, state_json = ?, version = ?, updated_at = ? WHERE id = ?"
      ).run(countdownEndsAt, JSON.stringify(parsedState), room.version + 1, now.toISOString(), room.id);
    }

    db.exec('COMMIT');
    return {
      ok: true,
      room: getRoomViewForGuest(db, normalizedCode, guestId)!,
      countdownMs: clampedCountdown,
    };
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function setRoomPlayerConnection(
  db: DatabaseSync,
  roomCode: string,
  guestId: string,
  connected: boolean
) {
  const room = db
    .prepare('SELECT id FROM game_rooms WHERE room_code = ?')
    .get(roomCode.toUpperCase()) as { id: string } | undefined;
  if (!room) return;
  db.prepare(
    'UPDATE game_room_players SET connected = ?, last_seen_at = ? WHERE room_id = ? AND guest_id = ?'
  ).run(connected ? 1 : 0, new Date().toISOString(), room.id, guestId);
}

export function leaveMultiplayerRoom(db: DatabaseSync, roomCode: string, guestId: string): boolean {
  const room = db
    .prepare('SELECT id, status, host_guest_id, min_players FROM game_rooms WHERE room_code = ?')
    .get(roomCode.toUpperCase()) as
    | { id: string; status: string; host_guest_id: string; min_players: number }
    | undefined;
  if (!room) return false;

  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare('DELETE FROM game_room_players WHERE room_id = ? AND guest_id = ?').run(
      room.id,
      guestId
    );
    const remaining = db
      .prepare('SELECT guest_id, nickname FROM game_room_players WHERE room_id = ? ORDER BY seat_index ASC')
      .all(room.id) as Array<{ guest_id: string; nickname: string }>;

    if (remaining.length === 0) {
      db.prepare("UPDATE game_rooms SET status = 'EXPIRED', updated_at = ? WHERE id = ?").run(
        new Date().toISOString(),
        room.id
      );
    } else {
      if (room.host_guest_id === guestId) {
        db.prepare('UPDATE game_rooms SET host_guest_id = ?, host_name = ? WHERE id = ?').run(
          remaining[0].guest_id,
          remaining[0].nickname,
          room.id
        );
        db.prepare('UPDATE game_room_players SET ready = 1 WHERE room_id = ? AND guest_id = ?').run(
          room.id,
          remaining[0].guest_id
        );
      }
      if ((room.status === 'PLAYING' || room.status === 'STARTING') && remaining.length < room.min_players) {
        db.prepare(
          "UPDATE game_rooms SET status = 'WAITING', countdown_ends_at = NULL, updated_at = ? WHERE id = ?"
        ).run(new Date().toISOString(), room.id);
      }
    }
    db.exec('COMMIT');
    return true;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export interface MovePayload {
  expectedVersion?: number;
  cellIndex?: number;
  column?: number;
  choice?: RpsChoice;
  // Chess
  from?: number;
  to?: number;
  promotion?: ChessPromotionPiece;
  resign?: boolean;
  // Ludo
  action?: 'roll' | 'moveToken' | 'advance' | 'tap' | 'nextRound' | 'finishRound';
  tokenIndex?: number;
  // Trivia
  answerIndex?: number;
  // Word Scramble
  guessWord?: string;
  usedHint?: boolean;
  skip?: boolean;
}

export function applyMultiplayerMove(
  db: DatabaseSync,
  roomCode: string,
  guestId: string,
  move: MovePayload
):
  | { ok: true; roomCode: string; finishedNow: boolean; rewardsAwarded: Array<{ guestId: string; points: number; won: boolean }> }
  | { ok: false; code: number; error: string } {
  const normalizedCode = roomCode.trim().toUpperCase();
  promoteStartingRoomIfReady(db, normalizedCode);
  const now = new Date().toISOString();

  db.exec('BEGIN IMMEDIATE');
  try {
    const room = db
      .prepare('SELECT * FROM game_rooms WHERE room_code = ?')
      .get(normalizedCode) as
      | {
          id: string;
          game_id: OnlineMultiplayerGameId;
          game_title: string;
          mode: string;
          status: string;
          state_json: string;
          version: number;
          match_seq: number;
          rewarded_match_seq: number;
          expires_at: string;
        }
      | undefined;

    if (!room) {
      db.exec('ROLLBACK');
      return { ok: false, code: 404, error: 'Game room not found.' };
    }
    if (room.status === 'EXPIRED' || new Date(room.expires_at).getTime() < Date.now()) {
      db.prepare("UPDATE game_rooms SET status = 'EXPIRED' WHERE id = ?").run(room.id);
      db.exec('COMMIT');
      return { ok: false, code: 410, error: 'Room expired.' };
    }
    if (room.status !== 'PLAYING') {
      db.exec('ROLLBACK');
      return {
        ok: false,
        code: 409,
        error:
          room.status === 'WAITING'
            ? 'Waiting in lobby — players must ready up and the host must start the game.'
            : room.status === 'STARTING'
            ? 'Countdown in progress — game is about to start!'
            : 'Match is already finished.',
      };
    }

    if (typeof move.expectedVersion === 'number' && move.expectedVersion !== room.version) {
      db.exec('ROLLBACK');
      return { ok: false, code: 409, error: 'Stale move rejected: board state has already advanced.' };
    }

    const players = db
      .prepare('SELECT guest_id, seat_index FROM game_room_players WHERE room_id = ? ORDER BY seat_index ASC')
      .all(room.id) as Array<{ guest_id: string; seat_index: number }>;

    const player = players.find((p) => p.guest_id === guestId);
    if (!player) {
      db.exec('ROLLBACK');
      return { ok: false, code: 403, error: 'You are not a member of this game room.' };
    }

    const seat = player.seat_index;
    const state = JSON.parse(room.state_json) as ServerGameState;
    let matchFinished = false;
    let winnerSeat: number | null = null;
    let isDraw = false;
    const playerScoresToPersist = new Map<number, number>();

    if (state.kind === 'tic_tac_toe') {
      if (state.currentTurnSeat !== seat) {
        db.exec('ROLLBACK');
        return { ok: false, code: 409, error: 'Out-of-turn move rejected.' };
      }
      const idx = move.cellIndex;
      if (typeof idx !== 'number' || !Number.isInteger(idx) || idx < 0 || idx > 8) {
        db.exec('ROLLBACK');
        return { ok: false, code: 400, error: 'Invalid cell index (must be 0-8).' };
      }
      if (state.board[idx] !== '') {
        db.exec('ROLLBACK');
        return { ok: false, code: 409, error: 'Cell is already occupied.' };
      }
      const symbol = seat === 0 ? 'X' : 'O';
      state.board[idx] = symbol;
      const win = checkTttWinner(state.board);
      if (win) {
        state.winnerSeat = seat as 0 | 1;
        state.winningLine = win.line;
        matchFinished = true;
        winnerSeat = seat;
      } else if (state.board.every((c) => c !== '')) {
        state.isDraw = true;
        matchFinished = true;
        isDraw = true;
      } else {
        state.currentTurnSeat = seat === 0 ? 1 : 0;
      }
    } else if (state.kind === 'connect_four') {
      if (state.currentTurnSeat !== seat) {
        db.exec('ROLLBACK');
        return { ok: false, code: 409, error: 'Out-of-turn move rejected.' };
      }
      const col = move.column;
      if (typeof col !== 'number' || !Number.isInteger(col) || col < 0 || col > 6) {
        db.exec('ROLLBACK');
        return { ok: false, code: 400, error: 'Invalid column index (must be 0-6).' };
      }
      let targetRow = -1;
      for (let r = 5; r >= 0; r--) {
        if (state.grid[r][col] === 0) {
          targetRow = r;
          break;
        }
      }
      if (targetRow < 0) {
        db.exec('ROLLBACK');
        return { ok: false, code: 409, error: 'Column is full.' };
      }
      const playerNum = seat === 0 ? 1 : 2;
      state.grid[targetRow][col] = playerNum;
      if (checkConnectFourWinner(state.grid, playerNum)) {
        state.winnerSeat = seat as 0 | 1;
        matchFinished = true;
        winnerSeat = seat;
      } else if (state.grid[0].every((v) => v !== 0)) {
        state.isDraw = true;
        matchFinished = true;
        isDraw = true;
      } else {
        state.currentTurnSeat = seat === 0 ? 1 : 0;
      }
    } else if (state.kind === 'rock_paper_scissors') {
      const rpsSeat = seat as 0 | 1;
      const choice = move.choice;
      if (choice !== 'rock' && choice !== 'paper' && choice !== 'scissors') {
        db.exec('ROLLBACK');
        return { ok: false, code: 400, error: 'Choice must be rock, paper, or scissors.' };
      }
      if (state.picks[rpsSeat] !== undefined) {
        db.exec('ROLLBACK');
        return { ok: false, code: 409, error: 'You have already locked in your choice for this round.' };
      }
      state.picks[rpsSeat] = choice;
      const p0 = state.picks[0];
      const p1 = state.picks[1];
      if (p0 && p1) {
        let roundWinner: 0 | 1 | null = null;
        if (p0 !== p1) {
          const p0Wins =
            (p0 === 'rock' && p1 === 'scissors') ||
            (p0 === 'paper' && p1 === 'rock') ||
            (p0 === 'scissors' && p1 === 'paper');
          roundWinner = p0Wins ? 0 : 1;
          state.scores[roundWinner] += 1;
        }
        state.history.push({
          round: state.round,
          seat0Pick: p0,
          seat1Pick: p1,
          winnerSeat: roundWinner,
        });
        state.picks = {};
        playerScoresToPersist.set(0, state.scores[0] * 50);
        playerScoresToPersist.set(1, state.scores[1] * 50);

        if (state.scores[0] >= 2 || state.scores[1] >= 2 || state.round >= 3) {
          matchFinished = true;
          if (state.scores[0] > state.scores[1]) {
            state.winnerSeat = 0;
            winnerSeat = 0;
          } else if (state.scores[1] > state.scores[0]) {
            state.winnerSeat = 1;
            winnerSeat = 1;
          } else {
            state.isDraw = true;
            isDraw = true;
          }
        } else {
          state.round += 1;
        }
      }
    } else if (state.kind === 'chess') {
      if (move.resign) {
        const opp: 0 | 1 = seat === 0 ? 1 : 0;
        state.winnerSeat = opp;
        winnerSeat = opp;
        matchFinished = true;
        state.moveHistory.push(seat === 0 ? 'White resigned' : 'Black resigned');
      } else {
        if (state.currentTurnSeat !== seat) {
          db.exec('ROLLBACK');
          return { ok: false, code: 409, error: 'Wait for your opponent to complete their chess move.' };
        }
        const from = move.from;
        const to = move.to;
        if (
          typeof from !== 'number' ||
          typeof to !== 'number' ||
          !Number.isInteger(from) ||
          !Number.isInteger(to) ||
          from < 0 ||
          from > 63 ||
          to < 0 ||
          to > 63
        ) {
          db.exec('ROLLBACK');
          return { ok: false, code: 400, error: 'Invalid chess square indices.' };
        }
        const color: 'w' | 'b' = seat === 0 ? 'w' : 'b';
        const piece = state.board[from];
        if (!piece || piece[0] !== color) {
          db.exec('ROLLBACK');
          return { ok: false, code: 400, error: 'Select one of your own pieces.' };
        }
        const pseudoTargets = getPseudoMovesForSquare(state, from);
        if (!pseudoTargets.includes(to)) {
          db.exec('ROLLBACK');
          return { ok: false, code: 409, error: 'Illegal chess move.' };
        }
        const nextChess = applyChessTransform(state, from, to, move.promotion);
        if (isKingInCheck(nextChess.board, color)) {
          db.exec('ROLLBACK');
          return { ok: false, code: 409, error: 'Illegal move: your King would be in check.' };
        }

        // Check opponent legal moves for checkmate / stalemate
        const oppColor: 'w' | 'b' = color === 'w' ? 'b' : 'w';
        const oppLegal = getAllLegalChessMoves(nextChess, oppColor);
        Object.assign(state, nextChess);

        if (oppLegal.length === 0) {
          matchFinished = true;
          if (state.inCheck === oppColor) {
            state.winnerSeat = seat as 0 | 1;
            winnerSeat = seat;
            if (state.moveHistory.length > 0) {
              state.moveHistory[state.moveHistory.length - 1] =
                state.moveHistory[state.moveHistory.length - 1].replace(/\+$/, '') + '#';
            }
          } else {
            state.isDraw = true;
            state.drawReason = 'Stalemate';
            isDraw = true;
          }
        }
      }
    } else if (state.kind === 'ludo') {
      if (state.currentTurnSeat !== seat) {
        db.exec('ROLLBACK');
        return { ok: false, code: 409, error: 'Wait for your turn in Ludo.' };
      }
      const activeSeats = state.activeSeats;
      const curIdx = activeSeats.indexOf(seat);
      const nextTurnSeat = activeSeats[(curIdx + 1) % activeSeats.length] ?? activeSeats[0];

      if (move.action === 'roll') {
        if (state.phase !== 'ROLL') {
          db.exec('ROLLBACK');
          return { ok: false, code: 409, error: 'Move a highlighted token before rolling again.' };
        }
        const dice = crypto.randomInt(1, 7);
        state.lastDiceValue = dice;
        if (dice === 6 && state.consecutiveSixes >= 2) {
          state.diceValue = null;
          state.consecutiveSixes = 0;
          state.phase = 'ROLL';
          state.currentTurnSeat = nextTurnSeat;
          state.lastEvent = `P${seat + 1} rolled three 6s in a row — turn skipped!`;
        } else {
          const myTokens = state.tokens[seat] ?? [-1, -1, -1, -1];
          const legal = getLegalLudoTokens(myTokens, dice);
          if (legal.length === 0) {
            state.diceValue = null;
            state.consecutiveSixes = 0;
            state.phase = 'ROLL';
            state.currentTurnSeat = nextTurnSeat;
            state.lastEvent = `P${seat + 1} rolled ${dice} — no legal moves.`;
          } else {
            state.diceValue = dice;
            state.consecutiveSixes = dice === 6 ? state.consecutiveSixes + 1 : 0;
            state.phase = 'MOVE';
            state.lastEvent = `P${seat + 1} rolled ${dice}! Pick a token.`;
          }
        }
      } else if (move.action === 'moveToken') {
        if (state.phase !== 'MOVE' || state.diceValue === null) {
          db.exec('ROLLBACK');
          return { ok: false, code: 409, error: 'Roll the dice first.' };
        }
        const tokenIndex = move.tokenIndex;
        if (typeof tokenIndex !== 'number' || tokenIndex < 0 || tokenIndex > 3) {
          db.exec('ROLLBACK');
          return { ok: false, code: 400, error: 'Invalid Ludo token index (0-3).' };
        }
        const myTokens = [...(state.tokens[seat] ?? [-1, -1, -1, -1])];
        const legal = getLegalLudoTokens(myTokens, state.diceValue);
        if (!legal.includes(tokenIndex)) {
          db.exec('ROLLBACK');
          return { ok: false, code: 409, error: 'That token cannot move with the current dice roll.' };
        }
        const oldPos = myTokens[tokenIndex];
        const newPos = oldPos === -1 ? 0 : oldPos + state.diceValue;
        myTokens[tokenIndex] = newPos;
        state.tokens[seat] = myTokens;

        let captured = false;
        if (newPos >= 0 && newPos <= 50) {
          const ringIdx = (LUDO_PLAYER_OFFSETS[seat % 4] + newPos) % 52;
          if (!LUDO_SAFE_RING_INDICES.has(ringIdx)) {
            for (const otherSeat of activeSeats) {
              if (otherSeat === seat) continue;
              const otherTokens = [...(state.tokens[otherSeat] ?? [-1, -1, -1, -1])];
              let changed = false;
              for (let ti = 0; ti < otherTokens.length; ti++) {
                const op = otherTokens[ti];
                if (op >= 0 && op <= 50) {
                  const otherRingIdx = (LUDO_PLAYER_OFFSETS[otherSeat % 4] + op) % 52;
                  if (otherRingIdx === ringIdx) {
                    otherTokens[ti] = -1;
                    captured = true;
                    changed = true;
                  }
                }
              }
              if (changed) state.tokens[otherSeat] = otherTokens;
            }
          }
        }

        const tokenScore = myTokens.reduce((sum, p) => sum + (p < 0 ? 0 : p === 56 ? 100 : p + 5), 0);
        playerScoresToPersist.set(seat, tokenScore);

        if (myTokens.every((p) => p === 56)) {
          state.winnerSeat = seat;
          winnerSeat = seat;
          matchFinished = true;
          state.lastEvent = `P${seat + 1} got all 4 tokens home!`;
        } else {
          const bonusTurn = state.diceValue === 6 || captured || newPos === 56;
          state.phase = 'ROLL';
          state.diceValue = null;
          if (bonusTurn) {
            state.lastEvent = captured
              ? `P${seat + 1} captured an opponent token — bonus roll!`
              : newPos === 56
              ? `P${seat + 1} brought a token home — bonus roll!`
              : `P${seat + 1} rolled 6 — bonus roll!`;
          } else {
            state.consecutiveSixes = 0;
            state.currentTurnSeat = nextTurnSeat;
            state.lastEvent = `P${seat + 1} moved token #${tokenIndex + 1}.`;
          }
        }
      } else {
        db.exec('ROLLBACK');
        return { ok: false, code: 400, error: 'Unsupported Ludo action.' };
      }
    } else if (state.kind === 'food_trivia') {
      const curQ = state.questions[state.qIdx];
      if (!curQ) {
        db.exec('ROLLBACK');
        return { ok: false, code: 409, error: 'No active trivia question.' };
      }

      if (typeof move.answerIndex === 'number') {
        if (state.revealed) {
          db.exec('ROLLBACK');
          return { ok: false, code: 409, error: 'This question is already revealed.' };
        }
        if (state.answers[seat]) {
          db.exec('ROLLBACK');
          return { ok: false, code: 409, error: 'You have already answered this question.' };
        }
        if (!Number.isInteger(move.answerIndex) || move.answerIndex < 0 || move.answerIndex > 3) {
          db.exec('ROLLBACK');
          return { ok: false, code: 400, error: 'Invalid option index (0-3).' };
        }
        const elapsedSec = Math.max(
          0,
          (Date.now() - new Date(state.questionStartedAt).getTime()) / 1000
        );
        const isCorrect = move.answerIndex === curQ.correctIndex;
        const speedBonus = isCorrect ? Math.max(0, Math.round((state.durationSec - elapsedSec) * 5)) : 0;
        const pts = isCorrect ? 80 + speedBonus : 0;
        state.answers[seat] = {
          optionIndex: move.answerIndex,
          points: pts,
          isCorrect,
        };
        state.scores[seat] = (state.scores[seat] ?? 0) + pts;
        playerScoresToPersist.set(seat, state.scores[seat]);

        if (players.every((p) => Boolean(state.answers[p.seat_index]))) {
          state.revealed = true;
        }
      } else if (move.action === 'advance') {
        if (!state.revealed) {
          // Reveal current question first (e.g. timer expired)
          state.revealed = true;
        } else if (state.qIdx + 1 < state.questions.length) {
          state.qIdx += 1;
          state.answers = {};
          state.revealed = false;
          state.questionStartedAt = now;
        } else {
          matchFinished = true;
          let topScore = -1;
          let topSeats: number[] = [];
          for (const p of players) {
            const sc = state.scores[p.seat_index] ?? 0;
            if (sc > topScore) {
              topScore = sc;
              topSeats = [p.seat_index];
            } else if (sc === topScore) {
              topSeats.push(p.seat_index);
            }
          }
          if (topSeats.length === 1) {
            state.winnerSeat = topSeats[0];
            winnerSeat = topSeats[0];
          } else {
            state.isDraw = true;
            isDraw = true;
          }
        }
      } else {
        db.exec('ROLLBACK');
        return { ok: false, code: 400, error: 'Provide answerIndex or advance action.' };
      }
    } else if (state.kind === 'word_scramble') {
      const myProg = state.progress[seat] ?? {
        roundIdx: 0,
        solvedCount: 0,
        score: 0,
        finished: false,
      };
      if (myProg.finished) {
        db.exec('ROLLBACK');
        return { ok: false, code: 409, error: 'You have completed all rounds — waiting for tablemates!' };
      }
      const roundObj = state.rounds[myProg.roundIdx];
      if (!roundObj) {
        db.exec('ROLLBACK');
        return { ok: false, code: 409, error: 'Round not found.' };
      }

      if (move.skip) {
        myProg.roundIdx += 1;
        if (myProg.roundIdx >= state.rounds.length) myProg.finished = true;
      } else {
        const guess = typeof move.guessWord === 'string' ? move.guessWord.trim().toUpperCase() : '';
        if (guess !== roundObj.word) {
          db.exec('ROLLBACK');
          return { ok: false, code: 400, error: 'Not quite right — try rearranging the letters!' };
        }
        myProg.solvedCount += 1;
        myProg.score += move.usedHint ? 80 : 120;
        myProg.roundIdx += 1;
        if (myProg.roundIdx >= state.rounds.length) myProg.finished = true;
      }

      state.progress[seat] = myProg;
      playerScoresToPersist.set(seat, myProg.score);

      if (players.every((p) => state.progress[p.seat_index]?.finished)) {
        matchFinished = true;
        let topScore = -1;
        let topSeats: number[] = [];
        for (const p of players) {
          const sc = state.progress[p.seat_index]?.score ?? 0;
          if (sc > topScore) {
            topScore = sc;
            topSeats = [p.seat_index];
          } else if (sc === topScore) {
            topSeats.push(p.seat_index);
          }
        }
        if (topSeats.length === 1) {
          state.winnerSeat = topSeats[0];
          winnerSeat = topSeats[0];
        } else {
          state.isDraw = true;
          isDraw = true;
        }
      }
    } else if (state.kind === 'reaction_rush') {
      const nowMs = Date.now();
      if (move.action === 'tap') {
        if (state.roundPhase === 'ROUND_RESULT') {
          db.exec('ROLLBACK');
          return { ok: false, code: 409, error: 'Round already completed. Start next round.' };
        }
        if (state.taps[seat]) {
          db.exec('ROLLBACK');
          return { ok: false, code: 409, error: 'You already tapped this round.' };
        }
        const delta = nowMs - state.goAtMs;
        if (delta < 0) {
          state.taps[seat] = { reactionMs: null, falseStart: true, tappedAtMs: nowMs };
          state.scores[seat] = Math.max(0, (state.scores[seat] ?? 0) - 20);
        } else {
          const reactionMs = Math.max(12, delta);
          state.taps[seat] = { reactionMs, falseStart: false, tappedAtMs: nowMs };
          const pts = Math.max(30, Math.round(320 - reactionMs * 0.35));
          state.scores[seat] = (state.scores[seat] ?? 0) + pts;
        }
        playerScoresToPersist.set(seat, state.scores[seat]);

        if (players.every((p) => Boolean(state.taps[p.seat_index]))) {
          state.roundPhase = 'ROUND_RESULT';
          const roundResults: Record<number, { reactionMs: number | null; falseStart: boolean }> = {};
          for (const p of players) {
            const t = state.taps[p.seat_index];
            roundResults[p.seat_index] = {
              reactionMs: t?.reactionMs ?? null,
              falseStart: t?.falseStart ?? false,
            };
          }
          state.history.push({ round: state.round, results: roundResults });

          if (state.round >= state.totalRounds) {
            matchFinished = true;
            let topScore = -1;
            let topSeats: number[] = [];
            for (const p of players) {
              const sc = state.scores[p.seat_index] ?? 0;
              if (sc > topScore) {
                topScore = sc;
                topSeats = [p.seat_index];
              } else if (sc === topScore) {
                topSeats.push(p.seat_index);
              }
            }
            if (topSeats.length === 1) {
              state.winnerSeat = topSeats[0];
              winnerSeat = topSeats[0];
            } else {
              state.isDraw = true;
              isDraw = true;
            }
          }
        }
      } else if (move.action === 'nextRound') {
        if (state.roundPhase !== 'ROUND_RESULT') {
          db.exec('ROLLBACK');
          return { ok: false, code: 409, error: 'Finish the current round first.' };
        }
        if (state.round < state.totalRounds) {
          state.round += 1;
          state.roundPhase = 'ARMING';
          state.goAtMs = nowMs + crypto.randomInt(1500, 2700);
          state.taps = {};
        }
      } else {
        db.exec('ROLLBACK');
        return { ok: false, code: 400, error: 'Unsupported Reaction Rush action.' };
      }
    }

    for (const [seatIdx, sc] of playerScoresToPersist.entries()) {
      db.prepare('UPDATE game_room_players SET score = ? WHERE room_id = ? AND seat_index = ?').run(
        sc,
        room.id,
        seatIdx
      );
    }

    const nextStatus = matchFinished ? 'FINISHED' : 'PLAYING';
    const nextVersion = room.version + 1;
    db.prepare(
      'UPDATE game_rooms SET status = ?, state_json = ?, version = ?, updated_at = ? WHERE id = ?'
    ).run(nextStatus, JSON.stringify(state), nextVersion, now, room.id);

    const rewardsAwarded: Array<{ guestId: string; points: number; won: boolean }> = [];
    if (matchFinished && room.rewarded_match_seq < room.match_seq) {
      const gameDef = gameRegistry.find((g) => g.id === room.game_id);
      const basePoints = gameDef?.dinePointsReward ?? 40;
      const participants = db
        .prepare('SELECT guest_id, seat_index, score FROM game_room_players WHERE room_id = ?')
        .all(room.id) as Array<{ guest_id: string; seat_index: number; score: number }>;

      const insertLedger = db.prepare(
        `INSERT OR IGNORE INTO reward_ledger (guest_id, reference_key, points_delta, reason, created_at)
         VALUES (?, ?, ?, ?, ?)`
      );
      const updateGuestStats = db.prepare(
        `UPDATE guests
         SET dine_points = dine_points + ?, wins = wins + ?, matches_played = matches_played + 1
         WHERE id = ?`
      );
      const insertHistory = db.prepare(
        `INSERT INTO play_history (guest_id, game_id, game_title, mode_label, score, won, points_earned, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      );

      for (const p of participants) {
        const won = !isDraw && winnerSeat === p.seat_index;
        const pts = won ? basePoints : Math.max(10, Math.floor(basePoints / 3));
        const refKey = `room_match:${room.id}:${room.match_seq}:${p.guest_id}`;
        const ledgerRes = insertLedger.run(
          p.guest_id,
          refKey,
          pts,
          `${room.game_title} (${won ? 'Win' : isDraw ? 'Draw' : 'Played'})`,
          now
        );
        if (ledgerRes.changes > 0) {
          updateGuestStats.run(pts, won ? 1 : 0, p.guest_id);
          insertHistory.run(
            p.guest_id,
            room.game_id,
            room.game_title,
            room.mode,
            p.score > 0 ? p.score : won ? 150 : isDraw ? 80 : 50,
            won ? 1 : 0,
            pts,
            now
          );
          rewardsAwarded.push({ guestId: p.guest_id, points: pts, won });
        }
      }
      db.prepare('UPDATE game_rooms SET rewarded_match_seq = ? WHERE id = ?').run(
        room.match_seq,
        room.id
      );
    }

    db.exec('COMMIT');
    return {
      ok: true,
      roomCode: normalizedCode,
      finishedNow: matchFinished,
      rewardsAwarded,
    };
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function resetRoomForRematch(
  db: DatabaseSync,
  roomCode: string,
  guestId: string
): { ok: true } | { ok: false; code: number; error: string } {
  const normalizedCode = roomCode.trim().toUpperCase();
  const now = new Date().toISOString();

  db.exec('BEGIN IMMEDIATE');
  try {
    const room = db
      .prepare('SELECT id, game_id, host_guest_id, min_players, match_seq, version FROM game_rooms WHERE room_code = ?')
      .get(normalizedCode) as
      | {
          id: string;
          game_id: OnlineMultiplayerGameId;
          host_guest_id: string;
          min_players: number;
          match_seq: number;
          version: number;
        }
      | undefined;

    if (!room) {
      db.exec('ROLLBACK');
      return { ok: false, code: 404, error: 'Room not found.' };
    }

    const member = db
      .prepare('SELECT 1 FROM game_room_players WHERE room_id = ? AND guest_id = ?')
      .get(room.id, guestId);
    if (!member) {
      db.exec('ROLLBACK');
      return { ok: false, code: 403, error: 'Only room participants can request a rematch.' };
    }

    const players = db
      .prepare('SELECT guest_id, seat_index FROM game_room_players WHERE room_id = ? ORDER BY seat_index ASC')
      .all(room.id) as Array<{ guest_id: string; seat_index: number }>;

    const freshState = createInitialGameState(
      room.game_id,
      db,
      players.map((p) => p.seat_index)
    );

    db.prepare(
      'UPDATE game_room_players SET score = 0, ready = CASE WHEN guest_id = ? THEN 1 ELSE 0 END WHERE room_id = ?'
    ).run(room.host_guest_id, room.id);

    db.prepare(
      `UPDATE game_rooms
       SET status = ?, countdown_ends_at = NULL, state_json = ?, version = ?, match_seq = ?, updated_at = ?
       WHERE id = ?`
    ).run(
      'WAITING',
      JSON.stringify(freshState),
      room.version + 1,
      room.match_seq + 1,
      now,
      room.id
    );

    db.exec('COMMIT');
    return { ok: true };
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}
