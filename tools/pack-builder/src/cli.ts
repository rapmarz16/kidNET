#!/usr/bin/env node
import { run } from './run.js';

process.exitCode = await run(process.argv.slice(2), {
  out: (line) => console.log(line),
  err: (line) => console.error(line),
  // npm runs workspace scripts from the package folder and keeps the caller's folder here.
  cwd: process.env.INIT_CWD ?? process.cwd(),
});
