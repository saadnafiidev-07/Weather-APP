# Weather App

A clean, responsive weather app built with plain HTML, CSS and JavaScript (no frameworks, no build step). Search any city, town or village and get the current conditions plus a 5-day forecast, powered by the [OpenWeatherMap](https://openweathermap.org/) API.

## Preview

<p align="center">
  <img src="preview.png" alt="Weather App preview: dark mode (left) and light mode (right)" width="720">
</p>

<p align="center"><em>Dark mode (left) and light mode (right)</em></p>

## Features

- **Search with autocomplete** – suggestions appear as you type (keyboard navigation supported: ↑ ↓ Enter Esc).
- **Current weather** – temperature, conditions, humidity, wind, feels-like, pressure, sunrise and sunset in the city's local time.
- **5-day forecast** – daily min/max with an icon for each day.
- **Light / dark mode** – toggle with the sun/moon button. Your choice is remembered; by default the app follows your system setting.
- **Weather-based backgrounds** – the page colors change with the conditions (clear, clouds, rain, snow…).
- **Use my location** – one click to see the weather where you are.
- **Recent searches** – quick chips for your last 5 cities, with a **Clear** button to delete them.
- **Responsive** – works on phones, tablets and desktops.

## ⚠️ Setup: add your own API key (required)

This project does **not** include an API key. The app will show an error message until you add yours.

1. Create a free account at <https://openweathermap.org/api>.
2. Open your account page → **My API keys** and copy your key.
   > New keys can take up to a couple of hours to activate.
3. Open `main.js` and paste the key in the `CONFIG` object (near the top of the file):

   ```js
   const CONFIG = {
       // ...
       apiKey: "",   // <-- PASTE YOUR OPENWEATHERMAP API KEY HERE
       // ...
   };
   ```

   For example: `apiKey: "your_key_here",`

4. Save the file and refresh the page.

### A note on security

Anything written in front-end code can be read by anyone who opens the page. That is fine for a personal or school project, but:

- Never commit a real API key to a public repository.
- For a public/production site, call the API from a small backend and keep the key on the server.
- If a key was ever shared by mistake, revoke it in your OpenWeatherMap account and generate a new one.

## Run the project

No installation needed. Either:

- Double-click `index.html`, **or**
- Serve the folder locally (recommended – the "Use my location" button requires `https://` or `localhost`):

  ```bash
  python -m http.server 8000
  ```

  Then open <http://localhost:8000>.

## Project structure

```
Weather/
├── index.html     # Page structure
├── style.css      # Styles, light/dark tokens and weather themes
├── main.js        # Config, API calls, rendering, autocomplete, theme logic
├── images/        # Weather icons
├── preview.png    # Screenshot used in this README
└── README.md
```

## Customization

All settings are in the `CONFIG` object at the top of `main.js`:

| Option            | Description                                           |
| ----------------- | ----------------------------------------------------- |
| `apiKey`          | Your OpenWeatherMap API key (**required**)            |
| `defaultCity`     | City shown on the first visit (default: `Casablanca`) |
| `suggestionLimit` | Max items in the autocomplete list                    |
| `minQueryLength`  | Characters needed before suggestions appear           |
| `debounceMs`      | Delay after typing before calling the API             |
| `maxRecent`       | Number of recent searches kept                        |

Colors for both themes are defined as CSS variables at the top of `style.css` (`:root` for dark, `:root[data-theme="light"]` for light).

## Tech

HTML5 · CSS3 (custom properties, grid, flexbox) · Vanilla JavaScript (ES2020) · OpenWeatherMap Geocoding, Current Weather and 5-day Forecast APIs · Font Awesome · Poppins

## Credits

Weather data by [OpenWeatherMap](https://openweathermap.org/).
