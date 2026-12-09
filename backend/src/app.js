const express = require('express');
const healthRoute = require('./routes/health');
const authRoute = require('./routes/auth');

const app = express();

app.use(express.json());
app.use('/api/health', healthRoute);
app.use('/api/auth', authRoute);

module.exports = app;
