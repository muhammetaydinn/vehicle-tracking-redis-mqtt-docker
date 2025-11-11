const express = require('express');
const http = require('http');
const socketIo = require('socket.io');
const redis = require('redis');
const mqtt = require('mqtt');
const cors = require('cors');

const app = express();
const server = http.createServer(app);
app.use(cors());

const io = socketIo(server, {
  cors: { origin: '*' }
});

const redisClient = redis.createClient({
  url: `redis://${process.env.REDIS_HOST || 'localhost'}:${process.env.REDIS_PORT || 6379}`
});

const redisPub = redis.createClient({
  url: `redis://${process.env.REDIS_HOST || 'localhost'}:${process.env.REDIS_PORT || 6379}`
});

const redisSubscriber = redis.createClient({
  url: `redis://${process.env.REDIS_HOST || 'localhost'}:${process.env.REDIS_PORT || 6379}`
});

redisClient.connect();
redisPub.connect();
redisSubscriber.connect();

const mqttClient = mqtt.connect({
  host: process.env.MQTT_HOST || 'localhost',
  port: process.env.MQTT_PORT || 1883
});

// MQTT connection
mqttClient.on('connect', () => {
  console.log('✓ MQTT connected');
  mqttClient.subscribe('vehicle/+/location');
});

// Receive data from MQTT
mqttClient.on('message', async (topic, message) => {
  try {
    const data = JSON.parse(message.toString());
    const vehicleId = topic.split('/')[1];

    const telemetryData = {
      vehicleId,
      ...data,
      timestamp: Date.now()
    };

    // Save to Redis
    await redisClient.setEx(
      `vehicle:${vehicleId}:location`,
      60,
      JSON.stringify(telemetryData)
    );

    // Publish via Pub/Sub
    await redisPub.publish(
      'location:update',
      JSON.stringify(telemetryData)
    );

    console.log(`📍 Vehicle ${vehicleId}: ${data.lat}, ${data.lng}`);
  } catch (error) {
    console.error('MQTT Error:', error.message);
  }
});

// Listen Redis Pub/Sub
(async () => {
  await redisSubscriber.subscribe('location:update', (message) => {
    const data = JSON.parse(message);
    io.emit('location_update', data);
  });
})();

// Socket.IO connection
io.on('connection', (socket) => {
  console.log('✓ Client connected:', socket.id);

  // Send all vehicles on request
  socket.on('get_vehicles', async () => {
    try {
      const keys = await redisClient.keys('vehicle:*:location');
      const vehicles = [];

      for (const key of keys) {
        const data = await redisClient.get(key);
        if (data) {
          vehicles.push(JSON.parse(data));
        }
      }

      socket.emit('initial_vehicles', vehicles);
    } catch (error) {
      console.error('Error:', error);
    }
  });

  socket.on('disconnect', () => {
    console.log('✗ Client disconnected:', socket.id);
  });
});

server.listen(3000, () => {
  console.log('🚀 Backend: http://localhost:3000');
});
