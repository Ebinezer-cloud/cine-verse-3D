# 🎬 CineVerse 3D – Interactive 3D Cinema Booking Experience

**Explore. Experience. Select. Book.**

CineVerse 3D is an interactive cinema booking demo that transforms the traditional ticket-selection experience into an immersive 3D environment. Users can discover nearby cinemas, explore movie showtimes, navigate a realistic 3D theatre, preview their seating view, select seats, and generate QR-based demo tickets.

Built using JavaScript, Three.js, Node.js, and optional third-party APIs.

---

## 🚀 Key Features

### 📍 Nearby Cinema Discovery
- Find nearby cinemas using your current location.
- Search cinemas by city or area.
- View cinema names and addresses.
- Calculate approximate distances.
- Google Places API integration (optional).
- OpenStreetMap cinema search as the default fallback.
- Sample theatres for testing.

### 🎞️ Movie Discovery
- Browse available movie listings.
- View movie posters and backdrops.
- Display movie ratings and descriptions.
- Support for Tamil, English, Hindi, Telugu, Malayalam, and Kannada movie listings.
- TMDB API integration for movie information.
- Sample movies available without an API key.
- YouTube trailer support for TMDB movies.

### 🏛️ Interactive 3D Cinema Hall
- Realistic 3D cinema environment using Three.js.
- Explore the theatre from different camera angles.
- Rotate the camera by dragging.
- Zoom using scrolling or pinch gestures.
- Detailed 3D seat models.
- Cinematic lighting and screen visualization.
- Custom movie backdrop displayed on the cinema screen.
- Optional custom video playback using `screen.mp4`.

### 💺 Smart Seat Selection
- Interactive 3D seat selection.
- 12 rows with 16 seats per row.
- Three seat categories:
  - Classic
  - Prime
  - Recliner
- Different prices for each category.
- Visual distinction between available, selected, and sold seats.
- Real-time seat availability refresh.
- Maximum 10 seats per booking.
- Automatic seat selection updates.

### 👁️ First-Person Seat Preview
- View the cinema from your selected seat.
- Switch between different viewing modes:
  - Hall View
  - My Seat
  - View from Seat
  - Screen View
  - 2D Seat Map
- Best-seat recommendation view.
- Explore the screen position from your selected seat.

### 🎟️ Booking & Ticket Management
- Select movie showtimes.
- Choose preferred seats.
- Automatic ticket price calculation.
- Additional booking fee and GST calculation.
- Five-minute temporary seat reservation.
- Customer name and contact details.
- Generate booking confirmation.
- QR-code ticket generation.
- View previously created tickets.
- Cancel eligible demo bookings.

### 💳 Payment Integration
- Optional Razorpay integration.
- Razorpay TEST mode support.
- Test order creation and payment verification.
- Demo payment mode without payment credentials.
- Live Razorpay keys are intentionally rejected.

### 📱 User Experience
- Responsive cinema booking interface.
- Interactive movie and theatre listings.
- Easy navigation between booking stages.
- 3D and 2D seat-view alternatives.
- Ticket history and booking management.

---

## 🛠️ Technology Stack

| Category | Technologies |
|---|---|
| Frontend | HTML5, CSS3, JavaScript |
| 3D Rendering | Three.js |
| Backend | Node.js |
| Server | Native Node.js HTTP Server |
| 3D Geometry | Three.js RoundedBoxGeometry |
| Movie Information | TMDB API |
| Cinema Discovery | OpenStreetMap / Google Places API |
| Geocoding | OpenStreetMap Nominatim |
| Payment | Razorpay Test Mode |
| QR Tickets | QRCode.js |
| Storage | JSON-based local booking storage |

---

## 📂 Project Structure

```text
CineVerse-3D/
│
├── public/
│   ├── index.html
│   ├── app.js
│   ├── hall.js
│   ├── style.css
│   │
│   └── vendor/
│       ├── three.module.js
│       ├── three.core.js
│       ├── RoundedBoxGeometry.js
│       ├── qrcode.js
│       └── three-LICENSE.txt
│
├── data/
│   └── bookings.json
│
├── .env.example
├── .gitignore
├── README.txt
├── run.bat
└── server.js
```

---

## ⚙️ Requirements

- Node.js 18 or newer.
- Google Chrome or Microsoft Edge.
- Internet connection for online cinema, movie, and location services.
- Webcam or special hardware is not required.

**No `npm install` or external Node.js packages are required.**

---

## 🚀 Installation & Setup

### Windows

1. Download or clone this repository.
2. Extract the ZIP file.
3. Install Node.js LTS if it is not already installed.
4. Double-click `run.bat`.
5. The application opens in your default browser.
6. Keep the terminal window open while using CineVerse 3D.

### macOS / Linux

Run the following command inside the project directory:

```bash
node server.js --open
```

### Access the Application

```text
http://localhost:3000
```

If port 3000 is already occupied, the server automatically checks the next available ports.

---

## 🔑 Optional API Configuration

CineVerse 3D works without API keys using its built-in sample data and OpenStreetMap cinema discovery.

For additional integrations, open the `.env` file.

### 1. TMDB API

Get your API key:

https://www.themoviedb.org/settings/api

```env
TMDB_API_KEY=your_tmdb_api_key
```

Enables movie information, posters, backdrops, and YouTube trailer discovery.

### 2. Google Places API

Get your API key:

https://console.cloud.google.com/

```env
GOOGLE_PLACES_API_KEY=your_google_places_api_key
```

Enables Google Places cinema discovery. Google Cloud billing and Places API configuration may be required.

### 3. Razorpay TEST API

Get test credentials:

https://dashboard.razorpay.com/

```env
RAZORPAY_KEY_ID=rzp_test_your_key_id
RAZORPAY_KEY_SECRET=your_test_secret
```

Enables Razorpay test-mode payment integration.

**Important:** Never upload your `.env` file or expose API credentials on GitHub.

---

## 📖 How to Use

1. Start CineVerse 3D.
2. Select **Use My Current Location** or search for a city.
3. Choose a cinema from the nearby theatre list.
4. Select a movie and showtime.
5. Explore the 3D cinema hall.
6. Select your preferred seats.
7. Use **View from Seat** to preview the viewing angle.
8. Click **Book Tickets**.
9. Enter your name and contact details.
10. Complete the demo or Razorpay test payment flow.
11. View your generated QR ticket under **My Tickets**.

---

## 🔌 Backend API Overview

| Method | Endpoint | Description |
|---|---|---|
| GET | `/api/config` | Check API and payment configuration |
| GET | `/api/theatres` | Find nearby cinemas |
| GET | `/api/geocode` | Convert a location name into coordinates |
| GET | `/api/trailer` | Retrieve movie trailer information |
| GET | `/api/seats` | Retrieve seat availability |
| POST | `/api/shows` | Generate movie show listings |
| POST | `/api/hold` | Temporarily reserve selected seats |
| POST | `/api/release` | Release a temporary seat reservation |
| POST | `/api/book` | Confirm a booking |
| POST | `/api/mybookings` | Retrieve the user's bookings |
| POST | `/api/cancel` | Cancel an eligible booking |

---

## 🔐 Security & Privacy

- The server binds to `127.0.0.1`.
- The application validates incoming request data.
- Booking access uses a secret token.
- Razorpay payment signatures are verified in test mode.
- Seat holds expire after five minutes.
- API request bodies have size limits.
- Path traversal is restricted in static file serving.
- API credentials are configured through `.env`.

---

## ⚠️ Important Project Limitations

CineVerse 3D is a **demonstration project, not a live cinema ticketing platform**.

| Feature | Implementation |
|---|---|
| Nearby cinema discovery | Real data through OpenStreetMap or Google Places |
| Movie information | Real TMDB data when configured |
| Movie showtimes | Simulated |
| Ticket prices | Simulated |
| Cinema hall layout | Simulated 3D environment |
| Sold seats | Simulated, with local booking and temporary hold handling |
| QR tickets | Demo confirmation tickets |
| Razorpay | Test mode only |

Generated tickets are not valid for entry into real cinemas.

Real ticket sales require agreements with cinema operators or their authorized ticketing partners, together with a production booking database and payment infrastructure.

---

## 🔮 Future Enhancements

- Real cinema booking partner integration.
- Live showtime and seat availability.
- User authentication and profiles.
- Cloud-based booking database.
- Advanced theatre navigation.
- More detailed seat-view previews.
- Cinema owner administration dashboard.
- Production payment integration.
- Booking notifications and email confirmations.

---

## 👨‍💻 Author

**Ebinezer Jeba Samuel**

Aspiring Software Engineer | AI & ML Enthusiast | Full-Stack Developer

- GitHub: https://github.com/Ebinezer-cloud
- LinkedIn: https://www.linkedin.com/in/ebinezer-n-ab8b61392/
- LeetCode: https://leetcode.com/u/6UPtksX3aM/

---

<p align="center">
  <b>🎬 CineVerse 3D</b><br>
  Experience Cinema Beyond the Screen.
</p>
