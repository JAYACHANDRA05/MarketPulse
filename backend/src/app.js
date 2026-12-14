const express = require('express');
const healthRoute = require('./routes/health');
const authRoute = require('./routes/auth');
const usersRoute = require('./routes/users');
const companiesRoute = require('./routes/companies');
const contactsRoute = require('./routes/contacts');
const leadsRoute = require('./routes/leads');
const activitiesRoute = require('./routes/activities');
const campaignsRoute = require('./routes/campaigns');
const notificationsRoute = require('./routes/notifications');
const { corsMiddleware } = require('./middleware/corsConfiguration');

const app = express();

app.use(corsMiddleware);
app.use(express.json());
app.use('/api/health', healthRoute);
app.use('/api/auth', authRoute);
app.use('/api/users', usersRoute);
app.use('/api/companies', companiesRoute);
app.use('/api/contacts', contactsRoute);
app.use('/api/leads', leadsRoute);
app.use('/api/activities', activitiesRoute);
app.use('/api/campaigns', campaignsRoute);
app.use('/api/notifications', notificationsRoute);

module.exports = app;
