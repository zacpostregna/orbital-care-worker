require('dotenv').config();
const { CosmosClient } = require('@azure/cosmos');
const { ServiceBusClient } = require('@azure/service-bus');

// ==========================================
// 1. INITIALIZE CLOUD CONNECTIONS
// ==========================================
const cosmosClient = new CosmosClient({
    endpoint: process.env.COSMOS_DEV_BASELINES_ENDPOINT,
    key: process.env.COSMOS_DEV_BASELINES_KEY
});
const container = cosmosClient.database("ResidentProfiles").container("ClinicalBaselines");

const sbClient = new ServiceBusClient(process.env.SERVICE_BUS_CONNECTION_STRING);
const sender = sbClient.createSender(process.env.SERVICE_BUS_QUEUE_NAME);

console.log("🟢 CSTO Cloud Brain Initialized. Monitoring telemetry...");

// ==========================================
// 2. HARDWARE SIMULATOR (No Physical Mat)
// ==========================================
let currentHR = 64; 

// Artificially spike the HR every 15 seconds to test the system
setInterval(() => {
    currentHR = currentHR === 64 ? 85 : 64;
    if (currentHR === 85) console.log("\n⚠️ [SIMULATOR] Patient HR spiking to 85 bpm...");
    if (currentHR === 64) console.log("\n✅ [SIMULATOR] Patient HR stabilizing to 64 bpm...");
}, 15000);

// ==========================================
// 3. THE TRIAGE ENGINE (Runs every 5 seconds)
// ==========================================
async function runTriage() {
    try {
        // A. Fetch the actual baseline you saved in the Dashboard
        // Using "DEMO-04" twice because it is both the ID and the Partition Key
        const { resource: resident } = await container.item("DEMO-04", "DEMO-04").read();

        if (!resident || !resident.clinical_baselines) {
            console.log("Awaiting baseline data from Cosmos DB...");
            return;
        }

        const baselineHR = resident.clinical_baselines.hr;

        // B. Calculate the percentage deviation
        const percentIncrease = ((currentHR - baselineHR) / baselineHR) * 100;
        
        console.log(`[Pulse Check] Live HR: ${currentHR} | Baseline: ${baselineHR} | Deviation: ${percentIncrease.toFixed(1)}%`);

        // C. Triage Logic: If HR is > 15% above baseline, fire an alert!
        if (percentIncrease > 15) {
            const alertMessage = {
                body: {
                    residentId: "DEMO-04",
                    level: "ORANGE",
                    context: `AI Alert: HR Elevated (+${Math.round(percentIncrease)}% vs Baseline)`,
                    time: new Date().toISOString()
                }
            };

            await sender.sendMessages(alertMessage);
            console.log("🚨 ALERT BROADCASTED: Sent to Azure Service Bus Queue.");
        }

    } catch (error) {
        console.error("❌ Triage Engine Error:", error.message);
    }
}

// Start the continuous monitoring loop
setInterval(runTriage, 5000);