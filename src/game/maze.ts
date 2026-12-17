export type TileType = 'wall' | 'pellet' | 'power' | 'empty' | 'gate';

export interface Point {
  x: number;
  y: number;
}

export type Direction = 'up' | 'down' | 'left' | 'right' | 'none';

// 21 columns x 22 rows classic symmetric Atari-era arcade maze
// '#' = wall, '.' = pellet, 'O' = power pellet, ' ' = empty, 'G' = ghost gate, 'P' = Pac-Man spawn
export const CLASSIC_MAZE_LAYOUT: string[] = [
  '#####################', // 0
  '#.........#.........#', // 1
  '#O##.###..#..###.##O#', // 2
  '#...................#', // 3
  '#.##.#.#######.#.##.#', // 4
  '#....#....#....#....#', // 5
  '####.###..#..###.####', // 6
  '####.#         #.####', // 7
  '####.# ###G### #.####', // 8
  '####.# #     # #.####', // 9
  '       #     #       ', // 10 (warp tunnel row)
  '####.# ####### #.####', // 11
  '####.#         #.####', // 12
  '####.#.#######.#.####', // 13
  '#.........#.........#', // 14
  '#.##.###..#..###.##.#', // 15
  '#O.#......P......#.O#', // 16
  '##.#.#.#######.#.#.##', // 17
  '#......#..#..#......#', // 18
  '#.#######.#.#######.#', // 19
  '#...................#', // 20
  '#####################', // 21
];

export const MAZE_COLS = CLASSIC_MAZE_LAYOUT[0].length; // 21
export const MAZE_ROWS = CLASSIC_MAZE_LAYOUT.length; // 22
export const TUNNEL_ROW = 10;

export const PACMAN_SPAWN: Point = { x: 10, y: 16 };
export const FRUIT_SPAWN: Point = { x: 10, y: 12 };
export const GHOST_GATE: Point = { x: 10, y: 8 };
export const GHOST_EXIT_TARGET: Point = { x: 10, y: 7 };

export interface GhostHomeConfig {
  id: 'blinky' | 'pinky' | 'inky' | 'clyde';
  nameAr: string;
  color: string;
  spawn: Point;
  scatterTarget: Point;
  releaseDelay: number;
}

export const GHOST_CONFIGS: GhostHomeConfig[] = [
  {
    id: 'blinky',
    nameAr: 'الأحمر',
    color: '#ef4444',
    spawn: { x: 10, y: 7 },
    scatterTarget: { x: 19, y: 1 },
    releaseDelay: 0,
  },
  {
    id: 'pinky',
    nameAr: 'الوردي',
    color: '#f472b6',
    spawn: { x: 10, y: 9 },
    scatterTarget: { x: 1, y: 1 },
    releaseDelay: 2.2,
  },
  {
    id: 'inky',
    nameAr: 'السماوي',
    color: '#22d3ee',
    spawn: { x: 9, y: 10 },
    scatterTarget: { x: 19, y: 20 },
    releaseDelay: 5.0,
  },
  {
    id: 'clyde',
    nameAr: 'البرتقالي',
    color: '#fb923c',
    spawn: { x: 11, y: 10 },
    scatterTarget: { x: 1, y: 20 },
    releaseDelay: 8.0,
  },
];

export function createMazeGrid(): { grid: TileType[][]; totalPellets: number } {
  let totalPellets = 0;
  const grid: TileType[][] = CLASSIC_MAZE_LAYOUT.map((row) =>
    row.split('').map((ch) => {
      if (ch === '#') return 'wall';
      if (ch === '.') {
        totalPellets++;
        return 'pellet';
      }
      if (ch === 'O') {
        totalPellets++;
        return 'power';
      }
      if (ch === 'G') return 'gate';
      return 'empty';
    })
  );
  return { grid, totalPellets };
}

export function dirToVector(dir: Direction): Point {
  switch (dir) {
    case 'up':
      return { x: 0, y: -1 };
    case 'down':
      return { x: 0, y: 1 };
    case 'left':
      return { x: -1, y: 0 };
    case 'right':
      return { x: 1, y: 0 };
    default:
      return { x: 0, y: 0 };
  }
}

export function oppositeDir(dir: Direction): Direction {
  switch (dir) {
    case 'up':
      return 'down';
    case 'down':
      return 'up';
    case 'left':
      return 'right';
    case 'right':
      return 'left';
    default:
      return 'none';
  }
}
