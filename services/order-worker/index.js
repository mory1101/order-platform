const { startWorker } = require("./serviceBusReceiver");

startWorker()
  .then(() => {
    console.log("Worker started successfully!!!");
  })
  .catch((error) => {
    console.error("Failed to start worker:", error);
  });