// MongoDB connection through Mongoose.
// Every external call needs a timeout (lesson from Project 3): without
// serverSelectionTimeoutMS a missing database makes start-up hang silently.
import mongoose from 'mongoose';
import config from './index.js';
import logger from './logger.js';

// Strict query filters: unknown fields in a filter are dropped, not passed to MongoDB.
mongoose.set('strictQuery', true);

let listenersAdded = false;

function hideCredentials(uri) {
  return uri.replace(/\/\/([^@/]+)@/, '//***@');
}

export async function connectDatabase(uri = config.mongoUri) {
  if (!listenersAdded) {
    listenersAdded = true;
    mongoose.connection.on('disconnected', function onDisconnected() {
      logger.warn('MongoDB disconnected');
    });
    mongoose.connection.on('reconnected', function onReconnected() {
      logger.info('MongoDB reconnected');
    });
    mongoose.connection.on('error', function onError(error) {
      logger.error('MongoDB connection error', { error: error.message });
    });
  }
  await mongoose.connect(uri, {
    serverSelectionTimeoutMS: 5000,
    // Index builds on start-up keep the unique indexes (no double-applying)
    // in place on a fresh Atlas cluster; the collections are small.
    autoIndex: true
  });
  logger.info('MongoDB connected', { database: hideCredentials(uri) });
  return mongoose.connection;
}

export async function disconnectDatabase() {
  await mongoose.disconnect();
}

// 0 disconnected, 1 connected, 2 connecting, 3 disconnecting.
export function databaseState() {
  const states = ['down', 'up', 'connecting', 'disconnecting'];
  return states[mongoose.connection.readyState] || 'unknown';
}
