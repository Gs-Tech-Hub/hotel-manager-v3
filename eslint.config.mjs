import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = [
	...nextVitals,
	...nextTs,
	// Temporarily relax strict rules for migration pass — we'll re-enable and fix later
	{
		rules: {
			'@typescript-eslint/no-explicit-any': 'off',
			'@typescript-eslint/no-unused-vars': ['warn', { 'argsIgnorePattern': '^_' }],
			'no-unused-vars': 'off',
			'@typescript-eslint/no-empty-object-type': 'off',
			'react-hooks/static-components': 'off',
			'react-hooks/use-memo': 'off',
			'react-hooks/preserve-manual-memoization': 'off',
			'react-hooks/incompatible-library': 'off',
			'react-hooks/immutability': 'off',
			'react-hooks/globals': 'off',
			'react-hooks/refs': 'off',
			'react-hooks/set-state-in-effect': 'off',
			'react-hooks/error-boundaries': 'off',
			'react-hooks/purity': 'off',
			'react-hooks/set-state-in-render': 'off',
			'react-hooks/unsupported-syntax': 'off',
			'react-hooks/config': 'off',
			'react-hooks/gating': 'off'
		},
	},
];

export default eslintConfig;
