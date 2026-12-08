// The two original clubs, their kits, formations and squad numbers. Nothing here borrows a real
// club, league or player: Ridgeway Rovers and Kestrel Bay are invented, and every surname is made up.
import { PITCH, TEAM_COLORS } from './config.js';

/** Which way a team attacks: home (0) attacks +x, away (1) attacks -x. */
export const attackDir = (team) => (team === 0 ? 1 : -1);

/** The x of the goal a team attacks, and the x of the goal it defends. */
export const attackingGoalX = (team) => (team === 0 ? PITCH.length : 0);
export const defendingGoalX = (team) => (team === 0 ? 0 : PITCH.length);

/** Convert a formation slot (fx from own goal, fy across) into world metres. */
export function formationWorld(team, fx, fy) {
  const x = (team === 0 ? fx : 1 - fx) * PITCH.length;
  const y = (team === 0 ? fy : 1 - fy) * PITCH.width;
  return { x, y };
}

/** A 4-4-2: one keeper, four defenders, four midfielders, two strikers. */
const SLOTS = [
  { role: 'GK', fx: 0.035, fy: 0.5 },
  { role: 'RB', fx: 0.2, fy: 0.12 },
  { role: 'CB', fx: 0.17, fy: 0.36 },
  { role: 'CB', fx: 0.17, fy: 0.64 },
  { role: 'LB', fx: 0.2, fy: 0.88 },
  { role: 'RM', fx: 0.42, fy: 0.1 },
  { role: 'CM', fx: 0.39, fy: 0.38 },
  { role: 'CM', fx: 0.44, fy: 0.62 },
  { role: 'LM', fx: 0.42, fy: 0.9 },
  { role: 'ST', fx: 0.66, fy: 0.4 },
  { role: 'ST', fx: 0.69, fy: 0.6 },
];

const HOME_SQUAD = [
  { number: 1, name: 'Bramwell' },
  { number: 2, name: 'Oakes' },
  { number: 5, name: 'Corrin' },
  { number: 6, name: 'Tull' },
  { number: 3, name: 'Marek' },
  { number: 7, name: 'Voss' },
  { number: 4, name: 'Rask' },
  { number: 8, name: 'Soren' },
  { number: 11, name: 'Ivo' },
  { number: 9, name: 'Dax' },
  { number: 10, name: 'Pell' },
];

const AWAY_SQUAD = [
  { number: 1, name: 'Halloran' },
  { number: 22, name: 'Renn' },
  { number: 15, name: 'Skade' },
  { number: 5, name: 'Ambrose' },
  { number: 3, name: 'Lund' },
  { number: 17, name: 'Torr' },
  { number: 6, name: 'Fenn' },
  { number: 8, name: 'Arrow' },
  { number: 14, name: 'Wilde' },
  { number: 9, name: 'Kova' },
  { number: 19, name: 'Juno' },
];

function buildSquad(squad) {
  return SLOTS.map((slot, index) => ({
    role: slot.role,
    fx: slot.fx,
    fy: slot.fy,
    number: squad[index].number,
    name: squad[index].name,
  }));
}

export const TEAMS = [
  {
    id: 'rovers',
    name: 'Ridgeway Rovers',
    short: 'RID',
    nickname: 'Rovers',
    city: 'Ridgeway',
    colours: TEAM_COLORS[0],
    squad: buildSquad(HOME_SQUAD),
    crowd: ['#e0273f', '#9a1024', '#ffe9d6', '#ffffff', '#ff6b7d'],
  },
  {
    id: 'kestrels',
    name: 'Kestrel Bay',
    short: 'KES',
    nickname: 'Kestrels',
    city: 'Kestrel Bay',
    colours: TEAM_COLORS[1],
    squad: buildSquad(AWAY_SQUAD),
    crowd: ['#2f5bff', '#13268f', '#eaf0ff', '#ffffff', '#8ea4ff'],
  },
];

/** The kit a player wears: outfield kit, or the goalkeeper's contrasting kit. */
export function kitOf(player) {
  const colours = TEAMS[player.team].colours;
  if (player.isGK) {
    return {
      shirt: colours.gk,
      shirtDark: colours.gkDark,
      shirtLight: colours.gkTrim,
      trim: colours.gkTrim,
      shorts: colours.gkDark,
      socks: colours.gkDark,
      number: '#151b0a',
    };
  }
  return colours;
}