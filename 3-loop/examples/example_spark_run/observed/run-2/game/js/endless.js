/* OVERFLOW endless world: chunk templates, seeded chunk generation and tile lookup (SPEC 14.2, 14.7, 14.11).
 * Pure data and functions: no DOM, no clock, no state of the game. sim.js owns the game state. */
(function (root) {
  'use strict';

  var W = 27;
  var CHUNK_ROWS = 16;
  var LETTERS = 'ABCDEF';
  var MARKERS = 'HLZFW';
  var LOADOUT_TYPES = ['laser', 'freeze', 'bomb', 'stealth', 'fire', 'magnet'];
  var DEFAULT_LOADOUT = ['laser', 'freeze', 'bomb'];

  // 14.11: exact templates, 27 columns by 16 rows, row 0 first.
  var TEMPLATES = {
    S: [
      '#.#####.#####.#####.#####.#',
      '#.........................#',
      '#.###.#######.#######.###.#',
      '#.###.#######.#######.###.#',
      '#.....o.................o.#',
      '###.#####.#.#####.#.#####.#',
      '###.#####.#.#####.#.#####.#',
      '#.........#.........#.....#',
      '#.#######.#####.#####.###.#',
      '#.#######.#####.#####.###.#',
      '#.........................#',
      '#.###.###.###.#.###.###.###',
      '#.###.###.###.#.###.###.###',
      '#............ ............#',
      '#.#####.#####.#####.#####.#',
      '#.........................#'
    ],
    A: [
      '#.#####.#####.#####.#####.#',
      '#.....W...................#',
      '#.###.#####.#####.#####.#.#',
      '#.###.#####.#####.#####.#.#',
      '#.....P.....#.......H.....#',
      '#####.#####.#.#####.#####.#',
      '#####.#####.#.#####.#####.#',
      '#.........................#',
      '#.###.###.#######.###.###.#',
      '#.###.###.#######.###.###.#',
      '#.....###....o....###.....#',
      '###.#.###.#######.###.#.###',
      '###.#.###.#######.###.#.###',
      '#.....F...................#',
      '#.#####.#####.#####.#####.#',
      '#.........................#'
    ],
    B: [
      '#.#####.#####.#####.#####.#',
      '#...........L.............#',
      '#.#####.###.###.###.#####.#',
      '#.#####.###.###.###.#####.#',
      '#.......#.....P.....#.....#',
      '#.#####.#.#########.#.###.#',
      '#.#####.#.#########.#.###.#',
      '#.........................#',
      '###.###.#####.#####.###.###',
      '###.###.#####.#####.###.###',
      '#.....Z...................#',
      '#.###.#######.#######.###.#',
      '#.###.#######.#######.###.#',
      '#.....................W...#',
      '#.#####.#####.#####.#####.#',
      '#.........................#'
    ],
    C: [
      '#.#####.#####.#####.#####.#',
      '#.........................#',
      '#.#.#####.#######.#####.#.#',
      '#.#.#####.#######.#####.#.#',
      '#.#...H...#.......#...P.#.#',
      '#.#.#####.#.#####.#.#####.#',
      '#.#.#####.#.#####.#.#####.#',
      '#...........o.............#',
      '#.#######.###.###.#######.#',
      '#.#######.###.###.#######.#',
      '#.......L.................#',
      '#.#####.#####.#####.#####.#',
      '#.#####.#####.#####.#####.#',
      '#...F.....................#',
      '#.###.#######.#######.###.#',
      '#.........................#'
    ],
    D: [
      '#.#####.#####.#####.#####.#',
      '#.....W...................#',
      '#.###.###.#.#####.#.###.###',
      '#.###.###.#.#####.#.###.###',
      '#.........#...P...#.......#',
      '###.#####.#.#####.#.#####.#',
      '###.#####.#.#####.#.#####.#',
      '#.....Z.......H...........#',
      '#.###.#####.#.#.#####.###.#',
      '#.###.#####.#.#.#####.###.#',
      '#...........#.#...........#',
      '#.#######.#.#.#.#.#######.#',
      '#.#######.#.#.#.#.#######.#',
      '#.........#.....#..o......#',
      '#.#####.#####.#####.#####.#',
      '#.........................#'
    ],
    E: [
      '#.#####.#####.#####.#####.#',
      '#.....................L...#',
      '#.###.#######.#######.###.#',
      '#.###.#######.#######.###.#',
      '#.....F.........W.........#',
      '#.#######.#.#####.#.#######',
      '#.#######.#.#####.#.#######',
      '#.........#...P...#.......#',
      '#####.###.#.#####.#.###.#.#',
      '#####.###.#.#####.#.###.#.#',
      '#.........................#',
      '#.###.###.#######.###.###.#',
      '#.###.###.#######.###.###.#',
      '#.......H.......P.........#',
      '#.###.#####.#####.#####.#.#',
      '#.........................#'
    ],
    F: [
      '#.#####.#####.#####.#####.#',
      '#.........................#',
      '###.#####.#####.#####.#.###',
      '###.#####.#####.#####.#.###',
      '#...........Z.............#',
      '#.#.###.#########.###.#.#.#',
      '#.#.###.#########.###.#.#.#',
      '#.#.......P...o.......#.#.#',
      '#.#.#####.#.###.#.#####.#.#',
      '#.#.#####.#.###.#.#####.#.#',
      '#.....H...#.....#.........#',
      '#.#######.#.###.#.#######.#',
      '#.#######.#.###.#.#######.#',
      '#.........L...............#',
      '#.###.#######.#######.###.#',
      '#.........................#'
    ]
  };

  // 14.2: mulberry32, identical to the generator in sim.js.
  function mulberry32(a) {
    return function () {
      a |= 0;
      a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function validLoadout(v) {
    if (!Array.isArray(v) || v.length !== 3) return DEFAULT_LOADOUT.slice();
    for (var i = 0; i < 3; i++) {
      if (LOADOUT_TYPES.indexOf(v[i]) < 0) return DEFAULT_LOADOUT.slice();
      if (v.indexOf(v[i]) !== i) return DEFAULT_LOADOUT.slice();
    }
    return v.slice();
  }

  // A new world with no chunks. topRow = 1 means that no row is generated yet.
  function createWorld(seed, loadout) {
    return {
      seed: seed,
      gen: mulberry32(seed + 1000),
      loadout: validLoadout(loadout),
      chunks: [],
      rows: {},
      topRow: 1,
      pickups: [],        // { x, y, type } in generation order
      pickupTypes: {},    // 'x,y' -> type
      spawns: []          // { marker, x, y } drone markers of the chunks generated and not yet taken (14.5)
    };
  }

  // Generate chunk j (the next one). Returns the template letter. Drone markers become bits;
  // power-up pickups get their type from the loadout (14.7).
  function generateChunk(world) {
    var j = world.chunks.length;
    var name = j === 0 ? 'S' : LETTERS.charAt(Math.floor(world.gen() * 6));
    world.chunks.push(name);
    var top = -CHUNK_ROWS * j - (CHUNK_ROWS - 1);
    var tpl = TEMPLATES[name];
    var k = 0;
    for (var i = 0; i < CHUNK_ROWS; i++) {
      var y = top + i;
      var row = [];
      for (var c = 0; c < W; c++) {
        var ch = tpl[i].charAt(c);
        if (ch === 'P') {
          var type = world.loadout[(j + k) % 3];
          world.pickups.push({ x: c, y: y, type: type });
          world.pickupTypes[c + ',' + y] = type;
          k += 1;
        }
        if (MARKERS.indexOf(ch) >= 0) {
          world.spawns.push({ marker: ch, x: c, y: y });
          ch = '.';
        }
        row.push(ch);
      }
      world.rows[y] = row;
    }
    world.topRow = top;
    return name;
  }

  // 14.2 generation rule: chunks are generated while topRow > playerY - 40.
  // onChunk(index, template) is called for each new chunk.
  function ensureRows(world, playerY, onChunk) {
    while (world.topRow > playerY - 40) {
      var name = generateChunk(world);
      if (typeof onChunk === 'function') onChunk(world.chunks.length - 1, name);
    }
  }

  // Live rows: y <= glitchY + 2 (14.2). bottomRow is the southernmost live row.
  function bottomRow(glitchY) {
    return Math.min(0, Math.floor(glitchY + 2));
  }

  // World tile (x, y): '#', '.', 'o', ' ', 'P', or null when outside 0-26, not generated or not live.
  function tileAt(world, x, y, glitchY) {
    if (x < 0 || x >= W) return null;
    if (y > 0 || y < world.topRow) return null;
    if (y > bottomRow(glitchY)) return null;
    var row = world.rows[y];
    return row ? row[x] : null;
  }

  // Raw tile write (used when Spark collects a tile).
  function setTile(world, x, y, ch) {
    var row = world.rows[y];
    if (row) row[x] = ch;
  }

  root.SparkEndless = {
    W: W,
    CHUNK_ROWS: CHUNK_ROWS,
    TEMPLATES: TEMPLATES,
    DEFAULT_LOADOUT: DEFAULT_LOADOUT,
    LOADOUT_TYPES: LOADOUT_TYPES,
    mulberry32: mulberry32,
    validLoadout: validLoadout,
    createWorld: createWorld,
    generateChunk: generateChunk,
    ensureRows: ensureRows,
    bottomRow: bottomRow,
    tileAt: tileAt,
    setTile: setTile
  };
})(window);
