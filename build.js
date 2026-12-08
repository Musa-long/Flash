import solc from 'solc';
import fs from 'fs';

const src = fs.readFileSync('./contracts/FlashToken.sol', 'utf8');
const input = {
  language: 'Solidity',
  sources: { 'FlashToken.sol': { content: src } },
  settings: {
    optimizer: { enabled: true, runs: 200 },
    outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object'] } }
  }
};

const out = JSON.parse(solc.compile(JSON.stringify(input)));

if (out.errors) {
  const fatal = out.errors.filter(e => e.severity === 'error');
  if (fatal.length) {
    console.error(fatal.map(e => e.formattedMessage).join('\n'));
    process.exit(1);
  }
}

const c = out.contracts['FlashToken.sol'].FlashToken;
fs.writeFileSync(
  './artifact.json',
  JSON.stringify({ abi: c.abi, bytecode: '0x' + c.evm.bytecode.object })
);
console.log('artifact.json written — commit this file.');
