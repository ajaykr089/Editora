// The same tests, as on an Android phone.
process.env.PAD_OS = 'android';
require('./pad.test.cjs');
