import type { WifiSecurityType } from '../utils/wifiQr';

export enum AppRole {
  CUSTOMER = 'Customer',
  WAITER = 'Waiter',
  KITCHEN = 'Kitchen Staff',
  OWNER = 'Owner',
}

export enum CustomerTab {
  HOME = 'Home',
  PLAY = 'Play',
  MENU = 'Menu',
  ORDERS = 'Orders',
  PROFILE = 'Profile',
}

export enum GameCategory {
  ALL = 'All',
  DINESYNC_EXCLUSIVES = 'Restaurant Challenges',
  QUICK_PLAY = 'Quick Play',
  CLASSIC_BOARD = 'Board & Classic',
  TRIVIA_WORD = 'Trivia & Word',
  CREATIVE = 'Creative',
  PARTY = 'Party & Social',
  EXTERNAL = 'External Browser',
}

export enum IntegrationType {
  NATIVE_HOSTED = 'Hosted in DineSync',
  EXTERNAL_LAUNCH = 'External Launch · Official Site',
}

export enum PlayMode {
  SOLO = 'Solo vs Bot',
  TABLE_ROOM = 'Play with Your Table',
  CROSS_TABLE = 'Cross-Table Lounge',
  PUBLIC_LOBBY = 'Play with Everyone',
  QUICK_MATCH = 'Quick Match',
}

export interface GameDefinition {
  id: string;
  title: string;
  shortDescription: string;
  category: GameCategory;
  integrationType: IntegrationType;
  officialUrl?: string;
  minPlayers: number;
  maxPlayers: number;
  playerRangeLabel?: string;
  durationMinutes: number;
  difficulty: string;
  supportedModes: PlayMode[];
  dinePointsReward: number;
  isTrending?: boolean;
  isEnabled: boolean;
  artworkSrc?: string;
  accentHex: string;
  rulesSummary: string;
}

export interface PlayerAvatar {
  id: string;
  label: string;
  emoji: string;
  bgColorHex: string;
}

export interface DemoPlayer {
  id: string;
  nickname: string;
  avatarEmoji: string;
  tableCode: string;
  isDemo: boolean;
  statusLabel: string;
}

export interface ActiveGameRoom {
  id: string;
  roomCode: string;
  gameId: string;
  gameTitle: string;
  hostName: string;
  tableCode: string;
  mode: PlayMode | string;
  visibility?: 'TABLE' | 'CROSS_TABLE';
  currentPlayers: number;
  maxPlayers: number;
  isDemoRoom: boolean;
  status?: string;
  participants: string[];
}

export interface GameResultSummary {
  gameId: string;
  gameTitle: string;
  mode: PlayMode;
  outcomeLabel: string;
  didWin: boolean;
  score: number;
  dinePointsEarned: number;
  unlockedAchievementTitle?: string;
  detailNote: string;
}

export interface Achievement {
  id: string;
  title: string;
  description: string;
  pointsBonus: number;
  unlocked: boolean;
}

export interface DinePointsReward {
  id: string;
  title: string;
  description: string;
  pointsCost: number;
  claimed: boolean;
  imageSrc?: string;
}

export interface TableClashStanding {
  tableCode: string;
  teamName: string;
  points: number;
  matchesWon: number;
  isDemo: boolean;
}

export interface TriviaQuestion {
  id: string;
  category: string;
  question: string;
  options: string[];
  correctIndex: number;
  isCustomRestaurantTrivia?: boolean;
}

export enum MenuCategory {
  ALL = 'All',
  SMALL_PLATES = 'Small Plates',
  TANDOOR_MAINS = 'Tandoor & Mains',
  ARTISAN_BOWLS = 'Artisan Bowls',
  BREADS_SIDES = 'Breads & Sides',
  DESSERTS = 'Desserts',
  BEVERAGES = 'Craft Beverages',
}

export enum KitchenStation {
  TANDOOR = 'Tandoor Grill',
  WOK_MAINS = 'Mains & Curry',
  COLD_BAR = 'Cold & Bar',
  DESSERTS = 'Pastry & Sweets',
}

export type ThemePreference = 'dark' | 'light' | 'system';

export interface MenuItem {
  id: string;
  name: string;
  category: MenuCategory;
  priceInr: number;
  description: string;
  portionSize: string;
  prepMinutes: number;
  isVeg: boolean;
  isChefSpecial?: boolean;
  spiceLevel: number;
  ingredients: string[];
  allergens: string[];
  station: KitchenStation;
  rating: number;
  isAvailable: boolean;
  stockQty?: number;
  lowStockThreshold?: number;
  imageSrc?: string;
  nutritionVerified?: boolean;
  caloriesInfo?: string | null;
  allergenVerified?: boolean;
}

export interface CartItem {
  id: string;
  menuItem: MenuItem;
  quantity: number;
  ownerName: string;
  guestId?: string;
  customizationNote: string;
}

export enum OrderStatus {
  NEW = 'New',
  ACCEPTED = 'Accepted',
  PREPARING = 'Preparing',
  READY = 'Ready',
  COMPLETED = 'Completed',
}

export interface OrderLineItem {
  dishName: string;
  quantity: number;
  priceInr: number;
  ownerName: string;
  guestId?: string | null;
  note: string;
  allergens: string[];
  station: KitchenStation;
  isReady: boolean;
}

export interface TableOrder {
  id: string;
  sessionId?: string;
  tableCode: string;
  status: OrderStatus;
  items: OrderLineItem[];
  placedTimeLabel: string;
  elapsedMinutes: number;
  isPriority?: boolean;
  isDemo?: boolean;
}

export enum TableStatus {
  AVAILABLE = 'Available',
  OCCUPIED = 'Occupied',
  RESERVED = 'Reserved',
  ORDERING = 'Ordering',
  PREPARING = 'Preparing',
  SERVING = 'Serving',
  NEEDS_ATTENTION = 'Needs Attention',
  PAYMENT_PENDING = 'Payment Pending',
}

export interface RestaurantTable {
  id?: string;
  code: string;
  zone: string;
  seats: number;
  status: TableStatus;
  assignedWaiter: string;
  activeSessionId?: string | null;
  activeDinersCount: number;
  activeGameTitle: string | null;
}

export enum ServiceRequestType {
  WATER = 'Refill Water',
  CUTLERY = 'Extra Cutlery',
  ASSISTANCE = 'Call Waiter',
  BILL = 'Request Bill',
}

export interface ServiceRequest {
  id: string;
  tableCode: string;
  type: ServiceRequestType;
  note: string;
  status?: 'PENDING' | 'ACKNOWLEDGED' | 'RESOLVED';
  timeLabel: string;
  resolved: boolean;
}

export enum PaymentSplitMode {
  FULL_BILL = 'Full Table Bill',
  EQUAL_SPLIT = 'Equal Split',
  BY_DINER = 'Split by Diner Items',
}

export interface PaymentRecord {
  id: string;
  tableCode: string;
  methodLabel: string;
  amountInr: number;
  splitMode: PaymentSplitMode;
  statusLabel: string;
  timeLabel: string;
  isDemo?: boolean;
}

export interface DiningFeedback {
  orderId: string;
  foodRating: number;
  serviceRating: number;
  ambienceRating: number;
  comment: string;
}

export interface PlayHistoryEntry {
  gameTitle: string;
  modeLabel: string;
  score: number;
  won: boolean;
  pointsEarned: number;
}

export interface IngredientIntelligenceResult {
  dishId: string;
  dishName: string;
  verifiedData: {
    ingredients: string[];
    listedAllergens: string[];
    allergenStatusLabel: string;
    nutritionStatus: string;
    safetyDisclaimer: string;
  };
  aiGuidance: {
    explanation: string;
    dietarySwaps: string[];
    pairingSuggestion: string;
  };
}

export type AiUiState<T> =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'streaming'; text: string }
  | { status: 'success'; data: T }
  | { status: 'error'; message: string };

export interface ActiveGameSession {
  game: GameDefinition;
  mode: PlayMode;
  roomCode?: string;
  instanceKey: number;
}

export interface SessionMember {
  guestId: string;
  nickname: string;
  avatarId: string;
}

export interface DiningSessionInfo {
  id: string;
  table_id: string;
  table_code: string;
  status: 'ACTIVE' | 'CLOSED';
  created_at: string;
  closed_at: string | null;
}

export interface WifiInfo {
  restaurantName: string;
  branchName: string;
  ssid: string;
  security: WifiSecurityType;
  password: string;
  hidden: boolean;
  qrPayload: string;
  manualInstructions: string;
  captivePortalEnabled?: boolean;
  captivePortalNote?: string;
}

export interface TableQrResolution {
  restaurantName: string;
  branchName: string;
  table: {
    id: string;
    code: string;
    zone: string;
    seats: number;
    status: string;
  };
  activeSessionId: string | null;
  wifiHint?: {
    ssid: string;
    security: WifiSecurityType;
    password: string;
    hidden: boolean;
    qrPayload: string;
  };
}

export type ReservationStatus = 'PENDING' | 'CONFIRMED' | 'SEATED' | 'CANCELLED';

export interface ReservationRecord {
  id: string;
  tableId: string;
  tableCode: string;
  guestName: string;
  guestContact: string;
  partySize: number;
  reservedFor: string;
  durationMinutes: number;
  status: ReservationStatus;
  notes: string;
  createdAt: string;
}

export interface PendingTableSwitch {
  qrToken: string;
  currentTableCode: string;
  targetTableCode: string;
}

export type BackendStaffRole = 'KITCHEN' | 'WAITER' | 'OWNER';

export interface StaffAuthStatus {
  bootstrapRequired: boolean;
  envConfiguredRoles: BackendStaffRole[];
  claimedRoles: BackendStaffRole[];
  demoModeEnabled: boolean;
  authenticatedRole: BackendStaffRole | null;
  staffName: string | null;
}

export interface OwnerTableQrItem {
  tableId: string;
  tableCode: string;
  zone: string;
  seats: number;
  status: string;
  activeSessionId: string | null;
  qrToken: string | null;
  joinUrl?: string | null;
  expiresAt: string | null;
  createdAt: string | null;
}

export interface OwnerQrManagementData {
  restaurantName: string;
  branchName: string;
  publicBaseUrl?: string;
  configuredPublicAppUrl?: string;
  isPublicBaseValid?: boolean;
  publicBaseWarning?: string | null;
  tables: OwnerTableQrItem[];
  wifi: {
    ssid: string;
    security: WifiSecurityType;
    password: string;
    hidden: boolean;
    qrPayload: string;
    captivePortalEnabled?: boolean;
    captivePortalNote?: string;
  };
}

export interface OnlineRoomPlayer {
  guestId: string;
  nickname: string;
  avatarId: string;
  seatIndex: number;
  connected: boolean;
  ready: boolean;
  score?: number;
}

export interface OnlineRoomScoreEntry {
  guestId: string;
  nickname: string;
  avatarId: string;
  seatIndex: number;
  score: number;
  rank: number;
  isWinner?: boolean;
}

export interface OnlineRoomView {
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
  countdownEndsAt?: string | null;
  version: number;
  matchSeq: number;
  players: OnlineRoomPlayer[];
  mySeatIndex: number | null;
  expiresAt: string;
  scoreboard?: OnlineRoomScoreEntry[];
  state: any;
}

export function getOrderTotalInr(order: TableOrder): number {
  return order.items.reduce((sum, item) => sum + item.priceInr * item.quantity, 0);
}
