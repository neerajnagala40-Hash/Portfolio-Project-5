// Starts the real app on a random free port against the local tasksync-test
// database, so integration tests send real HTTP requests with Node's fetch
// (instead of supertest, which isn't a course tool).
import http from 'node:http';
import mongoose from 'mongoose';
import { connectDatabase, disconnectDatabase } from '../../src/config/database.js';
import { createApp } from '../../src/app.js';
import { registerModels } from '../../src/models/index.js';
import { registerListeners } from '../../src/services/listeners.js';

export async function startTestServer(options = {}) {
  registerModels();
  registerListeners();
  if (mongoose.connection.readyState !== 1) await connectDatabase();
  // Unique indexes must exist before tests rely on them; autoIndex builds
  // them in the background otherwise.
  await Promise.all(Object.values(mongoose.models).map(function sync(model) { return model.syncIndexes(); }));
  const app = createApp(options);
  const server = http.createServer(app);
  if (options.attach) options.attach(server, app);
  await new Promise(function listen(resolve) { server.listen(0, '127.0.0.1', resolve); });
  const { port } = server.address();
  return {
    app,
    server,
    baseUrl: `http://127.0.0.1:${port}`,
    async close() {
      if (options.detach) await options.detach();
      server.closeAllConnections();
      await new Promise(function closeServer(resolve) { server.close(resolve); });
      await disconnectDatabase();
    }
  };
}

// Empties every collection (and GridFS) between tests: each test arranges its own data.
export async function clearDatabase() {
  const collections = await mongoose.connection.db.collections();
  await Promise.all(collections.map(function empty(collection) { return collection.deleteMany({}); }));
}
