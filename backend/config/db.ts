import mongoose from 'mongoose';

export interface DbStatus {
  mode: 'mongodb' | 'local-fallback';
  connected: boolean;
  configured: boolean;
  error: string | null;
}

let dbState: DbStatus = {
  mode: 'local-fallback',
  connected: false,
  configured: false,
  error: null,
};

export async function connectDatabase(): Promise<DbStatus> {
  const mongoUri = process.env.MONGO_URI?.trim();
  if (!mongoUri) {
    dbState = {
      mode: 'local-fallback',
      connected: false,
      configured: false,
      error: null,
    };
    console.log('[DB] MONGO_URI not configured. Running with persistent local JSON store (/data/invoices.json).');
    return dbState;
  }

  try {
    await mongoose.connect(mongoUri, {
      serverSelectionTimeoutMS: 5000,
    });
    dbState = {
      mode: 'mongodb',
      connected: true,
      configured: true,
      error: null,
    };
    console.log('[DB] Connected to MongoDB via Mongoose.');
    return dbState;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'MongoDB connection failed';
    dbState = {
      mode: 'local-fallback',
      connected: false,
      configured: true,
      error: message,
    };
    console.error('[DB] MongoDB connection failed, falling back to local store:', message);
    return dbState;
  }
}

export function getDatabaseStatus(): DbStatus {
  if (mongoose.connection.readyState === 1) {
    return {
      mode: 'mongodb',
      connected: true,
      configured: true,
      error: null,
    };
  }
  return dbState;
}
