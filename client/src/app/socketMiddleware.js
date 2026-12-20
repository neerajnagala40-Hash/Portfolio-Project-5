// Phase 6 replaces this with the real Socket.io middleware.
export function socketMiddleware() {
  return function wrapDispatch(next) {
    return function handle(action) { return next(action); };
  };
}
