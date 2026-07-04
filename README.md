# Air Mapping Dashboard

A React + Vite air quality dashboard that lets you search any city or village or use your location to see live AQI, pollutant details, and a short forecast strip.

## Features

- Search a city or village by name
- Use geolocation to detect your current area
- Pull live AQI data from Open-Meteo
- Show current AQI, pollutant values, and a 12-hour outlook
- No API key required

## Run it

```powershell
cd C:\Users\faiza\Desktop\hackathon\air-maping-dashboard
npm install
npm run dev
```

Then open the local Vite URL shown in the terminal.

## Build

```powershell
npm run build
```

## Notes

- Search results use Open-Meteo geocoding.
- Geolocation only works on secure origins or localhost in most browsers.
- The dashboard uses the European AQI field from Open-Meteo as the main reading.
