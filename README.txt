CINEVERSE 3D
============

HOW TO RUN (Windows)
 1. Right click the zip > Extract All.
 2. Install Node.js LTS from https://nodejs.org (one time).
 3. Double click run.bat. The website opens in your browser.
 4. Keep the black window open. Close it to stop.
    (Mac/Linux: run "node server.js --open" in this folder.)
 No "npm install" is needed.

HOW TO USE
 Use my current location > allow > pick a theatre > pick a showtime >
 click seats > "View from seat" > Book tickets > get QR ticket.
 "My tickets" shows and cancels your bookings.
 If location is wrong on a laptop/PC, type your area name instead.

API KEYS (all optional)
 Open the file .env in Notepad (run.bat creates it on first start).
 TMDB_API_KEY          real movie names, posters and trailers
 RAZORPAY_KEY_ID/SECRET  Razorpay TEST payment popup
 GOOGLE_PLACES_API_KEY  Google theatre search
 Never share your .env file or upload it to GitHub.

YOUR OWN VIDEO ON THE 3D SCREEN
 Put a file named screen.mp4 inside the public folder.

WHAT IS REAL AND WHAT IS DEMO
 Real : your location, nearby cinema names, (with TMDB) movie details.
 Demo : showtimes, prices, hall layout, sold seats, tickets.
 Tickets are NOT valid at any theatre. There is no free public API for
 live seat booking; selling real tickets needs an agreement with the
 theatre or its ticketing partner. Live Razorpay keys are refused.

FOR PUTTING IT ONLINE
 This build is made to run on your own computer. A public website would
 also need user login, a real database, HTTPS and rate limiting.

FILES
 server.js        backend: theatres, movies, shows, seat holds, bookings
 public/hall.js   3D cinema hall (Three.js)
 public/app.js    website logic
 data/            your bookings are saved here
