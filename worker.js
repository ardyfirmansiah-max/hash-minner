const { parentPort, workerData } = require("worker_threads");
const { ethers } = require("ethers");

const { workerId, challenge, difficulty, nonceStart, batchSize } = workerData;

const target = BigInt(difficulty);
let nonce = BigInt(nonceStart);
let attempts = 0;
const startTime = Date.now();

function mineLoop() {
  for (let i = 0; i < batchSize; i++) {
    const packed = ethers.solidityPacked(
      ["bytes32", "uint256"],
      [challenge, nonce]
    );
    const hash = BigInt(ethers.keccak256(packed));

    if (hash < target) {
      parentPort.postMessage({
        type: "found",
        workerId,
        nonce: nonce.toString(),
        attempts,
        elapsed: (Date.now() - startTime) / 1000,
      });
      return;
    }

    nonce++;
    attempts++;
  }

  // Send progress
  parentPort.postMessage({
    type: "progress",
    workerId,
    attempts,
    elapsed: (Date.now() - startTime) / 1000,
  });

  // Continue in next tick to allow message handling
  setImmediate(mineLoop);
}

// Listen for stop signal
parentPort.on("message", (msg) => {
  if (msg === "stop") {
    process.exit(0);
  }
});

mineLoop();
