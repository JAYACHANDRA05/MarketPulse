const express = require('express');

const router = express.Router();

router.get('/', (request, response) => {
  response.json({ status: 'ok', message: 'MarketPulse server is running' });
});

module.exports = router;
