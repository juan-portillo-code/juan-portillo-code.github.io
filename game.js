// The three difficulty levels: rows, columns, and number of mines
const LEVELS = {
  beginner:     { name: "Beginner",     rows: 8,  cols: 8,  mines: 10 },
  intermediate: { name: "Intermediate", rows: 16, cols: 16, mines: 40 },
  expert:       { name: "Expert",       rows: 16, cols: 30, mines: 99 }
};

// The Custom board. These are the values the Custom panel starts with, and they are
// replaced by whatever the player enters. Custom is kept out of LEVELS on purpose,
// so it does not appear on the leaderboard.
let customSettings = { rows: 10, cols: 10, mines: 15 };

// The limits for a Custom board
const CUSTOM_MIN_ROWS = 5;
const CUSTOM_MAX_ROWS = 25;
const CUSTOM_MIN_COLS = 5;
const CUSTOM_MAX_COLS = 50;
const CUSTOM_MIN_MINES = 1;
const CUSTOM_MAX_MINE_FRACTION = 0.25;   // at most 25% of all squares can be mines

// The level being played. startLevel() fills in rows, cols and totalMines
// from LEVELS (or from customSettings when the level is "custom").
let currentLevel = "beginner";
let rows = 0;
let cols = 0;
let totalMines = 0;

const board = document.getElementById("board");
const statusText = document.getElementById("status");      // the first line of the message
const statusText2 = document.getElementById("status2");    // the second line

// Show a message. A long message is split over two lines: setStatus("You lost!", "The AI had to guess (3).").
// Each line should be at most 24 characters, which is what fits above the smallest board.
// setStatus("") clears both lines.
function setStatus(firstLine, secondLine) {
  statusText.textContent = firstLine;
  statusText2.textContent = secondLine || "";
}
const mineCounter = document.getElementById("mine-counter");
const timerDisplay = document.getElementById("timer");
const menuButton = document.getElementById("menu-button");
const menu = document.getElementById("menu");
const helpDialog = document.getElementById("help-dialog");
const leaderboardDialog = document.getElementById("leaderboard-dialog");
const hintButton = document.getElementById("hint-button");

// The Hint button is only available on these levels
const HINT_LEVELS = ["beginner", "intermediate", "expert", "custom"];

// The board state: a 2D array where boardState[row][col] is
// true if that square holds a mine and false if it does not.
let boardState = [];

// The number of mines touching each square (up to 8 neighbors).
// adjacentCounts[row][col] is filled in once the mines are placed.
let adjacentCounts = [];

// Mines are only placed after the first click, so we track whether that has happened.
let minesPlaced = false;

// True once the game has been won or lost. After that, clicks do nothing.
let gameOver = false;

// How many safe (non-mine) squares have been revealed so far.
// When this reaches the total number of safe squares, the game is won.
let safeCellsRevealed = 0;

// True once a hint or the AI has helped in this game (see solver.js).
// A game that had help is not saved to the leaderboard.
let assistedGame = false;

// How the last game ended: "won", "lost", or "" while it is still going.
// The AI (autoplay.js) reads this to count wins and losses.
let gameResult = "";

// How many flags are currently on the board
let flagsPlaced = 0;

// The timer: how many seconds have passed, and the id of the running timer
// (the id is needed to stop it later)
let seconds = 0;
let timerId = null;

// Switch to a difficulty level and start a new game on it
function startLevel(levelName) {
  // A new level stops the AI if it is playing. (autoplay.js loads after this file, so on
  // the very first call below the function does not exist yet. That is why we check first.)
  if (typeof cancelSolver === "function") cancelSolver();

  currentLevel = levelName;
  const settings = levelName === "custom" ? customSettings : LEVELS[levelName];
  rows = settings.rows;
  cols = settings.cols;
  totalMines = settings.mines;

  // Show the Hint button on the levels listed in HINT_LEVELS
  hintButton.hidden = !HINT_LEVELS.includes(levelName);

  // Put the check mark next to the current level in the menu
  const items = menu.querySelectorAll("[data-level]");
  items.forEach(function (item) {
    item.classList.toggle("selected", item.dataset.level === currentLevel);
  });

  createGrid();
}

// Build the grid of buttons and an empty board state of the same size
function createGrid() {
  board.innerHTML = "";                       // clear any old buttons
  board.style.setProperty("--cols", cols);    // tell the CSS how many columns
  boardState = [];
  adjacentCounts = [];
  minesPlaced = false;
  gameOver = false;
  safeCellsRevealed = 0;
  assistedGame = false;
  gameResult = "";
  flagsPlaced = 0;
  setStatus("");
  updateMineCounter();
  stopTimer();                                // stop any timer left over from the last game
  seconds = 0;
  updateTimer();

  for (let row = 0; row < rows; row++) {
    const stateRow = [];
    for (let col = 0; col < cols; col++) {
      stateRow.push(false);                   // no mine yet

      const cell = document.createElement("button");
      cell.className = "cell";
      cell.dataset.row = row;                 // remember where this cell is
      cell.dataset.col = col;
      board.appendChild(cell);
    }
    boardState.push(stateRow);
  }
}

// Randomly place mines in the board state.
// The square that was clicked first (safeRow, safeCol) never gets a mine.
function placeMines(safeRow, safeCol) {
  // Make sure we never ask for more mines than there is room for
  const maxMines = rows * cols - 1;
  const mineCount = Math.min(totalMines, maxMines);

  let placed = 0;
  while (placed < mineCount) {
    const row = Math.floor(Math.random() * rows);
    const col = Math.floor(Math.random() * cols);

    if (row === safeRow && col === safeCol) continue;  // keep the first click safe
    if (boardState[row][col]) continue;                // already a mine, pick again

    boardState[row][col] = true;
    placed++;
  }
}

// Count how many of a square's 8 neighbors contain a mine
function countAdjacentMines(row, col) {
  let count = 0;

  // Look one row up/down and one column left/right of the square
  for (let rowOffset = -1; rowOffset <= 1; rowOffset++) {
    for (let colOffset = -1; colOffset <= 1; colOffset++) {
      if (rowOffset === 0 && colOffset === 0) continue;   // skip the square itself

      const neighborRow = row + rowOffset;
      const neighborCol = col + colOffset;

      // Skip neighbors that would be off the edge of the board
      if (neighborRow < 0 || neighborRow >= rows) continue;
      if (neighborCol < 0 || neighborCol >= cols) continue;

      if (boardState[neighborRow][neighborCol]) count++;
    }
  }

  return count;
}

// Fill in adjacentCounts for every square on the board
function calculateAdjacentCounts() {
  adjacentCounts = [];

  for (let row = 0; row < rows; row++) {
    const countRow = [];
    for (let col = 0; col < cols; col++) {
      countRow.push(countAdjacentMines(row, col));
    }
    adjacentCounts.push(countRow);
  }
}

// Show what is under a square, then disable its button
function revealCell(cell, row, col) {
  if (boardState[row][col]) {
    cell.textContent = "💣";                    // a mine
  } else if (adjacentCounts[row][col] > 0) {
    const count = adjacentCounts[row][col];
    cell.textContent = count;                  // the number of adjacent mines
    cell.classList.add("n" + count);           // used for the number's color
  }
  // If there is no mine and the count is 0, the square stays blank

  // Count the safe squares we reveal, so we can tell when the player has won
  if (!boardState[row][col]) {
    safeCellsRevealed++;
  }

  cell.disabled = true;                        // a revealed square can't be clicked again
}

// Show the number of seconds on the timer
function updateTimer() {
  timerDisplay.textContent = seconds;
}

// Start counting seconds. Once a second, add 1 and update the display.
// The count stops at 999 so it always fits in three digits.
function startTimer() {
  timerId = setInterval(function () {
    if (seconds < 999) {
      seconds++;
      updateTimer();
    }
  }, 1000);
}

// Stop counting seconds
function stopTimer() {
  clearInterval(timerId);
  timerId = null;
}

// Show the total number of mines minus the number of flags placed
function updateMineCounter() {
  mineCounter.textContent = totalMines - flagsPlaced;
}

// The leaderboard is saved in the browser's local storage under this name.
// It holds the best times for each difficulty, and only the 5 fastest are kept.
const SCORES_KEY = "minesweeper-best-times";
const MAX_SCORES = 5;

// Read the saved best times. Returns an object like { beginner: [ {seconds, date}, ... ], ... }
function loadScores() {
  try {
    const saved = JSON.parse(localStorage.getItem(SCORES_KEY));
    if (saved && typeof saved === "object") return saved;
  } catch (error) {
    // Storage is blocked or the saved data is damaged, so start with no scores
  }
  return {};
}

// Save the best times
function saveScores(scores) {
  try {
    localStorage.setItem(SCORES_KEY, JSON.stringify(scores));
  } catch (error) {
    // Storage is blocked or full, so the time just isn't saved
  }
}

// Add a winning time to a difficulty's list, keeping only the fastest ones
function addScore(levelName, time) {
  const scores = loadScores();
  const list = Array.isArray(scores[levelName]) ? scores[levelName] : [];

  list.push({ seconds: time, date: new Date().toLocaleDateString() });
  list.sort(function (a, b) { return a.seconds - b.seconds; });   // fastest first

  scores[levelName] = list.slice(0, MAX_SCORES);
  saveScores(scores);
}

// Fill the leaderboard panel with the saved best times for each difficulty
function renderLeaderboard() {
  const body = document.getElementById("leaderboard-body");
  body.innerHTML = "";
  const scores = loadScores();

  for (const levelName in LEVELS) {
    const heading = document.createElement("h3");
    heading.textContent = LEVELS[levelName].name;
    body.appendChild(heading);

    const list = Array.isArray(scores[levelName]) ? scores[levelName] : [];

    if (list.length === 0) {
      const empty = document.createElement("p");
      empty.textContent = "No times yet.";
      body.appendChild(empty);
      continue;
    }

    const numberedList = document.createElement("ol");
    numberedList.className = "scores";
    list.forEach(function (score) {
      const item = document.createElement("li");
      item.textContent = score.seconds + " sec (" + score.date + ")";
      numberedList.appendChild(item);
    });
    body.appendChild(numberedList);
  }
}

// When the game is lost, show every mine on the board.
// Flagged squares are left alone: those flags were placed by the player.
function revealAllMines() {
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const cell = board.children[row * cols + col];

      if (!boardState[row][col]) continue;               // not a mine
      if (cell.disabled) continue;                       // already revealed
      if (cell.classList.contains("flagged")) continue;  // keep the player's flag

      revealCell(cell, row, col);
    }
  }
}

// When the game is lost, replace every flag that was NOT on a mine with a red X
function markWrongFlags() {
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const cell = board.children[row * cols + col];

      if (!cell.classList.contains("flagged")) continue;  // not flagged
      if (boardState[row][col]) continue;                 // flagged correctly, keep the flag

      cell.classList.remove("flagged");
      cell.classList.add("wrong-flag");                   // used for the red color
      cell.textContent = "X";
      cell.disabled = true;
    }
  }
}

// When the game is won, put a flag on every mine that does not have one yet
function flagAllMines() {
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const cell = board.children[row * cols + col];

      if (!boardState[row][col]) continue;                // not a mine
      if (cell.classList.contains("flagged")) continue;   // already has a flag

      cell.classList.add("flagged");
      cell.textContent = "🚩";
      flagsPlaced++;
    }
  }

  updateMineCounter();                                    // the counter now shows 0
}

// Flood fill: reveal all the squares around a square that has 0 adjacent mines.
// If one of those neighbors also has 0 adjacent mines, repeat from that square.
function floodFill(row, col) {
  for (let rowOffset = -1; rowOffset <= 1; rowOffset++) {
    for (let colOffset = -1; colOffset <= 1; colOffset++) {
      if (rowOffset === 0 && colOffset === 0) continue;   // skip the square itself

      const neighborRow = row + rowOffset;
      const neighborCol = col + colOffset;

      // Skip neighbors that would be off the edge of the board
      if (neighborRow < 0 || neighborRow >= rows) continue;
      if (neighborCol < 0 || neighborCol >= cols) continue;

      // Find this neighbor's button (the buttons are stored row by row)
      const neighborCell = board.children[neighborRow * cols + neighborCol];

      // Skip squares that are already revealed, otherwise we would loop forever
      if (neighborCell.disabled) continue;

      // Skip flagged squares: the player has marked them, so leave them alone
      if (neighborCell.classList.contains("flagged")) continue;

      // A square next to a 0 can never be a mine, so it is safe to reveal
      revealCell(neighborCell, neighborRow, neighborCol);

      // If this neighbor is also a 0, keep spreading outward from it
      if (adjacentCounts[neighborRow][neighborCol] === 0) {
        floodFill(neighborRow, neighborCol);
      }
    }
  }
}

// Listen for clicks anywhere on the board
board.addEventListener("click", function (event) {
  const cell = event.target;
  if (gameOver) return;                                // the game has ended, so clicks do nothing

  if (cell.classList.contains("flagged")) return;      // a flagged square can't be revealed

  if (!cell.classList.contains("cell")) return;        // ignore clicks between squares

  setStatus("");                                       // clear any message left by the solver

  const row = Number(cell.dataset.row);
  const col = Number(cell.dataset.col);

  // On the very first click, place the mines
  if (!minesPlaced) {
    placeMines(row, col);
    minesPlaced = true;
    startTimer();                                      // the timer starts on the first left click
    calculateAdjacentCounts();

    // For testing: see the mines and the counts in the console
    console.table(boardState);
    console.table(adjacentCounts);
  }

  revealCell(cell, row, col);

  // If the square has no mine and no adjacent mines, reveal its neighbors too
  if (!boardState[row][col] && adjacentCounts[row][col] === 0) {
    floodFill(row, col);
  }

  // Check for a loss or a win
  if (boardState[row][col]) {
    gameOver = true;                                   // a mine was clicked
    gameResult = "lost";
    setStatus("You lost!");
    cell.classList.add("exploded");                    // the mine that was clicked turns red
    markWrongFlags();                                  // mark flags that were not on mines
    revealAllMines();                                  // show all the other mines
  } else if (safeCellsRevealed === rows * cols - totalMines) {
    gameOver = true;                                   // every safe square is revealed
    gameResult = "won";
    setStatus(assistedGame ? "You won with help!" : "You won!");
    // Custom boards, and games that a hint or the AI helped with, are not saved to the leaderboard
    if (LEVELS[currentLevel] && !assistedGame) {
      addScore(currentLevel, seconds);                 // save the winning time to the leaderboard
    }
    flagAllMines();                                    // flag the mines that are not flagged yet
  }

  // Stop the timer once the game has ended
  if (gameOver) {
    stopTimer();
  }
});

// Put a flag on a covered square and update the mine counter.
// The right-click below and the solver (solver.js) both use this.
function placeFlag(cell) {
  cell.classList.add("flagged");
  cell.textContent = "🚩";
  flagsPlaced++;
  updateMineCounter();
}

// Take the flag off a square and update the mine counter.
// The right-click below and the solver (solver.js) both use this.
function removeFlag(cell) {
  cell.classList.remove("flagged");
  cell.textContent = "";
  flagsPlaced--;
  updateMineCounter();
}

// Right-click a square to place a flag. Right-click a flagged square to remove it.
board.addEventListener("contextmenu", function (event) {
  event.preventDefault();                              // stop the browser's right-click menu

  const cell = event.target;
  if (gameOver) return;                                // no flags after the game has ended
  if (!cell.classList.contains("cell")) return;        // ignore clicks between squares
  if (cell.disabled) return;                           // revealed squares can't be flagged

  if (cell.classList.contains("flagged")) {
    removeFlag(cell);                                  // take the flag away
  } else {
    placeFlag(cell);                                   // place a flag
  }
});

// Hide the dropdown menu
function closeMenu() {
  menu.hidden = true;
  menuButton.setAttribute("aria-expanded", "false");
}

// The menu button opens and closes the dropdown
menuButton.addEventListener("click", function (event) {
  event.stopPropagation();                             // so the page click below doesn't close it right away
  menu.hidden = !menu.hidden;
  menuButton.setAttribute("aria-expanded", String(!menu.hidden));
});

// Choosing a menu item: a difficulty level starts a new game,
// Custom opens its panel, and Leaderboard opens its panel
menu.addEventListener("click", function (event) {
  const item = event.target.closest(".menu-item");
  if (!item) return;

  if (item.dataset.level === "custom") {
    openCustomDialog();
  } else if (item.dataset.level) {
    startLevel(item.dataset.level);
  } else if (item.id === "leaderboard-item") {
    renderLeaderboard();                               // show the latest saved times
    leaderboardDialog.showModal();
  }
});

// Clicking anywhere else on the page, or pressing Escape, closes the menu.
// The AI clicks squares with code, not with the mouse. Those clicks are "not trusted" by the
// browser (event.isTrusted is false), and we ignore them so the AI cannot slam the menu shut.
document.addEventListener("click", function (event) {
  if (event.isTrusted) closeMenu();
});
document.addEventListener("keydown", function (event) {
  if (event.key === "Escape") closeMenu();
});

// ----- The Custom board panel -----

const customDialog = document.getElementById("custom-dialog");
const customForm = document.getElementById("custom-form");
const customRows = document.getElementById("custom-rows");
const customCols = document.getElementById("custom-cols");
const customMines = document.getElementById("custom-mines");
const customMinesHint = document.getElementById("custom-mines-hint");
const customError = document.getElementById("custom-error");

// True if text from a number box is a whole number between min and max
function isWholeNumberInRange(text, min, max) {
  if (text.trim() === "") return false;
  const number = Number(text);
  return Number.isInteger(number) && number >= min && number <= max;
}

// The most mines allowed on a board of this size: 25% of all squares, rounded down
function maxMinesFor(rowCount, colCount) {
  return Math.floor(rowCount * colCount * CUSTOM_MAX_MINE_FRACTION);
}

// Show the allowed number of mines next to the Mines box.
// It changes as the rows and columns change, because the limit depends on the board size.
function updateMinesHint() {
  const rowsOk = isWholeNumberInRange(customRows.value, CUSTOM_MIN_ROWS, CUSTOM_MAX_ROWS);
  const colsOk = isWholeNumberInRange(customCols.value, CUSTOM_MIN_COLS, CUSTOM_MAX_COLS);

  if (rowsOk && colsOk) {
    const max = maxMinesFor(Number(customRows.value), Number(customCols.value));
    customMinesHint.textContent = CUSTOM_MIN_MINES + " to " + max;
    customMines.max = max;
  } else {
    customMinesHint.textContent = CUSTOM_MIN_MINES + " to 25% of squares";
    customMines.removeAttribute("max");
  }
}

// Open the panel, filled in with the last custom values
function openCustomDialog() {
  customRows.value = customSettings.rows;
  customCols.value = customSettings.cols;
  customMines.value = customSettings.mines;
  customError.textContent = "";
  updateMinesHint();
  customDialog.showModal();
}

// Check the three numbers. Returns an error message, or an empty string if all are fine.
function checkCustomValues() {
  if (!isWholeNumberInRange(customRows.value, CUSTOM_MIN_ROWS, CUSTOM_MAX_ROWS)) {
    return "Rows must be a whole number from " + CUSTOM_MIN_ROWS + " to " + CUSTOM_MAX_ROWS + ".";
  }
  if (!isWholeNumberInRange(customCols.value, CUSTOM_MIN_COLS, CUSTOM_MAX_COLS)) {
    return "Columns must be a whole number from " + CUSTOM_MIN_COLS + " to " + CUSTOM_MAX_COLS + ".";
  }

  const max = maxMinesFor(Number(customRows.value), Number(customCols.value));
  if (!isWholeNumberInRange(customMines.value, CUSTOM_MIN_MINES, max)) {
    return "Mines must be a whole number from " + CUSTOM_MIN_MINES + " to " + max +
           " (25% of the " + (customRows.value * customCols.value) + " squares).";
  }

  return "";
}

// Keep the Mines limit up to date while the player types
customRows.addEventListener("input", updateMinesHint);
customCols.addEventListener("input", updateMinesHint);

// Enter: check the numbers. If they are fine, start the custom game and close the panel.
// If not, show a message and leave the panel open.
customForm.addEventListener("submit", function (event) {
  event.preventDefault();                              // stop the browser from reloading the page

  const error = checkCustomValues();
  if (error) {
    customError.textContent = error;
    return;
  }

  customSettings = {
    rows: Number(customRows.value),
    cols: Number(customCols.value),
    mines: Number(customMines.value)
  };
  startLevel("custom");
  customDialog.close();
});

// Close: leave the panel without changing the current game
document.getElementById("custom-close").addEventListener("click", function () {
  customDialog.close();
});

// The X in the title bar of a panel closes that panel
document.querySelectorAll("dialog .title-close").forEach(function (button) {
  button.addEventListener("click", function () {
    button.closest("dialog").close();
  });
});

// Show one tab of the help panel and hide the other
function showHelpTab(panelId) {
  helpDialog.querySelectorAll(".tab").forEach(function (tab) {
    const chosen = tab.dataset.panel === panelId;
    tab.setAttribute("aria-pressed", String(chosen));
    const panel = document.getElementById(tab.dataset.panel);
    panel.hidden = !chosen;
    panel.scrollTop = 0;                                 // start reading from the top
  });
}

helpDialog.querySelectorAll(".tab").forEach(function (tab) {
  tab.addEventListener("click", function () {
    showHelpTab(tab.dataset.panel);
  });
});

// The ? button opens the help panel, always on the How to Play tab
document.getElementById("help-button").addEventListener("click", function () {
  showHelpTab("help-play");
  helpDialog.showModal();
});

// The New Game button rebuilds the grid, which also resets the game state
document.getElementById("new-game").addEventListener("click", function () {
  cancelSolver();                                      // stop the AI if it is playing
  createGrid();
});

startLevel("beginner");
