# Air Mapping Dashboard

Air Mapping Dashboard is a React and Vite-based air quality web app that helps users search any place, view current AQI information, explore a 30-day trend, and get alerts when air quality becomes dangerous. It is designed to work for large cities, small towns, villages, and less-known locations by combining multiple data sources and fallback lookups.

## Overview

The app provides a clean dashboard for checking air quality data in real time. Users can search locations by name, use their current location, save favorites, review recent searches, and switch between light and dark themes. The interface includes a map, trend chart, pollutant details, and a warning system for hazardous air quality.

## Features

- Search any city, town, village, or unknown place
- Use geolocation to detect your current area
- View live AQI data in a clean dashboard
- See a map marker for the selected location
- Track a 30-day AQI trend
- Get warnings when AQI becomes dangerous
- Switch between light mode and dark mode
- Save favorite locations
- Keep search history
- Auto-refresh data at regular intervals
- Works with fallback sources for small or uncommon places

## Data Sources

The dashboard uses a fallback chain so it can still return results for smaller or less common places:

- Open-Meteo for the primary air quality and geocoding data
- OpenAQ as a fallback for air quality readings
- Nominatim as a fallback for location lookup

## Tech Stack

- React
- Vite
- Leaflet
- React Leaflet
- JavaScript
- CSS
- Browser Geolocation API
- Browser Notification API
- LocalStorage for persistence

## Project Structure

- `src/App.jsx` - main dashboard logic and UI
- `src/main.jsx` - app entry point
- `src/styles.css` - dashboard styling
- `public/` - static assets
- `package.json` - dependencies and scripts

## Installation

```powershell
npm install
