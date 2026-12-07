const path = require('path');
const mongoose = require('mongoose');
const { LocalMongoWireServer } = require('./localMongoWire');

let localWire = null;

/**
 * Connect to MongoDB using MONGODB_URI.
 * If local MongoDB daemon is not running on port 27017, starts a persistent local MongoDB wire server.
 */
async function connectDB() {
  const uri = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/ai_study_platform';
  const isLocalUri = uri.includes('127.0.0.1') || uri.includes('localhost');

  try {
    await mongoose.connect(uri, { serverSelectionTimeoutMS: isLocalUri ? 2000 : 10000 });
    console.log(`MongoDB connected: ${mongoose.connection.host}`);
    return;
  } catch (err) {
    if (!isLocalUri || process.env.DISABLE_EMBEDDED_MONGO === 'true') {
      throw err;
    }
    console.warn('Local MongoDB daemon not found on port 27017 — starting built-in persistent MongoDB wire store...');
  }

  const dbPath = path.join(__dirname, '..', '..', '.mongodb-data');
  localWire = new LocalMongoWireServer(dbPath);
  const localUri = await localWire.start();
  await mongoose.connect(localUri);
  console.log('Mongoose connected to built-in persistent MongoDB store (server/.mongodb-data/store.json)');
}

async function disconnectDB() {
  await mongoose.disconnect();
  if (localWire) {
    await localWire.stop();
    localWire = null;
  }
}

module.exports = connectDB;
module.exports.disconnectDB = disconnectDB;
