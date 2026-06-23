const path = require("path");
require("dotenv").config({
  path: path.resolve(__dirname, "../../.env")
});

const express = require("express");
const client = require("prom-client");
const { ServiceBusClient } = require("@azure/service-bus");
const { DefaultAzureCredential } = require("@azure/identity");
const {
  propagation,
  context,
  trace,
  SpanStatusCode
} = require("@opentelemetry/api");

const { getPool, sql } = require("./db");

const app = express();

client.collectDefaultMetrics();

const workerMessagesReceivedTotal = new client.Counter({
  name: "worker_messages_received_total",
  help: "Total messages received by worker"
});

const workerMessagesProcessedTotal = new client.Counter({
  name: "worker_messages_processed_total",
  help: "Total messages processed successfully by worker"
});

const workerMessagesFailedTotal = new client.Counter({
  name: "worker_messages_failed_total",
  help: "Total messages failed by worker"
});

const sqlUpdates = new client.Counter({
  name: "worker_sql_updates_total",
  help: "Total successful SQL updates by the worker"
});

const sqlUpdateFailures = new client.Counter({
  name: "worker_sql_update_failures_total",
  help: "Total failed SQL updates by the worker"
});

const queueName = process.env.SERVICE_BUS_QUEUE_NAME;

if (!queueName) {
  throw new Error("Missing SERVICE_BUS_QUEUE_NAME");
}

const sbClient = new ServiceBusClient(
  "order-platform-sbs.servicebus.windows.net",
  new DefaultAzureCredential()
);

const receiver = sbClient.createReceiver(queueName);

const tracer = trace.getTracer("inventorymode-worker");

app.get("/metrics", async (req, res) => {
  res.set("Content-Type", client.register.contentType);
  res.end(await client.register.metrics());
});

async function handleOrderMessage(message, span) {
  workerMessagesReceivedTotal.inc();

  const order = message.body;
  const orderId = order.orderId;
  const correlationId =
    message.correlationId ||
    order.correlationId ||
    "missing-correlation-id";

  span.setAttribute("messaging.system", "azure_service_bus");
  span.setAttribute("messaging.destination", queueName);
  span.setAttribute("order.id", String(orderId));
  span.setAttribute("correlation.id", String(correlationId));

  console.log("Received message:", order);
  console.log(`[${correlationId}] Worker received order ${orderId}`);

  if (order.product === "fail-test") {
    throw new Error("Intentional failure");
  }

  const pool = await getPool();

  const existingOrderResult = await pool.request()
    .input("id", sql.Int, orderId)
    .query(`
      SELECT id, status
      FROM orders
      WHERE id = @id
    `);

  if (existingOrderResult.recordset.length === 0) {
    console.log(`[${correlationId}] Order ${orderId} not found in database!`);
    span.setAttribute("order.found", false);
    return;
  }

  span.setAttribute("order.found", true);

  await pool.request()
    .input("id", sql.Int, orderId)
    .input("status", sql.NVarChar(30), "PROCESSING")
    .query(`
      UPDATE orders
      SET status = @status,
          updated_at = SYSUTCDATETIME()
      WHERE id = @id
    `);

  sqlUpdates.inc();

  console.log(`Order ${orderId} marked as PROCESSING`);

  await new Promise(resolve => setTimeout(resolve, 2000));

  await pool.request()
    .input("id", sql.Int, orderId)
    .input("status", sql.NVarChar(30), "COMPLETED")
    .query(`
      UPDATE orders
      SET status = @status,
          updated_at = SYSUTCDATETIME(),
          processed_at = SYSUTCDATETIME()
      WHERE id = @id
    `);

  sqlUpdates.inc();
  workerMessagesProcessedTotal.inc();

  console.log(`[${correlationId}] Order ${orderId} processed successfully`);
  console.log(`Order ${orderId} marked as COMPLETED`);
}

async function startWorker() {
  console.log(`Worker listening on queue: ${queueName}`);

  receiver.subscribe({
    async processMessage(message) {
      const parentContext = propagation.extract(
        context.active(),
        message.applicationProperties || {}
      );

      await context.with(parentContext, async () => {
        await tracer.startActiveSpan("process-order-message", async (span) => {
          try {
            await handleOrderMessage(message, span);

            span.setStatus({
              code: SpanStatusCode.OK
            });
          } catch (error) {
            workerMessagesFailedTotal.inc();

            if (error.message && error.message.includes("SQL")) {
              sqlUpdateFailures.inc();
            }

            span.recordException(error);
            span.setStatus({
              code: SpanStatusCode.ERROR,
              message: error.message
            });

            console.error("processMessage failed:", error.message);
            throw error;
          } finally {
            span.end();
          }
        });
      });
    },

    async processError(args) {
      workerMessagesFailedTotal.inc();
      console.error("Worker error:", args.error);
      console.error("Error source:", args.errorSource);
    }
  });
}

process.on("SIGTERM", async () => {
  console.log("SIGTERM received. Closing worker gracefully...");

  try {
    await receiver.close();
    await sbClient.close();

    console.log("Worker closed cleanly.");
    process.exit(0);
  } catch (err) {
    console.error("Error during shutdown:", err);
    process.exit(1);
  }
});

app.listen(3001, () => {
  console.log("Metrics server listening on 3001");
});

module.exports = {
  startWorker
};