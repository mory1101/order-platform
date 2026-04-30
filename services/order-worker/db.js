const sql = require("mssql");
const { DefaultAzureCredential } = require("@azure/identity");

const credential = new DefaultAzureCredential();

async function getPool() {
  console.log("About to request Azure SQL token...");

  const tokenResponse = await credential.getToken("https://database.windows.net/.default");

  console.log("Got Azure SQL token:", !!tokenResponse?.token);
  console.log("SQL token expires:", new Date(tokenResponse.expiresOnTimestamp).toISOString());

  return sql.connect({
    server: process.env.DB_SERVER,
    database: process.env.DB_DATABASE,
    port: Number(process.env.DB_PORT || 1433),
    authentication: {
      type: "azure-active-directory-access-token",
      options: {
        token: tokenResponse.token
      }
    },
    options: {
      encrypt: true
    }
  });
}

module.exports = {
  sql,
  getPool
};