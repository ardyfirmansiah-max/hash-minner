require("dotenv").config();
const { ethers } = require("ethers");
const chalk = require("chalk");
const os = require("os");
const path = require("path");
const { Worker } = require("worker_threads");

// ─── Config from .env ─────────────────────────────────────────────────────────
const CONTRACT_ADDRESS = "0xAC7b5d06fa1e77D08aea40d46cB7C5923A87A0cc";
const NUM_WORKERS = parseInt(process.env.WORKERS) || os.cpus().length;
const GAS_LIMIT = parseInt(process.env.GAS_LIMIT) || 300_000;
const MAX_PRIORITY_FEE = ethers.parseUnits(
  process.env.MAX_PRIORITY_FEE_GWEI || "1.5",
  "gwei"
);
const AUTO_CLAIM_INTERVAL = parseInt(process.env.AUTO_CLAIM_INTERVAL) || 0;
const BATCH_SIZE = 50_000;

// ─── ABI (only what we need) ──────────────────────────────────────────────────
const ABI = [
  "function mine(uint256 nonce) external",
  "function getChallenge(address miner) external view returns (bytes32)",
  "function currentDifficulty() external view returns (uint256)",
  "function currentReward() external view returns (uint256)",
  "function miningState() external view returns (uint256 era, uint256 reward, uint256 difficulty, uint256 minted, uint256 remaining, uint256 epoch, uint256 epochBlocksLeft_)",
  "function balanceOf(address account) external view returns (uint256)",
  "function totalMints() external view returns (uint256)",
  "function claimFees() external",
  "function EPOCH_BLOCKS() external view returns (uint256)",
  "function MAX_MINTS_PER_BLOCK() external view returns (uint256)",
  "function mintsInBlock(uint256) external view returns (uint256)",
  "event Mined(address indexed miner, uint256 nonce, uint256 reward, uint256 era)",
];

// ─── Helpers ──────────────────────────────────────────────────────────────────
function shortAddr(addr) {
  return addr.slice(0, 6) + "…" + addr.slice(-4);
}

function formatHash(wei) {
  return parseFloat(ethers.formatEther(wei)).toFixed(2);
}

function timestamp() {
  return new Date().toLocaleTimeString();
}

function log(msg) {
  console.log(chalk.gray(`[${timestamp()}]`) + " " + msg);
}

// ─── Multi-Worker Mining ──────────────────────────────────────────────────────
function findNonceWithWorkers(challenge, difficulty) {
  return new Promise((resolve, reject) => {
    const workers = [];
    let totalAttempts = 0;
    let found = false;
    const startTime = Date.now();
    const nonceSpacing = BigInt("281474976710656"); // 2^48

    log(chalk.cyan(`⛏  Mining with ${NUM_WORKERS} workers...`));
    log(chalk.gray(`   Challenge : ${challenge}`));
    log(chalk.gray(`   Difficulty: ${difficulty}`));

    // Progress display interval
    const progressInterval = setInterval(() => {
      if (found) return;
      const elapsed = (Date.now() - startTime) / 1000;
      const rate = totalAttempts / elapsed;
      process.stdout.write(
        chalk.gray(
          `\r   ${totalAttempts.toLocaleString()} hashes | ${(rate / 1000).toFixed(1)} kH/s | ${elapsed.toFixed(0)}s | ${NUM_WORKERS} workers`
        )
      );
    }, 1000);

    function stopAll() {
      clearInterval(progressInterval);
      for (const w of workers) {
        try {
          w.postMessage("stop");
          w.terminate();
        } catch {}
      }
    }

    for (let i = 0; i < NUM_WORKERS; i++) {
      const nonceStart = (
        BigInt(Math.floor(Math.random() * 2 ** 32)) * BigInt(2 ** 16) +
        BigInt(i) * nonceSpacing
      ).toString();

      const worker = new Worker(path.join(__dirname, "worker.js"), {
        workerData: {
          workerId: i,
          challenge,
          difficulty,
          nonceStart,
          batchSize: BATCH_SIZE,
        },
      });

      worker.on("message", (msg) => {
        if (msg.type === "found" && !found) {
          found = true;
          const rate = totalAttempts / msg.elapsed;
          console.log();
          log(
            chalk.green(`✓  Worker #${msg.workerId} found nonce!`) +
              chalk.gray(
                ` ${totalAttempts.toLocaleString()} total hashes in ${msg.elapsed.toFixed(1)}s (${(rate / 1000).toFixed(1)} kH/s)`
              )
          );
          stopAll();
          resolve(BigInt(msg.nonce));
        } else if (msg.type === "progress") {
          totalAttempts += msg.attempts;
          msg.attempts = 0;
        }
      });

      worker.on("error", (err) => {
        if (!found) {
          stopAll();
          reject(err);
        }
      });

      worker.on("exit", (code) => {
        if (!found && code !== 0) {
          const remaining = workers.filter((w) => !w.threadId);
          if (remaining.length === 0) {
            stopAll();
            reject(new Error("All workers exited without finding nonce"));
          }
        }
      });

      workers.push(worker);
    }
  });
}

// ─── Main Loop ────────────────────────────────────────────────────────────────
async function main() {
  // Validate env
  if (!process.env.PRIVATE_KEY || process.env.PRIVATE_KEY === "your_private_key_here") {
    console.error(chalk.red("✗ Set PRIVATE_KEY in .env file"));
    process.exit(1);
  }

  const rpcUrl = process.env.RPC_URL || "https://eth.llamarpc.com";
  const provider = new ethers.JsonRpcProvider(rpcUrl);
  const wallet = new ethers.Wallet(process.env.PRIVATE_KEY, provider);
  const contract = new ethers.Contract(CONTRACT_ADDRESS, ABI, wallet);

  console.log();
  console.log(chalk.bold.white("═══════════════════════════════════════════════"));
  console.log(chalk.bold.white("   HASH256 Auto Miner — hash256.org/mine      "));
  console.log(chalk.bold.white("═══════════════════════════════════════════════"));
  console.log();

  log(chalk.white(`Wallet  : ${shortAddr(wallet.address)}`));
  log(chalk.white(`RPC     : ${rpcUrl}`));
  log(chalk.white(`Contract: ${shortAddr(CONTRACT_ADDRESS)}`));
  log(chalk.white(`Workers : ${NUM_WORKERS} threads`));
  log(chalk.white(`Gas Limit: ${GAS_LIMIT} | Tip: ${process.env.MAX_PRIORITY_FEE_GWEI || "1.5"} gwei`));
  if (AUTO_CLAIM_INTERVAL > 0) {
    log(chalk.white(`Auto Claim: every ${AUTO_CLAIM_INTERVAL} mines`));
  }
  console.log();

  // Show initial state
  const balance = await contract.balanceOf(wallet.address);
  const ethBal = await provider.getBalance(wallet.address);
  log(chalk.yellow(`ETH Balance : ${parseFloat(ethers.formatEther(ethBal)).toFixed(4)} ETH`));
  log(chalk.yellow(`HASH Balance: ${formatHash(balance)} HASH`));
  console.log();

  let mineCount = 0;

  // Continuous mining loop
  while (true) {
    try {
      // Fetch mining state
      const state = await contract.miningState();
      const [era, reward, difficulty, minted, remaining, epoch, epochBlocksLeft] = state;

      log(chalk.magenta("── Mining State ──"));
      log(chalk.gray(`  Era       : ${era}`));
      log(chalk.gray(`  Reward    : ${formatHash(reward)} HASH`));
      log(chalk.gray(`  Minted    : ${minted}`));
      log(chalk.gray(`  Remaining : ${remaining}`));
      log(chalk.gray(`  Epoch     : ${epoch}`));
      log(chalk.gray(`  Epoch Left: ${epochBlocksLeft} blocks`));
      console.log();

      if (remaining === 0n) {
        log(chalk.red("Supply exhausted. Mining complete!"));
        break;
      }

      // Check block mint cap
      const blockNumber = await provider.getBlockNumber();
      const mintsThisBlock = await contract.mintsInBlock(blockNumber);
      const maxMints = await contract.MAX_MINTS_PER_BLOCK();
      if (mintsThisBlock >= maxMints) {
        log(chalk.yellow("⏳ Block mint cap reached. Waiting for next block..."));
        await sleep(13000);
        continue;
      }

      // Get challenge and mine with workers
      const challenge = await contract.getChallenge(wallet.address);
      const nonce = await findNonceWithWorkers(challenge, difficulty.toString());

      console.log();
      log(chalk.cyan("📤 Submitting mine() transaction..."));

      // Get current gas price
      const feeData = await provider.getFeeData();
      const tx = await contract.mine(nonce, {
        gasLimit: GAS_LIMIT,
        maxFeePerGas: feeData.maxFeePerGas,
        maxPriorityFeePerGas: MAX_PRIORITY_FEE,
      });

      log(chalk.gray(`   TX: ${tx.hash}`));
      log(chalk.gray("   Waiting for confirmation..."));

      const receipt = await tx.wait();

      if (receipt.status === 1) {
        mineCount++;
        const gasUsed = receipt.gasUsed;
        const gasPrice = receipt.gasPrice || receipt.effectiveGasPrice;
        const gasCost = ethers.formatEther(gasUsed * gasPrice);

        log(
          chalk.green.bold(`✓  Mined #${mineCount}!`) +
            chalk.gray(
              ` | Reward: ${formatHash(reward)} HASH | Gas: ${parseFloat(gasCost).toFixed(5)} ETH | Block: ${receipt.blockNumber}`
            )
        );

        // Parse Mined event
        for (const eventLog of receipt.logs) {
          try {
            const parsed = contract.interface.parseLog(eventLog);
            if (parsed && parsed.name === "Mined") {
              log(
                chalk.green(
                  `   Event: Mined(nonce=${parsed.args.nonce}, reward=${formatHash(parsed.args.reward)}, era=${parsed.args.era})`
                )
              );
            }
          } catch {}
        }

        // Updated balance
        const newBalance = await contract.balanceOf(wallet.address);
        log(chalk.yellow(`   HASH Balance: ${formatHash(newBalance)} HASH`));
      } else {
        log(chalk.red("✗  Transaction reverted!"));
      }

      // Auto claim fees
      if (
        AUTO_CLAIM_INTERVAL > 0 &&
        mineCount % AUTO_CLAIM_INTERVAL === 0 &&
        mineCount > 0
      ) {
        try {
          log(chalk.cyan("💰 Auto claiming fees..."));
          const claimTx = await contract.claimFees({
            gasLimit: 200_000,
          });
          await claimTx.wait();
          log(chalk.green("✓  Fees claimed!"));
        } catch (err) {
          log(chalk.gray("   No fees to claim: " + (err.reason || err.message)));
        }
      }

      console.log();

      // Small delay to avoid nonce issues
      await sleep(2000);
    } catch (err) {
      console.log();
      if (err.reason) {
        log(chalk.red(`Error: ${err.reason}`));
      } else if (err.message) {
        log(chalk.red(`Error: ${err.message.slice(0, 200)}`));
      }

      // Common errors
      if (err.message?.includes("InsufficientWork")) {
        log(chalk.yellow("Epoch may have changed. Retrying with new challenge..."));
        await sleep(3000);
      } else if (err.message?.includes("BlockCapReached")) {
        log(chalk.yellow("Block cap reached. Waiting for next block..."));
        await sleep(13000);
      } else if (err.message?.includes("ProofAlreadyUsed")) {
        log(chalk.yellow("Proof already used. Getting new challenge..."));
        await sleep(2000);
      } else if (err.message?.includes("SupplyExhausted")) {
        log(chalk.red("Mining supply exhausted!"));
        break;
      } else {
        log(chalk.yellow("Retrying in 10s..."));
        await sleep(10000);
      }
    }
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

main().catch((err) => {
  console.error(chalk.red("Fatal error:"), err);
  process.exit(1);
});
