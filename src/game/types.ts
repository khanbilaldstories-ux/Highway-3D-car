export type GamePhase = 'menu' | 'playing' | 'paused' | 'gameover';

export interface CarColorOption {
  id: string;
  label: string;
  hex: string;
  accent: string;
}

export const CAR_COLORS: CarColorOption[] = [
  { id: 'crimson', label: 'Crimson', hex: '#c81e28', accent: '#ff4d58' },
  { id: 'cobalt', label: 'Sapphire', hex: '#1449a8', accent: '#4d8bff' },
  { id: 'emerald', label: 'British Green', hex: '#0d5e3a', accent: '#27a36a' },
  { id: 'amber', label: 'Solar Gold', hex: '#d4820a', accent: '#ffb020' },
  { id: 'pearl', label: 'Pearl White', hex: '#e8edf2', accent: '#f8fafc' },
  { id: 'obsidian', label: 'Graphite', hex: '#28303b', accent: '#64748b' },
];

export interface ControlState {
  brake: boolean;
  accelerate: boolean;
  left: boolean;
  right: boolean;
  dragSteer: number; // -1..1 from touch drag on road
}

export interface HudSnapshot {
  phase: GamePhase;
  score: number;
  distanceMeters: number;
  speedKmh: number;
  gear: number;
  rpmRatio: number; // 0..1
  bestScore: number;
  bestDistanceMeters: number;
  isNewBest: boolean;
  nearMissCount: number;
  nearMissBanner: { id: number; bonus: number } | null;
  topSpeedKmh: number;
  muted: boolean;
  isBraking: boolean;
  isAccelerating: boolean;
}

export const HIGHWAY_CONSTANTS = {
  LANE_COUNT: 4,
  LANE_WIDTH: 3.7,
  ROAD_WIDTH: 4 * 3.7, // 14.8m
  SHOULDER_WIDTH: 1.9,
  GUARDRAIL_X: 9.15, // distance from center to guardrail face
  PLAYER_MAX_X: 7.75, // max lateral center for player car
  LANE_CENTERS: [-5.55, -1.85, 1.85, 5.55] as readonly number[],
  NORMAL_SPEED_MIN: 31, // ~112 km/h base cruise speed (m/s)
  NORMAL_SPEED_MAX: 47, // ~170 km/h cruise ramp over distance
  BRAKE_MIN_SPEED: 13.5, // ~49 km/h
  BOOST_MAX_SPEED: 74, // ~266 km/h
  MS_TO_KMH: 3.6,
} as const;
