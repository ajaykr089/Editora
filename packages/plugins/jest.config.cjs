module.exports = {
  testEnvironment: 'node',
  testMatch: [
    '<rootDir>/content-rules/src/**/*.test.js',
    '<rootDir>/citations/src/**/*.test.js',
    '<rootDir>/approval-workflow/src/**/*.test.js',
    '<rootDir>/pii-redaction/src/**/*.test.js',
    '<rootDir>/smart-paste/src/**/*.test.js',
    '<rootDir>/blocks-library/src/**/*.test.js',
    '<rootDir>/doc-schema/src/**/*.test.js',
    '<rootDir>/translation-workflow/src/**/*.test.js',
    '<rootDir>/format-painter/src/**/*.test.js',
    '<rootDir>/shared/**/*.test.js',
  ],
  transform: {
    '^.+\\.tsx?$': [
      'babel-jest',
      {
        presets: [
          ['@babel/preset-env', { targets: { node: 'current' } }],
          ['@babel/preset-typescript', { allowDeclareFields: true }],
        ],
      },
    ],
  },
  moduleFileExtensions: ['js', 'ts', 'json'],
  clearMocks: true,
  restoreMocks: true,
};
