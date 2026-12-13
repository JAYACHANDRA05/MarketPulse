const express = require('express');
const healthRoute = require('./routes/health');
const authRoute = require('./routes/auth');
const usersRoute = require('./routes/users');
const companiesRoute = require('./routes/companies');

const app = express();

app.use(express.json());
app.use('/api/health', healthRoute);
app.use('/api/auth', authRoute);
app.use('/api/users', usersRoute);
app.use('/api/companies', companiesRoute);

module.exports = app;
