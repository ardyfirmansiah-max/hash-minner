require("dotenv").config();
const { ethers } = require("ethers");

const CONTRACT_ADDRESS = "0xAC7b5d06fa1e77D08aea40d46cB7C5923A87A0cc";

const ABI = [
  "function miningState() external view returns (uint256 era, uint256 reward, uint256 difficulty, uint256 minted, uint256 remaining, uint256 epoch, uint256 epochBlocksLeft_)",
  "function balanceOf(address account) external view returns (uint256)",
  "function currentDifficulty() external view returns (uint256)",
  "function currentReward() external view returns (uint256)",
  "function totalMints() external view returns (uint256)",
  "function totalSupply() external view returns (uint256)",
  "function genesisState() external view returns (uint256 minted, uint256 remaining, uint256 ethRaised, bool complete)",
];

async function main() {
  const rpcUrl = process.env.RPC_URL || "https://eth.llamarpc.com";
  const provider = new ethers.JsonRpcProvider(rpcUrl);
  const contract = new ethers.Contract(CONTRACT_ADDRESS, ABI, provider);

  console.log("\n=== HASH256 Mining Status ===\n");

  // Mining state
  const [era, reward, difficulty, minted, remaining, epoch, epochBlocksLeft] =
    await contract.miningState();

  console.log(`Era            : ${era}`);
  console.log(`Reward/mint    : ${ethers.formatEther(reward)} HASH`);
  console.log(`Difficulty     : ${difficulty}`);
  console.log(`Total Minted   : ${minted}`);
  console.log(`Remaining      : ${remaining}`);
  console.log(`Current Epoch  : ${epoch}`);
  console.log(`Epoch Blocks   : ${epochBlocksLeft} left`);
  console.log(`Total Supply   : ${ethers.formatEther(await contract.totalSupply())} HASH`);

  // Genesis state
  const genesis = await contract.genesisState();
  console.log(`\n--- Genesis ---`);
  console.log(`Genesis Minted : ${ethers.formatEther(genesis.minted)} HASH`);
  console.log(`Genesis Left   : ${ethers.formatEther(genesis.remaining)} HASH`);
  console.log(`ETH Raised     : ${ethers.formatEther(genesis.ethRaised)} ETH`);
  console.log(`Complete       : ${genesis.complete}`);

  // Wallet balance if private key set
  if (process.env.PRIVATE_KEY && process.env.PRIVATE_KEY !== "your_private_key_here") {
    const wallet = new ethers.Wallet(process.env.PRIVATE_KEY, provider);
    const hashBal = await contract.balanceOf(wallet.address);
    const ethBal = await provider.getBalance(wallet.address);
    console.log(`\n--- Wallet: ${wallet.address} ---`);
    console.log(`ETH Balance    : ${parseFloat(ethers.formatEther(ethBal)).toFixed(6)} ETH`);
    console.log(`HASH Balance   : ${ethers.formatEther(hashBal)} HASH`);
  }

  console.log();
}

main().catch(console.error);
