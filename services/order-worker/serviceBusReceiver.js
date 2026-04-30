const path = require("path");
require("dotenv").config({
  path: path.resolve(__dirname, "../../.env")
});

const { ServiceBusClient } = require("@azure/service-bus");
const { DefaultAzureCredential } = require("@azure/identity");


const sbClient = new ServiceBusClient(
  "order-platform-sbs.servicebus.windows.net",
  new DefaultAzureCredential()
);

const { getPool, sql } = require("./db");


const queueName = process.env.SERVICE_BUS_QUEUE_NAME;



if (!queueName) {
  throw new Error("Missing SERVICE_BUS_QUEUE_NAME");
}


const receiver = sbClient.createReceiver(queueName);

async function startWorker() {
  console.log(`Worker listening on queue: ${queueName}`);

  receiver.subscribe({
    async processMessage(message) {
      try {
        console.log("Received message:", message.body);

        const orderId = message.body.orderId;
        const pool = await getPool();

        const existingOrderResult = await pool.request()
          .input("id", sql.Int, orderId)
          .query(`
            SELECT id, status
            FROM orders
            WHERE id = @id
          `);

        if (existingOrderResult.recordset.length === 0) {
          console.log(`Order ${orderId} not found in database`);
          return;
        }

        await pool.request()
          .input("id", sql.Int, orderId)
          .input("status", sql.NVarChar(30), "PROCESSING")
          .query(`
            UPDATE orders
            SET status = @status,
                updated_at = SYSUTCDATETIME()
            WHERE id = @id
          `);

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

        console.log(`Order ${orderId} marked as COMPLETED`);
      } catch (error) {
        console.error("processMessage failed:", error.message);
        throw error;
      }
    },

    async processError(args) {
      console.error("Worker error:", args.error);
      console.error("Error source:", args.errorSource);
    }
  });
}

module.exports = {
  startWorker
};