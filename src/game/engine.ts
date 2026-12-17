import {
  createMazeGrid,
  Direction,
  dirToVector,
  FRUIT_SPAWN,
  GHOST_CONFIGS,
  GHOST_EXIT_TARGET,
  GHOST_GATE,
  GhostHomeConfig,
  MAZE_COLS,
  MAZE_ROWS,
  oppositeDir,
  PACMAN_SPAWN,
  Point,
  TileType,
  TUNNEL_ROW,
} from './maze';
import { ArcadeSoundEngine } from './sound';

export type GameScreenState = 'TITLE_MENU' | 'PLAYING' | 'PAUSED' | 'LEVEL_CLEAR' | 'GAME_OVER';
export type DifficultyMode = 'relaxed' | 'classic' | 'turbo';

export interface HudSnapshot {
  score: number;
  highScore: number;
  lives: number;
  level: number;
  pelletsLeft: number;
  totalPellets: number;
  state: GameScreenState;
  frightenedRemaining: number;
}

type GhostMode = 'house' | 'exiting' | 'chase' | 'scatter' | 'frightened' | 'eaten';

interface GhostEntity {
  config: GhostHomeConfig;
  x: number;
  y: number;
  dir: Direction;
  mode: GhostMode;
  houseTimer: number;
  lastDecisionTile: string;
}

interface Particle {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
}

interface FloatingText {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

const HIGH_SCORE_STORAGE_KEY = 'atari_pacman_high_score_v1';
const PARTICLE_POOL_SIZE = 72;

export class PacManGameEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private sound: ArcadeSoundEngine;
  private onHudChange: (snapshot: HudSnapshot) => void;

  private grid: TileType[][] = [];
  private totalPellets = 0;
  private pelletsLeft = 0;

  private score = 0;
  private highScore = 0;
  private lives = 3;
  private level = 1;
  private difficulty: DifficultyMode = 'classic';
  private screenState: GameScreenState = 'TITLE_MENU';

  // Pac-Man state (tile units, center of tile = col + 0.5, row + 0.5)
  private pacX = PACMAN_SPAWN.x + 0.5;
  private pacY = PACMAN_SPAWN.y + 0.5;
  private pacDir: Direction = 'left';
  private nextDir: Direction = 'left';
  private mouthPhase = 0;
  private dyingTimer = 0;
  private readyTimer = 0;
  private levelClearTimer = 0;

  // Ghosts
  private ghosts: GhostEntity[] = [];
  private waveTimer = 0;
  private globalScatter = true;
  private frightenedTimer = 0;
  private ghostCombo = 0;

  // Bonus fruit
  private fruitActive = false;
  private fruitTimer = 0;
  private fruitSpawnedAtHalf = false;
  private fruitSpawnedAtQuarter = false;

  // Feel & FX
  private hitstopTimer = 0;
  private shakeIntensity = 0;
  private globalTime = 0;
  private particles: Particle[] = [];
  private floatingTexts: FloatingText[] = [];

  // Loop
  private rafId: number | null = null;
  private lastTimestamp = 0;
  private tileSize = 24;
  private wallCanvas: HTMLCanvasElement | null = null;

  constructor(
    canvas: HTMLCanvasElement,
    sound: ArcadeSoundEngine,
    onHudChange: (snapshot: HudSnapshot) => void
  ) {
    this.canvas = canvas;
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('Could not acquire 2D canvas context');
    }
    this.ctx = context;
    this.sound = sound;
    this.onHudChange = onHudChange;

    for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
      this.particles.push({
        active: false,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        life: 0,
        maxLife: 1,
        size: 3,
        color: '#facc15',
      });
    }

    try {
      const saved = localStorage.getItem(HIGH_SCORE_STORAGE_KEY);
      if (saved) {
        const parsed = Number.parseInt(saved, 10);
        if (!Number.isNaN(parsed) && parsed > 0) {
          this.highScore = parsed;
        }
      }
    } catch {
      // ignore storage errors
    }

    this.resetLevelData(1);
    this.resize();
    this.emitHud();
  }

  public startLoop(): void {
    if (this.rafId !== null) return;
    this.lastTimestamp = performance.now();
    const tick = (now: number) => {
      const rawDt = (now - this.lastTimestamp) / 1000;
      this.lastTimestamp = now;
      const dt = Math.min(Math.max(rawDt, 0), 0.05);
      this.update(dt);
      this.render();
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  public destroy(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.sound.stopSiren();
  }

  public resize(): void {
    const parent = this.canvas.parentElement;
    if (!parent) return;
    const rect = parent.getBoundingClientRect();
    const maxTileW = Math.floor(rect.width / MAZE_COLS);
    const maxTileH = Math.floor(rect.height / MAZE_ROWS);
    const nextTile = Math.max(12, Math.min(maxTileW, maxTileH, 34));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.tileSize = nextTile;
    const logicalW = MAZE_COLS * this.tileSize;
    const logicalH = MAZE_ROWS * this.tileSize;

    this.canvas.width = Math.floor(logicalW * dpr);
    this.canvas.height = Math.floor(logicalH * dpr);
    this.canvas.style.width = `${logicalW}px`;
    this.canvas.style.height = `${logicalH}px`;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    this.buildStaticWallLayer();
  }

  private buildStaticWallLayer(): void {
    const off = document.createElement('canvas');
    const logicalW = MAZE_COLS * this.tileSize;
    const logicalH = MAZE_ROWS * this.tileSize;
    off.width = logicalW;
    off.height = logicalH;
    const octx = off.getContext('2d');
    if (!octx) return;

    octx.fillStyle = '#05060b';
    octx.fillRect(0, 0, logicalW, logicalH);

    const t = this.tileSize;
    const pad = Math.max(2, t * 0.14);

    // Classic Atari cobalt blue wall blocks with crisp inner neon trace
    for (let r = 0; r < MAZE_ROWS; r++) {
      for (let c = 0; c < MAZE_COLS; c++) {
        const tile = this.grid[r][c];
        if (tile === 'wall') {
          const x = c * t;
          const y = r * t;
          const topWall = r > 0 && this.grid[r - 1][c] === 'wall';
          const botWall = r < MAZE_ROWS - 1 && this.grid[r + 1][c] === 'wall';
          const leftWall = c > 0 && this.grid[r][c - 1] === 'wall';
          const rightWall = c < MAZE_COLS - 1 && this.grid[r][c + 1] === 'wall';

          octx.fillStyle = '#0b1638';
          octx.fillRect(
            x + (leftWall ? 0 : pad),
            y + (topWall ? 0 : pad),
            t - (leftWall ? 0 : pad) - (rightWall ? 0 : pad),
            t - (topWall ? 0 : pad) - (botWall ? 0 : pad)
          );

          octx.strokeStyle = '#3b82f6';
          octx.lineWidth = Math.max(1.5, t * 0.09);
          octx.lineCap = 'round';

          const lx = x + pad;
          const rx = x + t - pad;
          const ty = y + pad;
          const by = y + t - pad;

          octx.beginPath();
          if (!topWall) {
            octx.moveTo(leftWall ? x : lx, ty);
            octx.lineTo(rightWall ? x + t : rx, ty);
          }
          if (!botWall) {
            octx.moveTo(leftWall ? x : lx, by);
            octx.lineTo(rightWall ? x + t : rx, by);
          }
          if (!leftWall) {
            octx.moveTo(lx, topWall ? y : ty);
            octx.lineTo(lx, botWall ? y + t : by);
          }
          if (!rightWall) {
            octx.moveTo(rx, topWall ? y : ty);
            octx.lineTo(rx, botWall ? y + t : by);
          }
          octx.stroke();
        } else if (tile === 'gate') {
          octx.fillStyle = '#f472b6';
          octx.fillRect(c * t, r * t + t * 0.42, t, Math.max(2, t * 0.16));
        }
      }
    }

    this.wallCanvas = off;
  }

  public setDifficulty(mode: DifficultyMode): void {
    this.difficulty = mode;
  }

  public startNewGame(difficulty?: DifficultyMode): void {
    if (difficulty) {
      this.difficulty = difficulty;
    }
    this.score = 0;
    this.lives = 3;
    this.level = 1;
    this.resetLevelData(1);
    this.screenState = 'PLAYING';
    this.readyTimer = 0.85;
    this.sound.playStartJingle();
    this.emitHud();
  }

  public togglePause(): void {
    if (this.screenState === 'PLAYING') {
      this.screenState = 'PAUSED';
      this.sound.stopSiren();
      this.emitHud();
    } else if (this.screenState === 'PAUSED') {
      this.screenState = 'PLAYING';
      this.emitHud();
    }
  }

  public returnToTitle(): void {
    this.sound.stopSiren();
    this.screenState = 'TITLE_MENU';
    this.resetLevelData(1);
    this.emitHud();
  }

  public queueDirection(dir: Direction): void {
    if (dir === 'none') return;
    this.nextDir = dir;
  }

  private resetLevelData(lvl: number): void {
    const { grid, totalPellets } = createMazeGrid();
    this.grid = grid;
    this.totalPellets = totalPellets;
    this.pelletsLeft = totalPellets;
    this.level = lvl;
    this.fruitActive = false;
    this.fruitTimer = 0;
    this.fruitSpawnedAtHalf = false;
    this.fruitSpawnedAtQuarter = false;
    this.floatingTexts = [];
    this.particles.forEach((p) => {
      p.active = false;
    });
    this.resetPositions();
    this.buildStaticWallLayer();
  }

  private resetPositions(): void {
    this.pacX = PACMAN_SPAWN.x + 0.5;
    this.pacY = PACMAN_SPAWN.y + 0.5;
    this.pacDir = 'left';
    this.nextDir = 'left';
    this.dyingTimer = 0;
    this.frightenedTimer = 0;
    this.ghostCombo = 0;
    this.waveTimer = 0;
    this.globalScatter = true;
    this.sound.stopSiren();

    const modeDelayMultiplier =
      this.difficulty === 'relaxed' ? 1.35 : this.difficulty === 'turbo' ? 0.95 : 1.15;
    const delayScale = Math.max(0.45, modeDelayMultiplier - (this.level - 1) * 0.1);
    this.ghosts = GHOST_CONFIGS.map((cfg, idx) => ({
      config: cfg,
      x: cfg.spawn.x + 0.5,
      y: cfg.spawn.y + 0.5,
      dir: idx === 0 ? 'left' : 'up',
      mode: idx === 0 ? 'scatter' : 'house',
      houseTimer: cfg.releaseDelay * delayScale,
      lastDecisionTile: '',
    }));
  }

  private emitHud(): void {
    this.onHudChange({
      score: this.score,
      highScore: this.highScore,
      lives: this.lives,
      level: this.level,
      pelletsLeft: this.pelletsLeft,
      totalPellets: this.totalPellets,
      state: this.screenState,
      frightenedRemaining: Math.max(0, this.frightenedTimer),
    });
  }

  private addScore(points: number): void {
    this.score += points;
    if (this.score > this.highScore) {
      this.highScore = this.score;
      try {
        localStorage.setItem(HIGH_SCORE_STORAGE_KEY, String(this.highScore));
      } catch {
        // ignore
      }
    }
  }

  private spawnParticles(tx: number, ty: number, color: string, count: number, speed = 4.2): void {
    let spawned = 0;
    for (let i = 0; i < this.particles.length && spawned < count; i++) {
      const p = this.particles[i];
      if (!p.active) {
        const angle = (Math.PI * 2 * spawned) / count + (Math.random() - 0.5) * 0.5;
        const mag = speed * (0.5 + Math.random() * 0.8);
        p.active = true;
        p.x = tx;
        p.y = ty;
        p.vx = Math.cos(angle) * mag;
        p.vy = Math.sin(angle) * mag;
        p.maxLife = 0.28 + Math.random() * 0.24;
        p.life = p.maxLife;
        p.size = 2 + Math.random() * 2.5;
        p.color = color;
        spawned++;
      }
    }
  }

  private addFloatingText(tx: number, ty: number, text: string, color: string): void {
    this.floatingTexts.push({
      x: tx,
      y: ty,
      text,
      color,
      life: 0.85,
      maxLife: 0.85,
    });
  }

  private update(dt: number): void {
    this.globalTime += dt;

    // Update particles & floating texts even during hitstop/clear
    for (const p of this.particles) {
      if (!p.active) continue;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
      if (p.life <= 0) p.active = false;
    }

    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const ft = this.floatingTexts[i];
      ft.y -= 1.2 * dt;
      ft.life -= dt;
      if (ft.life <= 0) {
        this.floatingTexts.splice(i, 1);
      }
    }

    if (this.shakeIntensity > 0) {
      this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 28);
    }

    if (this.screenState === 'LEVEL_CLEAR') {
      this.levelClearTimer -= dt;
      if (this.levelClearTimer <= 0) {
        this.resetLevelData(this.level + 1);
        this.screenState = 'PLAYING';
        this.readyTimer = 0.8;
        this.emitHud();
      }
      return;
    }

    if (this.screenState !== 'PLAYING') {
      return;
    }

    if (this.hitstopTimer > 0) {
      this.hitstopTimer -= dt;
      return;
    }

    if (this.readyTimer > 0) {
      this.readyTimer -= dt;
      return;
    }

    if (this.dyingTimer > 0) {
      this.dyingTimer -= dt;
      if (this.dyingTimer <= 0) {
        if (this.lives > 1) {
          this.lives -= 1;
          this.resetPositions();
          this.readyTimer = 0.7;
          this.emitHud();
        } else {
          this.lives = 0;
          this.screenState = 'GAME_OVER';
          this.sound.stopSiren();
          this.emitHud();
        }
      }
      return;
    }

    // Frightened timer & scatter/chase wave switching
    if (this.frightenedTimer > 0) {
      const prevBucket = Math.ceil(this.frightenedTimer);
      this.frightenedTimer -= dt;
      this.sound.updateFrightenedSiren(true);
      const nextBucket = Math.ceil(Math.max(0, this.frightenedTimer));
      if (nextBucket !== prevBucket) {
        this.emitHud();
      }
      if (this.frightenedTimer <= 0) {
        this.frightenedTimer = 0;
        this.ghostCombo = 0;
        this.sound.updateFrightenedSiren(false);
        this.ghosts.forEach((g) => {
          if (g.mode === 'frightened') {
            g.mode = this.globalScatter ? 'scatter' : 'chase';
          }
        });
        this.emitHud();
      }
    } else {
      this.waveTimer += dt;
      const scatterDur = Math.max(3.5, 7 - (this.level - 1) * 0.6);
      const chaseDur = 18 + (this.level - 1) * 2;
      if (this.globalScatter && this.waveTimer >= scatterDur) {
        this.globalScatter = false;
        this.waveTimer = 0;
        this.flipActiveGhostModes('chase');
      } else if (!this.globalScatter && this.waveTimer >= chaseDur) {
        this.globalScatter = true;
        this.waveTimer = 0;
        this.flipActiveGhostModes('scatter');
      }
    }

    // Bonus fruit timer
    if (this.fruitActive) {
      this.fruitTimer -= dt;
      if (this.fruitTimer <= 0) {
        this.fruitActive = false;
      }
    }

    this.updatePacMan(dt);
    this.updateGhosts(dt);
    this.checkCollisions();
  }

  private flipActiveGhostModes(targetMode: 'chase' | 'scatter'): void {
    this.ghosts.forEach((g) => {
      if (g.mode === 'chase' || g.mode === 'scatter') {
        g.mode = targetMode;
        g.dir = oppositeDir(g.dir);
        g.lastDecisionTile = '';
      }
    });
  }

  private isWalkable(col: number, row: number, allowGate: boolean): boolean {
    if (row === TUNNEL_ROW && (col < 0 || col >= MAZE_COLS)) {
      return true;
    }
    if (row < 0 || row >= MAZE_ROWS || col < 0 || col >= MAZE_COLS) {
      return false;
    }
    const tile = this.grid[row][col];
    if (tile === 'wall') return false;
    if (tile === 'gate') return allowGate;
    return true;
  }

  private wrapX(x: number): number {
    if (x < -0.5) return MAZE_COLS + 0.5;
    if (x > MAZE_COLS + 0.5) return -0.5;
    return x;
  }

  private updatePacMan(dt: number): void {
    const baseSpeed =
      this.difficulty === 'relaxed' ? 5.6 : this.difficulty === 'turbo' ? 7.2 : 6.0;
    const speedRamp = this.difficulty === 'relaxed' ? 0.14 : this.difficulty === 'turbo' ? 0.2 : 0.18;
    const speed = baseSpeed + Math.min(1.4, (this.level - 1) * speedRamp);

    const tileCol = Math.floor(this.pacX);
    const tileRow = Math.floor(this.pacY);
    const centerX = tileCol + 0.5;
    const centerY = tileRow + 0.5;

    // Immediate reverse allowed anywhere
    if (this.nextDir !== 'none' && this.nextDir === oppositeDir(this.pacDir)) {
      this.pacDir = this.nextDir;
    }

    // Check buffered turn near tile center
    if (this.nextDir !== 'none' && this.nextDir !== this.pacDir) {
      const distToCenter = Math.hypot(this.pacX - centerX, this.pacY - centerY);
      const turnTolerance = Math.max(0.18, speed * dt * 1.45);
      if (distToCenter <= turnTolerance) {
        const nv = dirToVector(this.nextDir);
        if (this.isWalkable(tileCol + nv.x, tileRow + nv.y, false)) {
          this.pacX = centerX;
          this.pacY = centerY;
          this.pacDir = this.nextDir;
        }
      }
    }

    const v = dirToVector(this.pacDir);
    const step = speed * dt;
    let nextX = this.pacX + v.x * step;
    let nextY = this.pacY + v.y * step;

    // Keep aligned on perpendicular axis
    if (v.x !== 0) {
      nextY = centerY;
    } else if (v.y !== 0) {
      nextX = centerX;
    }

    // Check wall collision ahead of tile center
    const lookCol = Math.floor(nextX + v.x * 0.49);
    const lookRow = Math.floor(nextY + v.y * 0.49);

    if (this.isWalkable(lookCol, lookRow, false)) {
      this.pacX = this.wrapX(nextX);
      this.pacY = nextY;
      this.mouthPhase += dt * 16;
    } else {
      // Snap cleanly to tile center
      this.pacX = centerX;
      this.pacY = centerY;
    }

    // Eat pellet / power pellet / fruit
    const cCol = Math.max(0, Math.min(MAZE_COLS - 1, Math.floor(this.pacX)));
    const cRow = Math.max(0, Math.min(MAZE_ROWS - 1, Math.floor(this.pacY)));
    const tile = this.grid[cRow][cCol];

    if (tile === 'pellet' || tile === 'power') {
      this.grid[cRow][cCol] = 'empty';
      this.pelletsLeft -= 1;

      if (tile === 'pellet') {
        this.addScore(10);
        this.sound.playChomp();
        this.spawnParticles(cCol + 0.5, cRow + 0.5, '#fde047', 4, 2.5);
      } else {
        this.addScore(50);
        this.sound.playPowerPellet();
        const baseFright =
          this.difficulty === 'relaxed' ? 9.5 : this.difficulty === 'turbo' ? 6.8 : 8.2;
        this.frightenedTimer = Math.max(3.6, baseFright - (this.level - 1) * 0.45);
        this.ghostCombo = 0;
        this.shakeIntensity = 3.5;
        this.spawnParticles(cCol + 0.5, cRow + 0.5, '#38bdf8', 12, 4.8);
        this.ghosts.forEach((g) => {
          if (g.mode === 'chase' || g.mode === 'scatter' || g.mode === 'frightened') {
            g.mode = 'frightened';
            g.dir = oppositeDir(g.dir);
            g.lastDecisionTile = '';
          }
        });
      }

      // Bonus fruit triggers at 50% and 20% pellets left
      const eatenCount = this.totalPellets - this.pelletsLeft;
      if (!this.fruitSpawnedAtHalf && eatenCount >= Math.floor(this.totalPellets * 0.45)) {
        this.fruitSpawnedAtHalf = true;
        this.fruitActive = true;
        this.fruitTimer = 9.5;
      } else if (!this.fruitSpawnedAtQuarter && eatenCount >= Math.floor(this.totalPellets * 0.78)) {
        this.fruitSpawnedAtQuarter = true;
        this.fruitActive = true;
        this.fruitTimer = 9.5;
      }

      if (this.pelletsLeft <= 0) {
        this.screenState = 'LEVEL_CLEAR';
        this.levelClearTimer = 1.65;
        this.sound.playLevelClear();
      }
      this.emitHud();
    }

    if (this.fruitActive) {
      const distFruit = Math.hypot(this.pacX - (FRUIT_SPAWN.x + 0.5), this.pacY - (FRUIT_SPAWN.y + 0.5));
      if (distFruit < 0.65) {
        this.fruitActive = false;
        const bonus = 100 * Math.min(5, this.level);
        this.addScore(bonus);
        this.sound.playEatFruit();
        this.spawnParticles(FRUIT_SPAWN.x + 0.5, FRUIT_SPAWN.y + 0.5, '#ef4444', 12, 4.5);
        this.addFloatingText(FRUIT_SPAWN.x + 0.5, FRUIT_SPAWN.y + 0.2, `+${bonus}`, '#fb7185');
        this.emitHud();
      }
    }
  }

  private getGhostTarget(g: GhostEntity): Point {
    if (g.mode === 'eaten') {
      return { x: GHOST_GATE.x, y: GHOST_GATE.y + 1 };
    }
    if (g.mode === 'exiting') {
      return GHOST_EXIT_TARGET;
    }
    if (g.mode === 'scatter') {
      return g.config.scatterTarget;
    }
    if (g.mode === 'frightened') {
      return {
        x: Math.floor(Math.random() * MAZE_COLS),
        y: Math.floor(Math.random() * MAZE_ROWS),
      };
    }

    // Chase mode: classic distinct personalities
    const pacTileX = Math.floor(this.pacX);
    const pacTileY = Math.floor(this.pacY);
    const pv = dirToVector(this.pacDir);

    switch (g.config.id) {
      case 'blinky':
        return { x: pacTileX, y: pacTileY };
      case 'pinky':
        return { x: pacTileX + pv.x * 4, y: pacTileY + pv.y * 4 };
      case 'inky': {
        const aheadX = pacTileX + pv.x * 2;
        const aheadY = pacTileY + pv.y * 2;
        const blinky = this.ghosts[0];
        const bx = Math.floor(blinky.x);
        const by = Math.floor(blinky.y);
        return { x: aheadX + (aheadX - bx), y: aheadY + (aheadY - by) };
      }
      case 'clyde': {
        const dist = Math.hypot(g.x - this.pacX, g.y - this.pacY);
        if (dist > 7) {
          return { x: pacTileX, y: pacTileY };
        }
        return g.config.scatterTarget;
      }
    }
  }

  private updateGhosts(dt: number): void {
    const baseGhostSpeed =
      this.difficulty === 'relaxed' ? 3.4 : this.difficulty === 'turbo' ? 5.2 : 4.0;
    const ghostRamp = this.difficulty === 'relaxed' ? 0.14 : this.difficulty === 'turbo' ? 0.22 : 0.18;
    const levelSpeed = baseGhostSpeed + Math.min(1.5, (this.level - 1) * ghostRamp);

    for (const g of this.ghosts) {
      if (g.mode === 'house') {
        g.houseTimer -= dt;
        // Subtle bobbing inside ghost house
        g.y = g.config.spawn.y + 0.5 + Math.sin(this.globalTime * 5 + g.config.releaseDelay) * 0.14;
        if (g.houseTimer <= 0) {
          g.mode = 'exiting';
          g.x = g.config.spawn.x + 0.5;
          g.y = g.config.spawn.y + 0.5;
          g.lastDecisionTile = '';
        }
        continue;
      }

      if (g.mode === 'exiting') {
        // Move to center column x=10.5, then up through gate to y=7.5
        const targetX = GHOST_EXIT_TARGET.x + 0.5;
        const targetY = GHOST_EXIT_TARGET.y + 0.5;
        const exitSpeed = 4.2 * dt;
        if (Math.abs(g.x - targetX) > 0.08) {
          g.x += Math.sign(targetX - g.x) * Math.min(exitSpeed, Math.abs(targetX - g.x));
          g.dir = targetX > g.x ? 'right' : 'left';
        } else {
          g.x = targetX;
          g.y -= exitSpeed;
          g.dir = 'up';
          if (g.y <= targetY) {
            g.y = targetY;
            g.mode = this.frightenedTimer > 0 ? 'frightened' : this.globalScatter ? 'scatter' : 'chase';
            g.dir = Math.random() < 0.5 ? 'left' : 'right';
            g.lastDecisionTile = '';
          }
        }
        continue;
      }

      let speed = levelSpeed;
      if (g.mode === 'frightened') speed = levelSpeed * 0.58;
      else if (g.mode === 'eaten') speed = levelSpeed * 1.85;
      else if (Math.floor(g.y) === TUNNEL_ROW && (g.x < 3 || g.x > MAZE_COLS - 3)) {
        speed = levelSpeed * 0.65;
      }

      const allowGate = g.mode === 'eaten';
      const col = Math.floor(g.x);
      const row = Math.floor(g.y);
      const centerX = col + 0.5;
      const centerY = row + 0.5;
      const tileKey = `${col},${row}`;

      // Check if ghost is near tile center to pick next direction
      const distCenter = Math.hypot(g.x - centerX, g.y - centerY);
      const decisionTolerance = Math.max(0.12, speed * dt * 1.25);

      if (distCenter <= decisionTolerance && g.lastDecisionTile !== tileKey) {
        g.x = centerX;
        g.y = centerY;
        g.lastDecisionTile = tileKey;

        // If eaten ghost reached inside the gate, respawn!
        if (g.mode === 'eaten' && col === GHOST_GATE.x && row === GHOST_GATE.y + 1) {
          g.mode = 'exiting';
          g.lastDecisionTile = '';
          continue;
        }

        const dirs: Direction[] = ['up', 'left', 'down', 'right'];
        const opp = oppositeDir(g.dir);
        const valid = dirs.filter((d) => {
          if (d === opp) return false;
          const dv = dirToVector(d);
          return this.isWalkable(col + dv.x, row + dv.y, allowGate);
        });

        const choices =
          valid.length > 0
            ? valid
            : dirs.filter((d) => {
                const dv = dirToVector(d);
                return this.isWalkable(col + dv.x, row + dv.y, allowGate);
              });

        if (choices.length > 0) {
          if (g.mode === 'frightened') {
            g.dir = choices[Math.floor(Math.random() * choices.length)];
          } else {
            const target = this.getGhostTarget(g);
            let bestDir = choices[0];
            let bestDist = Infinity;
            for (const d of choices) {
              const dv = dirToVector(d);
              const nx = col + dv.x;
              const ny = row + dv.y;
              const dist = Math.hypot(nx - target.x, ny - target.y);
              if (dist < bestDist) {
                bestDist = dist;
                bestDir = d;
              }
            }
            g.dir = bestDir;
          }
        }
      }

      const v = dirToVector(g.dir);
      const nextX = g.x + v.x * speed * dt;
      const nextY = g.y + v.y * speed * dt;

      const lookCol = Math.floor(nextX + v.x * 0.49);
      const lookRow = Math.floor(nextY + v.y * 0.49);
      if (this.isWalkable(lookCol, lookRow, allowGate)) {
        g.x = this.wrapX(nextX);
        g.y = nextY;
      } else {
        g.x = centerX;
        g.y = centerY;
        g.lastDecisionTile = '';
      }
    }
  }

  private checkCollisions(): void {
    for (const g of this.ghosts) {
      if (g.mode === 'house' || g.mode === 'eaten') continue;
      const dist = Math.hypot(g.x - this.pacX, g.y - this.pacY);
      if (dist < 0.62) {
        if (g.mode === 'frightened') {
          g.mode = 'eaten';
          g.lastDecisionTile = '';
          const comboPoints = 200 * Math.pow(2, Math.min(3, this.ghostCombo));
          this.ghostCombo += 1;
          this.addScore(comboPoints);
          this.sound.playEatGhost(this.ghostCombo);
          this.hitstopTimer = 0.055;
          this.shakeIntensity = 6;
          this.spawnParticles(g.x, g.y, '#38bdf8', 16, 5.5);
          this.addFloatingText(g.x, g.y - 0.2, `+${comboPoints}`, '#38bdf8');
          this.emitHud();
        } else {
          // Pac-Man caught!
          this.dyingTimer = 0.95;
          this.hitstopTimer = 0.075;
          this.shakeIntensity = 9;
          this.sound.playDeath();
          this.spawnParticles(this.pacX, this.pacY, '#facc15', 22, 5.2);
          break;
        }
      }
    }
  }

  private render(): void {
    const ctx = this.ctx;
    const t = this.tileSize;
    const w = MAZE_COLS * t;
    const h = MAZE_ROWS * t;

    ctx.save();
    if (this.shakeIntensity > 0.1) {
      const dx = (Math.random() - 0.5) * this.shakeIntensity;
      const dy = (Math.random() - 0.5) * this.shakeIntensity;
      ctx.translate(dx, dy);
    }

    // 1. Static Atari maze walls
    if (this.wallCanvas) {
      ctx.drawImage(this.wallCanvas, 0, 0, w, h);
    } else {
      ctx.fillStyle = '#05060b';
      ctx.fillRect(0, 0, w, h);
    }

    // Level clear flash
    if (this.screenState === 'LEVEL_CLEAR' && Math.floor(this.globalTime * 10) % 2 === 0) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
      ctx.fillRect(0, 0, w, h);
    }

    // 2. Pellets & Power Pellets
    const powerPulse = 0.65 + 0.35 * Math.sin(this.globalTime * 8);
    for (let r = 0; r < MAZE_ROWS; r++) {
      for (let c = 0; c < MAZE_COLS; c++) {
        const tile = this.grid[r][c];
        const cx = (c + 0.5) * t;
        const cy = (r + 0.5) * t;
        if (tile === 'pellet') {
          ctx.fillStyle = '#fde68a';
          const size = Math.max(2.5, t * 0.16);
          ctx.fillRect(cx - size / 2, cy - size / 2, size, size);
        } else if (tile === 'power') {
          ctx.save();
          ctx.fillStyle = '#fef08a';
          ctx.shadowColor = '#facc15';
          ctx.shadowBlur = 10 * powerPulse;
          ctx.beginPath();
          ctx.arc(cx, cy, t * 0.27 * (0.88 + 0.15 * powerPulse), 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }
    }

    // 3. Bonus Cherry Fruit
    if (this.fruitActive) {
      this.drawCherry(FRUIT_SPAWN.x + 0.5, FRUIT_SPAWN.y + 0.5);
    }

    // 4. Particles
    for (const p of this.particles) {
      if (!p.active) continue;
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x * t - p.size / 2, p.y * t - p.size / 2, p.size, p.size);
    }
    ctx.globalAlpha = 1;

    // 5. Pac-Man
    this.drawPacMan();

    // 6. Ghosts
    for (const g of this.ghosts) {
      this.drawGhost(g);
    }

    // 7. Floating score popups
    for (const ft of this.floatingTexts) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, ft.life / ft.maxLife);
      ctx.fillStyle = ft.color;
      ctx.font = `700 ${Math.max(11, Math.floor(t * 0.52))}px "JetBrains Mono", monospace`;
      ctx.textAlign = 'center';
      ctx.fillText(ft.text, ft.x * t, ft.y * t);
      ctx.restore();
    }

    // 8. "READY!" prompt when starting life
    if (this.screenState === 'PLAYING' && this.readyTimer > 0) {
      ctx.save();
      ctx.fillStyle = '#facc15';
      ctx.font = `700 ${Math.max(14, Math.floor(t * 0.72))}px "Chakra Petch", sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText('READY!', (10.5) * t, 12.68 * t);
      ctx.restore();
    }

    ctx.restore();
  }

  private drawCherry(tx: number, ty: number): void {
    const ctx = this.ctx;
    const t = this.tileSize;
    const cx = tx * t;
    const cy = ty * t;
    const r = t * 0.19;

    ctx.save();
    // Stems
    ctx.strokeStyle = '#4ade80';
    ctx.lineWidth = Math.max(1.5, t * 0.08);
    ctx.beginPath();
    ctx.moveTo(cx - r * 0.65, cy + r * 0.1);
    ctx.quadraticCurveTo(cx - r * 0.1, cy - r * 1.3, cx + r * 0.35, cy - r * 1.4);
    ctx.moveTo(cx + r * 0.75, cy + r * 0.3);
    ctx.quadraticCurveTo(cx + r * 0.45, cy - r * 0.9, cx + r * 0.35, cy - r * 1.4);
    ctx.stroke();

    // Two cherries
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.arc(cx - r * 0.65, cy + r * 0.35, r, 0, Math.PI * 2);
    ctx.arc(cx + r * 0.75, cy + r * 0.5, r, 0, Math.PI * 2);
    ctx.fill();

    // Highlight dots
    ctx.fillStyle = '#fecaca';
    ctx.fillRect(cx - r * 0.9, cy + r * 0.1, Math.max(2, t * 0.08), Math.max(2, t * 0.08));
    ctx.fillRect(cx + r * 0.5, cy + r * 0.25, Math.max(2, t * 0.08), Math.max(2, t * 0.08));
    ctx.restore();
  }

  private drawPacMan(): void {
    const ctx = this.ctx;
    const t = this.tileSize;
    const cx = this.pacX * t;
    const cy = this.pacY * t;
    const radius = t * 0.42;

    let angleOffset = 0;
    if (this.pacDir === 'right') angleOffset = 0;
    else if (this.pacDir === 'down') angleOffset = Math.PI * 0.5;
    else if (this.pacDir === 'left') angleOffset = Math.PI;
    else if (this.pacDir === 'up') angleOffset = Math.PI * 1.5;

    ctx.save();
    ctx.fillStyle = '#facc15';
    ctx.shadowColor = 'rgba(250, 204, 21, 0.35)';
    ctx.shadowBlur = 8;

    if (this.dyingTimer > 0) {
      const progress = 1 - this.dyingTimer / 0.95;
      const open = Math.min(Math.PI, 0.2 + progress * Math.PI * 0.95);
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, radius * Math.max(0.1, 1 - progress * 0.6), -Math.PI * 0.5 + open, Math.PI * 1.5 - open);
      ctx.closePath();
      ctx.fill();
    } else {
      const mouth = 0.08 + Math.abs(Math.sin(this.mouthPhase)) * 0.55;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, radius, angleOffset + mouth, angleOffset + Math.PI * 2 - mouth);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  private drawGhost(g: GhostEntity): void {
    const ctx = this.ctx;
    const t = this.tileSize;
    const cx = g.x * t;
    const cy = g.y * t;
    const r = t * 0.41;

    const isFrightened = g.mode === 'frightened';
    const isEaten = g.mode === 'eaten';
    const blinkingWhite =
      isFrightened && this.frightenedTimer < 2.5 && Math.floor(this.globalTime * 10) % 2 === 0;

    ctx.save();

    if (!isEaten) {
      ctx.fillStyle = isFrightened ? (blinkingWhite ? '#f8fafc' : '#2563eb') : g.config.color;
      ctx.beginPath();
      ctx.arc(cx, cy - r * 0.12, r, Math.PI, 0, false);
      ctx.lineTo(cx + r, cy + r * 0.85);

      // Classic Atari jagged skirt (3 waves)
      const waveW = (r * 2) / 3;
      const wobble = Math.sin(this.globalTime * 14 + g.config.releaseDelay) > 0 ? 1 : -1;
      for (let i = 2; i >= 0; i--) {
        const wx = cx - r + i * waveW;
        const peakY = cy + r * (0.65 + wobble * 0.12);
        const valleyY = cy + r * (0.92 - wobble * 0.08);
        ctx.lineTo(wx + waveW * 0.5, peakY);
        ctx.lineTo(wx, valleyY);
      }
      ctx.closePath();
      ctx.fill();
    }

    // Eyes
    if (isFrightened) {
      ctx.fillStyle = blinkingWhite ? '#ef4444' : '#fde047';
      const er = Math.max(1.8, r * 0.18);
      ctx.fillRect(cx - r * 0.42, cy - r * 0.28, er, er);
      ctx.fillRect(cx + r * 0.22, cy - r * 0.28, er, er);

      // Squiggly frightened mouth
      ctx.strokeStyle = blinkingWhite ? '#ef4444' : '#fde047';
      ctx.lineWidth = Math.max(1.2, t * 0.06);
      ctx.beginPath();
      ctx.moveTo(cx - r * 0.45, cy + r * 0.28);
      ctx.lineTo(cx - r * 0.2, cy + r * 0.16);
      ctx.lineTo(cx, cy + r * 0.28);
      ctx.lineTo(cx + r * 0.22, cy + r * 0.16);
      ctx.lineTo(cx + r * 0.45, cy + r * 0.28);
      ctx.stroke();
    } else {
      const dv = dirToVector(g.dir);
      const lookX = dv.x * r * 0.16;
      const lookY = dv.y * r * 0.16;
      const eyeR = r * 0.26;
      const pupilR = r * 0.13;

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(cx - r * 0.34, cy - r * 0.16, eyeR, 0, Math.PI * 2);
      ctx.arc(cx + r * 0.34, cy - r * 0.16, eyeR, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.arc(cx - r * 0.34 + lookX, cy - r * 0.16 + lookY, pupilR, 0, Math.PI * 2);
      ctx.arc(cx + r * 0.34 + lookX, cy - r * 0.16 + lookY, pupilR, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }
}
