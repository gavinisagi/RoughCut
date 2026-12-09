#!/usr/bin/env node
import { main } from "../dist/index.js";

const args = process.argv.slice(2);
main(args).catch((err) => {
  const message = err instanceof Error ? err.message : String(err);
  const end = args.indexOf("--");
  if (args[0] === "auto-edit" || args.slice(0, end < 0 ? args.length : end).includes("--result")) {
    console.log(JSON.stringify({protocolVersion: 1, ok: false, error: {code: "COMMAND_FAILED", message}}));
  } else {
    console.error(`roughcut: ${message}`);
  }
  process.exitCode = 1;
});
