const { DefaultAzureCredential } = require("@azure/identity");
const { ServiceBusClient } = require("@azure/service-bus");

const sbClient = new ServiceBusClient(
  "order-platform-sbs.servicebus.windows.net",
  new DefaultAzureCredential()
);


const queueName = process.env.SERVICE_BUS_QUEUE_NAME;


if (!queueName) {
  throw new Error("Missing SERVICE_BUS_QUEUE_NAME");
}


const sender = sbClient.createSender(queueName);

async function sendOrderMessage(order) {
  const message = {
    body: {
      orderId: order.id,
      product: order.product,
      quantity: order.quantity,
      status: order.status,
      createdAt: new Date().toISOString()
    }
  };

  await sender.sendMessages(message);
}

async function closeSender() {
  await sender.close();
  await sbClient.close();
}

module.exports = {
  sendOrderMessage,
  closeSender
};