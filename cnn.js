// cnn.js: runs the trained model in the browser, in plain JavaScript.
// The learned numbers are in cnn_weights.js, which you make with export_weights.py.
//
// A "grid of numbers" here is one long list, row after row, like the board's buttons.

// Turn the screen into the four input grids, the same way encode() does in Python
function cnnEncode(grid) {
  const size = rows * cols;
  const hidden = new Float32Array(size);
  const number = new Float32Array(size);
  const onBoard = new Float32Array(size).fill(1);
  let hiddenCount = 0;

  grid.forEach(function (gridRow) {
    gridRow.forEach(function (square) {
      const i = square.row * cols + square.col;
      if (square.covered) {
        hidden[i] = 1;                                     // a flagged square counts as hidden
        hiddenCount++;
      } else {
        number[i] = square.number / 8;
      }
    });
  });

  const density = new Float32Array(size).fill(totalMines / Math.max(hiddenCount, 1));
  return [hidden, number, onBoard, density];
}

// One layer: slide a small window over the input grids.
// Outside the board counts as 0.
function cnnLayer(inputs, layer) {
  const reach = (layer.size - 1) / 2;                      // 1 for a 3x3 window, 0 for 1x1
  const wide = cols + 2 * reach;

  // Put a border of zeros around each input, so the window never falls off the edge
  const padded = inputs.map(function (input) {
    const bigger = new Float32Array(wide * (rows + 2 * reach));
    for (let r = 0; r < rows; r++) {
      bigger.set(input.subarray(r * cols, (r + 1) * cols), (r + reach) * wide + reach);
    }
    return bigger;
  });

  const outputs = [];
  const w = layer.weights;
  let k = 0;                                               // position in the list of weights

  for (let o = 0; o < layer.outputs; o++) {
    const out = new Float32Array(rows * cols).fill(layer.biases[o]);
    for (let i = 0; i < layer.inputs; i++) {
      const p = padded[i];
      if (layer.size === 1) {
        const a = w[k];
        for (let j = 0; j < out.length; j++) out[j] += a * p[j];
      } else {
        // The 9 weights of a 3x3 window: a b c / d e f / g h i.
        // Writing all 9 out in one line is much faster than two more loops.
        const a = w[k], b = w[k + 1], c = w[k + 2];
        const d = w[k + 3], e = w[k + 4], f = w[k + 5];
        const g = w[k + 6], h = w[k + 7], m = w[k + 8];
        for (let r = 0; r < rows; r++) {
          let t = r * wide;                                // top, middle and bottom row of the window
          let u = t + wide;
          let v = u + wide;
          let j = r * cols;
          for (let col = 0; col < cols; col++, t++, u++, v++, j++) {
            out[j] += a * p[t] + b * p[t + 1] + c * p[t + 2] +
                      d * p[u] + e * p[u + 1] + f * p[u + 2] +
                      g * p[v] + h * p[v + 1] + m * p[v + 2];
          }
        }
      }
      k += layer.size * layer.size;
    }
    outputs.push(out);
  }

  return outputs;
}

// A score for every square. Higher means more likely to be a mine.
function cnnScores(grid) {
  let data = cnnEncode(grid);
  CNN_LAYERS.forEach(function (layer, index) {
    data = cnnLayer(data, layer);
    if (index < CNN_LAYERS.length - 1) {                   // ReLU: negative numbers become 0
      data.forEach(function (out) {
        for (let i = 0; i < out.length; i++) if (out[i] < 0) out[i] = 0;
      });
    }
  });
  return data[0];
}

// The covered square the model thinks is safest, or null if there is none.
// "skip" is an optional Set of squares already proven to be mines.
function cnnBestSquare(skip) {
  const grid = readBoard();
  const scores = cnnScores(grid);
  // The rules use their own square objects, so compare by position
  const skipped = new Set(Array.from(skip || [], function (s) { return s.row * cols + s.col; }));
  let best = null;
  let bestScore = Infinity;

  grid.forEach(function (gridRow) {
    gridRow.forEach(function (square) {
      const i = square.row * cols + square.col;
      if (square.covered && !skipped.has(i) && scores[i] < bestScore) {
        best = square;
        bestScore = scores[i];
      }
    });
  });

  return best;
}
