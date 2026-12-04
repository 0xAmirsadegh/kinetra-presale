// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Script, console2} from "forge-std/Script.sol";
import {KinetraToken} from "../src/KinetraToken.sol";
import {TokenPresale} from "../src/TokenPresale.sol";
import {EthFaucet} from "../src/EthFaucet.sol";

/// @notice Deploys the token, the public sale round and the gas faucet for the live demo.
/// @dev forge script script/Deploy.s.sol --rpc-url base_sepolia --account deployer --sender <ADDRESS> --broadcast --verify
///      Required env: RELAYER_ADDRESS (backend wallet that pays visitors' gas).
///      Optional env: FAUCET_ETH [0.15 ETH], SALE_DAYS [45], ALLOWLIST_HOURS [0], MERKLE_ROOT [none].
contract Deploy is Script {
    function run() external returns (KinetraToken token, TokenPresale presale, EthFaucet faucet) {
        address deployer = msg.sender;
        address relayer = vm.envAddress("RELAYER_ADDRESS");
        uint256 faucetEth = vm.envOr("FAUCET_ETH", uint256(0.15 ether));
        uint64 saleDays = uint64(vm.envOr("SALE_DAYS", uint256(45)));
        uint64 allowlistHours = uint64(vm.envOr("ALLOWLIST_HOURS", uint256(0)));
        bytes32 root = vm.envOr("MERKLE_ROOT", bytes32(0));

        uint64 nowTs = uint64(block.timestamp);
        TokenPresale.Config memory c = TokenPresale.Config({
            rate: 1_000_000 ether, // 1,000,000 KNTR per ETH
            softCap: 0.05 ether,
            hardCap: 0.5 ether,
            minContribution: 0.0001 ether,
            maxContribution: 0.002 ether,
            allowlistStart: nowTs,
            publicStart: nowTs + allowlistHours * 1 hours,
            end: nowTs + saleDays * 1 days,
            tgeBps: 2_000, // 20% unlocked at finalization
            vestingDuration: 60 days
        });

        vm.startBroadcast();

        token = new KinetraToken(deployer);
        presale = new TokenPresale(token, c, deployer);
        require(token.transfer(address(presale), presale.tokensFor(c.hardCap)), "sale funding failed");
        if (root != bytes32(0)) presale.setMerkleRoot(root);

        faucet = new EthFaucet(0.0005 ether, 1 days, deployer);
        faucet.setRelayer(relayer, true);
        (bool funded,) = address(faucet).call{value: faucetEth}("");
        require(funded, "faucet funding failed");

        vm.stopBroadcast();

        console2.log("KinetraToken :", address(token));
        console2.log("TokenPresale :", address(presale));
        console2.log("EthFaucet    :", address(faucet));
    }
}
