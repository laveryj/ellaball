// Builds puzzles off the main thread so the board never freezes while the next level is made.
import { generate } from './queens.js?v=6';

self.onmessage = e => {
  const { id, mode, level } = e.data;
  try {
    self.postMessage({ id, puzzle: generate(mode, level) });
  } catch (err) {
    self.postMessage({ id, error: String(err) });
  }
};
