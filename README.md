# EMA monitor

The frontend displays EMA-10 snapshots for one India trading date. It uses the Go backend's `GET /indices/{index}/ema-snapshots` endpoint.

Run the backend from its project directory after loading its database settings.

```sh
cd ~/Desktop/Nifty/nifty-ema-backend
source .env
go run ./cmd/priceapi
```

Open http://127.0.0.1:8080/ in your browser. The backend serves this sibling frontend directory. Set `FRONTEND_DIR` to an absolute directory if the projects are moved.

The index defaults to `NIFTY3`. Leave the date empty to load the latest date with saved snapshots. Select a date to view another session. Click a stock label to toggle its line, or switch to percentage change from that stock's first EMA. Hover over the chart or use the arrow keys when it is focused to inspect an interval.
