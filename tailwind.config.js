/** @type {import('tailwindcss').Config} */
export default {
    content: [
        "./view/index.html",
        "./view/src/**/*.{js,ts,jsx,tsx}",
    ],
    theme: {
        extend: {
            backdropBlur: {
                xs: '2px',
            },
            animation: {
                'slide-in': 'slideIn 0.3s ease-out',
                'fade-in': 'fadeIn 0.2s ease-in',
            },
            keyframes: {
                slideIn: {
                    '0%': { transform: 'translateX(-100%)' },
                    '100%': { transform: 'translateX(0)' },
                },
                fadeIn: {
                    '0%': { opacity: '0' },
                    '100%': { opacity: '1' },
                }
            }
        },
    },
    plugins: [],
}
