#!/usr/bin/env node
"use strict";

const { run } = require("../lib/create");

run(process.argv.slice(2)).then(
  (status) => {
    process.exitCode = status;
  },
  (error) => {
    console.error(error && error.stack ? error.stack : error);
    process.exitCode = 1;
  }
);
