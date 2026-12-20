// Registers every event listener once (server start, tests, seed).
import { registerActivityListener } from './activity.js';

export function registerListeners() {
  registerActivityListener();
}
