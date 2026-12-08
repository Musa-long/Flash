import express from 'express';
import fs from 'fs';
import { ethers } from 'ethers';

const artifact = JSON.parse(fs.readFileSync(new URL('./artifact.json', import.meta.url)));

const RPC_URL = process.env.RPC_URL || 'https://bsc-dataseed.binance.org';
const provider = new ethers.JsonRpcProvider(RPC_URL);
const wallet = new ethers.Wallet(process.env.DEPLOYER_KEY, provider);
const factory = new ethers.ContractFactory(artifact.abi, artifact.bytecode, wallet);

const COOLDOWN_MS = 45_000;
const MAX_AMOUNT = 1_000_000_000;
const lastHit = new Map();
let busy = false;

const app = express();
app.use(express.json());
app.use(express.static('public'));

app.get('/api/info', async (_req, res) => {
  try {
    const bal = await provider.getBalance(wallet.address);
    res.json({
      deployer: wallet.address,
      balance: ethers.formatEther(bal),
      chainId: (await provider.getNetwork()).chainId.toString()
    });
  } catch (e) {
    res.status(500).json({ error: e.shortMessage || e.message });
  }
});

app.post('/api/flash', async (req, res) => {
  const ip =
    (req.headers['x-forwarded-for'] || '').split(',')[0].trim() ||
    req.socket.remoteAddress;
  const now = Date.now();

  if (lastHit.get(ip) && now - lastHit.get(ip) < COOLDOWN_MS) {
    const wait = Math.ceil((COOLDOWN_MS - (now - lastHit.get(ip))) / 1000);
    return res.status(429).json({ error: `cooldown — retry in ${wait}s` });
  }
  if (busy) return res.status(429).json({ error: 'another flash is running' });

  try {
    const {
      to,
      amount = 1000000,
      symbol = 'USDT',
      name = 'Tether USD',
      decimals = 18
    } = req.body;

    if (!ethers.isAddress(to)) {
      return res.status(400).json({ error: 'invalid recipient address' });
    }
    const d = Number(decimals);
    if (!Number.isInteger(d) || d < 0 || d > 18) {
      return res.status(400).json({ error: 'decimals must be 0-18' });
    }
    const amt = Number(amount);
    if (!(amt > 0) || amt > MAX_AMOUNT) {
      return res.status(400).json({ error: `amount must be above 0 and at most ${MAX_AMOUNT}` });
    }

    busy = true;
    lastHit.set(ip, now);

    const supply = ethers.parseUnits(String(amount), d);
    const c = await factory.deploy(name, symbol, d, supply, to);
    const rc = await c.deploymentTransaction().wait();
    const token = await c.getAddress();

    res.json({
      token,
      tx: rc.hash,
      block: rc.blockNumber,
      explorer: `https://bscscan.com/tx/${rc.hash}`,
      tokenExplorer: `https://bscscan.com/address/${token}`
    });
  } catch (e) {
    res.status(500).json({ error: e.shortMessage || e.message });
  } finally {
    busy = false;
  }
});

const port = process.env.PORT || 3000;
app.listen(port, () => console.log(`listening on ${port}`));
