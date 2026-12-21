# The Oilman Game — Digital Bank & Score Pad

A tabletop bank for **The Oilman Game**, the Canadian 3D oil-drilling board game. The physical board, leases, and drill stems stay on the table. This app replaces the banker and the score pads.

## Play modes

- **Single-Device Mode:** one phone or tablet runs the whole bank.
- **Host Multi-Phone Room:** the banker creates a room code, QR code, and per-company links.
- **Join Room:** each player claims a company with a 4-digit PIN and sees only their own bank.

During a multi-phone game, player payloads never include another company’s cash, salary, net worth, loan balance, or private transaction amounts. When the game ends, every phone sees the full projected net worth ranking.

## Official defaults

| Item | Value |
|---|---|
| Starting cash | `$100,000` |
| Starting salary | `$5,000` |
| First-round salary | Off |
| Minimum bid, 1–5 holes | `$3,000 × holes` |
| Minimum bid, 6–9 holes | `$15,000` |
| Destitute loan | `$100,000`, repaid as `$150,000` |

## Deploy on Render

Use a Node web service with:

- Build command: `npm install && npm run build`
- Start command: `npm start`
- Health check path: `/api/health`

The server listens on `0.0.0.0` and `PORT`. Room QR codes and join links use the live page origin, so they work on the Render URL.

## Run locally

```bash
npm install
npm test
npm run build
npm start
```

`npm run dev` starts the API on port 8787 and the Vite client on port 5173.

Rooms persist in `data/rooms` so a server restart does not drop an active table. Single-device games still save in `localStorage`.
