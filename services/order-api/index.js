const path = require("path");
const crypto = require("crypto");

require("dotenv").config({
  path: path.resolve(__dirname, "../../.env")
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

app.post("/orders", async (req, res) => {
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

    const maxIdResult = await pool.request().query(`
      SELECT ISNULL(MAX(id), 0) AS maxId
      FROM orders
    `);

    id = maxIdResult.recordset[0].maxId + 1;

    await pool.request()
      .input("id", sql.Int, id)
      .input("product", sql.NVarChar(100), product)
      .input("quantity", sql.Int, quantity)
      .input("status", sql.NVarChar(30), "RECEIVED")
      .query(`
        INSERT INTO orders (id, product, quantity, status)
        VALUES (@id, @product, @quantity, @status)
      `);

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

    console.log(`Order ${id} sent to Service Bus and marked as QUEUED`);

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

        console.log(`Order ${id} marked as QUEUE_FAILED`);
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

    console.log("Readiness check passed!!");
    res.status(200).send("READY");
  } catch (err) {
    console.error("Readiness check failed:", err.message);
    res.status(500).send("NOT READY");
  }
});

app.listen(port, () => {
  console.log(`API running at http://localhost:${port}`);
});