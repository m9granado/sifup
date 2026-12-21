export type MatchStatus = "open" | "confirmed" | "played" | "roster_locked" | "suspended";
export type AttendanceStatus = "confirmed" | "maybe" | "out" | "waitlist" | "banca" | "galleta";
export type PaymentStatus = "paid" | "unpaid" | "promised";
export type PaymentPlan = "monthly" | "perMatch";
export type Team = "A" | "B" | "none";
export type Winner = "A" | "B" | "draw";
export type MatchFormat = "clasico" | "rey_de_la_cancha" | "7x7";
export type MatchTeamColor = "red" | "gold" | "green" | "cyan";
export type GameStatus = "in_progress" | "finished";
export type GameEndReason = "goal_diff" | "time_limit";

export type Match = {
  id: string;
  date: string;
  time: string;
  location: string;
  status: MatchStatus;
  totalCost: number;
  weekLabel: string;
  monthKey: string;
  courtCost: number;
  courtPrepaid: boolean;
  notes: string;
  matchFormat: MatchFormat;
  squadTarget?: number;
  createdAt: string;
  updatedAt: string;
};

export type MatchTeam = {
  id: string;
  matchId: string;
  name: string;
  color: MatchTeamColor;
  seq: number;
  finalRank?: 1 | 2 | 3;
  createdAt: string;
  updatedAt: string;
};

export type MatchGame = {
  id: string;
  matchId: string;
  seq: number;
  homeTeamId: string;
  awayTeamId: string;
  waitingTeamId?: string;
  scoreHome: number;
  scoreAway: number;
  status: GameStatus;
  startedAt: string;
  endedAt?: string;
  endReason?: GameEndReason;
  winnerTeamId?: string;
  createdAt: string;
  updatedAt: string;
};

export const positions = ["Arquero", "Defensa", "Mediocampista", "Delantero", "Todas"] as const;
export type Position = typeof positions[number];

export type Player = {
  positionProfile?: { position: Position; roles?: Position[]; levels: Partial<Record<Position, Player["skillLevel"]>> };
  id: string;
  name: string;
  nickname: string;
  phone: string;
  paymentPlan: PaymentPlan;
  skillLevel: 1 | 2 | 3 | 4 | 5;
  active: boolean;
  shortName: string;
  isGoalkeeper: boolean;
  createdAt: string;
  updatedAt: string;
};

export type MatchPlayer = {
  id: string;
  matchId: string;
  playerId?: string;
  name: string;
  phone: string;
  rosterPriority?: boolean;
  attendanceStatus: AttendanceStatus;
  paymentStatus: PaymentStatus;
  amountDue: number;
  amountPaid: number;
  paidDate?: string;
  paidAt?: string;
  note: string;
  team: Team;
  teamId?: string;
  whatsappOrder: number;
  goals?: number;
  createdAt: string;
  updatedAt: string;
};

export type MatchResult = {
  id: string;
  matchId: string;
  scoreA: number;
  scoreB: number;
  winner: Winner;
  notes: string;
};

export type MonthlyPayment = {
  id: string;
  playerId: string;
  monthKey: string;
  expectedAmount: number;
  amountPaid: number;
  paymentStatus: PaymentStatus;
  note: string;
  paidAt?: string;
  paidDate?: string;
  createdAt: string;
  updatedAt: string;
};

export type ClubFinance = {
  id: string;
  bank: string;
  account: string;
  email: string;
  rut: string;
  courtCost: number;
  prepaidCourts: number;
  prepaidTotal: number;
  notes: string;
  createdAt: string;
  updatedAt: string;
};

export type ClubExpense = {
  id: string;
  expenseDate: string;
  label: string;
  amount: number;
  category: "court" | "equipment" | "other";
  note: string;
  createdAt: string;
  updatedAt: string;
};

export type CourtPayment = {
  sourceMatchId: string;
  targetMatchId: string;
  expenseId: string;
  amount: number;
};

export type SifupData = {
  matches: Match[];
  players: Player[];
  matchPlayers: MatchPlayer[];
  results: MatchResult[];
  matchTeams: MatchTeam[];
  matchGames: MatchGame[];
  monthlyPayments: MonthlyPayment[];
  clubExpenses: ClubExpense[];
  courtPayments?: CourtPayment[];
  clubFinance: ClubFinance;
};

export type MatchSummary = {
  confirmedCount: number;
  paidCount: number;
  unpaidCount: number;
  promisedCount: number;
  totalExpected: number;
  totalCollected: number;
  pendingAmount: number;
};
