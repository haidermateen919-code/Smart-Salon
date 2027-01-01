export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        ink: '#12100d',
        coal: '#1a1712',
        card: '#211d17',
        line: '#332d23',
        gold: '#d4a24e',
        goldlight: '#e8c07a',
        cream: '#f5efe3',
        muted: '#a89c85',
      },
      fontFamily: {
        display: ['"Playfair Display"', 'Georgia', 'serif'],
        body: ['Inter', 'system-ui', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
