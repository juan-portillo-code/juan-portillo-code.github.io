// solver.js: a Minesweeper solver, built one rule at a time.
//
// There are two ways to use it:
//   Hint  shows ONE certain move and explains why it is certain.
//   AI  plays the game for you (the auto-play code is in autoplay.js). It uses the
//         certain moves from here, and when none are left, the guess from PART 7.
//
// FAIR PLAY
// The solver plays by the same rules a person does. It only looks at what is on the
// screen: which squares are revealed, which are covered, and the numbers. It never looks
// at boardState, where the mines are stored, because that would be cheating.
//
// KNOWN MINES
// The solver never trusts your flags, because a flag is only a guess and it might be wrong.
// Instead it keeps its own list of "known mines": squares it has PROVEN are mines using the
// rules below. Hints and the AI's normal moves are certain, so they are never fooled by
// wrong flags. Only the AI's guesses (PART 7) can lose a game, and it says when it guessed.
//
// THE THREE RULES
// Each rule looks at the revealed numbers. For every number we work out:
//   unknown   = its covered squares that are not known mines
//   remaining = how many mines are still hiding in those squares
//               (the number, minus the known mines next to it)
//
// ---------------------------------------------------------------------------------------
// RULE 1: "If a number needs as many mines as it has unknown squares left,
//          then every one of those squares is a mine."
//
// Example. Here 2 is a revealed number, "#" is a covered square, and "." is revealed:
//
//        . . .
//        . 2 #        The 2 says "exactly 2 of my neighbors are mines".
//        . # .        It only has 2 covered neighbors, so both must be mines.
//
// If the 2 had a third covered neighbor, we could not be sure which two are the mines,
// so Rule 1 would not apply. Rule 1 only acts when there is no doubt.
// ---------------------------------------------------------------------------------------
// RULE 2: "If a number already has all of its mines found,
//          then every other covered square around it is safe."
//
// Example. Here 2 is a revealed number, "#" is a covered square, and "M" is a known mine:
//
//        # # #
//        # 2 M        The 2 says "exactly 2 of my neighbors are mines".
//        M # #        Two of them are known mines, so both mines are accounted for.
//                     Every other covered square around the 2 must be safe to reveal.
//
// Rule 2 is the mirror image of Rule 1. Rule 1 finds mines, and then Rule 2 uses them
// to find safe squares. They work as a team.
// ---------------------------------------------------------------------------------------
// THE SUBSET RULE: "Compare two neighboring numbers. If every unknown square of one
//          number is also an unknown square of the other, look at the squares that only
//          the bigger number touches. The difference between the two numbers tells you
//          how many of those squares are mines."
//
// Example. The edge of the board is on the left. a, b and c are covered squares and
// "." is a revealed square:
//
//        |  a  b  c
//        |  1  1  .
//        |  .  .  .
//
//        The first 1 touches a and b, so it says: exactly 1 mine hides among a and b.
//        The second 1 touches a, b and c, so it says: exactly 1 mine hides among a, b and c.
//
//        a and b already hold that 1 mine, so there is none left over for c. c is safe!
//
// In general: the squares that only the bigger number touches (here, just c) hold
// (bigger number - smaller number) mines. Here that is 1 - 1 = 0 mines, so they are all safe.
// If it were a 2 instead of the second 1, that would be 2 - 1 = 1 mine, and since c is the
// only square, c would have to be a mine. So there are two outcomes:
//    difference is 0                      -> all of those squares are safe
//    difference equals how many there are -> all of those squares are mines
// With any other difference we cannot tell, so the rule does nothing.
//
// This is the first rule that can find something when no mines are known yet. Rule 1 is
// really a special case of it: a number compared with an empty group of squares.
// ---------------------------------------------------------------------------------------
//
// PUTTING THEM TOGETHER
// findProvenMines() uses Rule 1 and the subset rule over and over to build the list of
// known mines: a new mine can make a number's "remaining" smaller, which lets a rule fire
// that could not fire before. Then findMoves() uses Rule 2 and the subset rule to find the
// safe squares. Hint shows the first move on that list, and AI plays all of them.


// =======================================================================================
// PART 1: READING THE BOARD
// =======================================================================================

// Get the button for the square at (row, col).
// The buttons are stored row by row, so row 2, column 3 on an 8-wide board is number 2 * 8 + 3.
function getCell(row, col) {
  return board.children[row * cols + col];
}

// Take a snapshot of what is on the screen: one small object for each square.
// grid[row][col] describes the square at that spot.
function readBoard() {
  const grid = [];

  for (let row = 0; row < rows; row++) {
    const gridRow = [];
    for (let col = 0; col < cols; col++) {
      const cell = getCell(row, col);

      // A revealed number is a disabled button that shows a digit from 1 to 8.
      // (Blank revealed squares, mines and X marks are not numbers.)
      const isNumber = cell.disabled && /^[1-8]$/.test(cell.textContent);

      gridRow.push({
        cell: cell,                                       // the button on the page
        row: row,
        col: col,
        covered: !cell.disabled,                          // not revealed yet. A flagged square is still covered.
        flagged: cell.classList.contains("flagged"),      // the player's flag (the solver does not trust it)
        number: isNumber ? Number(cell.textContent) : 0   // 0 means "not a revealed number"
      });
    }
    grid.push(gridRow);
  }

  return grid;
}

// Collect the covered squares that touch a square
function getCoveredNeighbors(grid, square) {
  const covered = [];

  for (let rowOffset = -1; rowOffset <= 1; rowOffset++) {
    for (let colOffset = -1; colOffset <= 1; colOffset++) {
      if (rowOffset === 0 && colOffset === 0) continue;   // skip the square itself

      const neighborRow = square.row + rowOffset;
      const neighborCol = square.col + colOffset;

      // Skip neighbors that would be off the edge of the board
      if (neighborRow < 0 || neighborRow >= rows) continue;
      if (neighborCol < 0 || neighborCol >= cols) continue;

      const neighbor = grid[neighborRow][neighborCol];
      if (neighbor.covered) {
        covered.push(neighbor);
      }
    }
  }

  return covered;
}


// =======================================================================================
// PART 2: WHAT EACH NUMBER TELLS US
// =======================================================================================

// Work out what we still do not know about a revealed number.
// "known" is the Set of squares that are proven mines.
function describeNumber(grid, square, known) {
  const covered = getCoveredNeighbors(grid, square);
  const foundMines = covered.filter(function (neighbor) { return known.has(neighbor); });

  return {
    square: square,
    number: square.number,
    foundMines: foundMines,                               // known mines next to this number
    unknown: covered.filter(function (neighbor) { return !known.has(neighbor); }),
    remaining: square.number - foundMines.length          // mines still hiding in the unknown squares
  };
}

// Describe every revealed number. numbers[row][col] is the description,
// or null if that square is not a revealed number.
function describeAllNumbers(grid, known) {
  const numbers = [];

  for (let row = 0; row < rows; row++) {
    const numberRow = [];
    for (let col = 0; col < cols; col++) {
      const square = grid[row][col];
      numberRow.push(square.number > 0 ? describeNumber(grid, square, known) : null);
    }
    numbers.push(numberRow);
  }

  return numbers;
}


// =======================================================================================
// PART 3: WORDS AND CHIPS FOR THE HINT
// =======================================================================================

// plural(2, "mine", "mines") gives "2 mines". plural(1, "mine", "mines") gives "1 mine".
function plural(count, singular, pluralForm) {
  return count + " " + (count === 1 ? singular : pluralForm);
}

// A piece of a hint that is drawn as a colored chip, so it matches the colors on the board.
//   "one" and "two"  the outline colors of the numbers the hint is based on (blue and orange)
//   "mine"           red, for the mines that are already found
//   "safe"           green, for the square to reveal
//   "target"         red with a black outline, for the mine to flag
//   "low", "high"    yellow and red-orange, the two ends of the guessing colors
function chip(kind, text) {
  return { chip: kind, text: String(text) };
}

// "red tile" or "red tiles", as a red chip
function redTiles(count) {
  return chip("mine", count === 1 ? "red tile" : "red tiles");
}


// =======================================================================================
// PART 4: THE RULES
// Each rule looks at all the numbers and returns a list of "moves". A move says:
//   kind    "mine" (flag it) or "safe" (reveal it)
//   square  the square the move is about
//   sources the number squares the move is based on (the Hint outlines them: the first in blue,
//           the second in orange)
//   found   the mines already found that the move depends on (the Hint colors them red)
//   why     a list of words and chips that explains why the move is certain (see chip above)
// =======================================================================================

// RULE 1: a number needs as many mines as it has unknown squares, so they are all mines
function ruleOne(numbers) {
  const moves = [];

  for (const numberRow of numbers) {
    for (const d of numberRow) {
      if (d === null) continue;                           // not a number
      if (d.unknown.length === 0) continue;               // nothing is unknown here
      if (d.remaining !== d.unknown.length) continue;     // not certain

      const why = [
        "The ", chip("one", d.number),
        " has " + plural(d.remaining, "mine", "mines") + " left to find and exactly " +
        plural(d.unknown.length, "covered tile", "covered tiles") + " left, so " +
        (d.remaining === 1 ? "that tile is a mine." : "all of them are mines.")
      ];

      if (d.foundMines.length > 0) {
        why.push(" Its other " + (d.foundMines.length === 1 ? "mine is" : d.foundMines.length + " mines are") +
                 " already found (the ", redTiles(d.foundMines.length), ").");
      }

      d.unknown.forEach(function (square) {
        moves.push({ kind: "mine", square: square, sources: [d.square], found: d.foundMines, why: why });
      });
    }
  }

  return moves;
}

// RULE 2: a number has all of its mines found, so its other covered squares are safe
function ruleTwo(numbers) {
  const moves = [];

  for (const numberRow of numbers) {
    for (const d of numberRow) {
      if (d === null) continue;
      if (d.unknown.length === 0) continue;
      if (d.remaining !== 0) continue;                    // there are still mines to find

      const why = [
        "The ", chip("one", d.number),
        " has " + (d.number === 1 ? "its mine" : "all " + d.number + " of its mines") + " found (the ",
        redTiles(d.foundMines.length), "), so its other covered tiles are safe."
      ];

      d.unknown.forEach(function (square) {
        moves.push({ kind: "safe", square: square, sources: [d.square], found: d.foundMines, why: why });
      });
    }
  }

  return moves;
}

// THE SUBSET RULE: compare two numbers whose unknown squares overlap
function subsetRule(numbers) {
  const moves = [];

  // Take each number as the "inner" one, and compare it with the numbers near it.
  // The "outer" number is the one whose unknown squares contain all of the inner number's.
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const inner = numbers[row][col];
      if (inner === null) continue;
      if (inner.unknown.length === 0) continue;           // nothing is unknown here, so nothing to learn

      // Two numbers can only share a covered square if they are at most 2 squares apart
      for (let rowOffset = -2; rowOffset <= 2; rowOffset++) {
        for (let colOffset = -2; colOffset <= 2; colOffset++) {
          if (rowOffset === 0 && colOffset === 0) continue;   // skip the number itself

          const outerRow = row + rowOffset;
          const outerCol = col + colOffset;

          // Skip squares that would be off the edge of the board
          if (outerRow < 0 || outerRow >= rows) continue;
          if (outerCol < 0 || outerCol >= cols) continue;

          const outer = numbers[outerRow][outerCol];
          if (outer === null) continue;

          // The outer number must touch more unknown squares than the inner one,
          // and every unknown square of the inner number must also be one of the outer's.
          if (outer.unknown.length <= inner.unknown.length) continue;
          const allInside = inner.unknown.every(function (square) {
            return outer.unknown.includes(square);
          });
          if (!allInside) continue;

          // The squares that only the outer number touches, and how many mines hide there
          const extra = outer.unknown.filter(function (square) {
            return !inner.unknown.includes(square);
          });
          const extraMines = outer.remaining - inner.remaining;

          // The mines already found next to either number (the hint colors them red)
          const found = Array.from(new Set(inner.foundMines.concat(outer.foundMines)));

          // The inner number is shown in blue and the outer number in orange
          const intro = ["The ", chip("one", inner.number), " and the ", chip("two", outer.number),
                         " are next to each other. Every unknown tile the ", chip("one", inner.number),
                         " touches is also touched by the ", chip("two", outer.number), ". "];
          const sources = [inner.square, outer.square];

          if (extraMines === 0) {
            // No mines among the extra squares: they are all safe
            const why = intro.concat(
              found.length > 0 ? ["Counting the ", chip("mine", found.length === 1 ? "mine" : "mines"), " already found, both"] : ["Both"],
              [" still need the same number of mines (" + inner.remaining + "), so the tiles that only the ",
               chip("two", outer.number), " touches are safe."]
            );
            extra.forEach(function (square) {
              moves.push({ kind: "safe", square: square, sources: sources, found: found, why: why });
            });
          } else if (extraMines === extra.length) {
            // Every extra square holds a mine
            const why = intro.concat([
              "The ", chip("two", outer.number),
              " needs " + plural(extraMines, "more mine", "more mines") + " than the ", chip("one", inner.number),
              ", and exactly " + plural(extra.length, "covered tile", "covered tiles") +
              (extra.length === 1 ? " touches" : " touch") + " only the ", chip("two", outer.number),
              ", so " + (extra.length === 1 ? "that tile is a mine." : "they are all mines.")
            ]);
            extra.forEach(function (square) {
              moves.push({ kind: "mine", square: square, sources: sources, found: found, why: why });
            });
          }
        }
      }
    }
  }

  return moves;
}


// =======================================================================================
// PART 5: PUTTING THE RULES TOGETHER
// =======================================================================================

// Find every mine the solver can prove, without using the player's flags.
// Returns { known: a Set of squares, mineMoves: the moves that proved them, in order }.
function findProvenMines(grid) {
  const known = new Set();
  const mineMoves = [];

  // Keep going as long as the last round found a new mine. Each new known mine lowers the
  // "remaining" of the numbers next to it, which can let a rule fire that could not before.
  let foundNew = true;
  while (foundNew) {
    foundNew = false;

    const numbers = describeAllNumbers(grid, known);
    const moves = ruleOne(numbers).concat(subsetRule(numbers));

    moves.forEach(function (move) {
      if (move.kind !== "mine" || known.has(move.square)) return;
      known.add(move.square);
      mineMoves.push(move);
      foundNew = true;
    });
  }

  return { known: known, mineMoves: mineMoves };
}

// Find every certain move on the board right now. Safe squares come first, because
// revealing a square makes more progress than flagging one. Mines that already have a
// flag are left out, because there is nothing left to do for them.
function findMoves() {
  const grid = readBoard();
  const proven = findProvenMines(grid);
  const numbers = describeAllNumbers(grid, proven.known);

  // Safe squares, from Rule 2 and the subset rule (without repeats)
  const safeMoves = [];
  const seen = new Set();
  ruleTwo(numbers).concat(subsetRule(numbers)).forEach(function (move) {
    if (move.kind !== "safe" || seen.has(move.square)) return;
    seen.add(move.square);
    safeMoves.push(move);
  });

  // Proven mines that do not have a flag yet
  const mineMoves = proven.mineMoves.filter(function (move) {
    return !move.square.flagged;
  });

  return safeMoves.concat(mineMoves);
}


// =======================================================================================
// PART 6: THE HINT BUTTON
// =======================================================================================

const hintCard = document.getElementById("hint-card");
const hintText = document.getElementById("hint-text");

// Put words and chips into the hint card. "parts" is a text, or a list of texts and chips.
function setHintText(parts) {
  hintText.replaceChildren();
  [].concat(parts).forEach(function (part) {
    if (typeof part === "string") {
      hintText.append(part);
      return;
    }
    const span = document.createElement("span");
    span.className = "chip chip-" + part.chip;           // the colors are in style.css
    span.textContent = part.text;
    hintText.append(span);
  });
}

// Show a message on the hint card
function showHintCard(text) {
  setHintText(text);
  hintCard.hidden = false;
  keepHintCardOnScreen();                                 // a longer message can make the card grow past the edge
}

// ----- Moving the hint card -----
// The card starts at the bottom of the screen (see style.css). When the player drags it by its
// title bar, we switch it to a fixed left/top position and keep it there for the next hints.
// A new game puts it back at the bottom.

const hintTitle = document.getElementById("hint-title");
let hintDragOffset = null;                                // where on the card the pointer grabbed it, while dragging

// Move the card to (left, top), but never so far that part of it leaves the screen
function placeHintCard(left, top) {
  const width = hintCard.offsetWidth;
  const height = hintCard.offsetHeight;
  const maxLeft = Math.max(0, document.documentElement.clientWidth - width);
  const maxTop = Math.max(0, document.documentElement.clientHeight - height);

  hintCard.style.transform = "none";                      // the bottom position used transform to center the card
  hintCard.style.bottom = "auto";
  hintCard.style.left = Math.min(Math.max(0, left), maxLeft) + "px";
  hintCard.style.top = Math.min(Math.max(0, top), maxTop) + "px";
}

// If the card has been moved, pull it back on screen (the window may have shrunk, or the text grown)
function keepHintCardOnScreen() {
  if (hintCard.hidden || hintCard.style.top === "") return;   // not showing, or still in its starting place
  const box = hintCard.getBoundingClientRect();
  placeHintCard(box.left, box.top);
}

// Put the card back in its starting place at the bottom
function resetHintCardPosition() {
  hintCard.style.transform = "";
  hintCard.style.bottom = "";
  hintCard.style.left = "";
  hintCard.style.top = "";
}

hintTitle.addEventListener("pointerdown", function (event) {
  if (event.button !== 0) return;                         // left mouse button, a finger or a pen
  if (event.target.closest("button")) return;             // the X button closes the card, it does not drag it
  const box = hintCard.getBoundingClientRect();
  hintDragOffset = { x: event.clientX - box.left, y: event.clientY - box.top };
  hintTitle.setPointerCapture(event.pointerId);           // keep getting moves even if the pointer leaves the title bar
  placeHintCard(box.left, box.top);                       // switch from the bottom position to a fixed one
  event.preventDefault();
});

hintTitle.addEventListener("pointermove", function (event) {
  if (hintDragOffset === null) return;
  placeHintCard(event.clientX - hintDragOffset.x, event.clientY - hintDragOffset.y);
});

function stopHintDrag() {
  hintDragOffset = null;
}
hintTitle.addEventListener("pointerup", stopHintDrag);
hintTitle.addEventListener("pointercancel", stopHintDrag);

window.addEventListener("resize", keepHintCardOnScreen);

// Hide the hint card and remove the highlights from the board
function clearHint() {
  hintCard.hidden = true;
  board.querySelectorAll(".hint-safe, .hint-mine, .hint-found, .hint-source-1, .hint-source-2, .hint-guess").forEach(function (cell) {
    cell.classList.remove("hint-safe", "hint-mine", "hint-found", "hint-source-1", "hint-source-2", "hint-guess");
    cell.style.background = "";                           // the guess colors are set on the square itself
  });
}

// When nothing is certain, the hint colors EVERY covered tile that is not a proven mine, from
// yellow (less likely to be a mine) to red-orange (more likely). There are two kinds of tile.
//
// 1. Tiles that touch a number. The quick chance from each number is:
//        mines left to find next to the number / covered tiles next to it
//    A tile next to several numbers gets the HIGHEST of their chances.
//
// 2. Tiles that touch no number ("far away"). They all get the same chance:
//        mines left for the far away tiles / the number of far away tiles
//    The mines left for them are the mines not found yet, minus the mines we expect on the tiles of
//    kind 1 (all their chances added up).
//
// (The AI's guess in PART 7 counts arrangements, which is more exact but harder to explain.)
function basicChances() {
  const grid = readBoard();
  const proven = findProvenMines(grid);
  const numbers = describeAllNumbers(grid, proven.known);
  const touching = new Map();                             // tile -> chance, from 0 to 1

  numbers.forEach(function (numberRow) {
    numberRow.forEach(function (info) {
      if (info === null || info.unknown.length === 0) return;
      const chance = info.remaining / info.unknown.length;
      info.unknown.forEach(function (square) {
        if (!touching.has(square) || chance > touching.get(square)) touching.set(square, chance);
      });
    });
  });

  // The far away tiles: covered, not a proven mine, and not next to any number
  const farAway = [];
  grid.forEach(function (gridRow) {
    gridRow.forEach(function (square) {
      if (square.covered && !proven.known.has(square) && !touching.has(square)) farAway.push(square);
    });
  });

  let expectedOnEdge = 0;                                 // the mines we expect among the tiles that touch numbers
  touching.forEach(function (chance) { expectedOnEdge += chance; });
  const minesLeft = Math.max(0, totalMines - proven.known.size - expectedOnEdge);
  const farChance = farAway.length === 0 ? 0 : Math.min(1, minesLeft / farAway.length);

  return { touching: touching, farAway: farAway, farChance: farChance };
}

// Color the tiles. The hue goes from 60 (yellow) at a 0% chance to 16 (red-orange) at 100%.
function colorGuessSquares() {
  const chances = basicChances();

  function color(square, chance) {
    const hue = 60 - 44 * Math.min(Math.max(chance, 0), 1);
    square.cell.classList.add("hint-guess");
    square.cell.style.background = "hsl(" + hue + ", 100%, 50%)";
  }

  chances.touching.forEach(function (chance, square) { color(square, chance); });
  chances.farAway.forEach(function (square) { color(square, chances.farChance); });
}

// The words for the hint card when nothing is certain
function guessHintText() {
  if (board.querySelector(".hint-guess") === null) {
    return "I can't find a tile that is certain. You will have to guess.";
  }
  return ["I can't find a tile that is certain. You will have to guess. The colored tiles show how likely each one is to be a mine, from ",
          chip("low", "yellow"), " (less likely) to ", chip("high", "red-orange"), " (more likely)."];
}

// Show one certain move: color the squares, and explain why the move is certain.
// Blue and orange outlines mark the numbers the move is based on, red squares are mines that are
// already found, and the square to play is green (reveal) or red with a black outline (flag).
function showHint() {
  if (hintButton.hidden || gameOver || solverRunning) return;   // solverRunning is in autoplay.js
  clearHint();

  // Before the first click there are no numbers to reason about
  if (!minesPlaced) {
    showHintCard("Click any tile to start. Your first click is always safe.");
    return;
  }

  const moves = findMoves();
  if (moves.length === 0) {
    colorGuessSquares();
    showHintCard(guessHintText());
    return;
  }

  const move = moves[0];                                  // one move: the first one on the list
  assistedGame = true;                                    // this game had help, so it is not saved to the leaderboard

  move.sources.forEach(function (square, index) {
    square.cell.classList.add(index === 0 ? "hint-source-1" : "hint-source-2");
  });
  (move.found || []).forEach(function (square) {
    square.cell.classList.add("hint-found");              // mines that are already found
  });

  if (move.kind === "safe") {
    move.square.cell.classList.add("hint-safe");
    const text = ["Reveal the ", chip("safe", "green tile"), ". "].concat(move.why);
    if (move.square.flagged) {
      text.push(" You put a flag there, so right-click it to take the flag off first.");
    }
    showHintCard(text);
  } else {
    move.square.cell.classList.add("hint-mine");
    // Found mines are red too, so the one to flag is told apart by its black outline
    const target = move.found.length > 0
      ? chip("target", "red tile with the black outline")
      : chip("mine", "red tile");
    showHintCard(["Flag the ", target, ". "].concat(move.why));
  }
}


// =======================================================================================
// PART 7: GUESSING (when no move is certain)
// =======================================================================================

// Sometimes no rule can prove anything. Then the best we can do is guess, and a smart guess
// picks the covered square that is LEAST likely to be a mine.
//
// To find those chances the solver COUNTS ARRANGEMENTS. An arrangement is one way of placing
// the hidden mines that agrees with every number on the screen. If a square is a mine in 1 of
// the 4 possible arrangements, its chance is 1 in 4 = 25%.
//
// Example: a 1 with 2 covered squares next to it.
//
//        . . .
//        . 1 #a       Arrangement 1: a is the mine.   Arrangement 2: b is the mine.
//        . . #b       Each square is a mine in 1 of 2 arrangements: a 50% chance.
//
// Counting works in four steps:
//
//   1. THE EDGE. The covered squares that touch a number are the "edge" (the frontier) of the
//      revealed area. Only the edge is tied to the numbers. Every other covered square
//      is "far away" and has no clue next to it.
//
//   2. GROUPS. Some edge squares share numbers, so their mines depend on each other.
//      Edge squares that are linked this way form a group. Different groups do not affect
//      each other, so each group is counted on its own.
//
//   3. COUNT EACH GROUP. We try every arrangement of mines in the group, giving up on a
//      branch the moment it breaks a number ("backtracking"). We write down how many
//      arrangements there are for each number of mines, and how many of them put a mine on
//      each square.
//
//   4. THE FAR AWAY SQUARES. The whole board has a fixed number of mines. If the edge uses up
//      some of them, the rest are spread over the far away squares. An arrangement that uses
//      FEWER mines on the edge leaves MORE for the far away squares, and there are different
//      numbers of ways to place those, so arrangements are not all equally likely.
//      We weigh each one by the number of ways to place the leftover mines.
//
// If the edge is so tangled that counting would take too long, we fall back to a quick
// estimate (see estimateChances) so the page never freezes.

// The most steps counting may take in one guess. Past this, we use the quick estimate instead.
const COUNTING_LIMIT = 30000000;

// "n choose k" is the number of ways to pick k squares out of n. The numbers get huge
// (a big board has more than 10^300 ways), so we work with logarithms: adding logs is
// the same as multiplying the numbers, and the logs stay small.
function logChoose(n, k) {
  if (k < 0 || k > n) return -Infinity;                   // impossible: 0 ways
  return logFactorial(n) - logFactorial(k) - logFactorial(n - k);
}

// log(n!) is log(1) + log(2) + ... + log(n). We keep the answers in a list so each one
// is only worked out once: logFactorials[n] is log(n!).
const logFactorials = [0, 0];
function logFactorial(n) {
  while (logFactorials.length <= n) {
    logFactorials.push(logFactorials[logFactorials.length - 1] + Math.log(logFactorials.length));
  }
  return logFactorials[n];
}

// Multiply two lists of counts. If a[i] is "ways to place i mines in one part" and b[j] is the
// same for another part, then result[i + j] is the ways to place i + j mines in both parts.
function combineCounts(a, b) {
  const result = new Array(a.length + b.length - 1).fill(0);
  for (let i = 0; i < a.length; i++) {
    for (let j = 0; j < b.length; j++) {
      result[i + j] += a[i] * b[j];
    }
  }
  return result;
}

// Step 3: count every arrangement for ONE group of edge squares.
//   squares: the covered squares in the group
//   clues:   the numbers that touch the group, as { squares: [...], remaining: n }
// Returns { ways, mineWays } or null if counting took too long.
//   ways[k]        = how many arrangements put exactly k mines in the group
//   mineWays[k][i] = how many of those put a mine on squares[i]
function countGroup(squares, clues, budget) {
  const n = squares.length;
  const indexOf = new Map();
  squares.forEach(function (square, i) { indexOf.set(square, i); });

  // For each clue: where its squares are in this group, and a running tally while we search
  const clueSquares = clues.map(function (clue) {
    return clue.squares.map(function (square) { return indexOf.get(square); });
  });
  const minesSoFar = clues.map(function () { return 0; });          // mines placed next to the clue so far
  const undecided = clues.map(function (clue) { return clue.squares.length; });   // squares not decided yet
  const cluesOfSquare = squares.map(function () { return []; });
  clueSquares.forEach(function (list, clueIndex) {
    list.forEach(function (i) { cluesOfSquare[i].push(clueIndex); });
  });

  const ways = new Array(n + 1).fill(0);
  const mineWays = [];
  for (let k = 0; k <= n; k++) mineWays.push(new Array(n).fill(0));

  const isMine = new Array(n).fill(false);

  // Decide square number i, then go on to the next one
  function search(i, minesPlaced) {
    budget.steps++;
    if (budget.steps > COUNTING_LIMIT) return;

    if (i === n) {
      // Every square is decided and no clue was broken: this is one arrangement
      ways[minesPlaced]++;
      for (let j = 0; j < n; j++) {
        if (isMine[j]) mineWays[minesPlaced][j]++;
      }
      budget.steps += n;
      return;
    }

    // Try "safe" (false), then "mine" (true)
    for (let choice = 0; choice <= 1; choice++) {
      isMine[i] = choice === 1;

      // Update the clues that touch this square, and check none of them is broken
      let broken = false;
      cluesOfSquare[i].forEach(function (c) {
        undecided[c]--;
        if (isMine[i]) minesSoFar[c]++;
      });
      cluesOfSquare[i].forEach(function (c) {
        if (minesSoFar[c] > clues[c].remaining) broken = true;                          // too many mines
        if (minesSoFar[c] + undecided[c] < clues[c].remaining) broken = true;           // not enough room left for the mines
      });

      if (!broken) search(i + 1, minesPlaced + choice);

      // Undo, to try the other choice
      cluesOfSquare[i].forEach(function (c) {
        undecided[c]++;
        if (isMine[i]) minesSoFar[c]--;
      });
      isMine[i] = false;

      if (budget.steps > COUNTING_LIMIT) return;
    }
  }

  search(0, 0);
  if (budget.steps > COUNTING_LIMIT) return null;
  return { ways: ways, mineWays: mineWays };
}

// The chance that each covered square is a mine, by counting arrangements.
// Returns a Map from square to chance, or null if counting took too long (or the numbers
// on the screen cannot all be true, which should never happen).
function countedChances(grid, numbers, known) {
  // The clues: every number with unknown squares left, and the mines still hiding next to it
  const clues = [];
  numbers.forEach(function (numberRow) {
    numberRow.forEach(function (info) {
      if (info === null || info.unknown.length === 0) return;
      if (info.remaining < 0 || info.remaining > info.unknown.length) return;   // cannot happen with proven mines
      clues.push({ squares: info.unknown, remaining: info.remaining });
    });
  });

  // Step 1: the edge squares, and which clues touch each one
  const cluesOf = new Map();                              // edge square -> list of clue numbers
  clues.forEach(function (clue, clueIndex) {
    clue.squares.forEach(function (square) {
      if (!cluesOf.has(square)) cluesOf.set(square, []);
      cluesOf.get(square).push(clueIndex);
    });
  });

  // Step 2: split the edge into groups. Start from a square, then keep adding squares that
  // share a clue with something already in the group.
  const groups = [];
  const placed = new Set();
  cluesOf.forEach(function (list, start) {
    if (placed.has(start)) return;

    const groupSquares = [start];
    const groupClues = new Set();
    placed.add(start);

    for (let next = 0; next < groupSquares.length; next++) {
      cluesOf.get(groupSquares[next]).forEach(function (clueIndex) {
        if (groupClues.has(clueIndex)) return;
        groupClues.add(clueIndex);
        clues[clueIndex].squares.forEach(function (square) {
          if (!placed.has(square)) {
            placed.add(square);
            groupSquares.push(square);                    // squares are added in "neighbor order", which keeps the search small
          }
        });
      });
    }

    groups.push({
      squares: groupSquares,
      clues: Array.from(groupClues).map(function (clueIndex) { return clues[clueIndex]; })
    });
  });

  // Step 3: count each group
  const budget = { steps: 0 };
  const counts = [];
  for (let g = 0; g < groups.length; g++) {
    const result = countGroup(groups[g].squares, groups[g].clues, budget);
    if (result === null) return null;                     // too tangled
    counts.push(result);
  }

  // Step 4: the far away squares share whatever mines the edge leaves over
  const minesLeft = totalMines - known.size;              // mines not yet found
  let farAway = 0;
  grid.forEach(function (gridRow) {
    gridRow.forEach(function (square) {
      if (square.covered && !known.has(square) && !cluesOf.has(square)) farAway++;
    });
  });

  // allEdge[k] = arrangements of the whole edge with exactly k mines on it
  let allEdge = [1];
  counts.forEach(function (c) { allEdge = combineCounts(allEdge, c.ways); });

  // weight[k] = how likely "k mines on the edge" is compared with the others.
  // The edge uses k mines, so the far away squares must hold minesLeft - k of them.
  // The weight is the number of ways to do that, scaled down so it fits in a normal number.
  const logWeight = allEdge.map(function (ways, k) {
    return ways > 0 ? logChoose(farAway, minesLeft - k) : -Infinity;
  });
  const biggest = Math.max.apply(null, logWeight);
  if (biggest === -Infinity) return null;                 // no arrangement fits: should never happen
  function weight(k) {
    if (k < 0 || k >= logWeight.length) return 0;
    return Math.exp(logChoose(farAway, minesLeft - k) - biggest);
  }

  const chances = new Map();

  // Edge squares: for each group, add up the weights of the arrangements that have a mine there
  for (let g = 0; g < groups.length; g++) {
    // All the OTHER groups together
    let others = [1];
    counts.forEach(function (c, other) {
      if (other !== g) others = combineCounts(others, c.ways);
    });

    // For a group with k mines, the other groups hold j mines, so the edge holds k + j in all
    const groupWeight = counts[g].ways.map(function (ways, k) {
      let total = 0;
      others.forEach(function (othersWays, j) { total += othersWays * weight(k + j); });
      return total;
    });

    let everything = 0;
    counts[g].ways.forEach(function (ways, k) { everything += ways * groupWeight[k]; });
    if (everything === 0) return null;

    groups[g].squares.forEach(function (square, i) {
      let withMine = 0;
      counts[g].mineWays.forEach(function (list, k) { withMine += list[i] * groupWeight[k]; });
      chances.set(square, withMine / everything);
    });
  }

  // Far away squares: they all have the same chance. If the edge holds k mines, each far away
  // square is a mine with chance (minesLeft - k) / farAway.
  if (farAway > 0) {
    let everything = 0;
    let withMine = 0;
    allEdge.forEach(function (ways, k) {
      const w = ways * weight(k);
      everything += w;
      withMine += w * (minesLeft - k) / farAway;
    });
    if (everything === 0) return null;
    const farChance = withMine / everything;

    grid.forEach(function (gridRow) {
      gridRow.forEach(function (square) {
        if (square.covered && !known.has(square) && !cluesOf.has(square)) chances.set(square, farChance);
      });
    });
  }

  return chances;
}

// The quick estimate, used only when counting takes too long:
//   - an edge square gets the HIGHEST of (mines left / unknown squares) among its numbers
//   - a far away square gets the overall crowding: mines left / covered squares left
function estimateChances(grid, numbers, known) {
  const chances = new Map();

  numbers.forEach(function (numberRow) {
    numberRow.forEach(function (info) {
      if (info === null || info.unknown.length === 0) return;
      const chance = info.remaining / info.unknown.length;
      info.unknown.forEach(function (square) {
        if (!chances.has(square) || chance > chances.get(square)) chances.set(square, chance);
      });
    });
  });

  let covered = 0;
  grid.forEach(function (gridRow) {
    gridRow.forEach(function (square) {
      if (square.covered && !known.has(square)) covered++;
    });
  });
  const crowding = covered === 0 ? 1 : Math.max(0, totalMines - known.size) / covered;

  grid.forEach(function (gridRow) {
    gridRow.forEach(function (square) {
      if (square.covered && !known.has(square) && !chances.has(square)) chances.set(square, crowding);
    });
  });

  return chances;
}

// Returns { square, chance } for the best square to click, or null if there is nothing to click.
// A chance of 0 means the square is certainly safe.
function findBestGuess() {
  const grid = readBoard();
  const proven = findProvenMines(grid);
  const numbers = describeAllNumbers(grid, proven.known);

  let chances = countedChances(grid, numbers, proven.known);
  if (chances === null) {
    chances = estimateChances(grid, numbers, proven.known);
  }

  // Pick the lowest chance. (A square with a player's flag can be picked too. The AI takes the flag off first.)
  let best = null;
  grid.forEach(function (gridRow) {
    gridRow.forEach(function (square) {
      if (!chances.has(square)) return;
      const chance = chances.get(square);

      // "<" keeps the first square found when two are tied
      if (best === null || chance < best.chance - 1e-12) {
        best = { square: square, chance: chance };
      }
    });
  });

  return best;
}


// =======================================================================================
// PART 8: CONNECTING THE HINT BUTTON
// =======================================================================================

document.getElementById("hint-button").addEventListener("click", showHint);
document.getElementById("hint-close").addEventListener("click", clearHint);

// Any click on the board removes the hint, because the player has moved on
board.addEventListener("click", clearHint);

// So does starting a new game. The board gets all new buttons, and that is what we watch for.
new MutationObserver(clearHint).observe(board, { childList: true });
new MutationObserver(resetHintCardPosition).observe(board, { childList: true });
