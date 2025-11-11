#!/usr/bin/env bash
set -euo pipefail

echo "[1/5] Compose up"
docker compose up -d --build

echo "[2/5] Health & logs"
docker compose ps
docker compose logs -n 50 backend | tail -n +1

echo "[3/5] Publish MQTT test messages"
MOSQ=$(docker compose ps --services | awk '$1=="mosquitto"{print "vehicle-tracking-"$1"-1"}')
docker exec ${MOSQ} mosquitto_pub -t "vehicle/001/location" -m '{"lat":41.0082,"lng":28.9784,"speed":45,"battery":85}'
docker exec ${MOSQ} mosquitto_pub -t "vehicle/002/location" -m '{"lat":41.0092,"lng":28.9794,"speed":60,"battery":72}'
docker exec ${MOSQ} mosquitto_pub -t "vehicle/003/location" -m '{"lat":41.0102,"lng":28.9804,"speed":30,"battery":95}'

echo "[4/5] Check Redis keys"
REDIS=$(docker compose ps --services | awk '$1=="redis"{print "vehicle-tracking-"$1"-1"}')
sleep 1
docker exec ${REDIS} redis-cli keys 'vehicle:*:location' || true

echo "[5/5] Check frontend availability"
HTTP_CODE=$(curl -s -o /dev/null -w "%{http_code}" http://localhost:3001 || true)

echo
echo "RESULTS:"
docker compose logs backend | egrep -m1 -q "MQTT connected" && echo "✓ Backend MQTT connected" || echo "✗ Backend MQTT not connected"
docker compose logs backend | egrep -m1 -q "📍 Vehicle" && echo "✓ Backend received MQTT messages" || echo "✗ Backend did not receive MQTT messages"
[[ "${HTTP_CODE}" == "200" ]] && echo "✓ Frontend reachable (HTTP 200)" || echo "✗ Frontend not reachable (HTTP ${HTTP_CODE})"
