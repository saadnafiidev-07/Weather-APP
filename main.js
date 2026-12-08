/* ==========================================================================
   Weather App – main.js
   Sections:
   1. Configuration
   2. DOM references
   3. State
   4. Helpers (formatting, storage, mapping)
   5. API calls (geocoding, weather, forecast)
   6. Rendering (UI updates)
   7. Autocomplete (suggestions dropdown)
   8. Recent searches
   9. Core actions (load a location)
   10. Theme (light / dark)
   11. Event listeners
   12. Init
   ========================================================================== */

"use strict";


/* 1. CONFIGURATION
   ========================================================================== */
const CONFIG = {
    // ------------------------------------------------------------------
    // 🔑 API KEY – REQUIRED
    // 1. Create a free account at https://openweathermap.org/api
    // 2. Copy your key from "My API keys" in your account page
    // 3. Paste it between the quotes below, e.g. apiKey: "your_key_here",
    //
    // NOTE: a key written in front-end code is visible to everyone who
    // opens the page. Fine for a personal/school project; for production,
    // hide it behind a backend. Never commit a real key to a public repo.
    // ------------------------------------------------------------------
    apiKey: "",   // <-- PASTE YOUR OPENWEATHERMAP API KEY HERE
    baseUrl: "https://api.openweathermap.org",
    defaultCity: "Casablanca",
    suggestionLimit: 6,       // max items in the autocomplete list
    minQueryLength: 2,        // characters needed before suggesting
    debounceMs: 350,          // wait after typing before calling the API
    maxRecent: 5,             // recent searches kept in localStorage
    storageKeys: {
        recent: "weather.recent",
        last: "weather.last",
        theme: "weather.theme",
    },
};

// Maps the API's "main" condition to an image and a page theme.
const CONDITIONS = {
    Clear:        { icon: "clear.png",   theme: "clear" },
    Clouds:       { icon: "clouds.png",  theme: "clouds" },
    Rain:         { icon: "rain.png",    theme: "rain" },
    Drizzle:      { icon: "drizzle.png", theme: "drizzle" },
    Thunderstorm: { icon: "rain.png",    theme: "thunderstorm" },
    Snow:         { icon: "snow.png",    theme: "snow" },
    Mist:         { icon: "mist.png",    theme: "mist" },
};
// Fog, haze, smoke, dust… all look like mist.
const FALLBACK_CONDITION = CONDITIONS.Mist;

// Converts ISO country codes ("MA") to readable names ("Morocco").
const regionNames = new Intl.DisplayNames(["en"], { type: "region" });


/* 2. DOM REFERENCES
   ========================================================================== */
const $ = (id) => document.getElementById(id);

const el = {
    input: $("search-input"),
    suggestions: $("suggestions"),
    locateBtn: $("locate-btn"),
    themeBtn: $("theme-btn"),
    recent: $("recent"),
    error: $("error"),
    loader: $("loader"),
    weather: $("weather"),
    city: $("city"),
    date: $("date"),
    icon: $("weather-icon"),
    temp: $("temp"),
    description: $("description"),
    humidity: $("humidity"),
    wind: $("wind"),
    feels: $("feels"),
    pressure: $("pressure"),
    sunrise: $("sunrise"),
    sunset: $("sunset"),
    forecast: $("forecast"),
};


/* 3. STATE
   ========================================================================== */
let suggestionItems = [];      // locations currently shown in the dropdown
let activeIndex = -1;          // keyboard-highlighted suggestion
let debounceTimer = null;      // pending autocomplete request
let suggestAbort = null;       // lets us cancel outdated autocomplete requests


/* 4. HELPERS
   ========================================================================== */

/** Safe localStorage read (returns fallback if empty or blocked). */
function readStorage(key, fallback) {
    try {
        const raw = localStorage.getItem(key);
        return raw ? JSON.parse(raw) : fallback;
    } catch {
        return fallback;
    }
}

/** Safe localStorage write. */
function writeStorage(key, value) {
    try {
        localStorage.setItem(key, JSON.stringify(value));
    } catch {
        /* storage unavailable (private mode…) – the app still works */
    }
}

/** Safe localStorage delete. */
function removeStorage(key) {
    try {
        localStorage.removeItem(key);
    } catch {
        /* storage unavailable – nothing to remove */
    }
}

/** Builds a readable label: "Paris, Île-de-France, France". */
function formatPlace({ name, state, country }) {
    return [name, state, country && regionNames.of(country)]
        .filter(Boolean)
        .join(", ");
}

/** Round a number and add the degree sign. */
const formatTemp = (value) => `${Math.round(value)}°`;

/** m/s → km/h (OpenWeather returns wind in m/s with metric units). */
const toKmh = (ms) => `${Math.round(ms * 3.6)} km/h`;

/**
 * Formats a UTC timestamp (seconds) in the *city's* local time.
 * `timezone` is the city's offset from UTC in seconds.
 */
function formatLocalTime(timestamp, timezone, options) {
    return new Date((timestamp + timezone) * 1000).toLocaleString("en-GB", {
        timeZone: "UTC",   // offset is already applied above
        ...options,
    });
}

/** Returns the icon file + theme matching an API condition. */
const getCondition = (main) => CONDITIONS[main] || FALLBACK_CONDITION;


/* 5. API CALLS
   ========================================================================== */

/** Generic GET helper that throws on HTTP errors. */
async function apiGet(path, params, signal) {
    if (!CONFIG.apiKey) {
        throw new Error("Missing API key");
    }

    const query = new URLSearchParams({ ...params, appid: CONFIG.apiKey });
    const response = await fetch(`${CONFIG.baseUrl}${path}?${query}`, { signal });

    if (!response.ok) {
        const error = new Error(`Request failed (${response.status})`);
        error.status = response.status;
        throw error;
    }
    return response.json();
}

/** Finds locations (cities, towns, villages…) matching a text query. */
const searchLocations = (query, limit, signal) =>
    apiGet("/geo/1.0/direct", { q: query, limit }, signal);

/** Current weather for exact coordinates. */
const fetchCurrentWeather = (lat, lon) =>
    apiGet("/data/2.5/weather", { lat, lon, units: "metric" });

/** 5-day forecast (3-hour steps) for exact coordinates. */
const fetchForecast = (lat, lon) =>
    apiGet("/data/2.5/forecast", { lat, lon, units: "metric" });


/** Turns an API error into a message the user can act on. */
function describeError(error, fallback) {
    if (error.message === "Missing API key") return MISSING_KEY_MESSAGE;
    if (error.status === 401) {
        return "Invalid API key. Check it in main.js (new keys can take a couple of hours to activate).";
    }
    if (error.status === 429) return "Too many requests. Please wait a moment and try again.";
    return fallback;
}

const MISSING_KEY_MESSAGE =
    "API key missing. Open main.js and paste your OpenWeatherMap key in CONFIG.apiKey (see README).";


/* 6. RENDERING
   ========================================================================== */

/** Show/hide the loader. */
const setLoading = (isLoading) => { el.loader.hidden = !isLoading; };

/** Show an error message (or clear it when called without text). */
function showError(message = "") {
    el.error.textContent = message;
    el.error.hidden = !message;
}

/** Fills the main weather card and updates the page theme. */
function renderCurrent(data, placeLabel) {
    const condition = getCondition(data.weather[0].main);
    const { timezone } = data;

    document.body.dataset.weather = condition.theme;

    el.city.textContent = placeLabel;
    el.date.textContent = formatLocalTime(data.dt, timezone, {
        weekday: "long", day: "numeric", month: "long",
        hour: "2-digit", minute: "2-digit",
    });

    el.icon.src = `images/${condition.icon}`;
    el.icon.alt = data.weather[0].description;
    el.temp.textContent = formatTemp(data.main.temp);
    el.description.textContent = data.weather[0].description;

    el.humidity.textContent = `${data.main.humidity}%`;
    el.wind.textContent = toKmh(data.wind.speed);
    el.feels.textContent = formatTemp(data.main.feels_like);
    el.pressure.textContent = `${data.main.pressure} hPa`;

    const timeOnly = { hour: "2-digit", minute: "2-digit" };
    el.sunrise.textContent = formatLocalTime(data.sys.sunrise, timezone, timeOnly);
    el.sunset.textContent = formatLocalTime(data.sys.sunset, timezone, timeOnly);

    el.weather.hidden = false;
}

/**
 * Groups the 3-hourly forecast into days (in the city's local time)
 * and returns one summary per day: min, max and a representative icon.
 */
function summarizeForecast(list, timezone) {
    const days = new Map();

    for (const entry of list) {
        const local = new Date((entry.dt + timezone) * 1000);
        const key = local.toISOString().slice(0, 10);   // "YYYY-MM-DD"
        const hour = local.getUTCHours();

        if (!days.has(key)) {
            days.set(key, { dt: entry.dt, min: Infinity, max: -Infinity, main: null, gap: 99 });
        }
        const day = days.get(key);

        day.min = Math.min(day.min, entry.main.temp_min);
        day.max = Math.max(day.max, entry.main.temp_max);

        // Use the entry closest to midday as the day's icon.
        const gap = Math.abs(hour - 12);
        if (gap < day.gap) {
            day.gap = gap;
            day.main = entry.weather[0].main;
        }
    }
    return [...days.values()].slice(0, 5);
}

/** Builds the 5 forecast tiles. */
function renderForecast(forecastData, timezone) {
    el.forecast.replaceChildren();

    summarizeForecast(forecastData.list, timezone).forEach((day, index) => {
        const tile = document.createElement("div");
        tile.className = "forecast__day";

        const name = document.createElement("span");
        name.className = "forecast__name";
        name.textContent = index === 0
            ? "Today"
            : formatLocalTime(day.dt, timezone, { weekday: "short" });

        const icon = document.createElement("img");
        icon.src = `images/${getCondition(day.main).icon}`;
        icon.alt = day.main;

        const max = document.createElement("span");
        max.className = "forecast__max";
        max.textContent = formatTemp(day.max);

        const min = document.createElement("span");
        min.className = "forecast__min";
        min.textContent = formatTemp(day.min);

        tile.append(name, icon, max, min);
        el.forecast.append(tile);
    });
}


/* 7. AUTOCOMPLETE
   ========================================================================== */

function closeSuggestions() {
    el.suggestions.hidden = true;
    el.suggestions.replaceChildren();
    el.input.setAttribute("aria-expanded", "false");
    suggestionItems = [];
    activeIndex = -1;
}

/** Renders the dropdown list from an array of locations. */
function renderSuggestions(locations) {
    el.suggestions.replaceChildren();
    suggestionItems = locations;
    activeIndex = -1;

    if (locations.length === 0) {
        const empty = document.createElement("li");
        empty.className = "suggestions__empty";
        empty.textContent = "No location found";
        el.suggestions.append(empty);
    }

    locations.forEach((location, index) => {
        const item = document.createElement("li");
        item.setAttribute("role", "option");

        const pin = document.createElement("i");
        pin.className = "fa-solid fa-location-dot";

        const text = document.createElement("div");
        text.textContent = location.name;

        const details = document.createElement("small");
        details.textContent = [location.state, regionNames.of(location.country)]
            .filter(Boolean)
            .join(", ");
        text.append(details);

        item.append(pin, text);

        // mousedown fires before the input loses focus (click would be too late)
        item.addEventListener("mousedown", (event) => {
            event.preventDefault();
            selectSuggestion(index);
        });

        el.suggestions.append(item);
    });

    el.suggestions.hidden = false;
    el.input.setAttribute("aria-expanded", "true");
}

/** Moves the keyboard highlight up or down. */
function moveActive(step) {
    const items = el.suggestions.querySelectorAll("li[role='option']");
    if (items.length === 0) return;

    items[activeIndex]?.classList.remove("is-active");
    activeIndex = (activeIndex + step + items.length) % items.length;
    items[activeIndex].classList.add("is-active");
    items[activeIndex].scrollIntoView({ block: "nearest" });
}

/** Called when the user picks a suggestion. */
function selectSuggestion(index) {
    const location = suggestionItems[index];
    if (!location) return;

    el.input.value = "";
    closeSuggestions();
    loadLocation(location);
}

/** Asks the API for suggestions (debounced and cancellable). */
function requestSuggestions(query) {
    clearTimeout(debounceTimer);
    suggestAbort?.abort();   // drop the previous in-flight request

    if (query.trim().length < CONFIG.minQueryLength) {
        closeSuggestions();
        return;
    }

    debounceTimer = setTimeout(async () => {
        suggestAbort = new AbortController();
        try {
            const results = await searchLocations(
                query.trim(), CONFIG.suggestionLimit, suggestAbort.signal
            );
            renderSuggestions(results);
        } catch (error) {
            if (error.name !== "AbortError") closeSuggestions();
        }
    }, CONFIG.debounceMs);
}


/* 8. RECENT SEARCHES
   ========================================================================== */

/** Saves a location at the top of the recent list (no duplicates). */
function saveRecent(location) {
    const entry = {
        name: location.name,
        state: location.state,
        country: location.country,
        lat: location.lat,
        lon: location.lon,
    };

    const list = readStorage(CONFIG.storageKeys.recent, [])
        .filter((item) => !(item.lat === entry.lat && item.lon === entry.lon));

    list.unshift(entry);
    writeStorage(CONFIG.storageKeys.recent, list.slice(0, CONFIG.maxRecent));
    writeStorage(CONFIG.storageKeys.last, entry);
    renderRecent();
}

/** Draws the "recent searches" chips. */
function renderRecent() {
    const list = readStorage(CONFIG.storageKeys.recent, []);
    el.recent.replaceChildren();
    el.recent.hidden = list.length === 0;

    list.forEach((location) => {
        const chip = document.createElement("button");
        chip.type = "button";
        chip.className = "chip";
        chip.textContent = location.name;
        chip.addEventListener("click", () => loadLocation(location));
        el.recent.append(chip);
    });

    // "Clear" button: removes every saved search
    if (list.length > 0) {
        const clear = document.createElement("button");
        clear.type = "button";
        clear.className = "chip chip--clear";
        clear.title = "Clear recent searches";
        clear.setAttribute("aria-label", "Clear recent searches");

        const icon = document.createElement("i");
        icon.className = "fa-solid fa-trash-can";
        icon.setAttribute("aria-hidden", "true");

        clear.append(icon, " Clear");
        clear.addEventListener("click", clearRecent);
        el.recent.append(clear);
    }
}

/** Deletes all recent searches and the remembered "last city". */
function clearRecent() {
    removeStorage(CONFIG.storageKeys.recent);
    removeStorage(CONFIG.storageKeys.last);
    renderRecent();
}


/* 9. CORE ACTIONS
   ========================================================================== */

/**
 * Loads current weather + forecast for a location object
 * ({ name, state, country, lat, lon }) and updates the page.
 */
async function loadLocation(location) {
    showError();
    setLoading(true);
    el.weather.hidden = true;

    try {
        // Both requests run in parallel for a faster result.
        const [current, forecast] = await Promise.all([
            fetchCurrentWeather(location.lat, location.lon),
            fetchForecast(location.lat, location.lon),
        ]);

        renderCurrent(current, formatPlace(location));
        renderForecast(forecast, current.timezone);
        saveRecent(location);
    } catch (error) {
        console.error(error);
        showError(describeError(error, "Could not load the weather. Check your connection and try again."));
    } finally {
        setLoading(false);
    }
}

/** Searches a free-text query and loads its best match (Enter key). */
async function searchAndLoad(query) {
    const text = query.trim();
    if (!text) return;

    showError();
    setLoading(true);

    try {
        const [best] = await searchLocations(text, 1);

        if (!best) {
            el.weather.hidden = true;
            showError(`No location found for "${text}".`);
            return;
        }
        el.input.value = "";
        await loadLocation(best);
    } catch (error) {
        console.error(error);
        showError(describeError(error, "Search failed. Check your connection and try again."));
    } finally {
        setLoading(false);
    }
}

/** Uses the browser's geolocation to show the weather where the user is. */
function loadCurrentPosition() {
    if (!navigator.geolocation) {
        showError("Geolocation is not supported by this browser.");
        return;
    }

    setLoading(true);
    navigator.geolocation.getCurrentPosition(
        async ({ coords }) => {
            try {
                // Reverse geocoding gives us a readable place name.
                const [place] = await apiGet("/geo/1.0/reverse", {
                    lat: coords.latitude, lon: coords.longitude, limit: 1,
                });
                await loadLocation(place || {
                    name: "My location", lat: coords.latitude, lon: coords.longitude,
                });
            } catch (error) {
                console.error(error);
                showError("Could not determine your location.");
                setLoading(false);
            }
        },
        () => {
            setLoading(false);
            showError("Location access was denied.");
        }
    );
}


/* 10. THEME (LIGHT / DARK)
   The theme lives on <html data-theme="...">. A tiny inline script in
   index.html applies it before the first paint to avoid a flash.
   ========================================================================== */
const colorScheme = window.matchMedia("(prefers-color-scheme: light)");

/** Stored choice first, then the operating-system preference. */
const getTheme = () =>
    readStorage(CONFIG.storageKeys.theme, null) || (colorScheme.matches ? "light" : "dark");

/** Applies a theme and updates the toggle button label. */
function applyTheme(theme) {
    document.documentElement.dataset.theme = theme;

    const next = theme === "dark" ? "light" : "dark";
    el.themeBtn.title = `Switch to ${next} mode`;
    el.themeBtn.setAttribute("aria-label", `Switch to ${next} mode`);
}

/** Flips the theme and remembers the choice. */
function toggleTheme() {
    const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    writeStorage(CONFIG.storageKeys.theme, next);
    applyTheme(next);
}


/* 11. EVENT LISTENERS
   ========================================================================== */

// Typing → autocomplete
el.input.addEventListener("input", () => requestSuggestions(el.input.value));

// Keyboard navigation inside the search box
el.input.addEventListener("keydown", (event) => {
    switch (event.key) {
        case "ArrowDown":
            event.preventDefault();
            moveActive(1);
            break;
        case "ArrowUp":
            event.preventDefault();
            moveActive(-1);
            break;
        case "Enter":
            event.preventDefault();
            clearTimeout(debounceTimer);
            suggestAbort?.abort();
            if (activeIndex >= 0) {
                selectSuggestion(activeIndex);
            } else {
                closeSuggestions();
                searchAndLoad(el.input.value);
            }
            break;
        case "Escape":
            closeSuggestions();
            break;
    }
});

// Close the dropdown when the input loses focus
el.input.addEventListener("blur", closeSuggestions);

// "Use my location" button
el.locateBtn.addEventListener("click", loadCurrentPosition);

// Light / dark toggle
el.themeBtn.addEventListener("click", toggleTheme);

// Follow the OS setting live, unless the user picked a theme manually
colorScheme.addEventListener("change", () => {
    if (!readStorage(CONFIG.storageKeys.theme, null)) applyTheme(getTheme());
});


/* 12. INIT
   ========================================================================== */
(function init() {
    applyTheme(getTheme());
    renderRecent();

    // Stop early with a clear message if the API key has not been added yet.
    if (!CONFIG.apiKey) {
        showError(MISSING_KEY_MESSAGE);
        return;
    }

    // Reopen the last viewed location, or fall back to the default city.
    const last = readStorage(CONFIG.storageKeys.last, null);
    if (last) {
        loadLocation(last);
    } else {
        searchAndLoad(CONFIG.defaultCity);
    }
})();