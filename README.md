# 🌍 Air Mapping Dashboard

🚀 **Live Demo:** https://air-mapping-dashboard.vercel.app/

Air Mapping Dashboard is a modern React + Vite web application that provides real-time air quality information for locations around the world. The dashboard enables users to search any city, town, village, or less-known place, visualize air quality metrics, monitor pollution trends, and receive alerts when air conditions become unhealthy.

Designed with a responsive and user-friendly interface, the application combines multiple public APIs with intelligent fallback mechanisms to ensure reliable air quality data, even for locations where primary providers have limited coverage.

---

## ✨ Key Features

- 🌍 Search any city, town, village, or remote location
- 📍 Detect and analyze your current location using browser geolocation
- 🌫️ View real-time Air Quality Index (AQI)
- 📊 Interactive 30-day AQI trend visualization
- 🗺️ Integrated map with precise location marker
- ⚠️ Automatic alerts for hazardous air quality
- 🌙 Light & Dark mode support
- ⭐ Save favorite locations for quick access
- 🕒 Search history stored locally
- 🔄 Auto-refresh for live air quality updates
- 🌐 Multiple fallback APIs for better location coverage
- 📱 Fully responsive design for desktop and mobile devices

---

## 📖 Overview

Air pollution has become one of the world's most pressing environmental challenges. Monitoring air quality helps people make informed decisions about outdoor activities, travel, and personal health.

Air Mapping Dashboard simplifies this process by presenting complex environmental data through an intuitive interface. Users can instantly search for any location, explore pollutant levels, visualize historical trends, and monitor changing air conditions in real time.

Unlike many AQI dashboards that only support major cities, this application integrates multiple geocoding and air quality services to improve support for villages, towns, and lesser-known locations.

---

## 🛠️ Technology Stack

### Frontend
- React.js
- Vite
- JavaScript (ES6+)
- CSS3

### Mapping
- Leaflet
- React Leaflet

### APIs
- Open-Meteo Air Quality API
- OpenAQ API
- Nominatim Geocoding API

### Browser APIs
- Geolocation API
- Notification API
- LocalStorage API

---

## 🚀 Live Application

Experience the application here:

**🔗 https://air-mapping-dashboard.vercel.app/**

No installation is required. Simply open the link in your browser and begin exploring air quality information for locations around the world.

---

## 📂 Project Structure

```text
air-mapping-dashboard/
│
├── public/
├── src/
│   ├── App.jsx
│   ├── main.jsx
│   └── styles.css
│
├── index.html
├── package.json
├── vite.config.js
├── README.md
└── LICENSE
```

---

## ⚙️ Installation

Clone the repository:

```bash
git clone https://github.com/fatimaa-dev/air-mapping-dashboard.git
```

Navigate into the project:

```bash
cd air-mapping-dashboard
```

Install dependencies:

```bash
npm install
```

Start the development server:

```bash
npm run dev
```

Build for production:

```bash
npm run build
```

Preview the production build:

```bash
npm run preview
```

---

## 👩‍💻 Author

**Faiza Fatima**

- GitHub: https://github.com/fatimaa-dev
- Live Demo: https://air-mapping-dashboard.vercel.app/
