import { config } from "dotenv";

// Imported for its side effect, first, so DATABASE_URL is set before lib/db reads it.
config({ path: ".env.local", quiet: true });
config({ quiet: true });
