import { type Database, openDatabase } from "@mora/database";
import { storage } from "@mora/ipc";

let database: Promise<Database> | undefined;

/** The app's database, opened on first use. If it fails, the next call tries again. */
export const getDatabase = (): Promise<Database> => {
  database ??= openDatabase(storage).catch((error: unknown) => {
    database = undefined;
    throw error;
  });
  return database;
};
