/**
 * Loads the database client and nothing else. `check:connection` runs it in a
 * child process with DATABASE_URL unset (the module must load, as a build does)
 * and malformed (it must throw, with a message that never repeats the value).
 * It does not import ./env: the value under test is the one it is given.
 */
import "@/lib/db";

console.log("db module loaded");
