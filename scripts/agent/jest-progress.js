// Jest reporter for scripts/agent/jest-limited.sh: writes "begin <file>" and "done <file>" to $JEST_PROGRESS
// at once, so that after a killed run the files that started but never finished are known exactly
// (jest's own output is buffered and lost when the process is killed).
const fs = require('fs');
const note = (what, test) => {
  if (process.env.JEST_PROGRESS) fs.appendFileSync(process.env.JEST_PROGRESS, `${what} ${test.path}\n`);
};
module.exports = class {
  onTestFileStart(test) { note('begin', test); }
  onTestFileResult(test) { note('done', test); }
};
