/** @type {import('tailwindcss').Config} */
export default {
    content: [
        "./index.html",
        "./App.tsx",
        "./index.tsx",
        "./components/**/*.{ts,tsx}",
    ],
    darkMode: 'class',
    theme: {
        extend: {
            colors: {
                border: "var(--border)",
                input: "var(--input)",
                ring: "var(--ring)",
                background: "var(--background)",
                foreground: "var(--foreground)",
                // St. Thomas Red color scheme
                'st-red': {
                    50: '#fef2f3',
                    100: '#fde6e7',
                    200: '#fbd0d5',
                    300: '#f7aab2',
                    400: '#f27a8a',
                    500: '#e74c66',
                    600: '#d32f51',
                    700: '#660000', // Official St. Thomas Red
                    800: '#991625',
                    900: '#7f1723',
                },
            },
            keyframes: {
                'pulse-strong': {
                    '0%, 100%': { transform: 'scale(1)', opacity: '1' },
                    '50%': { transform: 'scale(1.05)', opacity: '0.9' },
                },
            },
            animation: {
                'pulse-strong': 'pulse-strong 2s ease-in-out infinite',
            },
        },
    },
    plugins: [],
}
