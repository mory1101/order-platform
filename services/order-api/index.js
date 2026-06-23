const path = require("path");
const crypto = require("crypto");

require("dotenv").config({
  path: path.resolve(__dirname, "../../.env")
});


const fs = require("fs");
const { useAzureMonitor } = require("@azure/monitor-opentelemetry");
const { resourceFromAttributes } = require("@opentelemetry/resources");
const { ATTR_SERVICE_NAME } = require("@opentelemetry/semantic-conventions");

const resource = resourceFromAttributes({
  [ATTR_SERVICE_NAME]: "order-api"
});

function getAppInsightsConnectionString() {
  const mountedPath = "/mnt/secrets-store/APPLICATIONINSIGHTS-CONNECTION-STRING";

  if (fs.existsSync(mountedPath)) {
    return fs.readFileSync(mountedPath, "utf8").trim();
  }

  return process.env.APPLICATIONINSIGHTS_CONNECTION_STRING;
}

const appInsightsConnectionString = getAppInsightsConnectionString();

if (!appInsightsConnectionString) {
  console.warn("Application Insights connection string not found. Tracing exporter not enabled.");
} else {
  useAzureMonitor({
    azureMonitorExporterOptions: {
      connectionString: appInsightsConnectionString,
    },
    resource: resource,
  });
}







const client = require("prom-client");

client.collectDefaultMetrics();

const ordersReceivedTotal = new client.Counter({
  name: "orders_received_total",
  help: "Total number of order requests received"
});

const ordersInsertedTotal = new client.Counter({
  name: "orders_inserted_total",
  help: "Total number of orders successfully inserted"
});

const ordersQueuedTotal = new client.Counter({
  name: "orders_queued_total",
  help: "Total number of orders successfully queued"
});

const ordersFailedTotal = new client.Counter({
  name: "orders_failed_total",
  help: "Total number of failed order requests"
});


const express = require("express");
const { getPool, sql } = require("./db");
const { sendOrderMessage } = require("./serviceBusSender");

const app = express();
const port = 3000;

app.use(express.json());

app.get("/", (req, res) => {
  res.send("Order API is running now ");
});

app.get("/metrics", async (req, res) => {
  res.set("Content-Type", client.register.contentType);
  res.end(await client.register.metrics());
});

app.post("/orders", async (req, res) => {
  ordersReceivedTotal.inc();
  let pool;
  let id;
  let product;
  let quantity;
  const correlationId = req.headers["x-correlation-id"] || crypto.randomUUID();

  console.log(`[${correlationId}] Order request received`);

  try {
    pool = await getPool();

    product = req.body.product || "Unknown Product";
    quantity = Number(req.body.quantity || 1);

    const insertResult = await pool.request()
    .input("product", sql.NVarChar(100), product)
    .input("quantity", sql.Int, quantity)
    .input("status", sql.NVarChar(30), "RECEIVED")
    .query(`
       INSERT INTO orders (product, quantity, status)
       OUTPUT INSERTED.id
        VALUES (@product, @quantity, @status)
  `  );

    id = insertResult.recordset[0].id;    
    ordersInsertedTotal.inc();

    console.log(`[${correlationId}] Order ${id} inserted with status RECEIVED`);
    

    await sendOrderMessage({
      id,
      product,
      quantity,
      status: "RECEIVED",
      correlationId
    });

    await pool.request()
      .input("id", sql.Int, id)
      .input("status", sql.NVarChar(30), "QUEUED")
      .query(`
        UPDATE orders
        SET status = @status,
            updated_at = SYSUTCDATETIME()
        WHERE id = @id
      `);

    console.log(`[${correlationId}] Order ${id} sent to Service Bus and marked as QUEUED`);
    ordersQueuedTotal.inc();

    res.status(202).json({
      message: "Order received and queued for processing",
      order: {
        id,
        product,
        quantity,
        status: "QUEUED"
      }
    });

  } catch (error) {
    ordersFailedTotal.inc();

    console.error("POST /orders failed!:", error.message);

    if (pool && id) {
      try {
        await pool.request()
          .input("id", sql.Int, id)
          .input("status", sql.NVarChar(30), "QUEUE_FAILED")
          .query(`
            UPDATE orders
            SET status = @status,
                updated_at = SYSUTCDATETIME(),
                failure_reason = 'Failed to publish message to Service Bus'
            WHERE id = @id
          `);

        console.log(`[${correlationId}] Order ${id} marked as QUEUE_FAILED`);
      } catch (updateError) {
        console.error("Failed to update order to QUEUE_FAILED:", updateError.message);
      }
    }

    res.status(500).json({
      message: "Failed to create and queue orders",
      error: error.message,
      code: error.code
    });
  }
});

app.get("/orders/:id", async (req, res) => {
  try {
    const pool = await getPool();

    const result = await pool.request()
      .input("id", sql.Int, Number(req.params.id))
      .query(`
        SELECT id, product, quantity, status, created_at, updated_at, processed_at, failure_reason
        FROM orders
        WHERE id = @id
      `);

    if (result.recordset.length === 0) {
      return res.status(404).json({ message: "Order not found!" });
    }

    res.json(result.recordset[0]);
  } catch (error) {
    console.error("GET /orders/:id failed:", error.message);

    res.status(500).json({
      message: "Failed to fetch order"
    });
  }
});

app.get("/healthz", (req, res) => {
  res.status(200).send("OK");
});

app.get("/readyz", async (req, res) => {
  try {
    console.log("Readiness check started");

    const pool = await getPool();
    await pool.request().query("SELECT 1");

    console.log("Readiness check passed");
    res.status(200).send("READY");
  } catch (err) {
    console.error("Readiness check failed:", err.message);
    res.status(500).send("NOT READY");
  }
});

app.listen(port, () => {
  console.log(`API running at http://localhost:${port}`);
});