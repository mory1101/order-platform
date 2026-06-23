const path = require("path");
require("dotenv").config({
  path: path.resolve(__dirname, "../../.env")
});


const fs = require("fs");
const { useAzureMonitor } = require("@azure/monitor-opentelemetry");
const { resourceFromAttributes } = require("@opentelemetry/resources");
const { ATTR_SERVICE_NAME } = require("@opentelemetry/semantic-conventions");

const resource = resourceFromAttributes({
  [ATTR_SERVICE_NAME]: "order-worker",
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



const { startWorker } = require("./serviceBusReceiver");

startWorker()
  .then(() => {
    console.log("Worker started successfully!!");
  })
  .catch((error) => {
    console.error("Failed to start worker:", error);
  });