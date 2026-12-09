# API documentation

## Health check

`GET /api/health`

Returns HTTP 200 with JSON while the Express server is running. This endpoint does not require a MongoDB connection.

```json
{
  "status": "ok",
  "message": "MarketPulse server is running"
}
```
