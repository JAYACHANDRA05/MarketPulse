require('dotenv').config({ path: require('path').resolve(__dirname, '../../.env') });

const app = require('./app');
const connectDB = require('./config/db');
const http = require('node:http');
const { attachNotificationSocket } = require('./realtime/notificationSocket');

const port = process.env.PORT || 5000;

async function startServer() {
  try {
    await connectDB();

    const server = http.createServer(app);
    attachNotificationSocket(server);
    server.listen(port, () => {
      console.log(`MarketPulse API is running on port ${port}`);
    });
  } catch (error) {
    console.error('Failed to connect to MongoDB:', error.message);
    process.exit(1);
  }
}

startServer();
