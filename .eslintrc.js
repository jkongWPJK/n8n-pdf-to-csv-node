module.exports = {
	root: true,

	env: {
		browser: true,
		es6: true,
		node: true,
	},

	parser: '@typescript-eslint/parser',
	parserOptions: {
		project: 'tsconfig.json',
		sourceType: 'module',
		extraFileExtensions: ['.json'],
	},

	extends: [
		'eslint:recommended',
	],

	rules: {
		'no-unused-vars': 'off',
		'no-explicit-any': 'off',
	},

	ignorePatterns: ['dist/**', 'node_modules/**'],
};
