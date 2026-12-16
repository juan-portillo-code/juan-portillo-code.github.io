// autoplay.js: the AI button. It plays the game by itself, one square per step.
//
// solver.js works out WHAT to play (certain moves and guesses). This file decides WHEN:
// it plays one square, waits a moment so you can watch, then plays the next.
//
// HOW THE WAITING WORKS
// A normal loop cannot pause: the page would freeze until it finished. So the loop is an
// "async function", and inside it "await" means "wait here for this to finish, and let the
// page keep running meanwhile". That lets us write an ordinary-looking loop with a pause in it.
//
// STOPPING
// Every run gets its own number (solverRunId). To cancel, we add 1 to that number. After
// each wait, the loop checks "is my number still the current one?". If not, it was cancelled,
// so it quietly stops. This is how New Game, changing the difficulty and the Stop button
// all cancel the AI.

const aiButton = document.getElementById("ai-button");
const gameBox = document.querySelector(".game");

// The AI Settings. delay is the pause (in milliseconds) after each square.
// games is how many games in a row to play.
const AI_MAX_DELAY = 500;
const AI_MAX_GAMES = 1000;
// player is "cnn" (the model), "hybrid" (rules, and the model when stuck) or "rules" (solver.js)
let aiSettings = { delay: 150, games: 1, player: "cnn" };

// True while the AI is playing, and the number of the current run
let solverRunning = false;
let solverRunId = 0;

// The message shown while the AI plays one game of a run of several games. It has two lines, like
// ["AI: game 2 of 10", "(W: 1, L: 0)"]. It is null when only one game is played. The game clears
// the message on every click, so showRunStatus() puts it back after each square the AI plays.
let aiRunStatus = null;

function showRunStatus() {
  if (aiRunStatus !== null && !gameOver) setStatus(aiRunStatus[0], aiRunStatus[1]);   // the win or loss message is left alone
}

// How many games the current run has finished, and how many it will play.
// Only used for the "stopped" message.
let aiGamesDone = 0;
let aiGamesTotal = 1;


// =======================================================================================
// PART 1: WAITING
// =======================================================================================

// Wait for this many milliseconds. "await pause(150)" waits 150 ms before the next line runs.
function pause(milliseconds) {
  return new Promise(function (resolve) {
    setTimeout(resolve, milliseconds);
  });
}

// How many squares have been played since the page last got a turn to draw itself
let stepsSinceBreak = 0;

// Wait between squares. Returns true if the AI should carry on, or false if it was cancelled.
async function waitBetweenSteps(milliseconds, runId) {
  if (milliseconds > 0) {
    await pause(milliseconds);
  } else {
    // "No delay" does not mean never letting the page breathe. Every 20 squares we give the
    // page a turn, so it can redraw the board and notice a click on the Stop button.
    stepsSinceBreak++;
    if (stepsSinceBreak >= 20) {
      stepsSinceBreak = 0;
      await pause(0);
    }
  }

  return runId === solverRunId;                           // false if the AI was cancelled meanwhile
}


// =======================================================================================
// PART 2: THE BUTTON LOOKS AND THE RUNNING STATE
// =======================================================================================

// Switch between "playing" and "not playing". This changes the AI button (play icon or
// stop icon), disables the Hint button, and stops clicks on the board.
function setSolverRunning(running) {
  solverRunning = running;
  aiButton.classList.toggle("running", running);
  aiButton.title = running ? "Stop the AI" : "AI: play the game automatically";
  hintButton.disabled = running;
  gameBox.classList.toggle("solver-running", running);
}

// Cancel the AI if it is playing. game.js calls this on New Game and when the level changes.
function cancelSolver() {
  if (!solverRunning) return;
  solverRunId++;                                          // the running loop notices this and stops
  setSolverRunning(false);
}


// =======================================================================================
// PART 3: PLAYING
// =======================================================================================

// Play one move: flag a mine, or reveal a square (taking off the player's flag first if there is one).
function playMove(move) {
  const cell = move.square.cell;

  if (move.kind === "mine") {
    placeFlag(cell);                                      // placeFlag is in game.js
  } else {
    if (cell.classList.contains("flagged")) {
      removeFlag(cell);                                   // a flag on a safe square (or a guess) has to go
    }
    cell.click();                                         // same as a player's click
  }
}

// Play one whole game, one square at a time.
// Returns "won", "lost", "stuck" (nothing left to click), or "cancelled".
async function playGame(runId, gameNumber, tally) {
  assistedGame = true;                                    // so this game is not saved to the leaderboard
  let guesses = 0;
  let queue = [];                                         // certain moves we have found but not played yet
  let steps = 0;

  aiRunStatus = aiGamesTotal > 1
    ? ["AI: game " + gameNumber + " of " + aiGamesTotal, "(W: " + tally.won + ", L: " + tally.lost + ")"]
    : null;

  // On a fresh board there are no numbers yet, so the first click is the middle square.
  // The game makes the first click safe.
  if (!minesPlaced) {
    getCell(Math.floor(rows / 2), Math.floor(cols / 2)).click();
    showRunStatus();
    if (!gameOver && !(await waitBetweenSteps(aiSettings.delay, runId))) return "cancelled";
  } else {
    showRunStatus();                                      // a game that was already started by hand
  }

  while (!gameOver) {
    steps++;
    if (steps > rows * cols * 4) return "stuck";          // safety net: a bug can never freeze the page

    // Certain moves stay certain after other certain moves are played, so we find them once
    // and play them one per step. When the list runs out, we look again.
    if (queue.length === 0 && aiSettings.player !== "cnn") {
      queue = findMoves();
    }

    let move = null;
    while (queue.length > 0 && move === null) {
      const next = queue.shift();
      if (!next.square.cell.disabled) move = next;        // skip squares that flood fill has already opened
    }

    if (move === null && aiSettings.player !== "rules") {
      // The model picks. With the rules helping, it never picks a proven mine.
      const skip = aiSettings.player === "hybrid" ? findProvenMines(readBoard()).known : null;
      const square = cnnBestSquare(skip);                 // cnnBestSquare is in cnn.js
      if (square === null) return "stuck";
      move = { kind: "safe", square: square };
    }

    if (move === null) {
      // Nothing is certain, so take the least risky guess
      const guess = findBestGuess();                      // findBestGuess is in solver.js
      if (guess === null) return "stuck";
      if (guess.chance > 1e-9) guesses++;                 // a chance of 0 is not a real guess: the square is certainly safe
      move = { kind: "safe", square: guess.square };
    }

    playMove(move);
    showRunStatus();                                      // the click above cleared the message, so show it again

    if (gameOver) break;                                  // no need to wait after the last square
    if (!(await waitBetweenSteps(aiSettings.delay, runId))) return "cancelled";
  }

  // On a single game, say when a loss came from a guess
  if (gameResult === "lost" && guesses > 0 && aiGamesTotal === 1) {
    setStatus("You lost!", "AI had to guess (" + guesses + ").");
  }

  return gameResult;
}

// Play the number of games set in AI Settings, then show the results if there was more than one.
async function runSolver() {
  if (aiSettings.player !== "rules" && typeof CNN_LAYERS === "undefined") {
    setStatus("AI: cnn_weights.js", "is missing.");
    return;
  }

  const runId = ++solverRunId;
  const totalGames = aiSettings.games;
  const tally = { won: 0, lost: 0 };

  aiGamesDone = 0;
  aiGamesTotal = totalGames;
  clearHint();                                            // clearHint is in solver.js
  setSolverRunning(true);

  try {
    for (let game = 1; game <= totalGames; game++) {
      // The first game uses the board on the screen, unless that game is already over.
      // Every later game starts a new game on the same level.
      if (game > 1 || gameOver) createGrid();             // createGrid is in game.js

      const result = await playGame(runId, game, tally);
      if (result === "cancelled") return;                 // something else already tidied up

      if (result === "won") tally.won++;
      else if (result === "lost") tally.lost++;
      else {
        setStatus("AI: nothing left", "to click.");
        break;                                            // "stuck": stop the whole run
      }
      aiGamesDone = game;

      // Pause on the finished board so you can see how it ended (4 times the step delay)
      if (game < totalGames && !(await waitBetweenSteps(aiSettings.delay * 4, runId))) return;
    }

    if (totalGames > 1 && aiGamesDone === totalGames) {
      showResults(tally);
    }
  } finally {
    // Whether we finished, got stuck or crashed, go back to "not playing".
    // (If we were cancelled, someone else already did this, and a newer run may be going.)
    if (runId === solverRunId) {
      setSolverRunning(false);
      aiRunStatus = null;
    }
  }
}

// The AI button: start playing, or stop if it is already playing
aiButton.addEventListener("click", function () {
  if (solverRunning) {
    cancelSolver();
    if (!gameOver) {
      if (aiGamesTotal > 1) {
        setStatus("AI stopped after", aiGamesDone + " of " + aiGamesTotal + " games.");
      } else {
        setStatus("AI stopped.");
      }
    }
  } else {
    runSolver();
  }
});


// =======================================================================================
// PART 4: THE RESULTS PANEL
// =======================================================================================

const resultsDialog = document.getElementById("results-dialog");
const resultsList = document.getElementById("results-list");

// Show the results of a run of more than one game
function showResults(tally) {
  const played = tally.won + tally.lost;
  const winPercent = played === 0 ? 0 : (tally.won / played) * 100;

  aiPlayer.value = aiSettings.player;
  const lines = [
    ["Player",          aiPlayer.options[aiPlayer.selectedIndex].text],
    ["Grid size",       rows + " x " + cols],
    ["Total mines",     totalMines],
    ["Games lost",      tally.lost],
    ["Games won",       tally.won],
    ["Games played",    played],
    ["Win percentage",  winPercent.toFixed(1) + "%"]
  ];

  resultsList.innerHTML = "";
  lines.forEach(function (line) {
    const row = document.createElement("div");
    const name = document.createElement("dt");
    const value = document.createElement("dd");
    name.textContent = line[0];
    value.textContent = line[1];
    row.appendChild(name);
    row.appendChild(value);
    resultsList.appendChild(row);
  });

  resultsDialog.showModal();
}


// =======================================================================================
// PART 5: THE AI SETTINGS PANEL
// =======================================================================================

const aiDialog = document.getElementById("ai-dialog");
const aiForm = document.getElementById("ai-form");
const aiSpeed = document.getElementById("ai-speed");
const aiSpeedValue = document.getElementById("ai-speed-value");
const aiGames = document.getElementById("ai-games");
const aiPlayer = document.getElementById("ai-player");
const aiError = document.getElementById("ai-error");

// Show the slider's value in words: "No delay" or "150 ms"
function updateSpeedText() {
  aiSpeedValue.textContent = Number(aiSpeed.value) === 0 ? "No delay" : aiSpeed.value + " ms";
}

aiSpeed.addEventListener("input", updateSpeedText);

// Menu: AI Settings. The panel opens showing the settings in use now.
document.getElementById("ai-settings-item").addEventListener("click", function () {
  aiSpeed.value = aiSettings.delay;
  aiGames.value = aiSettings.games;
  aiPlayer.value = aiSettings.player;
  aiError.textContent = "";
  updateSpeedText();
  aiDialog.showModal();
});

// Enter: check the games number. If it is fine, keep both settings and close the panel.
aiForm.addEventListener("submit", function (event) {
  event.preventDefault();                                 // stop the browser from reloading the page

  const text = aiGames.value;
  const games = Number(text);
  if (text.trim() === "" || !Number.isInteger(games) || games < 1 || games > AI_MAX_GAMES) {
    aiError.textContent = "Games must be a whole number from 1 to " + AI_MAX_GAMES + ".";
    return;
  }

  aiSettings = { delay: Number(aiSpeed.value), games: games, player: aiPlayer.value };
  aiDialog.close();
});

// Close: leave the panel without changing the settings
document.getElementById("ai-close").addEventListener("click", function () {
  aiDialog.close();
});
