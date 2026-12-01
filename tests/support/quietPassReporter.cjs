/**
 * Jest's default reporter, minus the console output of test files that pass.
 * Code under test logs progress and expected warnings; printed for every
 * passing file they bury the summary and read like failures. A file with a
 * failing test, or one that could not run, still prints everything it logged.
 * Set SNAGLET_TEST_LOGS=true to print the output of passing files too.
 */
'use strict';

const { DefaultReporter } = require('@jest/reporters');

class QuietPassReporter extends DefaultReporter {
  printTestFileHeader(testPath, config, result) {
    const failed = result.numFailingTests > 0 || Boolean(result.testExecError);
    const showAll = process.env.SNAGLET_TEST_LOGS === 'true';
    super.printTestFileHeader(
      testPath,
      config,
      failed || showAll ? result : { ...result, console: undefined }
    );
  }
}

module.exports = QuietPassReporter;
