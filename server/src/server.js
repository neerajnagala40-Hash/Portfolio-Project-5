// Production entry point: connect to MongoDB, then start listening.
// The database comes first so the app never accepts requests it can't serve.
import http from 'node:http';
import config from './config/index.js';
import logger from './config/logger.js';
import { connectDatabase, disconnectDatabase } from './config/database.js';
import { createApp } from './app.js';
import { verifyEmailTransport } from './services/email.js';
import { registerListeners } from './services/listeners.js';
import { attachSockets, detachSockets } from './sockets/index.js';
import { startReminderJob, stopReminderJob } from './jobs/overdue-reminders.js';

async function start() {
  try {
    await connectDatabase();
  } catch (error) {
    logger.error('Could not connect to MongoDB. Is it running, and is MONGODB_URI right?', { error: error.message });
    process.exit(1);
  }

  registerListeners();
  const app = createApp();
  const server = http.createServer(app);
  // Socket.io shares the HTTP server (and port) with Express.
  attachSockets(server);
  // Not awaited: a slow SMTP server must not delay start-up; the result is logged.
  if (config.isProduction) verifyEmailTransport();

  server.listen(config.port, function onListening() {
    logger.info(`TaskSync API listening on ${config.appUrl} (${config.env})`);
    if (config.reminders.enabled) startReminderJob();
  });

  // Render sends SIGTERM before stopping the service; finishing open requests
  // and closing the database cleanly avoids cut-off responses.
  function shutdown(signal) {
    logger.info(`${signal} received, shutting down`);
    stopReminderJob();
    detachSockets();
    server.close(async function onClosed() {
      await disconnectDatabase();
      process.exit(0);
    });
    // Don't wait forever for keep-alive connections.
    setTimeout(function forceExit() { process.exit(1); }, 10_000).unref();
  }
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

process.on('unhandledRejection', function onUnhandledRejection(reason) {
  logger.error('Unhandled promise rejection', { error: reason instanceof Error ? reason.stack : String(reason) });
});

start();
