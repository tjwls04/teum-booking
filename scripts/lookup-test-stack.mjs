import { startStack } from "./disposable-stack.mjs";
await startStack();
await import("./test-db.mjs");
if (process.exitCode) process.exit(process.exitCode);
