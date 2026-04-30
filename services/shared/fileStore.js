const fs = require('fs');
const path = require('path');

const ordersFile = path.join(__dirname, 'orders.json');
const queueFile = path.join(__dirname, 'queue.json');

function readJson(filePath) {
  const data = fs.readFileSync(filePath, 'utf8');
  return JSON.parse(data || '[]');
}

function writeJson(filePath, data) {
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2));
}

function getOrders() {
  return readJson(ordersFile);
}

function saveOrders(orders) {
  writeJson(ordersFile, orders);
}

function getQueue() {
  return readJson(queueFile);
}

function saveQueue(queue) {
  writeJson(queueFile, queue);
}

module.exports = {
  getOrders,
  saveOrders,
  getQueue,
  saveQueue
};